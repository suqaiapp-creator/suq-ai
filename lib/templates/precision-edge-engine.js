import "server-only";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";

// Experimental, manually reviewed internal-gap cleanup. Never used by production.
export const PRECISION_EDGE_VERSION = "1.1.0";
const DRAFT_IDS = new Set([
  "2fbff819-7ae3-470f-bdd7-a56e7f12ab90",
  "b11a263b-3b68-42ab-96ab-fdb865df5def",
]);
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_SOURCE_PIXELS = 25000000;
const MAX_MASK_PIXELS = 2000000;
const MAX_SIDE = 2048;
const MAX_CANDIDATES = 12;
const MAX_SELECTED = 4;
const SAFETY = Object.freeze({ experimental: true, commercial_approved: false,
  requires_visual_review: true, original_preserved: true, automatic_approval: false,
  storage_written: false, final_ad_created: false, openai_used: false,
  runway_used: false, ai_provider_cost_usd: 0, points_charged: 0 });
let active = false;
const sha = (b) => createHash("sha256").update(b).digest("hex");
const validBuffer = (b) => Buffer.isBuffer(b) && b.length > 0 && b.length <= MAX_BYTES;
function authorized(access) {
  return access?.authorized === true && access?.profile?.is_super_admin === true &&
    access?.version?.status === "draft" && DRAFT_IDS.has(access.version.id);
}
function white(data, i) {
  const p = i * 4;
  const lo = Math.min(data[p], data[p+1], data[p+2]);
  const hi = Math.max(data[p], data[p+1], data[p+2]);
  return lo >= 244 && hi - lo <= 10;
}
function dark(data, i) {
  const p=i*4;
  return data[p+3] >= 230 && Math.max(data[p],data[p+1],data[p+2]) <= 175;
}
async function inspectSource(original) {
  const im=sharp(original,{limitInputPixels:MAX_SOURCE_PIXELS,failOn:"error"});
  const m=await im.metadata();
  if(!["jpeg","png","webp"].includes(m.format)||!m.width||!m.height||
     m.width*m.height>MAX_SOURCE_PIXELS||(m.pages??1)!==1) throw new Error("INVALID_SOURCE");
  const {data,info}=await im.rotate().resize({width:128,height:128,fit:"inside",withoutEnlargement:true})
    .toColourspace("srgb").ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const w=info.width,h=info.height;
  let count=0,good=0;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) if(x===0||y===0||x===w-1||y===h-1) {
    const i=y*w+x;count++;if(data[i*4+3]>=250&&white(data,i))good++;
  }
  const corners=[0,w-1,(h-1)*w,w*h-1];
  const ratio=good/count;
  return {width:m.width,height:m.height,low_resolution:Math.min(m.width,m.height)<512,
    white_border_ratio:ratio,white_background_candidate:ratio>=0.98&&corners.every(i=>data[i*4+3]>=250&&white(data,i))};
}
// A slightly wider neutral-white core accommodates JPEG antialiasing. This
// predicate is only for candidate pixels, never the source-border test.
function gapWhite(data,i) {
  const p=i*4,lo=Math.min(data[p],data[p+1],data[p+2]),hi=Math.max(data[p],data[p+1],data[p+2]);
  return data[p+3]>8 && lo>=235 && hi-lo<=12;
}
// Inspect an eight-pixel Manhattan neighborhood around the component. The
// neighborhood is evidence only: none of its pixels are added to the removal.
// This bounded local flood avoids allocating a full-image buffer per candidate.
function surroundingEvidence(data,w,h,indices,x0,y0,x1,y1) {
  const r=8,l=Math.max(0,x0-r),t=Math.max(0,y0-r),rr=Math.min(w-1,x1+r),bb=Math.min(h-1,y1+r);
  const rw=rr-l+1,rh=bb-t+1,n=rw*rh;
  const dist=new Uint8Array(n),q=new Int32Array(n);let head=0,tail=0;
  for(const i of indices){const j=(Math.floor(i/w)-t)*rw+i%w-l;dist[j]=1;q[tail++]=j;}
  let samples=0,darkCount=0,clearCount=0;
  const add=(j,d)=>{if(dist[j]===0){dist[j]=d;q[tail++]=j;}};
  while(head<tail){const j=q[head++],x=j%rw,y=Math.floor(j/rw),d=dist[j];
    if(d>1){const i=(y+t)*w+x+l;samples++;if(dark(data,i))darkCount++;if(data[i*4+3]<=8)clearCount++;}
    if(d>r)continue;
    if(x>0)add(j-1,d+1);if(x<rw-1)add(j+1,d+1);if(y>0)add(j-rw,d+1);if(y<rh-1)add(j+rw,d+1);
  }
  return {radius:r,samples,dark_ratio:samples?darkCount/samples:0,transparent_ratio:samples?clearCount/samples:1};
}
// Detect *possible* internal background remnants, not semantic product parts.
// Require small, dark-surrounded near-white components. Never auto-remove.
function findCandidates(data,w,h) {
  const n=w*h,visited=new Uint8Array(n),queue=new Int32Array(n);
  let opaque=0,clear=0,left=w,top=h,right=-1,bottom=-1;
  for(let i=0;i<n;i++) {
    const a=data[i*4+3]; if(a<=8)clear++;
    if(a>=230) {opaque++;const x=i%w,y=Math.floor(i/w);
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
  }
  if(opaque/n<0.05||clear/n<0.01||right<=left||bottom<=top) return {candidates:[],opaque,clear,valid:false};
  const maxArea=Math.min(10000,Math.floor(opaque*0.02));
  const maxSpan=Math.max(12,Math.floor(Math.max(right-left+1,bottom-top+1)*0.30));
  const eligible=i=>gapWhite(data,i);
  let found=[];
  const diagnostics={components_examined:0,rejected_geometry:0,rejected_outside_interior:0,
    rejected_context:0,accepted_direct_boundary:0,accepted_extended_context:0};
  for(let seed=0;seed<n;seed++) {
    if(visited[seed]||!eligible(seed))continue;
    let head=0,tail=1,x0=w,y0=h,x1=-1,y1=-1,boundary=0,darkEdges=0,transparentEdges=0;
    queue[0]=seed;visited[seed]=1;
    function neighbor(j) {
      if(eligible(j)){if(!visited[j]){visited[j]=1;queue[tail++]=j;}}
      else {boundary++;if(dark(data,j))darkEdges++;if(data[j*4+3]<=8)transparentEdges++;}
    }
    while(head<tail){
      const i=queue[head++],x=i%w,y=Math.floor(i/w);
      x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
      if(x>0)neighbor(i-1);if(x<w-1)neighbor(i+1);if(y>0)neighbor(i-w);if(y<h-1)neighbor(i+w);
    }
    const bw=x1-x0+1,bh=y1-y0+1;
    diagnostics.components_examined++;
    if(tail<8||tail>maxArea||bw<2||bh<2||bw>maxSpan||bh>maxSpan||!boundary){diagnostics.rejected_geometry++;continue;}
    if(x0<=left+2||x1>=right-2||y0<=top+2||y1>=bottom-2){diagnostics.rejected_outside_interior++;continue;}
    const direct=darkEdges/boundary>=0.75&&transparentEdges/boundary<=0.20;
    // Even extended candidates must be fully internal: no transparency in the
    // surrounding ring beyond a tiny tolerance, and at least 80% dark context.
    const context=surroundingEvidence(data,w,h,queue.subarray(0,tail),x0,y0,x1,y1);
    const extended=context.samples>=32&&context.dark_ratio>=0.80&&context.transparent_ratio<=0.01;
    if(!direct&&!extended){diagnostics.rejected_context++;continue;}
    if(direct)diagnostics.accepted_direct_boundary++;else diagnostics.accepted_extended_context++;
    const id=`gap-${seed}`;
    found.push({id,pixels:tail,bounds:{left:x0,top:y0,width:bw,height:bh},
      dark_boundary_ratio:darkEdges/boundary,transparent_boundary_ratio:transparentEdges/boundary,
      detection_method:direct?"direct_boundary":"extended_dark_context",
      context_radius:context.radius,context_dark_ratio:context.dark_ratio,
      context_transparent_ratio:context.transparent_ratio,
      indices:Int32Array.from(queue.subarray(0,tail))});
    // Bounded candidate storage; keep the largest plausible gaps for manual review.
    found.sort((a,b)=>b.pixels-a.pixels||a.id.localeCompare(b.id));
    if(found.length>MAX_CANDIDATES)found.pop();
  }
  return {candidates:found,opaque,clear,valid:true,diagnostics};
}
// Access and the two image buffers must come from trusted server-side lab code,
// derived from the SAME source; hashes bind review selections, not provenance.
// analyze is read-only. preview requires explicit selection and opaque-product confirmation.
export async function inspectPrecisionEdges(original, isolated, options={}) {
  const start=performance.now();
  const meta=(extra={})=>({...SAFETY,engine_version:PRECISION_EDGE_VERSION,
    processing_ms:Math.round(performance.now()-start),...extra});
  const reject=reason=>({buffer:null,metadata:meta({processed:false,reason,candidates:[]})});
  if(!authorized(options.access))return reject("forbidden");
  if(!validBuffer(original)||!validBuffer(isolated))return reject("invalid_image");
  const mode=options.mode??"analyze";
  if(!["analyze","preview"].includes(mode))return reject("invalid_mode");
  if(active)return reject("lab_busy");
  if(process.memoryUsage().rss>=1200*1024*1024)return reject("rss_guard_reached");
  active=true;
  try {
    const source=await inspectSource(original);
    const sourceSha=sha(original),isolatedSha=sha(isolated);
    const input=sharp(isolated,{limitInputPixels:MAX_MASK_PIXELS,failOn:"error"});
    const m=await input.metadata();
    if(m.format!=="png"||!m.hasAlpha||!m.width||!m.height||m.width>MAX_SIDE||m.height>MAX_SIDE||
       m.width*m.height>MAX_MASK_PIXELS||(m.pages??1)!==1||(m.orientation??1)!==1)return reject("invalid_isolated_png");
    const identity={source_sha256:sourceSha,isolated_sha256:isolatedSha,source,width:m.width,height:m.height};
    const unchanged=(reason)=>({buffer:null,metadata:meta({...identity,processed:false,reason,candidates:[]})});
    if(source.low_resolution)return unchanged("low_resolution_source");
    if(!source.white_background_candidate)return unchanged("source_background_not_uniform_white");
    const {data,info}=await input.toColourspace("srgb").ensureAlpha().raw().toBuffer({resolveWithObject:true});
    if(info.channels!==4)return reject("invalid_rgba");
    const report=findCandidates(data,info.width,info.height);
    const candidates=report.candidates.map(({indices,...item})=>item);
    const details={...identity,candidates,foreground_pixels:report.opaque,
      transparent_pixels:report.clear, detection_diagnostics:report.diagnostics,automatic_removal:false,rgb_adjusted:false};
    if(!report.valid)return unchanged("mask_not_suitable");
    if(mode==="analyze")return {buffer:null,metadata:meta({...details,processed:false,
      reason:candidates.length?"candidate_gaps_require_manual_review":"no_safe_candidates"})};
    if(options.confirmOpaqueProduct!==true||options.expectedSourceSha256!==sourceSha||
       options.expectedIsolatedSha256!==isolatedSha)return reject("review_confirmation_required");
    const ids=options.selectedIds;
    if(!Array.isArray(ids)||ids.length<1||ids.length>MAX_SELECTED||new Set(ids).size!==ids.length||
       ids.some(id=>typeof id!=="string"||!candidates.some(c=>c.id===id)))return reject("invalid_selection");
    const selected=report.candidates.filter(c=>ids.includes(c.id));
    const removed=selected.reduce((sum,c)=>sum+c.pixels,0);
    if(removed>Math.floor(report.opaque*0.02))return reject("removal_budget_exceeded");
    // Change alpha ONLY within selected components; no expansion, no RGB changes.
    for(const c of selected)for(const i of c.indices)data[i*4+3]=0;
    const output=await sharp(data,{raw:{width:info.width,height:info.height,channels:4}}).png().toBuffer();
    if(output.length>MAX_BYTES)return reject("output_too_large");
    return {buffer:output,metadata:meta({...details,processed:true,reason:"manual_gap_cleanup_preview",
      selected_ids:ids,removed_pixels:removed,output_sha256:sha(output),output_format:"png"})};
  } catch {return reject("precision_edge_processing_failed");}
  finally {active=false;}
}
