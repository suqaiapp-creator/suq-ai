import "server-only";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";

// Standalone experimental lab helper. Never auto-remove or publish.
// The caller must supply trusted server-derived original and isolated buffers
// from the same authorized product. Hashes bind the review, not provenance.
export const MICRO_ARTIFACT_VERSION = "1.0.0";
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
  return {valid:true,candidates:candidates.slice(0,MAX_CANDIDATES),foreground,main:largest,diagnostics};
}

export async function inspectMicroArtifacts(original,isolated,options={}){
  const start=performance.now();
  const meta=extra=>({...SAFETY,engine_version:MICRO_ARTIFACT_VERSION,
    processing_ms:Math.round(performance.now()-start),...extra});
  const reject=reason=>({buffer:null,metadata:meta({processed:false,reason,candidates:[]})});
  if(!authorized(options.access))return reject("forbidden");
  if(!validBuffer(original)||!validBuffer(isolated))return reject("invalid_image");
  const mode=options.mode??"analyze";
  if(!["analyze","preview"].includes(mode))return reject("invalid_mode");
  if(active)return reject("lab_busy");
  if(process.memoryUsage().rss>=1200*1024*1024)return reject("rss_guard_reached");
  active=true;
  try{
    const source=await inspectSource(original);
    const sourceSha=sha(original),isolatedSha=sha(isolated);
    const input=sharp(isolated,{limitInputPixels:MAX_MASK_PIXELS,failOn:"error"});
    const m=await input.metadata();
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
