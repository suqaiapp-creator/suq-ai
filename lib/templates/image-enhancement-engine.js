import "server-only";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";

// Non-generative, review-only enhancement of the ORIGINAL product photo.
// Do not use as a cutout, or replace the stored product photo automatically.
export const IMAGE_ENHANCEMENT_VERSION = "1.0.0";
const DRAFT_IDS = new Set([
  "2fbff819-7ae3-470f-bdd7-a56e7f12ab90",
  "b11a263b-3b68-42ab-96ab-fdb865df5def",
]);
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_SOURCE_PIXELS = 25000000;
const MAX_OUTPUT_PIXELS = 2560000;
const MAX_OUTPUT_SIDE = 1600;
const MIN_SOURCE_SIDE = 128;
const LOW_RESOLUTION_SIDE = 512;
const MAX_SCALE = 2;
const MAX_RGB_DELTA = 6;
const FORMATS = new Set(["jpeg", "png", "webp"]);
const MATERIALS = new Set(["opaque", "glass", "translucent", "unknown"]);
const HASH = /^[a-f0-9]{64}$/;
const SAFETY = Object.freeze({
  experimental: true, commercial_approved: false,
  requires_visual_review: true, automatic_approval: false,
  approved: false, original_preserved: true, storage_written: false,
  final_ad_created: false, publish_allowed: false, generative_ai_used: false,
  openai_used: false, runway_used: false, ai_provider_cost_usd: 0,
  points_charged: 0, source_details_recovered: false,
  glass_reconstructed: false, background_removed: false,
});
let active = false;
const sha = b => createHash("sha256").update(b).digest("hex");
const authorized = a => a?.authorized === true && a?.profile?.is_super_admin === true &&
  a?.version?.status === "draft" && DRAFT_IDS.has(a.version.id);
const luma = (d, i) => (54*d[i]+183*d[i+1]+19*d[i+2])/256;

// Optional restrained local contrast, not AI super-resolution. Apply an equal
// RGB offset, never clip channels, and avoid strong edges and tiny noise.
function refineDetail(input, width, height) {
  const output = Buffer.from(input);
  let changed = 0, maxDelta = 0;
  for(let y=1; y<height-1; y++) for(let x=1; x<width-1; x++) {
    const i=(y*width+x)*3;
    const c=luma(input,i);
    const ns=[luma(input,i-3),luma(input,i+3),
      luma(input,i-width*3),luma(input,i+width*3)];
    const min=Math.min(c,...ns), max=Math.max(c,...ns);
    if(max-min<8 || max-min>55) continue;
    const residual=c-(ns[0]+ns[1]+ns[2]+ns[3])/4;
    if(Math.abs(residual)<3 || Math.abs(residual)>28) continue;
    const lo=Math.min(input[i],input[i+1],input[i+2]);
    const hi=Math.max(input[i],input[i+1],input[i+2]);
    const delta=Math.max(-lo, -MAX_RGB_DELTA,
      Math.min(255-hi,MAX_RGB_DELTA,Math.round(residual*0.18)));
    if(!delta) continue;
    for(let k=0;k<3;k++)output[i+k]=input[i+k]+delta;
    changed++;maxDelta=Math.max(maxDelta,Math.abs(delta));
  }
  return {data:output,changed,maxDelta};
}

export async function enhanceSourceImage(original, options={}) {
  const started=performance.now();
  const result=(reason,extra={},buffer=null)=>({buffer,metadata:{
    ...SAFETY, engine_version:IMAGE_ENHANCEMENT_VERSION,
    processed:false, reason, enhancement_available:false,
    processing_ms:Math.round(performance.now()-started),
    fallback:"original_photo_layout_or_request_better_image",...extra,
  }});
  if(!authorized(options.access))return result("forbidden");
  if(!Buffer.isBuffer(original)||!original.length||original.length>MAX_BYTES)return result("invalid_source");
  if(!MATERIALS.has(options.materialHint))return result("invalid_material_hint");
  if(typeof options.expectedSourceSha256!=="string"||!HASH.test(options.expectedSourceSha256))return result("source_identity_required");
  if(options.refineDetail!==undefined&&typeof options.refineDetail!=="boolean")return result("invalid_detail_option");
  if(active)return result("lab_busy");
  if(process.memoryUsage().rss>=1200*1024*1024)return result("rss_guard_reached");
  active=true;
  try {
    const sourceSha=sha(original);
    if(sourceSha!==options.expectedSourceSha256)return result("source_identity_mismatch");
    const image=sharp(original,{limitInputPixels:MAX_SOURCE_PIXELS,failOn:"error"});
    const m=await image.metadata();
    if(!FORMATS.has(m.format)||!Number.isSafeInteger(m.width)||!Number.isSafeInteger(m.height)||
      m.width<1||m.height<1||m.width*m.height>MAX_SOURCE_PIXELS||(m.pages??1)!==1||m.depth!=="uchar")return result("unsupported_source");
    const rotated=[5,6,7,8].includes(m.orientation);
    const w=rotated?m.height:m.width,h=rotated?m.width:m.height;
    const short=Math.min(w,h),long=Math.max(w,h);
    const warnings=["VISUAL_REVIEW_REQUIRED"];
    if(short<LOW_RESOLUTION_SIDE)warnings.push("LOW_RESOLUTION_SOURCE");
    const source={width:w,height:h,format:m.format,bytes:original.length,
      low_resolution:short<LOW_RESOLUTION_SIDE,has_alpha:m.hasAlpha===true};
    const base={source_sha256:sourceSha,source,material_hint:options.materialHint,
      material_inferred:false,warnings};
    if(m.hasAlpha)return result("alpha_source_preserved_without_enhancement",base);
    if(short<MIN_SOURCE_SIDE)return result("source_too_small_request_better_photo",base);
    if(short>=LOW_RESOLUTION_SIDE)return result("source_resolution_sufficient",base);
    const scale=Math.min(MAX_SCALE,LOW_RESOLUTION_SIDE/short,MAX_OUTPUT_SIDE/long,
      Math.sqrt(MAX_OUTPUT_PIXELS/(w*h)));
    if(scale<1.01)return result("upscale_not_suitable",base);
    const targetW=Math.floor(w*scale),targetH=Math.floor(h*scale);
    // Decode only an authorized source; rotate EXIF and convert color to sRGB.
    // No interpolation of an existing transparency mask.
    const {data,info}=await image.rotate().toColourspace("srgb")
      .resize({width:targetW,height:targetH,fit:"inside",kernel:sharp.kernel.cubic})
      .removeAlpha().raw().toBuffer({resolveWithObject:true});
    if(info.channels!==3||info.width*info.height>MAX_OUTPUT_PIXELS||
      Math.max(info.width,info.height)>MAX_OUTPUT_SIDE)return result("unexpected_output",base);
    const detailAllowed=options.materialHint==="opaque"&&options.refineDetail===true;
    const refined=detailAllowed?refineDetail(data,info.width,info.height):{data,changed:0,maxDelta:0};
    const output=await sharp(refined.data,{raw:{width:info.width,height:info.height,channels:3}})
      .png({compressionLevel:6}).toBuffer();
    if(output.length>MAX_BYTES)return result("output_too_large",base);
    warnings.push("INTERPOLATED_PIXELS_NOT_RECOVERED_DETAIL");
    if(Math.min(info.width,info.height)<LOW_RESOLUTION_SIDE)warnings.push("OUTPUT_STILL_BELOW_TARGET_SIDE");
    if(options.materialHint!=="opaque")warnings.push("GLASS_OR_UNKNOWN_MATERIAL_DETAIL_ADJUSTMENT_DISABLED");
    return result("non_generative_upscale_review_required",{
      ...base,processed:true,enhancement_available:true,output_sha256:sha(output),
      output:{width:info.width,height:info.height,format:"png",bytes:output.length},
      scale_x:info.width/w,scale_y:info.height/h,method:"cubic_interpolation",
      detail_adjustment_enabled:detailAllowed,detail_adjusted_pixels:refined.changed,
      max_detail_rgb_delta:refined.maxDelta,noise_reduction_applied:false,
      alpha_adjusted:false,orientation_normalized:true,color_space:"srgb",
      original_photo_only:true,preview_only:true,
    },output);
  } catch {return result("image_enhancement_failed");}
  finally {active=false;}
}
