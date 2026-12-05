import "server-only";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";

// Experimental lab helper. Automatic removal is opt-in, preview-only.
// Never approve, store or publish. Auto options must be derived on the server.
// The caller must supply trusted server-derived original and isolated buffers
// from the same authorized product. Hashes bind the review, not provenance.
export const MICRO_ARTIFACT_VERSION = "1.2.0";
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
const MAX_COMPONENT_PIXELS = 128;
const MAX_COMPONENT_SIDE = 24;
const MIN_BOX_SEPARATION = 6;
// Deliberately stricter than manual review. These are experimental thresholds,
// not proof of semantic correctness or suitability for commercial use.
const AUTO_LIMITS = Object.freeze({
  max_component_pixels:64, max_component_side:12,
  min_box_separation:12, min_frame_margin:6,
  max_alpha:128, min_rgb:220, max_rgb_spread:18,
  max_selected:2, max_removed_pixels:128,
  max_foreground_fraction:0.0005,
});
const SAFETY = Object.freeze({ experimental:true, commercial_approved:false,
  requires_visual_review:true, original_preserved:true, automatic_removal:false,
  automatic_approval:false, approved:false, storage_written:false, final_ad_created:false,
  openai_used:false, runway_used:false, ai_provider_cost_usd:0, points_charged:0 });
let active = false;
const sha = b => createHash("sha256").update(b).digest("hex");
const validBuffer = b => Buffer.isBuffer(b) && b.length > 0 && b.length <= MAX_BYTES;
function authorized(access) {
  return access?.authorized === true && access?.profile?.is_super_admin === true &&
    access?.version?.status === "draft" && DRAFT_IDS.has(access.version.id);
}
async function inspectSource(buffer) {
  const input = sharp(buffer,{limitInputPixels:MAX_SOURCE_PIXELS,failOn:"error"});
  const m = await input.metadata();
  if (!m.width || !m.height || m.width*m.height > MAX_SOURCE_PIXELS ||
      !["jpeg","png","webp"].includes(m.format) || (m.pages??1)!==1) throw new Error("INVALID_SOURCE");
  const {data,info} = await input.rotate().resize({width:128,height:128,fit:"inside",withoutEnlargement:true})
    .toColourspace("srgb").ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const w=info.width,h=info.height;
  let count=0,white=0;
  const isWhite=i=>{const p=i*4,lo=Math.min(data[p],data[p+1],data[p+2]),hi=Math.max(data[p],data[p+1],data[p+2]);return data[p+3]>=250&&lo>=244&&hi-lo<=10;};
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(x===0||y===0||x===w-1||y===h-1){count++;if(isWhite(y*w+x))white++;}
  const ratio=white/count;
  return {width:m.width,height:m.height,low_resolution:Math.min(m.width,m.height)<512,
    white_border_ratio:ratio,white_background_candidate:ratio>=0.98&&[0,w-1,(h-1)*w,w*h-1].every(isWhite)};
}
// Use eight-connected alpha>0, including faint edge pixels, so attached parts
// cannot be classified as separate just because a threshold broke their link.
function findCandidates(data,w,h){
  const n=w*h,visited=new Uint8Array(n),q=new Int32Array(n);
  let foreground=0,largest=null,componentCount=0,smallCount=0;
  const small=[];
  for(let seed=0;seed<n;seed++){
    if(visited[seed]||data[seed*4+3]===0)continue;
    let head=0,tail=1,l=w,t=h,r=-1,b=-1;
    q[0]=seed;visited[seed]=1;
    while(head<tail){
      const i=q[head++],x=i%w,y=Math.floor(i/w);
      l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        if((!dx&&!dy)||x+dx<0||x+dx>=w||y+dy<0||y+dy>=h)continue;
        const j=(y+dy)*w+x+dx;
        if(!visited[j]&&data[j*4+3]>0){visited[j]=1;q[tail++]=j;}
      }
    }
    componentCount++;foreground+=tail;
    const c={id:`speck-${seed}`,pixels:tail,bounds:{left:l,top:t,width:r-l+1,height:b-t+1}};
    if(!largest||tail>largest.pixels)largest=c;
    if(tail<=MAX_COMPONENT_PIXELS&&c.bounds.width<=MAX_COMPONENT_SIDE&&c.bounds.height<=MAX_COMPONENT_SIDE){
      smallCount++;
      // Fail closed on highly fragmented masks instead of retaining unbounded lists.
      if(smallCount<=256)small.push({...c,indices:Int32Array.from(q.subarray(0,tail))});
    }
  }
  const diagnostics={components_examined:componentCount,small_components:smallCount,excluded_near_or_inside_main:0};
  const valid=!!largest&&foreground/n>=0.05&&foreground/n<=0.99&&largest.pixels/foreground>=0.98&&smallCount<=256;
  if(!valid)return {valid:false,candidates:[],foreground,main:largest,diagnostics};
  const m=largest.bounds;
  const candidates=[];
  for(const c of small){
    if(c.id===largest.id)continue;
    const a=c.bounds;
    // First version only considers specks clearly outside the main product box.
    // Interior islands, shadows, and near-edge components remain untouched.
    const dx=Math.max(0,m.left-(a.left+a.width-1),a.left-(m.left+m.width-1));
    const dy=Math.max(0,m.top-(a.top+a.height-1),a.top-(m.top+m.height-1));
    const separation=Math.hypot(dx,dy);
    if(separation<MIN_BOX_SEPARATION){diagnostics.excluded_near_or_inside_main++;continue;}
    candidates.push({...c,separation_from_main_box_px:Number(separation.toFixed(2)),detection_method:"detached_micro_component"});
  }
  candidates.sort((a,b)=>b.pixels-a.pixels||a.id.localeCompare(b.id));
  diagnostics.eligible_component_count=candidates.length;
  return {valid:true,candidates:candidates.slice(0,MAX_CANDIDATES),foreground,main:largest,diagnostics};
}

// Only remove faint neutral remnants of a white background. Real detached
// product parts, opaque marks and ambiguous components must remain untouched.
function classifyAutomaticCandidate(c,data,w,h){
  const b=c.bounds,L=AUTO_LIMITS;
  if(c.pixels>L.max_component_pixels||b.width>L.max_component_side||b.height>L.max_component_side)
    return "component_too_large";
  if(c.separation_from_main_box_px<L.min_box_separation)return "too_close_to_product";
  if(Math.min(b.left,b.top,w-b.left-b.width,h-b.top-b.height)<L.min_frame_margin)
    return "too_close_to_frame";
  for(const i of c.indices){
    const p=i*4,lo=Math.min(data[p],data[p+1],data[p+2]),hi=Math.max(data[p],data[p+1],data[p+2]);
    if(data[p+3]>L.max_alpha||lo<L.min_rgb||hi-lo>L.max_rgb_spread)
      return "not_faint_neutral_background";
  }
  return null;
}

// A separate, narrow preview rule for clipped marks from the original photo's
// top edge. Never relax the faint-remnant rule globally. Reconstruct the Sharp
// crop mapping using independent opaque interior pixels and require uniqueness.
// Exact RGB correspondence is evidence of origin, not semantic proof of noise.
const FRAME_LIMITS = Object.freeze({max_source_top:2,max_source_bottom:8,
  min_box_separation:32,min_main_fraction:0.999,min_main_source_top:32,
  max_alignment_positions:250000,min_anchor_count:12,min_anchor_colors:6,
  max_rgb_spread:18,dark_rgb_threshold:80});
async function findSourceFrameAlignment(original,data,w,h,report){
  const {data:src,info}=await sharp(original,{limitInputPixels:MAX_SOURCE_PIXELS,failOn:"error"})
    .rotate().resize({width:1200,height:1200,fit:"inside",withoutEnlargement:true})
    .toColourspace("srgb").ensureAlpha().raw().toBuffer({resolveWithObject:true});
  if(info.channels!==4)return null;
  let l=w,t=h,r=-1,b=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]>0){
    l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);
  }
  const cw=r-l+1,ch=b-t+1,pad=Math.max(2,Math.round(Math.max(cw,ch)*0.035));
  if(l!==pad||t!==pad||w-r-1!==pad||h-b-1!==pad||cw>info.width||ch>info.height||
      cw<info.width/2||ch<info.height/2)return null;
  const nx=info.width-cw+1,ny=info.height-ch+1;
  if(nx*ny>FRAME_LIMITS.max_alignment_positions)return null;
  const main=report.main.bounds,anchors=[],colors=new Set();
  for(let gy=1;gy<=7;gy++)for(let gx=1;gx<=7;gx++){
    const x=main.left+Math.floor(main.width*gx/8),y=main.top+Math.floor(main.height*gy/8),p=(y*w+x)*4;
    if(data[p+3]!==255)continue;
    anchors.push({x:x-l,y:y-t,r:data[p],g:data[p+1],b:data[p+2]});
    colors.add(`${data[p]},${data[p+1]},${data[p+2]}`);
  }
  if(anchors.length<FRAME_LIMITS.min_anchor_count||colors.size<FRAME_LIMITS.min_anchor_colors)return null;
  let match=null;
  for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
    if(!anchors.every(a=>{const p=((y+a.y)*info.width+x+a.x)*4;
      return src[p+3]===255&&src[p]===a.r&&src[p+1]===a.g&&src[p+2]===a.b;}))continue;
    if(match)return null;
    match={x,y};
  }
  return match?{...match,l,t,src,sw:info.width,sh:info.height,anchor_count:anchors.length}:null;
}
function classifySourceFrameMark(c,data,w,report,alignment){
  const F=FRAME_LIMITS,b=c.bounds,a=alignment;
  if(!a)return {eligible:false,reason:"source_alignment_unverified"};
  const sx=a.x+b.left-a.l,sy=a.y+b.top-a.t;
  const evidence={source_bounds:{left:sx,top:sy,width:b.width,height:b.height},alignment_anchor_count:a.anchor_count};
  const no=reason=>({eligible:false,reason,...evidence});
  if(sy<0||sy>F.max_source_top||sy+b.height-1>F.max_source_bottom||sx<8||sx+b.width>a.sw-8||
      c.separation_from_main_box_px<F.min_box_separation||report.main.pixels/report.foreground<F.min_main_fraction||
      a.y+report.main.bounds.top-a.t<F.min_main_source_top)return no("not_clipped_top_frame_mark");
  let dark=false;
  for(const i of c.indices){
    const x=i%w,y=Math.floor(i/w),p=i*4,q=((a.y+y-a.t)*a.sw+a.x+x-a.l)*4;
    const lo=Math.min(data[p],data[p+1],data[p+2]),hi=Math.max(data[p],data[p+1],data[p+2]);
    if(data[p+3]!==255||a.src[q+3]!==255||data[p]!==a.src[q]||data[p+1]!==a.src[q+1]||
        data[p+2]!==a.src[q+2]||hi-lo>F.max_rgb_spread)return no("source_mark_pixels_not_verified");
    if(hi<=F.dark_rgb_threshold)dark=true;
  }
  return dark?{eligible:true,reason:null,method:"source_top_frame_mark",...evidence}:no("no_dark_source_mark");
}

export async function inspectMicroArtifacts(original,isolated,options={}){
  const start=performance.now();
  // Preserve the v1.1 report contract until the unified engine explicitly opts in.
  const frameExperiment=options.mode==="auto_preview"&&options.enableSourceFrameMarks===true;
  const meta=extra=>({...SAFETY,engine_version:frameExperiment?MICRO_ARTIFACT_VERSION:"1.1.0",
    processing_ms:Math.round(performance.now()-start),...extra});
  const reject=reason=>({buffer:null,metadata:meta({processed:false,reason,candidates:[]})});
  if(!authorized(options.access))return reject("forbidden");
  if(!validBuffer(original)||!validBuffer(isolated))return reject("invalid_image");
  const mode=options.mode??"analyze";
  if(!["analyze","preview","auto_preview"].includes(mode))return reject("invalid_mode");
  if(mode==="auto_preview"&&(options.enableAutomaticPreview!==true||
      options.materialHint!=="opaque"||options.sourceEngine!=="sharp"))
    return reject("automatic_preview_not_authorized");
  if(active)return reject("lab_busy");
  if(process.memoryUsage().rss>=1200*1024*1024)return reject("rss_guard_reached");
  active=true;
  try{
    const source=await inspectSource(original);
    const sourceSha=sha(original),isolatedSha=sha(isolated);
    if(mode==="auto_preview"&&(options.expectedSourceSha256!==sourceSha||
        options.expectedIsolatedSha256!==isolatedSha))return reject("automatic_identity_mismatch");
    const input=sharp(isolated,{limitInputPixels:MAX_MASK_PIXELS,failOn:"error"});
    const m=await input.metadata();
    if(mode==="auto_preview"&&m.depth!=="uchar")return reject("automatic_requires_8bit_png");
    if(m.format!=="png"||!m.hasAlpha||!m.width||!m.height||m.width>MAX_SIDE||m.height>MAX_SIDE||
       m.width*m.height>MAX_MASK_PIXELS||(m.pages??1)!==1||(m.orientation??1)!==1)return reject("invalid_isolated_png");
    const identity={source_sha256:sourceSha,isolated_sha256:isolatedSha,source,width:m.width,height:m.height};
    const unchanged=reason=>({buffer:null,metadata:meta({...identity,processed:false,reason,candidates:[]})});
    if(source.low_resolution)return unchanged("low_resolution_source");
    if(!source.white_background_candidate)return unchanged("source_background_not_uniform_white");
    const {data,info}=await input.toColourspace("srgb").ensureAlpha().raw().toBuffer({resolveWithObject:true});
    if(info.channels!==4)return reject("invalid_rgba");
    const report=findCandidates(data,info.width,info.height);
    const candidates=report.candidates.map(({indices,...c})=>c);
    const details={...identity,candidates,foreground_pixels:report.foreground,main_component:report.main,
      detection_diagnostics:report.diagnostics,candidate_coordinates:"full_resolution_isolated_png_pixels",
      rgb_adjusted:false,limits:{max_component_pixels:MAX_COMPONENT_PIXELS,max_component_side:MAX_COMPONENT_SIDE,
        min_box_separation:MIN_BOX_SEPARATION,max_selected:MAX_SELECTED}};
    if(!report.valid)return {buffer:null,metadata:meta({...details,processed:false,reason:"mask_not_suitable"})};
    if(mode==="analyze")return {buffer:null,metadata:meta({...details,processed:false,
      reason:candidates.length?"micro_artifacts_require_manual_review":"no_safe_candidates"})};
    if(mode==="auto_preview"){
      const classified=report.candidates.map(c=>({c,reason:classifyAutomaticCandidate(c,data,info.width,info.height)}));
      // Only the photometric rejection can be reconsidered. All existing geometry,
      // authorization, identity, output verification and removal budgets still apply.
      const uncertain=classified.filter(x=>x.reason==="not_faint_neutral_background");
      if(frameExperiment&&uncertain.length){
        const alignment=await findSourceFrameAlignment(original,data,info.width,info.height,report);
        for(const x of uncertain){
          x.frame=classifySourceFrameMark(x.c,data,info.width,report,alignment);
          if(x.frame.eligible)x.reason=null;
        }
      }
      const selected=classified.filter(x=>x.reason===null).map(x=>x.c);
      const automaticDetails={...details,automatic_preview:true,automatic_limits:AUTO_LIMITS,
        ...(frameExperiment?{automatic_frame_limits:FRAME_LIMITS,source_frame_mark_experiment:true}:{}),
        automatic_candidates:classified.map(({c,reason,frame})=>({id:c.id,eligible:reason===null,reason,
          ...(frame?{source_frame_review:frame}:{})})),
        remaining_candidate_count:report.diagnostics.eligible_component_count-selected.length,
        unresolved_components:report.diagnostics.components_examined-1-selected.length};
      const skip=reason=>({buffer:null,metadata:meta({...automaticDetails,processed:false,
        remaining_candidate_count:report.diagnostics.eligible_component_count,
        unresolved_components:report.diagnostics.components_examined-1,reason})});
      // Fail closed if candidate reporting was truncated or removal budget exceeded.
      if(report.diagnostics.eligible_component_count>MAX_CANDIDATES)return skip("automatic_candidate_limit");
      if(!selected.length)return skip("no_high_confidence_automatic_candidates");
      const removed=selected.reduce((sum,c)=>sum+c.pixels,0);
      if(selected.length>AUTO_LIMITS.max_selected||removed>Math.min(AUTO_LIMITS.max_removed_pixels,
          Math.floor(report.foreground*AUTO_LIMITS.max_foreground_fraction)))return skip("automatic_removal_budget_exceeded");
      // No RGB adjustment, no crop, no modification to caller's input buffer.
      for(const c of selected)for(const i of c.indices)data[i*4+3]=0;
      const output=await sharp(data,{raw:{width:info.width,height:info.height,channels:4}}).png().toBuffer();
      if(output.length>MAX_BYTES)return skip("output_too_large");
      // Verify the encoded output has exactly the expected pixels (including alpha).
      const verified=await sharp(output,{limitInputPixels:MAX_MASK_PIXELS,failOn:"error"})
        .ensureAlpha().raw().toBuffer({resolveWithObject:true});
      if(verified.info.width!==info.width||verified.info.height!==info.height||
          verified.info.channels!==4||!verified.data.equals(data))return skip("automatic_output_verification_failed");
      return {buffer:output,metadata:meta({...automaticDetails,processed:true,
        automatic_removal:true,reason:"automatic_micro_artifact_cleanup_preview",
        selected_ids:selected.map(c=>c.id),removed_pixels:removed,output_sha256:sha(output),output_format:"png"})};
    }
    if(options.confirmOpaqueProduct!==true||options.confirmSelectedArtifacts!==true||
       options.expectedSourceSha256!==sourceSha||options.expectedIsolatedSha256!==isolatedSha)return reject("review_confirmation_required");
    const ids=options.selectedIds;
    if(!Array.isArray(ids)||ids.length<1||ids.length>MAX_SELECTED||new Set(ids).size!==ids.length||
       ids.some(id=>typeof id!=="string"||!candidates.some(c=>c.id===id)))return reject("invalid_selection");
    const selected=report.candidates.filter(c=>ids.includes(c.id));
    const removed=selected.reduce((sum,c)=>sum+c.pixels,0);
    if(removed>Math.min(512,Math.floor(report.foreground*0.001)))return reject("removal_budget_exceeded");
    for(const c of selected)for(const i of c.indices)data[i*4+3]=0;
    const output=await sharp(data,{raw:{width:info.width,height:info.height,channels:4}}).png().toBuffer();
    if(output.length>MAX_BYTES)return reject("output_too_large");
    return {buffer:output,metadata:meta({...details,processed:true,reason:"manual_micro_artifact_cleanup_preview",
      selected_ids:ids,removed_pixels:removed,output_sha256:sha(output),output_format:"png"})};
  }catch{return reject("micro_artifact_processing_failed");}
  finally{active=false;}
}
