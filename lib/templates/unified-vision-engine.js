import "server-only";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { processProductImage } from "./product-image-processor";
import { BACKGROUND_REMOVAL_CONFIG } from "./background-removal-config";
import { removeProductBackground } from "./background-removal-engine";
import { removeProductBackgroundBiRefNet } from "./birefnet-engine";
import { selectValidatedProductImage } from "./image-quality-validator";
import { enhanceSourceImage } from "./image-enhancement-engine";
import { inspectPrecisionEdges } from "./precision-edge-engine";
import { inspectMicroArtifacts } from "./micro-artifact-cleaner";
import { inspectEdgeDecontamination } from "./edge-decontamination-engine";
import { inspectGlassCandidate } from "./glass-review-engine";

// Server-only orchestration. Access MUST be returned by authorizeImageTemplate;
// never pass a request body as access. No database, storage, billing or publishing.
export const UNIFIED_VISION_VERSION = "1.2.0";
// Preserve the exact existing storage/preview contract until the callers opt in.
const LEGACY_CONTRACT_VERSION = "1.1.0";
const DRAFT_IDS = new Set(["2fbff819-7ae3-470f-bdd7-a56e7f12ab90", "b11a263b-3b68-42ab-96ab-fdb865df5def"]);
const MATERIALS = new Set(["opaque", "glass", "translucent", "unknown"]);
const MODES = new Set(["automatic", "precision", "material_review"]);
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_PIXELS = 25000000;
const RSS_LIMIT = 1200 * 1024 * 1024;
const FORMATS = new Set(["jpeg", "png", "webp"]);
const HASH = /^[a-f0-9]{64}$/;
const sha = b => createHash("sha256").update(b).digest("hex");
const valid = b => Buffer.isBuffer(b) && b.length > 0 && b.length <= MAX_BYTES;
const authorized = a => a?.authorized === true && a?.profile?.is_super_admin === true &&
  a?.version?.status === "draft" && DRAFT_IDS.has(a.version.id);
const SAFETY = Object.freeze({experimental:true, commercial_approved:false,
  requires_visual_review:true, automatic_approval:false, approved:false,
  storage_written:false, final_ad_created:false, publish_allowed:false,
  original_preserved:true, openai_used:false, runway_used:false,
  ai_provider_cost_usd:0, points_charged:0, glass_reconstructed:false,
  source_details_recovered:false, automatic_cleanup_applied:false});
let active = false;
const underBudget = () => process.memoryUsage().rss < RSS_LIMIT;
function advancedAllowed() {
  const c = BACKGROUND_REMOVAL_CONFIG;
  return c?.enabled === true && c.experimental === true && c.adminOnly === true &&
    c.commercialApproved === false && ["allowPublishedTemplates", "allowExternalImageUpload",
      "allowOpenAI", "allowRunway", "allowPointsCharge", "allowFinalAdCreation"]
      .every(k => c.safety?.[k] === false);
}
async function inspect(buffer) {
  const m = await sharp(buffer,{limitInputPixels:MAX_PIXELS,failOn:"error"}).metadata();
  if(!FORMATS.has(m.format)||!Number.isSafeInteger(m.width)||!Number.isSafeInteger(m.height)||
    m.width<1||m.height<1||m.width*m.height>MAX_PIXELS||(m.pages??1)!==1||m.depth!=="uchar")
    throw new Error("unsupported_image");
  return m;
}
async function validateCutout(original, result) {
  if(result?.metadata?.processed!==true||!valid(result.buffer)) return null;
  const m=await inspect(result.buffer);
  if(m.format!=="png"||!m.hasAlpha)return null;
  const v=await selectValidatedProductImage({originalBuffer:Buffer.from(original),processedBuffer:result.buffer});
  if(v?.metadata?.processed!==true||v.metadata.quality?.passed!==true||
    !valid(v.buffer)||!v.buffer.equals(result.buffer))return null;
  return {buffer:result.buffer,quality:v.metadata.quality};
}
// Return a recommendation and a review candidate, never a commercially approved asset.
// Automatic mode runs at most Sharp plus U2NETP, and compares only flagged candidates.
// BiRefNet is an independent opt-in. Selection is for preview, never approval.
// Only the explicitly enabled internal micro-cleanup experiment may change pixels.
// Other cleanup engines remain analyze-only; no fabricated human consent.
export async function prepareUnifiedVision(original, options={}) {
  const start=performance.now(), steps=[], warnings=[];
  let sourceSha=null, source=null;
  const experiment=options.enableAutomaticMicroCleanupPreview===true;
  let cleanupApplied=false;
  const result=(reason, recommendation, buffer=null, extra={})=>({buffer,metadata:{
    ...extra,...SAFETY,
    engine_version:experiment?UNIFIED_VISION_VERSION:LEGACY_CONTRACT_VERSION,
    ...(experiment?{automatic_micro_cleanup_experiment:true,automatic_cleanup_applied:cleanupApplied&&buffer!==null}:{}),
    reason,recommendation,
    source_sha256:sourceSha,source,steps,warnings,output_sha256:buffer?sha(buffer):null,
    processing_ms:Math.round(performance.now()-start),preview_only:true,
    concurrency_scope:"one_unified_job_per_process_not_global"}});
  const {access,expectedSourceSha256,materialHint="unknown",mode="automatic"}=options;
  if(!authorized(access))return result("forbidden","reject");
  if(!valid(original)||typeof expectedSourceSha256!=="string"||!HASH.test(expectedSourceSha256)||!MATERIALS.has(materialHint)||!MODES.has(mode))
    return result("invalid_request","reject");
  if(active||!underBudget())return result("resource_guard","retry_later");
  active=true;
  try {
    sourceSha=sha(original);
    if(sourceSha!==expectedSourceSha256)return result("source_identity_mismatch","reject");
    const m=await inspect(original);
    const rotate=[5,6,7,8].includes(m.orientation);
    const w=rotate?m.height:m.width,h=rotate?m.width:m.height;
    source={width:w,height:h,format:m.format,has_alpha:m.hasAlpha===true,low_resolution:Math.min(w,h)<512};
    const fallback=(reason,extra={})=>result(reason,"original_photo_layout",Buffer.from(original),{output_kind:"original",processed:false,background_removed:false,...extra});
    if(source.low_resolution)warnings.push("LOW_RESOLUTION_SOURCE");
    if(mode==="material_review"&&materialHint==="opaque")return result("invalid_material_review","reject");
    if(mode==="precision"&&(materialHint!=="opaque"||source.low_resolution||m.hasAlpha))
      return fallback("precision_not_suitable");
    if(mode==="automatic"&&source.low_resolution){
      const e=await enhanceSourceImage(Buffer.from(original),{access,expectedSourceSha256:sourceSha,materialHint,refineDetail:false});
      steps.push({engine:"image_enhancement",report:e?.metadata??null});
      // Do not feed interpolated pixels to isolation or treat them as recovered detail.
      const candidate=e?.metadata?.processed===true&&valid(e.buffer)&&e.metadata.output_sha256===sha(e.buffer);
      if(candidate){await inspect(e.buffer);return result("low_resolution_enhancement_review","original_photo_layout",e.buffer,{output_kind:"enhanced_original",processed:true,background_removed:false});}
      return fallback("low_resolution_original_preserved");
    }
    if(m.hasAlpha)return fallback("existing_alpha_preserved",{output_kind:"original",background_removed:false});
    if(mode==="automatic"&&materialHint!=="opaque"){
      warnings.push("MATERIAL_REQUIRES_REVIEW");
      return fallback("material_not_safe_for_automatic_isolation");
    }
    let cut=null, engine=null;
    async function attempt(name,run){
      if(!underBudget()){steps.push({engine:name,reason:"rss_guard_reached"});return null;}
      try{const r=await run();const v=await validateCutout(original,r);
        steps.push({engine:name,reason:r?.metadata?.reason??"unknown",technical_passed:!!v,report:r?.metadata??null});
        return v;
      }catch{steps.push({engine:name,reason:"engine_failed",technical_passed:false});return null;}
    }
    if(mode==="precision"){
      if(process.env.ZAHLA_BIREFNET_LAB_ENABLED!=="1")return fallback("precision_disabled");
      engine="birefnet";
      cut=await attempt(engine,()=>removeProductBackgroundBiRefNet(Buffer.from(original),{access}));
    }else{
      engine="sharp";
      cut=await attempt(engine,()=>processProductImage(Buffer.from(original),{removeWhiteBackground:true}));
      if(!cut&&mode==="automatic"&&advancedAllowed()){
        engine="onnx_u2netp";
        cut=await attempt(engine,()=>removeProductBackground(Buffer.from(original),{
          experimental:true,isSuperAdmin:true,templateStatus:access.version.status}));
      }
    }
    if(!cut)return fallback("no_valid_cutout");
    let isolatedSha=sha(cut.buffer);
    if(mode==="material_review"){
      const review=await inspectGlassCandidate(Buffer.from(original),cut.buffer,{access,materialHint,
        expectedSourceSha256:sourceSha,expectedIsolatedSha256:isolatedSha});
      steps.push({engine:"glass_review",report:review?.metadata??null});
      // Existing glass lab remains responsible for returning its four display previews.
      return fallback("glass_review_required",{candidate_sha256:isolatedSha,technical_passed:true});
    }
    // Analyze both initial and experimental candidates before any selection.
    async function analyzeCandidate(candidate, name) {
      const hash=sha(candidate.buffer), flags=[], counts={};
      let complete=true;
      const checks=[
        ["precision_edge",inspectPrecisionEdges,["candidate_gaps_require_manual_review","no_safe_candidates"]],
        ["micro_artifact",inspectMicroArtifacts,["micro_artifacts_require_manual_review","no_safe_candidates"]],
        ["edge_decontamination",inspectEdgeDecontamination,["edge_candidates_require_manual_review","no_safe_candidates"]]
      ];
      for(const [key,fn,accepted] of checks){
        if(!underBudget()){complete=false;steps.push({engine:key,candidate_engine:name,reason:"rss_guard_reached"});break;}
        try{
          const r=await fn(Buffer.from(original),candidate.buffer,{access,mode:"analyze"});
          const report=r?.metadata??null;
          if(sha(candidate.buffer)!==hash||sha(original)!==sourceSha)throw new Error("candidate_integrity_failed");
          steps.push({engine:key,candidate_engine:name,report});
          if(report?.source_sha256!==sourceSha||report?.isolated_sha256!==hash||
             !accepted.includes(report?.reason)||report.processed!==false){complete=false;continue;}
          const n=key==="edge_decontamination"?report.candidate_pixels:report.candidates?.length;
          if(!Number.isSafeInteger(n)||n<0){complete=false;continue;}
          counts[key]=n;
          if(n>0)flags.push("MANUAL_"+key.toUpperCase()+"_REVIEW");
        }catch(error){
          if(error?.message==="candidate_integrity_failed")throw error;
          complete=false;steps.push({engine:key,candidate_engine:name,reason:"analysis_failed"});
        }
      }
      if(!complete)flags.push("CLEANUP_ANALYSIS_INCOMPLETE");
      return {hash,flags,counts,complete};
    }
    // Compare coarse alpha shapes without modifying either candidate. This is a
    // conservative heuristic, not a pixel-aligned proof of product fidelity.
    async function shapeMetrics(a,b){
      const [ma,mb]=await Promise.all([inspect(a),inspect(b)]);
      const aspectDelta=Math.abs(Math.log((ma.width/ma.height)/(mb.width/mb.height)));
      const resolutionRatio=Math.min(mb.width/ma.width,mb.height/ma.height);
      if(aspectDelta>0.15||resolutionRatio<0.80)return {comparable:false,aspect_delta:aspectDelta,resolution_ratio:resolutionRatio};
      const mask=buf=>sharp(buf,{limitInputPixels:MAX_PIXELS,failOn:"error"})
        .extractChannel("alpha").resize(64,64,{fit:"fill"}).raw().toBuffer();
      const [x,y]=await Promise.all([mask(a),mask(b)]);
      let intersection=0,union=0;
      for(let i=0;i<x.length;i++){intersection+=Math.min(x[i],y[i]);union+=Math.max(x[i],y[i]);}
      const overlap=union?intersection/union:0;
      return {comparable:overlap>=0.90,alpha_overlap:overlap,aspect_delta:aspectDelta,resolution_ratio:resolutionRatio};
    }
    if(engine==="sharp"&&materialHint==="opaque"){
      let selected=await analyzeCandidate(cut,"sharp");
      // A fast Sharp result is retained unless measured issues justify a second model.
      if(mode==="automatic"&&selected.complete&&selected.flags.length>0&&advancedAllowed()&&underBudget()){
        const alternative=await attempt("onnx_u2netp",()=>removeProductBackground(Buffer.from(original),{
          experimental:true,isSuperAdmin:true,templateStatus:access.version.status}));
        if(alternative&&underBudget()){
          let decision="keep_sharp_inconclusive",metrics=null;
          const other=await analyzeCandidate(alternative,"onnx_u2netp");
          if(other.complete&&underBudget()){
            metrics=await shapeMetrics(cut.buffer,alternative.buffer);
            const a=selected.counts,b=other.counts;
            const qa=cut.quality?.warnings,qb=alternative.quality?.warnings;
            // Only a strict improvement in discrete detected defects; edge counts
            // alone are not comparable across resampling. No new warning types.
            const notWorse=["precision_edge","micro_artifact","edge_decontamination"].every(k=>b[k]<=a[k]);
            const improved=b.precision_edge<a.precision_edge||b.micro_artifact<a.micro_artifact;
            const qualityComparable=Array.isArray(qa)&&Array.isArray(qb)&&qb.every(w=>qa.includes(w));
            if(metrics.comparable&&notWorse&&improved&&qualityComparable){
              cut=alternative;engine="onnx_u2netp";selected=other;isolatedSha=other.hash;
              decision="prefer_alternative_review_candidate";
            }
          }
          steps.push({engine:"candidate_selection",reason:decision,metrics,
            selected_engine:engine,visual_quality_proven:false,automatic_approval:false});
        }else steps.push({engine:"candidate_selection",reason:"alternative_unavailable",selected_engine:"sharp"});
      }
      warnings.push(...selected.flags);
    }
    // Run after engine selection, only for Sharp in the opaque automatic draft
    // workflow. Do not widen model permissions or alter the legacy path.
    if(experiment&&mode==="automatic"&&materialHint==="opaque"&&engine==="sharp"&&underBudget()){
      const before=sha(cut.buffer), beforeBuffer=Buffer.from(cut.buffer);
      try{
        const r=await inspectMicroArtifacts(Buffer.from(original),Buffer.from(beforeBuffer),{
          access,mode:"auto_preview",enableAutomaticPreview:true,
          materialHint:"opaque",sourceEngine:"sharp",expectedSourceSha256:sourceSha,
          expectedIsolatedSha256:before});
        const m=r?.metadata;
        steps.push({engine:"automatic_micro_cleanup",report:m??null});
        if(sha(original)!==sourceSha||sha(cut.buffer)!==before)throw new Error("candidate_integrity_failed");
        if(m?.source_sha256!==sourceSha||m?.isolated_sha256!==before||
          m?.engine_version!=="1.1.0"||m?.experimental!==true||m?.requires_visual_review!==true||
          m?.commercial_approved!==false||m?.automatic_approval!==false||m?.approved!==false||
          m?.storage_written!==false||m?.final_ad_created!==false||m?.original_preserved!==true||
          m?.openai_used!==false||m?.runway_used!==false||m?.points_charged!==0||m?.ai_provider_cost_usd!==0){
          warnings.push("AUTOMATIC_MICRO_CLEANUP_UNVERIFIED");
        }else if(m.processed===true&&m.automatic_removal===true&&
          m.reason==="automatic_micro_artifact_cleanup_preview"&&valid(r.buffer)&&
          m.output_sha256===sha(r.buffer)&&Number.isSafeInteger(m.removed_pixels)&&
          m.removed_pixels>0&&m.removed_pixels<=128&&Number.isSafeInteger(m.unresolved_components)&&
          m.unresolved_components>=0&&underBudget()){
          // Verify the reported mutation independently: identical dimensions and
          // RGB, only faint neutral alpha may become zero, exact removal count.
          const [a,b]=await Promise.all([beforeBuffer,r.buffer].map(async buf=>{
            const md=await inspect(buf);
            if(md.format!=="png"||!md.hasAlpha||md.width*md.height>2000000||
              md.width>2048||md.height>2048)throw new Error("invalid_cleanup_png");
            return sharp(buf,{limitInputPixels:2000000,failOn:"error"})
              .toColourspace("srgb").ensureAlpha().raw().toBuffer({resolveWithObject:true});
          }));
          let removed=0,foreground=0,exact=a.info.width===b.info.width&&a.info.height===b.info.height&&
            a.info.channels===4&&b.info.channels===4&&a.data.length===b.data.length;
          if(exact)for(let i=0;i<a.data.length;i+=4){
            const alpha=a.data[i+3];if(alpha>0)foreground++;
            if(a.data[i]!==b.data[i]||a.data[i+1]!==b.data[i+1]||a.data[i+2]!==b.data[i+2]){exact=false;break;}
            if(alpha!==b.data[i+3]){
              const lo=Math.min(a.data[i],a.data[i+1],a.data[i+2]),hi=Math.max(a.data[i],a.data[i+1],a.data[i+2]);
              if(alpha===0||alpha>128||b.data[i+3]!==0||lo<220||hi-lo>18){exact=false;break;}
              removed++;
            }
          }
          const verified=exact&&removed===m.removed_pixels&&removed<=Math.floor(foreground*0.0005)&&underBudget()
            ?await validateCutout(original,{buffer:r.buffer,metadata:{processed:true}}):null;
          if(verified&&underBudget()){
            const after=await analyzeCandidate(verified,"sharp_auto_micro_preview");
            const previous=warnings.filter(w=>w.startsWith("MANUAL_")||w==="CLEANUP_ANALYSIS_INCOMPLETE");
            const oldQuality=cut.quality?.warnings,newQuality=verified.quality?.warnings;
            const noNewQuality=Array.isArray(oldQuality)&&Array.isArray(newQuality)&&newQuality.every(w=>oldQuality.includes(w));
            if(after.complete&&!previous.includes("CLEANUP_ANALYSIS_INCOMPLETE")&&
              after.flags.every(w=>previous.includes(w))&&noNewQuality&&
              sha(original)===sourceSha&&sha(cut.buffer)===before&&after.hash===m.output_sha256){
              cut=verified;isolatedSha=after.hash;cleanupApplied=true;
              for(let i=warnings.length-1;i>=0;i--)if(previous.includes(warnings[i]))warnings.splice(i,1);
              warnings.push(...after.flags);
              if(m.unresolved_components>0)warnings.push("MICRO_COMPONENTS_REQUIRE_REVIEW");
              warnings.push("AUTOMATIC_MICRO_CLEANUP_EXPERIMENTAL_REVIEW");
              steps.push({engine:"automatic_micro_cleanup_validation",reason:"accepted_preview_only",
                removed_pixels:removed,output_sha256:isolatedSha,visual_quality_proven:false});
            }else warnings.push("AUTOMATIC_MICRO_CLEANUP_VALIDATION_FAILED");
          }else warnings.push("AUTOMATIC_MICRO_CLEANUP_VALIDATION_FAILED");
        }else if(m.processed===false&&m.automatic_removal===false&&!r.buffer){
          // Preserve candidate and all original warnings on a conservative skip.
          if(m.unresolved_components>0)warnings.push("MICRO_COMPONENTS_REQUIRE_REVIEW");
        }else warnings.push("AUTOMATIC_MICRO_CLEANUP_UNVERIFIED");
      }catch(error){
        if(error?.message==="candidate_integrity_failed")throw error;
        warnings.push("AUTOMATIC_MICRO_CLEANUP_VALIDATION_FAILED");
        steps.push({engine:"automatic_micro_cleanup_validation",reason:"kept_original_candidate"});
      }
    }
    if(sha(original)!==sourceSha||sha(cut.buffer)!==isolatedSha)return result("image_integrity_failed","reject");
    return result("cutout_review_required","review_candidate",cut.buffer,{output_kind:"isolated_candidate",
      processing_engine:engine,technical_passed:true,quality:cut.quality,processed:true,background_removed:true});
  }catch{return result("unified_processing_failed","reject");}
  finally{active=false;}
}
