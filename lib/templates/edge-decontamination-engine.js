import "server-only";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";

// Experimental preview only. Both buffers must come from the same authorized
// product on the server. Hashes bind the review; they do not prove provenance.
export const EDGE_DECONTAMINATION_VERSION = "1.0.0";
const DRAFT_IDS = new Set([
  "2fbff819-7ae3-470f-bdd7-a56e7f12ab90",
  "b11a263b-3b68-42ab-96ab-fdb865df5def",
]);
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_SOURCE_PIXELS = 25000000;
const MAX_MASK_PIXELS = 2000000;
const MAX_SIDE = 2048;
const MAX_RGB_DELTA = 40;
const DIRECTIONS = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
const SAFETY = Object.freeze({experimental:true,commercial_approved:false,
  requires_visual_review:true,original_preserved:true,automatic_approval:false,
  approved:false,storage_written:false,final_ad_created:false,openai_used:false,
  runway_used:false,ai_provider_cost_usd:0,points_charged:0});
let active = false;
const sha = b => createHash("sha256").update(b).digest("hex");
const validBuffer = b => Buffer.isBuffer(b) && b.length>0 && b.length<=MAX_BYTES;
function authorized(access) {
  return access?.authorized===true && access?.profile?.is_super_admin===true &&
    access?.version?.status==="draft" && DRAFT_IDS.has(access.version.id);
}
async function inspectSource(buffer) {
  const image=sharp(buffer,{limitInputPixels:MAX_SOURCE_PIXELS,failOn:"error"});
  const m=await image.metadata();
  if(!m.width||!m.height||m.width*m.height>MAX_SOURCE_PIXELS||
    !["jpeg","png","webp"].includes(m.format)||(m.pages??1)!==1)throw Error("INVALID_SOURCE");
  const {data,info}=await image.rotate().resize({width:128,height:128,fit:"inside",withoutEnlargement:true})
    .toColourspace("srgb").ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const w=info.width,h=info.height;
  const white=i=>{const p=i*4,lo=Math.min(data[p],data[p+1],data[p+2]),hi=Math.max(data[p],data[p+1],data[p+2]);
    return data[p+3]>=250&&lo>=244&&hi-lo<=10;};
  let n=0,k=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(x===0||y===0||x===w-1||y===h-1){n++;if(white(y*w+x))k++;}
  return {width:m.width,height:m.height,low_resolution:Math.min(m.width,m.height)<512,
    white_border_ratio:k/n,white_background_candidate:k/n>=0.98&&[0,w-1,(h-1)*w,w*h-1].every(white)};
}
const median = values => {values.sort((a,b)=>a-b);return values[Math.floor(values.length/2)];};
// Approximate white-matte contamination in sRGB. This is a heuristic, not a
// recovery of ground-truth colors. Only mixed-alpha edge pixels qualify.
function collectEdits(data,w,h){
  let opaque=0,clear=0,partial=0;
  for(let i=3;i<data.length;i+=4){const a=data[i];if(a>=250)opaque++;else if(a<=8)clear++;else partial++;}
  const n=w*h;
  const diagnostics={opaque_pixels:opaque,transparent_pixels:clear,partial_pixels:partial,
    examined:0,rejected_no_clear_neighbor:0,rejected_reference:0,rejected_matte_fit:0};
  if(opaque/n<0.05||clear/n<0.01)return {valid:false,edits:[],diagnostics};
  const limit=Math.min(12000,Math.floor(opaque*0.02));
  const edits=[];let left=w,top=h,right=-1,bottom=-1,maxDelta=0;
  const inside=(x,y)=>x>=0&&y>=0&&x<w&&y<h;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x,p=i*4,a=data[p+3];
    if(a<32||a>224)continue;
    diagnostics.examined++;
    let clearNearby=false;
    for(let dy=-2;dy<=2&&!clearNearby;dy++)for(let dx=-2;dx<=2;dx++){
      if(inside(x+dx,y+dy)&&data[((y+dy)*w+x+dx)*4+3]<=8){clearNearby=true;break;}
    }
    if(!clearNearby){diagnostics.rejected_no_clear_neighbor++;continue;}
    const refs=[];
    for(const [dx,dy] of DIRECTIONS)for(let d=1;d<=5;d++){
      const xx=x+dx*d,yy=y+dy*d;if(!inside(xx,yy))break;
      const q=(yy*w+xx)*4,alpha=data[q+3];
      if(alpha<=8)break; // never jump over an actual gap
      if(alpha>=250){refs.push([data[q],data[q+1],data[q+2]]);break;}
    }
    if(refs.length<3){diagnostics.rejected_reference++;continue;}
    const ref=[0,1,2].map(c=>median(refs.map(v=>v[c])));
    if(Math.max(...ref)>190||[0,1,2].some(c=>Math.max(...refs.map(v=>v[c]))-Math.min(...refs.map(v=>v[c]))>32)){
      diagnostics.rejected_reference++;continue;
    }
    const f=a/255,observed=[data[p],data[p+1],data[p+2]];
    const predicted=ref.map(c=>c*f+255*(1-f));
    if(observed.some((v,c)=>v-ref[c]<12||Math.abs(v-predicted[c])>18)){
      diagnostics.rejected_matte_fit++;continue;
    }
    // Move conservatively toward the local opaque color; never darken it past
    // the reference, never change alpha or fully opaque pixels.
    const rgb=observed.map((v,c)=>v-Math.min(MAX_RGB_DELTA,Math.round((v-ref[c])*0.65)));
    if(rgb.every((v,c)=>v===observed[c]))continue;
    if(edits.length>=limit)return {valid:false,edits:[],diagnostics,budget_exceeded:true};
    edits.push({i,rgb});
    left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);
    maxDelta=Math.max(maxDelta,...rgb.map((v,c)=>Math.abs(v-observed[c])));
  }
  return {valid:true,edits,diagnostics,maxDelta,bounds:edits.length?{left,top,width:right-left+1,height:bottom-top+1}:null};
}
export async function inspectEdgeDecontamination(original,isolated,options={}){
  const start=performance.now();
  const meta=extra=>({...SAFETY,engine_version:EDGE_DECONTAMINATION_VERSION,
    processing_ms:Math.round(performance.now()-start),...extra});
  const reject=reason=>({buffer:null,metadata:meta({processed:false,reason,candidate_pixels:0,alpha_adjusted:false,rgb_adjusted:false})});
  if(!authorized(options.access))return reject("forbidden");
  if(!validBuffer(original)||!validBuffer(isolated))return reject("invalid_image");
  const mode=options.mode??"analyze";
  if(!["analyze","preview"].includes(mode))return reject("invalid_mode");
  if(active)return reject("lab_busy");
  if(process.memoryUsage().rss>=1200*1024*1024)return reject("rss_guard_reached");
  active=true;
  try{
    const source=await inspectSource(original),sourceSha=sha(original),isolatedSha=sha(isolated);
    const input=sharp(isolated,{limitInputPixels:MAX_MASK_PIXELS,failOn:"error"});
    const m=await input.metadata();
    if(m.format!=="png"||!m.hasAlpha||m.depth!=="uchar"||m.space!=="srgb"||!m.width||!m.height||
      m.width>MAX_SIDE||m.height>MAX_SIDE||m.width*m.height>MAX_MASK_PIXELS||(m.pages??1)!==1||
      (m.orientation??1)!==1||m.hasProfile)return reject("invalid_isolated_png");
    const identity={source_sha256:sourceSha,isolated_sha256:isolatedSha,source,width:m.width,height:m.height};
    const unchanged=(reason,extra={})=>({buffer:null,metadata:meta({...identity,processed:false,reason,candidate_pixels:0,
      alpha_adjusted:false,rgb_adjusted:false,...extra})});
    if(source.low_resolution)return unchanged("low_resolution_source");
    if(!source.white_background_candidate)return unchanged("source_background_not_uniform_white");
    const {data,info}=await input.raw().toBuffer({resolveWithObject:true});
    if(info.channels!==4)return reject("invalid_rgba");
    const report=collectEdits(data,info.width,info.height);
    const details={candidate_pixels:report.edits.length,candidate_bounds:report.bounds??null,
      detection_diagnostics:report.diagnostics,maximum_channel_delta:report.maxDelta??0,
      limits:{max_channel_delta:MAX_RGB_DELTA,max_adjusted_ratio_of_opaque:0.02,max_adjusted_pixels:12000},
      coordinate_space:"full_resolution_isolated_png_pixels",heuristic_only:true};
    if(!report.valid)return unchanged(report.budget_exceeded?"adjustment_budget_exceeded":"mask_not_suitable",details);
    if(!report.edits.length)return unchanged("no_safe_candidates",details);
    if(mode==="analyze")return unchanged("edge_candidates_require_manual_review",details);
    if(options.confirmOpaqueProduct!==true||options.confirmEdgeColorPreview!==true||
       options.expectedSourceSha256!==sourceSha||options.expectedIsolatedSha256!==isolatedSha)
      return reject("review_confirmation_required");
    for(const {i,rgb} of report.edits){const p=i*4;data[p]=rgb[0];data[p+1]=rgb[1];data[p+2]=rgb[2];}
    const output=await sharp(data,{raw:{width:info.width,height:info.height,channels:4}}).png().toBuffer();
    if(output.length>MAX_BYTES)return reject("output_too_large");
    return {buffer:output,metadata:meta({...identity,...details,processed:true,
      reason:"manual_white_matte_color_preview",alpha_adjusted:false,rgb_adjusted:true,
      adjusted_pixels:report.edits.length,output_sha256:sha(output),output_format:"png"})};
  }catch{return reject("edge_decontamination_failed");}
  finally{active=false;}
}
