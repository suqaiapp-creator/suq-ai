import "server-only";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";

// Review-only module. A single photograph cannot uniquely recover glass
// transmission, reflection or the true color behind a transparent object.
// The server must load both inputs from the same authorized product.
export const GLASS_REVIEW_VERSION = "1.0.0";
const DRAFT_IDS = new Set([
  "2fbff819-7ae3-470f-bdd7-a56e7f12ab90",
  "b11a263b-3b68-42ab-96ab-fdb865df5def",
]);
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_PIXELS = 25000000;
const MAX_MASK_PIXELS = 2000000;
const MAX_SIDE = 2048;
const REVIEW_SIDE = 768;
const HASH = /^[a-f0-9]{64}$/;
const FORMATS = new Set(["jpeg", "png", "webp"]);
const SAFETY = Object.freeze({experimental:true,commercial_approved:false,
  requires_visual_review:true,automatic_approval:false,approved:false,
  original_preserved:true,storage_written:false,final_ad_created:false,
  alpha_adjusted:false,rgb_adjusted:false,glass_reconstructed:false,
  openai_used:false,runway_used:false,ai_provider_cost_usd:0,points_charged:0});
let active = false;
const sha = b => createHash("sha256").update(b).digest("hex");
const valid = b => Buffer.isBuffer(b) && b.length > 0 && b.length <= MAX_BYTES;
function authorized(access) {
  return access?.authorized === true && access?.profile?.is_super_admin === true &&
    access?.version?.status === "draft" && DRAFT_IDS.has(access.version.id);
}
function dimensions(m, maxPixels) {
  return Number.isSafeInteger(m.width) && Number.isSafeInteger(m.height) &&
    m.width > 0 && m.height > 0 && m.width*m.height <= maxPixels && (m.pages ?? 1) === 1;
}
function inspectAlpha(data,w,h) {
  let clear=0, partial=0, opaque=0, left=w, top=h, right=-1, bottom=-1;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const a=data[(y*w+x)*4+3];
    if(a<=8) {clear++;continue;}
    if(a>=250) opaque++; else partial++;
    left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);
  }
  const visible=partial+opaque;
  return {transparent_pixels:clear,partial_alpha_pixels:partial,opaque_pixels:opaque,
    partial_ratio_of_visible:visible?partial/visible:0,visible_pixels:visible,
    visible_bounds:visible?{left,top,width:right-left+1,height:bottom-top+1}:null};
}
async function composite(buffer,background,maxPixels) {
  return sharp(buffer,{limitInputPixels:maxPixels,failOn:"error"}).rotate()
    .toColourspace("srgb").resize({width:REVIEW_SIDE,height:REVIEW_SIDE,
      fit:"inside",withoutEnlargement:true}).flatten({background})
    .png().toBuffer();
}
// No edits to source or mask: return only opaque review composites, never
// use these buffers as a new cutout. The calling API must limit response size.
export async function inspectGlassCandidate(original,isolated,options={}) {
  const start=performance.now();
  const meta=extra=>({...SAFETY,engine_version:GLASS_REVIEW_VERSION,
    processing_ms:Math.round(performance.now()-start),...extra});
  const reject=reason=>({previews:null,metadata:meta({review_ready:false,reason})});
  if(!authorized(options.access))return reject("forbidden");
  if(!valid(original)||!valid(isolated))return reject("invalid_image");
  if(!["glass","translucent","unknown"].includes(options.materialHint))return reject("invalid_material_hint");
  if(typeof options.expectedSourceSha256!=="string"||!HASH.test(options.expectedSourceSha256)||
     typeof options.expectedIsolatedSha256!=="string"||!HASH.test(options.expectedIsolatedSha256))return reject("review_identity_required");
  if(active)return reject("lab_busy");
  if(process.memoryUsage().rss>=1200*1024*1024)return reject("rss_guard_reached");
  active=true;
  try {
    const sourceSha=sha(original),isolatedSha=sha(isolated);
    if(sourceSha!==options.expectedSourceSha256||isolatedSha!==options.expectedIsolatedSha256)return reject("review_identity_mismatch");
    const source=await sharp(original,{limitInputPixels:MAX_PIXELS,failOn:"error"}).metadata();
    const mask=sharp(isolated,{limitInputPixels:MAX_MASK_PIXELS,failOn:"error"});
    const m=await mask.metadata();
    if(!FORMATS.has(source.format)||!dimensions(source,MAX_PIXELS))return reject("invalid_source");
    if(m.format!=="png"||!m.hasAlpha||m.depth!=="uchar"||m.space!=="srgb"||m.hasProfile||
      (m.orientation??1)!==1||!dimensions(m,MAX_MASK_PIXELS)||m.width>MAX_SIDE||m.height>MAX_SIDE)return reject("invalid_isolated_png");
    const {data,info}=await mask.raw().toBuffer({resolveWithObject:true});
    if(info.channels!==4)return reject("invalid_rgba");
    const alpha=inspectAlpha(data,info.width,info.height);
    if(!alpha.visible_pixels||!alpha.transparent_pixels)return reject("mask_not_suitable");
    const warnings=["GLASS_TRANSMISSION_NOT_VERIFIED","VISUAL_REVIEW_REQUIRED"];
    const lowSource=Math.min(source.width,source.height)<512;
    const smallCandidate=Math.min(alpha.visible_bounds.width,alpha.visible_bounds.height)<256;
    if(lowSource)warnings.push("LOW_RESOLUTION_SOURCE");
    if(smallCandidate)warnings.push("SMALL_VISIBLE_PRODUCT");
    if(options.materialHint==="unknown")warnings.push("MATERIAL_NOT_CONFIRMED");
    // This measures alpha coverage, not physical glass transparency or defects.
    if(alpha.partial_ratio_of_visible>0.25)warnings.push("HIGH_PARTIAL_ALPHA_COVERAGE");
    const originalReference=await composite(original,"#FFFFFF",MAX_PIXELS);
    const light=await composite(isolated,"#FFFFFF",MAX_MASK_PIXELS);
    const dark=await composite(isolated,"#18212E",MAX_MASK_PIXELS);
    const neutral=await composite(isolated,"#B9BCC2",MAX_MASK_PIXELS);
    const previews={original_reference:originalReference,light,dark,neutral};
    const total=Object.values(previews).reduce((n,b)=>n+b.length,0);
    if(total>2400000)return reject("review_previews_too_large");
    return {previews,metadata:meta({review_ready:true,reason:"material_review_required",
      source_sha256:sourceSha,isolated_sha256:isolatedSha,
      source:{width:source.width,height:source.height,low_resolution:lowSource},
      candidate:{width:info.width,height:info.height,...alpha},
      material_hint:options.materialHint,material_inferred:false,warnings,
      recommendation:lowSource||smallCandidate?"request_higher_resolution_or_use_original_photo_layout":"compare_on_light_dark_and_neutral_backgrounds",
      fallback:"original_photo_layout_without_cutout",fallback_requires_review:true,
      preview_only:true,preview_max_side:REVIEW_SIDE,preview_total_bytes:total,
      alpha_metrics_are_not_glass_transmission:true,precision_cleanup_allowed:false})};
  } catch {return reject("glass_review_failed");}
  finally {active=false;}
}
