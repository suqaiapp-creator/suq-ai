import "server-only";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";

export const BIREFNET_ENGINE_VERSION = "1.0.0";
const MODEL = Object.freeze({
  repository: "h143N/birefnet-lite-512-chunked",
  revision: "d0b0c299a1d10b0a57b04d0f1f6088d5c0d6ebf2",
  path: "lib/templates/models/birefnet-lite-512/model.onnx",
  bytes: 193268476,
  sha256: "16f6a4f726ff851eb6b50b56daf54c426c836a7372f44df21b2065af2d915d23",
  input: "input_image", size: 512,
});
const DRAFT_IDS = new Set([
  "2fbff819-7ae3-470f-bdd7-a56e7f12ab90",
  "b11a263b-3b68-42ab-96ab-fdb865df5def",
]);
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_PIXELS = 25000000;
const WORK_SIZE = 1200;
const RSS_START_LIMIT = 450 * 1024 * 1024;
const RSS_CHECK_LIMIT = 1400 * 1024 * 1024;
const FORMATS = new Set(["jpeg", "png", "webp"]);
const SAFETY = Object.freeze({
  experimental: true, commercial_approved: false, license_review_required: true,
  requires_visual_review: true, original_preserved: true,
  original_image_modified: false, external_upload_used: false,
  external_download_used: false, openai_used: false, runway_used: false,
  points_charged: 0, ai_provider_cost_usd: 0, final_ad_created: false,
});
let active = false;

function assertAccess(access) {
  // Only pass the server-side authorization result; never accept this object from request JSON.
  return access?.authorized === true && access?.profile?.is_super_admin === true &&
    access?.version?.status === "draft" && DRAFT_IDS.has(access.version.id);
}
function rss() { return process.memoryUsage().rss; }
function guard(limit) { if (rss() >= limit) throw new Error("MEMORY_GUARD_REACHED"); }
async function verifyModel() {
  const path = resolve(process.cwd(), MODEL.path);
  const info = await stat(path);
  if (!info.isFile() || info.size !== MODEL.bytes) throw new Error("MODEL_SIZE_MISMATCH");
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  if (hash.digest("hex") !== MODEL.sha256) throw new Error("MODEL_CHECKSUM_MISMATCH");
  return path;
}
function normalizeRGB(rgb, size = MODEL.size) {
  const n = size * size;
  if (rgb.length !== n * 3) throw new Error("INVALID_MODEL_INPUT");
  const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
  const data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) {
    data[c*n+i] = (rgb[3*i+c]/255 - mean[c])/std[c];
  }
  return data;
}
function logitsToMask(output, size = MODEL.size) {
  const d = output?.dims;
  const n = size * size;
  if (output?.type !== "float32" || !d || d.length !== 4 ||
      d[0] !== 1 || d[1] !== 1 || d[2] !== size || d[3] !== size ||
      output.data.length !== n) throw new Error("INVALID_MODEL_OUTPUT");
  const mask = Buffer.alloc(n);
  let min = 255, max = 0;
  for (let i = 0; i < n; i++) {
    const v = output.data[i];
    if (!Number.isFinite(v)) throw new Error("INVALID_MODEL_OUTPUT");
    // Numerically stable sigmoid. No per-image min/max normalization.
    const p = v >= 0 ? 1/(1+Math.exp(-v)) : Math.exp(v)/(1+Math.exp(v));
    const a = Math.round(p*255);
    mask[i] = a; min = Math.min(min,a); max = Math.max(max,a);
  }
  if (min > 32 || max < 224 || max-min < 192) throw new Error("MASK_LOW_CONFIDENCE");
  return mask;
}
async function prepareImage(original) {
  const options = { limitInputPixels: MAX_PIXELS, failOn: "error" };
  const meta = await sharp(original, options).metadata();
  if (!FORMATS.has(meta.format) || !meta.width || !meta.height ||
      meta.width*meta.height > MAX_PIXELS || (meta.pages || 1) !== 1) throw new Error("INVALID_SOURCE_IMAGE");
  const prepared = await sharp(original, options).rotate()
    .resize({ width: WORK_SIZE, height: WORK_SIZE, fit: "inside", withoutEnlargement: true })
    .toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (prepared.info.channels !== 4) throw new Error("INVALID_SOURCE_IMAGE");
  const { width, height } = prepared.info;
  const rgb = await sharp(prepared.data, { raw: { width, height, channels: 4 } })
    .flatten({ background: "#ffffff" }).resize(MODEL.size, MODEL.size, { fit: "fill" })
    .raw().toBuffer();
  return { prepared, rgb, meta };
}
async function applyMask(prepared, mask) {
  const { width, height } = prepared.info;
  const resized = await sharp(mask, { raw: { width: MODEL.size, height: MODEL.size, channels: 1 } })
    .resize(width,height,{fit:"fill",kernel:"cubic"}).greyscale().raw().toBuffer();
  if (resized.length !== width*height) throw new Error("INVALID_RESIZED_MASK");
  const rgba = Buffer.from(prepared.data);
  let transparent=0, opaque=0, partial=0, left=width, top=height, right=-1, bottom=-1;
  for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
    const i=y*width+x, p=i*4+3;
    // Preserve source alpha; only adjust the mask's extreme values. No RGB edits or invented detail.
    const a=resized[i]<=4?0:resized[i]>=251?255:resized[i];
    rgba[p]=Math.round(rgba[p]*a/255);
    if (rgba[p]<=8) { rgba[p]=0; transparent++; }
    else {
      if (rgba[p]>=240) opaque++; else partial++;
      left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);
    }
  }
  const n=width*height;
  if (right<left || opaque/n<0.01 || transparent/n<0.01) throw new Error("MASK_QUALITY_REJECTED");
  const bounds={left,top,width:right-left+1,height:bottom-top+1};
  const touchesBorder=left===0||top===0||right===width-1||bottom===height-1;
  const pad=Math.max(4,Math.ceil(Math.max(bounds.width,bounds.height)*0.045));
  const cropLeft=Math.max(0,left-pad),cropTop=Math.max(0,top-pad);
  const crop={left:cropLeft,top:cropTop,width:Math.min(width,right+pad+1)-cropLeft,
    height:Math.min(height,bottom+pad+1)-cropTop};
  // Do not tighten the crop when the mask reaches a source border.
  const output=sharp(rgba,{raw:{width,height,channels:4}});
  if(!touchesBorder) output.extract(crop);
  const result=await output.png().toBuffer({resolveWithObject:true});
  if(result.data.length>MAX_BYTES) throw new Error("OUTPUT_IMAGE_TOO_LARGE");
  return {buffer:result.data,metadata:{width:result.info.width,height:result.info.height,
    output_format:"png",crop_applied:!touchesBorder,product_bounds:bounds,
    crop_bounds:touchesBorder?null:crop,source_border_touched:touchesBorder,
    pre_crop_transparent_ratio:transparent/n,pre_crop_opaque_ratio:opaque/n,
    pre_crop_partial_ratio:partial/n,rgb_adjusted:false,
    quality_warning:touchesBorder?"foreground_touches_source_border":null}};
}
const SAFE_ERRORS = new Set(["MEMORY_GUARD_REACHED","MODEL_SIZE_MISMATCH","MODEL_CHECKSUM_MISMATCH",
  "INVALID_MODEL_INPUT","INVALID_MODEL_OUTPUT","MASK_LOW_CONFIDENCE","INVALID_SOURCE_IMAGE",
  "INVALID_RESIZED_MASK","MASK_QUALITY_REJECTED","OUTPUT_IMAGE_TOO_LARGE","MODEL_INTERFACE_MISMATCH"]);

// Laboratory helper only. Call from a dedicated, authenticated server route, not the production renderer
// or the same comparison process that has loaded U2NETP. No session is intentionally cached.
export async function removeProductBackgroundBiRefNet(original, { access } = {}) {
  const start=performance.now();
  const before=rss();
  let modelVerified=false,modelExecuted=false,session=null,input=null,outputs=null;
  let cleanupOk=true;
  const metadata=(extra={})=>({ ...SAFETY, engine_version:BIREFNET_ENGINE_VERSION,
    model_name:"birefnet_lite_512_chunked",model_revision:MODEL.revision,
    model_bytes:MODEL.bytes,model_verified:modelVerified,model_executed:modelExecuted,
    execution_provider:"cpu",model_input_width:MODEL.size,model_input_height:MODEL.size,
    processing_ms:Math.round(performance.now()-start),rss_before_bytes:before,rss_after_bytes:rss(),
    measurement_scope:"process_snapshots_not_peak_or_billing",...extra });
  const noResult=(reason,attempted=false)=>({buffer:null,metadata:metadata({processed:false,attempted,reason})});
  if (!assertAccess(access)) return noResult("forbidden");
  if (process.env.ZAHLA_BIREFNET_LAB_ENABLED!=="1") return noResult("model_disabled");
  if (!Buffer.isBuffer(original)||!original.length||original.length>MAX_BYTES) return noResult("invalid_source_image");
  if (active) return noResult("lab_busy");
  if (before>=RSS_START_LIMIT) return noResult("rss_start_guard_reached");
  active=true;
  let result=null,reason="birefnet_execution_failed";
  try {
    const path=await verifyModel();modelVerified=true;
    const {prepared,rgb,meta}=await prepareImage(original);
    guard(RSS_START_LIMIT);
    const imported=await import("onnxruntime-node");
    const ort=imported.default?.InferenceSession?imported.default:imported;
    // File path rather than a 193 MB JavaScript Buffer. Limits are precautionary, not a hard cap.
    session=await ort.InferenceSession.create(path,{executionProviders:["cpu"],
      intraOpNumThreads:1,interOpNumThreads:1,executionMode:"sequential",
      graphOptimizationLevel:"disabled",enableCpuMemArena:false,enableMemPattern:false});
    if(session.inputNames.length!==1||session.inputNames[0]!==MODEL.input||session.outputNames.length!==1)
      throw new Error("MODEL_INTERFACE_MISMATCH");
    guard(RSS_CHECK_LIMIT);
    input=new ort.Tensor("float32",normalizeRGB(rgb),[1,3,MODEL.size,MODEL.size]);
    outputs=await session.run({[MODEL.input]:input});modelExecuted=true;
    guard(RSS_CHECK_LIMIT);
    const mask=logitsToMask(outputs[session.outputNames[0]]);
    result=await applyMask(prepared,mask);
    result.metadata.source_width=meta.width;result.metadata.source_height=meta.height;
    result.metadata.low_resolution=Math.min(meta.width,meta.height)<512;
  } catch(error) {
    reason=error?.code==="ENOENT"?"model_not_prepared":SAFE_ERRORS.has(error?.message)?error.message.toLowerCase():"birefnet_execution_failed";
  } finally {
    // Cleanup even on failure. A release does not guarantee RSS is immediately returned to the OS.
    for(const tensor of Object.values(outputs||{})) { try { tensor?.dispose?.(); } catch {cleanupOk=false;} }
    try {input?.dispose?.();}catch{cleanupOk=false;}
    try {if(session) await session.release();}catch{cleanupOk=false;}
    active=false;
  }
  if(!cleanupOk) return noResult("session_cleanup_failed",true);
  if(!result) return noResult(reason,true);
  return {buffer:result.buffer,metadata:metadata({...result.metadata,processed:true,attempted:true,
    reason:"experimental_background_removed",session_released:true,technical_passed:false})};
}
