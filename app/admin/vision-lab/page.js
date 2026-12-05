"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "../../../lib/supabase/client";
import { evaluateSmartVision, SMART_VISION_VERSION } from "../../../lib/templates/smart-vision-engine";

const VERSION = "1.11.0";
const UNIFIED_PREVIEW_API = "/api/templates/preview";
const UNIFIED_DRAFT_ID = "b11a263b-3b68-42ab-96ab-fdb865df5def";
const ENHANCE_API = "/api/templates/image-enhancement-lab";
const GLASS_API = "/api/templates/glass-review-lab";
const EDGE_API = "/api/templates/precision-edge-lab";
const SHA256 = /^[a-f0-9]{64}$/;
const API = "/api/templates/vision-lab";
const BIREFNET_API = "/api/templates/birefnet-lab";
const DRAFTS = [
  { id: "b11a263b-3b68-42ab-96ab-fdb865df5def", label: "V4 — Professional Studio" },
  { id: "2fbff819-7ae3-470f-bdd7-a56e7f12ab90", label: "V3 — Modern Premium" },
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENGINES = { sharp: "Sharp — العزل الأساسي", onnx_u2netp: "U2NETP — العزل المتقدم", birefnet: "BiRefNet Lite 512 — تجريبي" };
const STATUSES = { visual_review_required: "اجتاز الفحص التقني — يحتاج مراجعة بصرية", technical_rejected: "لم يجتز الفحص التقني", no_result: "لا توجد نتيجة عزل", skipped: "لم يُشغّل" };
const REASONS = { model_not_installed_or_approved: "لم يتم تشغيل BiRefNet في هذه المقارنة؛ استخدم زر الاختبار المستقل", model_disabled: "النموذج غير مفعّل", candidate_validation_failed: "تعذر التحقق من نتيجة العزل", non_white_corners: "الخلفية ليست بيضاء", foreground_touches_border: "المنتج يلامس حواف الصورة", rss_guard_reached: "تم بلوغ حد الذاكرة الاحترازي", candidate_or_validation_failed: "تعذر تنفيذ المعالجة أو التحقق", white_background_candidate: "تمت معالجة الخلفية البيضاء", experimental_background_removed: "تم العزل التجريبي", no_processed_image: "لم تُنتج صورة معالجة" };
const BACKGROUNDS = {
  checker: { backgroundColor: "#ffffff", backgroundImage: "conic-gradient(#d9dfe6 25%, #fff 0 50%, #d9dfe6 0 75%, #fff 0)", backgroundSize: "24px 24px" },
  white: { background: "#ffffff" },
  dark: { background: "#18212e" },
};
const card = { background: "#fff", border: "1px solid #dce4ed", borderRadius: 14, padding: 16, minWidth: 0 };
const field = { width: "100%", boxSizing: "border-box", border: "1px solid #bfcbd8", borderRadius: 9, padding: 12, background: "#fff", color: "#142338", fontSize: 16 };
const action = { border: "1px solid #bfcbd8", background: "#fff", color: "#142338", borderRadius: 9, padding: "10px 14px", cursor: "pointer", fontSize: 14 };
const primary = { ...action, background: "#166534", borderColor: "#166534", color: "#fff", fontWeight: 700, minHeight: 48 };
const subdued = { color: "#536578", fontSize: 13, lineHeight: 1.8 };

function mb(value) {
  return typeof value === "number" && Number.isFinite(value) ? `${(value / 1048576).toFixed(1)} MiB` : "—";
}
function ms(value) {
  return typeof value === "number" && Number.isFinite(value) ? `${value.toLocaleString("en-US")} ms` : "—";
}
function dims(w, h) {
  return Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0 ? `${w} × ${h}` : "—";
}
function imageSrc(image) {
  if (image?.mime_type !== "image/png" || typeof image.base64 !== "string" ||
      image.base64.length > 1000000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image.base64)) return null;
  return `data:image/png;base64,${image.base64}`;
}
function Metric({ label, value }) {
  return <div style={{ padding: 10, borderRadius: 8, background: "#f3f6f9", minWidth: 0 }}>
    <div style={subdued}>{label}</div><div style={{ fontWeight: 700, overflowWrap: "anywhere" }} dir="auto">{value}</div>
  </div>;
}
function Preview({ image, label, background, enlarged }) {
  const src = imageSrc(image);
  return <>
    <div style={{ ...BACKGROUNDS[background], border: "1px solid #dce4ed", borderRadius: 10, height: enlarged ? 440 : 280, overflow: "auto", display: "flex" }}>
      {src ? <img src={src} alt={label} draggable={false} style={enlarged ? { display: "block", margin: "auto", maxWidth: "none", flexShrink: 0, width: image.width, height: image.height } : { display: "block", margin: "auto", width: "100%", height: "100%", objectFit: "contain" }} /> :
        <div style={{ margin: "auto", padding: 14, background: "#fff", color: "#526477", borderRadius: 8, textAlign: "center" }}>لا توجد صورة معاينة</div>}
    </div>
    {src && <div style={{ ...subdued, marginTop: 6 }}>المعاينة: <span dir="ltr">{dims(image.width, image.height)}</span>{image.resized ? " — مصغرة للعرض فقط" : " — بالحجم الناتج"}</div>}
  </>;
}
function Candidate({ candidate, background, enlarged }) {
  const m = candidate.metadata || {};
  const q = m.quality;
  return <article style={card}>
    <h3 style={{ margin: "0 0 8px", fontSize: 17 }}>{ENGINES[candidate.engine] || candidate.engine}</h3>
    <div style={{ color: m.status === "technical_rejected" ? "#a12620" : "#536578", fontWeight: 700, fontSize: 13, marginBottom: 10 }}>{STATUSES[m.status] || m.status || "غير معروف"}</div>
    <Preview image={candidate.display_image} label={ENGINES[candidate.engine] || "نتيجة العزل"} background={background} enlarged={enlarged} />
    {m.reason && <p style={subdued}>{REASONS[m.reason] || m.reason}</p>}
    {m.attempted === true && <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, marginTop: 10 }}>
        <Metric label="مدة التنفيذ" value={ms(m.elapsed_ms)} />
        <Metric label="وقت CPU للعملية" value={ms(m.process_cpu_ms)} />
        <Metric label="RSS قبل" value={mb(m.memory_before?.rss_bytes)} />
        <Metric label="RSS بعد" value={mb(m.memory_after?.rss_bytes)} />
        <Metric label="أبعاد الناتج" value={dims(q?.metrics?.width ?? m.output_width ?? m.width, q?.metrics?.height ?? m.output_height ?? m.height)} />
        <Metric label="الفحص التقني" value={m.technical_passed === true ? "اجتاز" : "لم يجتز"} />
      </div>
      {m.low_resolution === true && <p style={{ color: "#92400e", fontSize: 13 }}>تنبيه: دقة الصورة الأصلية منخفضة.</p>}
      {q?.warnings?.length > 0 && <p style={subdued}>تحذيرات: {q.warnings.map(String).join("، ")}</p>}
      {q?.errors?.length > 0 && <p style={{ color: "#a12620", fontSize: 13 }}>أخطاء: {q.errors.map(String).join("، ")}</p>}
    </>}
    <details style={{ marginTop: 12 }}><summary style={{ cursor: "pointer", fontSize: 13 }}>البيانات التقنية للمحرك</summary><pre dir="ltr" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 11, background: "#f3f6f9", padding: 10, maxHeight: 360, overflow: "auto" }}>{JSON.stringify(m, null, 2)}</pre></details>
  </article>;
}

const SMART_ACTIONS = {
  repeat_comparison: "أعد المقارنة؛ تعذر التحقق من توافق البيانات.",
  request_higher_resolution_source: "يفضل استخدام صورة أصلية أوضح قبل اعتماد إعلان احترافي.",
  inspect_source_before_review: "تحقق من أبعاد الصورة الأصلية قبل مراجعة النتائج.",
  run_independent_birefnet: "جرّب BiRefNet بشكل مستقل للحصول على نتيجة إضافية للمراجعة.",
  retry_or_request_better_source: "أعد المحاولة أو استخدم صورة أفضل؛ لا توجد نتيجة قابلة للمراجعة.",
  compare_edges_details_and_internal_gaps: "قارن حدود المنتج والكتابة والفراغات الداخلية على خلفيات مختلفة.",
};
const SMART_STATES = { not_run: "لم يُشغّل", review_required: "متاح للمراجعة البصرية", technical_rejected: "لم يقدم نتيجة صالحة للمراجعة", preview_unavailable: "المعاينة غير متاحة" };
const SMART_FLAGS = { TECHNICAL_CHECK_NOT_PASSED: "لم يجتز الفحص التقني", PREVIEW_UNAVAILABLE: "المعاينة غير متاحة", LOW_RESOLUTION_IMAGE: "دقة منخفضة", VALIDATOR_WARNINGS: "تحذيرات فاحص الجودة", SOURCE_BORDER_TOUCHED: "ملامسة حافة المصدر", SMALL_CANDIDATE: "أبعاد الناتج صغيرة", OUTPUT_DIMENSIONS_UNKNOWN: "أبعاد الناتج غير معروفة", SMALL_PRODUCT_BOUNDS: "مساحة المنتج صغيرة" };
const SMART_BACKGROUNDS = { non_white_corners: "زوايا غير بيضاء — قد تكون الخلفية معقدة", white_background_candidate: "مرشح لخلفية بيضاء", unknown: "غير محدد" };
function SmartVisionPanel({ advice }) {
  if (!advice) return null;
  const warning = advice.status !== "visual_review_required";
  return <section aria-label="توصيات Smart Vision" style={{ ...card, marginBottom: 14 }}>
    <div style={{ ...subdued, color: "#166534", fontWeight: 700 }}>ZAHLA SMART VISION · v{SMART_VISION_VERSION}</div>
    <h3 style={{ margin: "6px 0" }}>توصيات اختيار محرك العزل</h3>
    <p role="status" style={{ color: warning ? "#92400e" : "#142338", fontWeight: 700 }}>{SMART_ACTIONS[advice.recommended_action] || "راجع نتائج المختبر يدوياً."}</p>
    <p style={subdued}>ترتيب استرشادي مبني على البيانات التقنية ونوع الخلفية، وليس تقييماً بصرياً أو اختياراً نهائياً. لا يعتمد أي إعلان ولا يحفظ أي نتيجة.</p>
    {advice.source && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
      <Metric label="أبعاد المصدر" value={dims(advice.source.dimensions?.width, advice.source.dimensions?.height)} />
      <Metric label="مؤشر الخلفية" value={SMART_BACKGROUNDS[advice.background_hint] || "غير محدد"} />
      <Metric label="مطابقة تجربة BiRefNet" value={advice.source.independent_report_matched ? "متطابقة" : "لم تُقارن بعد"} />
    </div>}
    {advice.source?.low_resolution && <p style={{ color: "#92400e", fontSize: 13 }}>دقة المصدر أقل من الحد التجريبي ({advice.policy_limits.min_source_side} بكسل للضلع الأقصر). تحسين العزل لا يعيد التفاصيل المفقودة.</p>}
    {advice.review_order.length > 0 && <><h4 style={{ marginBottom: 4 }}>أولوية المراجعة اليدوية</h4><ol style={{ paddingInlineStart: 24, marginTop: 4 }}>{advice.review_order.map(engine => <li key={engine}>{ENGINES[engine] || engine}</li>)}</ol></>}
    {advice.candidates.length > 0 && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))", gap: 8 }}>
      {advice.candidates.map(c => <div key={c.engine} style={{ background: "#f3f6f9", padding: 12, borderRadius: 8, minWidth: 0 }}>
        <strong>{ENGINES[c.engine] || c.engine}</strong>
        <div style={subdued}>{SMART_STATES[c.state] || c.state}</div>
        {c.flags.length > 0 && <div style={{ color: "#92400e", fontSize: 13 }}>{c.flags.map(f => SMART_FLAGS[f] || f).join("، ")}</div>}
      </div>)}
    </div>}
    {advice.next_engine_to_test === "birefnet" && <p style={subdued}>استخدم زر اختبار BiRefNet أعلاه؛ لا يتم تشغيله تلقائياً.</p>}
    <p style={{ ...subdued, marginBottom: 0 }}>راجع القص على خلفية داكنة وبيضاء وشبكة الشفافية. لا توجد نتيجة معتمدة تجارياً من هذا التقرير.</p>
  </section>;
}

function validateBiRefNetComparison(data, baseline, id, draftId) {
  if (data?.product?.id !== id || data?.template?.version_id !== draftId ||
      data?.template?.status !== "draft" || !data.original || !data.metadata ||
      !Array.isArray(data.candidates) || data.candidates.length !== 1 ||
      data.candidates[0]?.engine !== "birefnet" || !data.candidates[0]?.metadata ||
      data.metadata.isolated_engine !== "birefnet" || data.metadata.u2netp_used !== false) {
    throw new Error("نتيجة BiRefNet غير متوافقة مع الطلب المستقل");
  }
  if (data.original.sha256 !== baseline.original.sha256 || data.original.bytes !== baseline.original.bytes) {
    throw new Error("تغيرت صورة المنتج بين التجربتين. أعد تشغيل المقارنة الأساسية قبل المقارنة مع BiRefNet.");
  }
}

// The server binds the review to the full-resolution Sharp PNG and stored source.
function edgeIdentity(baseline) {
  const sharp = baseline?.candidates?.find(c => c.engine === "sharp");
  const source = baseline?.original?.sha256;
  const isolated = sharp?.metadata?.output_sha256;
  if (sharp?.metadata?.technical_passed !== true || !SHA256.test(source || "") || !SHA256.test(isolated || "")) return null;
  return { product_id: baseline.product.id, template_version_id: baseline.template.version_id,
    source_sha256: source, isolated_sha256: isolated };
}
function validateEdgeResponse(data, identity, mode, selected, gap = null) {
  const micro = mode.startsWith("micro_");
  const expectedIsolated = micro ? gap?.gap_output_sha256 : identity.isolated_sha256;
  if (micro && (!gap || data?.gap_output_sha256 !== expectedIsolated || !sameIds(data?.gap_selected_ids, gap.gap_selected_ids))) throw new Error("نتيجة البقايا لا تطابق معاينة الفراغات");
  const m = data?.metadata;
  if (data?.success !== true || data.engine !== "sharp" || data.mode !== mode ||
      data.product?.id !== identity.product_id || data.template?.version_id !== identity.template_version_id ||
      data.template?.status !== "draft" || data.source_sha256 !== identity.source_sha256 ||
      data.isolated_sha256 !== identity.isolated_sha256 || m?.source_sha256 !== identity.source_sha256 ||
      m?.isolated_sha256 !== expectedIsolated || m?.approved !== false ||
      m?.automatic_approval !== false || m?.storage_written !== false ||
      m?.openai_used !== false || m?.runway_used !== false || m?.points_charged !== 0 ||
      m?.final_ad_created !== false || !Array.isArray(m.candidates) || m.candidates.length > 12 ||
      !Number.isInteger(m.width) || !Number.isInteger(m.height) || m.width < 1 || m.height < 1 ||
      m.width > 2048 || m.height > 2048 || m.width * m.height > 2000000) {
    throw new Error("نتيجة مختبر الحواف غير متوافقة مع الصورة أو ضوابط التجربة");
  }
  const ids = new Set();
  for (const c of m.candidates) {
    const b = c?.bounds;
    if (!(micro ? /^speck-[0-9]{1,7}$/ : /^gap-[0-9]{1,7}$/).test(c?.id || "") || ids.has(c.id) || !b ||
        ![b.left,b.top,b.width,b.height,c.pixels].every(Number.isInteger) ||
        b.left < 0 || b.top < 0 || b.width < 1 || b.height < 1 || c.pixels < 1 ||
        c.pixels > b.width*b.height || b.left+b.width > m.width || b.top+b.height > m.height) {
      throw new Error("إحداثيات المناطق غير صالحة");
    }
    ids.add(c.id);
  }
  if ((mode === "analyze" || mode === "micro_analyze") && (m.processed !== false || data.after_image != null)) throw new Error("طلب التحليل لا يسمح بالتعديل");
  if ((mode === "preview" || mode === "micro_preview") && m.processed === true && (!Array.isArray(m.selected_ids) ||
      m.selected_ids.length !== selected.length || !selected.every(id => m.selected_ids.includes(id)))) throw new Error("المناطق المعالجة لا تطابق الاختيار");
  return data;
}
const EDGE_REASONS = {
  candidate_gaps_require_manual_review: "تم اكتشاف مناطق محتملة. راجعها على الصورة قبل اختيار أي منطقة.",
  no_safe_candidates: "لم يجد المحرك مناطق تحقق الشروط المحافظة. هذا لا يعني أن القص مثالي.",
  low_resolution_source: "الصورة الأصلية منخفضة الدقة؛ التنظيف غير مسموح في هذا الإصدار.",
  source_background_not_uniform_white: "الخلفية الأصلية ليست بيضاء موحدة؛ التنظيف غير مسموح.",
  mask_not_suitable: "قناع العزل غير مناسب للتنظيف بهذه الطريقة.",
  removal_budget_exceeded: "مساحة الحذف تتجاوز الحد الاحترازي؛ اختر مناطق أقل.",
  manual_gap_cleanup_preview: "تم تنفيذ تنظيف تجريبي للمناطق المحددة فقط.",
};
function EdgePanel({ baseline, analysis, preview, selected, confirmed, error, busy, busyEngine,
  background, enlarged, onAnalyze, onPreview, onToggle, onConfirm }) {
  const identity = edgeIdentity(baseline);
  const m = analysis?.metadata;
  const regions = m?.candidates || [];
  const before = analysis?.before_image;
  const src = imageSrc(before);
  // Coordinates are from the full isolated PNG, not the resized display thumbnail.
  const mapped = Boolean(src && before.source_width === m?.width && before.source_height === m?.height);
  const goodPreview = preview?.metadata?.processed === true && preview.metadata.technical_passed === true &&
    preview.metadata.preview_available === true && imageSrc(preview.after_image);
  const count = regions.filter(c => selected.includes(c.id)).reduce((n,c) => n+c.pixels,0);
  const budget = Math.floor((m?.foreground_pixels || 0)*.02);
  const canPreview = identity && mapped && confirmed && selected.length > 0 && selected.length <= 4 && count <= budget && budget > 0;
  return <section style={{ ...card, marginTop: 14 }} aria-label="مختبر الحواف الدقيقة">
    <div style={{ ...subdued, color: "#166534", fontWeight: 700 }}>ZAHLA PRECISION EDGE LAB · v{analysis?.api_version || "1.1.0"}</div>
    <h3 style={{ margin: "6px 0" }}>تنظيف الفراغات البيضاء — Sharp فقط</h3>
    <p style={subdued}>تجربة مستقلة، لا تصلح كل الحواف ولا تُستخدم للإنتاج. قد تكون المنطقة البيضاء جزءاً حقيقياً من المنتج. راجع الصورة الأصلية ولا تختَر إلا الخلفية الواضحة داخل منتج غير شفاف.</p>
    <button type="button" style={{ ...action, fontWeight: 700, opacity: busy || !identity ? .55 : 1 }} disabled={busy || !identity} onClick={onAnalyze}>{busyEngine === "edge-analyze" ? "جاري تحليل الفراغات…" : "تحليل الفراغات الداخلية"}</button>
    {!identity && <p style={subdued}>تحتاج نتيجة Sharp اجتازت الفحص التقني وبصمة عزل صالحة أولاً.</p>}
    {error && <p role="alert" style={{ color: "#a12620", overflowWrap: "anywhere" }}>{error}</p>}
    {analysis && <>
      <p role="status" style={{ color: "#92400e", fontWeight: 700 }}>{EDGE_REASONS[m.reason] || m.reason || "راجع التقرير"}</p>
      <Metric label="المناطق المحتملة" value={regions.length} />
      {mapped ? <div style={{ ...BACKGROUNDS[background], border: "1px solid #dce4ed", borderRadius: 10, padding: 8, overflow: "auto", marginTop: 10 }}>
        <div dir="ltr" style={{ position: "relative", margin: "0 auto", width: enlarged ? before.width : "100%", maxWidth: enlarged ? "none" : before.width }}>
          <img src={src} alt="صورة Sharp قبل التنظيف مع حدود المناطق المحتملة" draggable={false} style={{ display: "block", width: "100%", height: "auto" }} />
          {regions.map((c,i) => <div key={c.id} aria-hidden="true" style={{ position: "absolute", boxSizing: "border-box", pointerEvents: "none", border: `2px solid ${selected.includes(c.id) ? "#16a34a" : "#dc2626"}`, left: `${100*c.bounds.left/m.width}%`, top: `${100*c.bounds.top/m.height}%`, width: `${100*c.bounds.width/m.width}%`, height: `${100*c.bounds.height/m.height}%` }}><span style={{ position: "absolute", top: 0, left: 0, fontSize: 11, lineHeight: 1.2, color: "#fff", background: selected.includes(c.id) ? "#166534" : "#b91c1c", padding: "1px 3px" }}>{i+1}</span></div>)}
        </div>
      </div> : <p style={subdued}>تعذر عرض الإحداثيات بشكل موثوق؛ اختيار المناطق معطل.</p>}
      {regions.length > 0 && <>
        <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
          {regions.map((c,i) => <label key={c.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: 10, border: "1px solid #dce4ed", borderRadius: 8 }}>
            <input type="checkbox" checked={selected.includes(c.id)} disabled={busy || !mapped || (!selected.includes(c.id) && selected.length >= 4)} onChange={() => onToggle(c.id)} />
            <span>المنطقة {i+1} — {c.pixels} بكسل <span dir="ltr" style={subdued}>({c.bounds.width} × {c.bounds.height})</span></span>
          </label>)}
        </div>
        <p style={subdued}>المحدد: {selected.length}/4 — مساحة الحذف المقترحة: {count} بكسل — الحد: {budget} بكسل.</p>
        {count > budget && <p role="alert" style={{ color: "#a12620" }}>تجاوزت مساحة الحذف المسموحة؛ قلّل المناطق المحددة.</p>}
        <label style={{ display: "flex", alignItems: "flex-start", gap: 8, margin: "12px 0" }}><input type="checkbox" checked={confirmed} disabled={busy || !mapped} onChange={e => onConfirm(e.target.checked)} /><span>راجعت الصورة الأصلية وأؤكد أن المنتج غير شفاف والمناطق المختارة خلفية وليست كتابة أو أجزاء حقيقية من المنتج.</span></label>
        <button type="button" style={{ ...primary, width: "100%", opacity: busy || !canPreview ? .55 : 1 }} disabled={busy || !canPreview} onClick={onPreview}>{busyEngine === "edge-preview" ? "جاري تجهيز المعاينة…" : "معاينة تنظيف المناطق المحددة"}</button>
      </>}
      {preview && <div style={{ marginTop: 14 }}>
        <h4>نتيجة التنظيف التجريبية</h4>
        {goodPreview ? <><div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))", gap: 10 }}>
          <div><h4>قبل التنظيف</h4><Preview image={preview.before_image} label="Sharp قبل التنظيف" background={background} enlarged={enlarged} /></div>
          <div><h4>بعد التنظيف</h4><Preview image={preview.after_image} label="معاينة التنظيف" background={background} enlarged={enlarged} /></div>
        </div><Metric label="البكسلات التي تغيرت شفافيتها" value={preview.metadata.removed_pixels ?? "—"} /><p style={subdued}>اجتاز الفحص التقني فقط؛ لم يتم اعتماد أو حفظ النتيجة. راجع الحواف والكتابة على جميع الخلفيات.</p></> : <p role="alert" style={{ color: "#a12620" }}>{EDGE_REASONS[preview.metadata.reason] || "لم تتوفر نتيجة تنظيف صالحة للعرض"} — لم تُعتمد النتيجة.</p>}
      </div>}
      <details style={{ marginTop: 12 }}><summary>التقرير التقني للحواف (بدون الصور)</summary><pre dir="ltr" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 11, background: "#f3f6f9", padding: 10, maxHeight: 380, overflow: "auto" }}>{JSON.stringify({ analysis: m, preview: preview?.metadata ?? null }, null, 2)}</pre></details>
    </>}
  </section>;
}

function sameIds(a, b) {
  return Array.isArray(a) && Array.isArray(b) && a.length === b.length &&
    new Set(a).size === a.length && new Set(b).size === b.length && a.every(id => b.includes(id));
}
function gapContext(baseline, preview, selected) {
  const identity = edgeIdentity(baseline), m = preview?.metadata;
  if (!identity || preview?.mode !== "preview" || preview.product?.id !== identity.product_id ||
      preview.template?.version_id !== identity.template_version_id || preview.source_sha256 !== identity.source_sha256 ||
      preview.isolated_sha256 !== identity.isolated_sha256 || m?.processed !== true || m.technical_passed !== true ||
      m.preview_available !== true || !imageSrc(preview.after_image) || !SHA256.test(m.output_sha256 || "") ||
      !sameIds(m.selected_ids, selected) || selected.length < 1 || selected.length > 4 ||
      !selected.every(id => /^gap-[0-9]{1,7}$/.test(id))) return null;
  return { gap_output_sha256: m.output_sha256, gap_selected_ids: [...selected] };
}
function microSelectionValid(analysis, selected, confirmed, gap) {
  const m = analysis?.metadata, before = analysis?.before_image;
  return Boolean(gap && analysis?.gap_output_sha256 === gap.gap_output_sha256 &&
    sameIds(analysis.gap_selected_ids, gap.gap_selected_ids) && m?.isolated_sha256 === gap.gap_output_sha256 &&
    imageSrc(before) && before.source_width === m.width && before.source_height === m.height && confirmed &&
    selected.length >= 1 && selected.length <= 4 && new Set(selected).size === selected.length &&
    selected.every(id => m.candidates.some(c => c.id === id)) &&
    m.candidates.filter(c => selected.includes(c.id)).reduce((n,c) => n+c.pixels,0) <= Math.min(512, Math.floor((m.foreground_pixels || 0)*.001)));
}
const MICRO_REASONS = {
  micro_artifacts_require_manual_review: "تم اكتشاف بقايا محتملة. راجع كل منطقة قبل الاختيار.",
  manual_micro_artifact_cleanup_preview: "تم تنظيف المناطق المحددة تجريبياً.",
  ...EDGE_REASONS,
};
function MicroPanel({ gap, analysis, preview, selected, confirmed, error, busy, busyEngine, background, enlarged,
  onAnalyze, onPreview, onToggle, onConfirm }) {
  const m = analysis?.metadata, regions = m?.candidates || [], before = analysis?.before_image;
  const src = imageSrc(before);
  const mapped = Boolean(src && before.source_width === m?.width && before.source_height === m?.height);
  const count = regions.filter(c => selected.includes(c.id)).reduce((n,c) => n+c.pixels,0);
  const budget = Math.min(512, Math.floor((m?.foreground_pixels || 0)*.001));
  const canPreview = microSelectionValid(analysis, selected, confirmed, gap);
  const goodPreview = preview?.metadata?.processed === true && preview.metadata.technical_passed === true &&
    preview.metadata.preview_available === true && imageSrc(preview.after_image);
  return <section style={{ ...card, marginTop: 14 }} aria-label="مختبر تنظيف البقايا الصغيرة">
    <div style={{ ...subdued, color: "#166534", fontWeight: 700 }}>ZAHLA MICRO ARTIFACT CLEANER · v{m?.engine_version || "1.0.0"}</div>
    <h3 style={{ margin: "6px 0" }}>تنظيف النقاط والبقايا الصغيرة — Sharp</h3>
    <p style={subdued}>يستخدم نتيجة تنظيف الفراغات السابقة. راجعها أولاً، ثم اكتشف البقايا المنفصلة. قد تكون البقعة الصغيرة جزءاً حقيقياً من المنتج؛ لا تخترها إلا بعد التأكد من الصورة الأصلية. لا اعتماد أو تخزين تلقائي.</p>
    <button type="button" style={{ ...action, fontWeight: 700, opacity: busy || !gap ? .55 : 1 }} disabled={busy || !gap} onClick={onAnalyze}>{busyEngine === "micro-analyze" ? "جاري تحليل البقايا…" : "تحليل النقاط والبقايا الصغيرة"}</button>
    {!gap && <p style={subdued}>أكمل معاينة تنظيف الفراغات واجتياز الفحص التقني أولاً.</p>}
    {error && <p role="alert" style={{ color: "#a12620", overflowWrap: "anywhere" }}>{error}</p>}
    {analysis && <>
      <p role="status" style={{ color: "#92400e", fontWeight: 700 }}>{MICRO_REASONS[m.reason] || m.reason || "راجع التقرير"}</p>
      <Metric label="البقايا المحتملة" value={regions.length} />
      {mapped ? <div style={{ ...BACKGROUNDS[background], border: "1px solid #dce4ed", borderRadius: 10, padding: 8, overflow: "auto", marginTop: 10 }}>
        <div dir="ltr" style={{ position: "relative", margin: "0 auto", width: enlarged ? before.width : "100%", maxWidth: enlarged ? "none" : before.width }}>
          <img src={src} alt="المنتج بعد تنظيف الفراغات مع تحديد البقايا المحتملة" draggable={false} style={{ display: "block", width: "100%", height: "auto" }} />
          {regions.map((c,i) => <div key={c.id} aria-hidden="true" style={{ position: "absolute", pointerEvents: "none", left: `${100*(c.bounds.left+c.bounds.width/2)/m.width}%`, top: `${100*(c.bounds.top+c.bounds.height/2)/m.height}%`, width: 18, height: 18, transform: "translate(-50%, -50%)", border: `2px solid ${selected.includes(c.id) ? "#16a34a" : "#dc2626"}`, borderRadius: "50%", boxSizing: "border-box" }}><span style={{ position: "absolute", left: 16, top: -9, color: "#fff", background: selected.includes(c.id) ? "#166534" : "#b91c1c", fontSize: 11, padding: "1px 4px" }}>{i+1}</span></div>)}
        </div>
      </div> : <p style={subdued}>تعذر عرض مواضع البقايا؛ الاختيار معطل.</p>}
      {regions.length > 0 && <>
        <div style={{ display: "grid", gap: 8, marginTop: 12 }}>{regions.map((c,i) => <label key={c.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: 10, border: "1px solid #dce4ed", borderRadius: 8 }}>
          <input type="checkbox" checked={selected.includes(c.id)} disabled={busy || !gap || !mapped || (!selected.includes(c.id) && selected.length >= 4)} onChange={() => onToggle(c.id)} />
          <span>البقايا {i+1} — {c.pixels} بكسل <span dir="ltr" style={subdued}>({c.bounds.width} × {c.bounds.height})</span></span>
        </label>)}</div>
        <p style={subdued}>المحدد: {selected.length}/4 — مساحة التنظيف: {count} بكسل — الحد: {budget} بكسل.</p>
        {count > budget && <p role="alert" style={{ color: "#a12620" }}>تجاوزت مساحة التنظيف المسموحة.</p>}
        <label style={{ display: "flex", alignItems: "flex-start", gap: 8, margin: "12px 0" }}><input type="checkbox" checked={confirmed} disabled={busy || !gap || !mapped || selected.length === 0} onChange={e => onConfirm(e.target.checked)} /><span>راجعت الصورة الأصلية وأؤكد أن البقايا المختارة ليست أجزاء حقيقية أو ملحقات للمنتج.</span></label>
        <button type="button" style={{ ...primary, width: "100%", opacity: busy || !canPreview ? .55 : 1 }} disabled={busy || !canPreview} onClick={onPreview}>{busyEngine === "micro-preview" ? "جاري تنظيف البقايا…" : "معاينة تنظيف البقايا المحددة"}</button>
      </>}
      {preview && <div style={{ marginTop: 14 }}><h4>نتيجة التنظيف المتكامل</h4>
        {goodPreview ? <><div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))", gap: 10 }}>
          <div><h4>بعد تنظيف الفراغات وقبل تنظيف البقايا</h4><Preview image={preview.before_image} label="قبل تنظيف البقايا" background={background} enlarged={enlarged} /></div>
          <div><h4>بعد تنظيف الفراغات والبقايا</h4><Preview image={preview.after_image} label="بعد تنظيف البقايا" background={background} enlarged={enlarged} /></div>
        </div><Metric label="البكسلات التي تغيرت شفافيتها في هذه المرحلة" value={preview.metadata.removed_pixels ?? "—"}/><p style={subdued}>اجتاز الفحص التقني؛ راجع الحواف والتفاصيل بصرياً. لم تُعتمد أو تُحفظ النتيجة.</p></> : <p role="alert" style={{color:"#a12620"}}>لم تتوفر نتيجة صالحة: {MICRO_REASONS[preview.metadata.reason] || preview.metadata.reason}</p>}
      </div>}
      <details style={{marginTop:12}}><summary>التقرير التقني للبقايا (بدون الصور)</summary><pre dir="ltr" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",fontSize:11,background:"#f3f6f9",padding:10,maxHeight:380,overflow:"auto"}}>{JSON.stringify({analysis:m,preview:preview?.metadata ?? null},null,2)}</pre></details>
    </>}
  </section>;
}

// The reference must be a verified preview of the current product, never a browser upload.
function decontamContext(baseline, gapPreview, gapSelected, microPreview, microSelected, stage) {
  const identity = edgeIdentity(baseline);
  if (!identity) return null;
  if (stage === "sharp") return { ...identity, base_stage: stage, edge_base_sha256: identity.isolated_sha256 };
  const gap = gapContext(baseline, gapPreview, gapSelected);
  if (!gap) return null;
  if (stage === "gap") return { ...identity, ...gap, base_stage: stage, edge_base_sha256: gap.gap_output_sha256 };
  const m = microPreview?.metadata;
  if (stage !== "micro" || microPreview?.mode !== "micro_preview" ||
      microPreview.product?.id !== identity.product_id || microPreview.template?.version_id !== identity.template_version_id ||
      microPreview.source_sha256 !== identity.source_sha256 || microPreview.isolated_sha256 !== identity.isolated_sha256 ||
      microPreview.gap_output_sha256 !== gap.gap_output_sha256 || !sameIds(microPreview.gap_selected_ids, gap.gap_selected_ids) ||
      m?.isolated_sha256 !== gap.gap_output_sha256 || m.processed !== true || m.technical_passed !== true ||
      m.preview_available !== true || !imageSrc(microPreview.after_image) || !SHA256.test(m.output_sha256 || "") ||
      !sameIds(m.selected_ids, microSelected) || microSelected.length < 1 || microSelected.length > 4 ||
      !microSelected.every(id => /^speck-[0-9]{1,7}$/.test(id))) return null;
  return { ...identity, ...gap, base_stage: stage, edge_base_sha256: m.output_sha256,
    micro_output_sha256: m.output_sha256, micro_selected_ids: [...microSelected], confirm_selected_artifacts: true };
}
function validateDecontamResponse(data, ctx, mode) {
  const m = data?.metadata, before = data?.before_image;
  if (data?.success !== true || data.api_version !== "1.2.0" || data.mode !== mode || data.engine !== "sharp" ||
      data.product?.id !== ctx.product_id || data.template?.version_id !== ctx.template_version_id || data.template?.status !== "draft" ||
      data.source_sha256 !== ctx.source_sha256 || data.isolated_sha256 !== ctx.isolated_sha256 ||
      data.base_stage !== ctx.base_stage || data.edge_base_sha256 !== ctx.edge_base_sha256 ||
      m?.source_sha256 !== ctx.source_sha256 || m?.isolated_sha256 !== ctx.edge_base_sha256 ||
      m.experimental !== true || m.commercial_approved !== false || m.requires_visual_review !== true ||
      m.approved !== false || m.automatic_approval !== false || m.storage_written !== false ||
      m.openai_used !== false || m.runway_used !== false || m.ai_provider_cost_usd !== 0 || m.points_charged !== 0 ||
      m.final_ad_created !== false || m.alpha_adjusted !== false ||
      !Number.isInteger(m.width) || !Number.isInteger(m.height) || m.width < 1 || m.height < 1 ||
      m.width > 2048 || m.height > 2048 || m.width*m.height > 2000000 ||
      !Number.isInteger(m.candidate_pixels) || m.candidate_pixels < 0 || m.candidate_pixels > 12000 ||
      typeof m.processed !== "boolean" || m.before_available !== true || !imageSrc(before) ||
      before.source_width !== m.width || before.source_height !== m.height) throw new Error("نتيجة تصحيح الحواف لا تطابق الصورة المرجعية أو ضوابط التجربة");
  if (m.candidate_pixels > 0) {
    const b = m.candidate_bounds;
    if (!b || ![b.left,b.top,b.width,b.height].every(Number.isInteger) || b.left < 0 || b.top < 0 || b.width < 1 || b.height < 1 ||
        b.left+b.width > m.width || b.top+b.height > m.height || m.candidate_pixels > b.width*b.height)
      throw new Error("حدود مناطق الحواف غير صالحة");
  }
  if (mode === "decontam_analyze" || !m.processed) {
    if (m.processed !== false || m.rgb_adjusted !== false || m.preview_available !== false || data.after_image != null || m.technical_passed !== null)
      throw new Error("طلب التحليل أو النتيجة غير المعدلة لا يسمح بإخراج صورة معالجة");
  } else {
    if (m.rgb_adjusted !== true || !Number.isInteger(m.adjusted_pixels) || m.adjusted_pixels < 1 || m.adjusted_pixels !== m.candidate_pixels ||
        !SHA256.test(m.output_sha256 || "") || !Number.isInteger(m.maximum_channel_delta) || m.maximum_channel_delta < 1 || m.maximum_channel_delta > 40)
      throw new Error("بيانات تعديل ألوان الحواف غير صالحة");
    if (m.technical_passed === true && m.preview_available === true) {
      if (!imageSrc(data.after_image) || data.after_image.source_width !== m.width || data.after_image.source_height !== m.height)
        throw new Error("معاينة الحواف غير صالحة");
    } else if (data.after_image != null || m.preview_available !== false) throw new Error("نتيجة غير معتمدة تقنياً لا يجوز عرضها");
  }
  return data;
}
const DECONTAM_REASONS = {
  edge_candidates_require_manual_review: "تم اكتشاف بكسلات محتملة لتصحيح اللون. راجعها قبل المعاينة.",
  no_safe_candidates: "لم يجد المحرك بكسلات تحقق شروط التصحيح المحافظة. هذا لا يعني أن الحواف مثالية.",
  low_resolution_source: "دقة المصدر منخفضة؛ هذه المعالجة غير مناسبة.",
  source_background_not_uniform_white: "الخلفية الأصلية ليست بيضاء متجانسة؛ تم تجاوز المعالجة.",
  adjustment_budget_exceeded: "تجاوزت التصحيحات المحتملة الحد الاحترازي؛ لم يتم تعديل الصورة.",
  mask_not_suitable: "قناع العزل غير مناسب للتصحيح المحافظ.",
  manual_white_matte_color_preview: "تم تصحيح ألوان الحواف تجريبياً.",
};
function DecontamPanel({ contexts, stage, analysis, preview, opaque, confirmed, error, busy, busyEngine, background, enlarged,
  onStage, onOpaque, onConfirm, onAnalyze, onPreview }) {
  const ctx = contexts[stage], m = analysis?.metadata, p = preview?.metadata;
  const ready = ctx && opaque && m?.reason === "edge_candidates_require_manual_review" && m.candidate_pixels > 0 &&
    analysis.edge_base_sha256 === ctx.edge_base_sha256 && analysis.base_stage === stage && imageSrc(analysis.before_image);
  const good = p?.processed === true && p.technical_passed === true && p.preview_available === true && imageSrc(preview.after_image);
  return <section style={{...card,marginTop:14}} aria-label="مختبر معالجة الهالات البيضاء">
    <div style={{...subdued,color:"#166534",fontWeight:700}}>ZAHLA EDGE DECONTAMINATION · v{m?.engine_version || "1.0.0"}</div>
    <h3 style={{margin:"6px 0"}}>تصحيح ألوان الحواف والهالات البيضاء — Sharp</h3>
    <p style={subdued}>تجربة للمنتجات غير الشفافة على خلفية أصلية بيضاء. تصحح ألوان بعض بكسلات الحواف شبه الشفافة فقط؛ لا تغير قيمة الشفافية. لا تستخدم للزجاج، ولا تعتبر بديلاً عن مراجعة الصورة الأصلية.</p>
    <label>الصورة المرجعية<select style={field} disabled={busy} value={stage} onChange={e=>onStage(e.target.value)}>
      <option value="sharp" disabled={!contexts.sharp}>بعد عزل Sharp مباشرة</option>
      <option value="gap" disabled={!contexts.gap}>بعد تنظيف الفراغات</option>
      <option value="micro" disabled={!contexts.micro}>بعد تنظيف الفراغات والبقايا</option>
    </select></label>
    {!ctx && <p style={subdued}>لا توجد نتيجة عزل مرجعية صالحة لهذه المرحلة.</p>}
    <label style={{display:"flex",alignItems:"flex-start",gap:8,margin:"12px 0"}}><input type="checkbox" checked={opaque} disabled={busy || !ctx} onChange={e=>onOpaque(e.target.checked)} /><span>راجعت الصورة الأصلية وأؤكد أن المنتج غير شفاف وليس زجاجياً.</span></label>
    <button type="button" style={{...action,fontWeight:700,opacity:busy || !ctx || !opaque ? .55 : 1}} disabled={busy || !ctx || !opaque} onClick={onAnalyze}>{busyEngine === "decontam-analyze" ? "جاري تحليل الهالات…" : "تحليل ألوان الحواف والهالات"}</button>
    {error && <p role="alert" style={{color:"#a12620",overflowWrap:"anywhere"}}>{error}</p>}
    {analysis && <>
      <p role="status" style={{color:"#92400e",fontWeight:700}}>{DECONTAM_REASONS[m.reason] || m.reason}</p>
      <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8}}><Metric label="البكسلات المحتملة" value={m.candidate_pixels}/><Metric label="أقصى تغيير مقترح لقناة اللون" value={m.maximum_channel_delta ?? 0}/></div>
      <div style={{marginTop:10}}><Preview image={analysis.before_image} label="مرجع تحليل الحواف" background={background} enlarged={enlarged}/></div>
      {ready && <>
        <label style={{display:"flex",alignItems:"flex-start",gap:8,margin:"12px 0"}}><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>onConfirm(e.target.checked)}/><span>راجعت الصورة المرجعية وأوافق على معاينة تصحيح البكسلات المحتملة فقط، وليس اعتماد الصورة.</span></label>
        <button type="button" style={{...primary,width:"100%",opacity:busy || !confirmed ? .55 : 1}} disabled={busy || !confirmed} onClick={onPreview}>{busyEngine === "decontam-preview" ? "جاري تصحيح الحواف…" : "معاينة تصحيح ألوان الحواف"}</button>
      </>}
      {preview && <div style={{marginTop:14}}><h4>نتيجة التصحيح التجريبي</h4>{good ? <>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,240px),1fr))",gap:10}}>
          <div><h4>قبل تصحيح اللون</h4><Preview image={preview.before_image} label="قبل تصحيح اللون" background={background} enlarged={enlarged}/></div>
          <div><h4>بعد تصحيح اللون</h4><Preview image={preview.after_image} label="بعد تصحيح اللون" background={background} enlarged={enlarged}/></div>
        </div><div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8}}><Metric label="بكسلات تغير لونها" value={p.adjusted_pixels}/><Metric label="تغيير الشفافية" value="لم تتغير"/></div>
        <p style={subdued}>اجتاز التحقق التقني. افحص الحواف على الخلفية الداكنة والبيضاء. لم تُحفظ أو تُعتمد النتيجة.</p>
      </> : <p role="alert" style={{color:"#a12620"}}>لم تتوفر معاينة معالجة اجتازت الفحص: {DECONTAM_REASONS[p?.reason] || p?.reason || "راجع التقرير"}</p>}</div>}
      <details style={{marginTop:12}}><summary>التقرير التقني للهالات (بدون الصور)</summary><pre dir="ltr" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",fontSize:11,background:"#f3f6f9",padding:10,maxHeight:380,overflow:"auto"}}>{JSON.stringify({analysis:m,preview:p ?? null},null,2)}</pre></details>
    </>}
  </section>;
}

// Glass review images are opaque display composites, not reusable cutouts.
const GLASS_KEYS = ["original_reference", "light", "dark", "neutral"];
const GLASS_MATERIALS = { glass: "زجاج", translucent: "مادة شبه شفافة", unknown: "غير متأكد" };
const GLASS_WARNINGS = {
  GLASS_TRANSMISSION_NOT_VERIFIED: "لم يتم التحقق من الشفافية الفيزيائية للزجاج.",
  VISUAL_REVIEW_REQUIRED: "المراجعة البصرية ضرورية.",
  LOW_RESOLUTION_SOURCE: "دقة الصورة الأصلية منخفضة؛ يفضل توفير صورة أوضح.",
  SMALL_VISIBLE_PRODUCT: "أبعاد الجزء الظاهر من المنتج صغيرة؛ قد تظهر عيوب عند التكبير.",
  MATERIAL_NOT_CONFIRMED: "نوع المادة غير مؤكد.",
  HIGH_PARTIAL_ALPHA_COVERAGE: "مساحة كبيرة من البكسلات شبه الشفافة؛ راجع التفاصيل.",
};
function glassImageSrc(image) {
  if (image?.mime_type !== "image/png" || !Number.isInteger(image.width) || !Number.isInteger(image.height) ||
      image.width < 1 || image.height < 1 || image.width > 768 || image.height > 768 ||
      !Number.isInteger(image.bytes) || image.bytes < 1 || image.bytes > 2400000 ||
      typeof image.base64 !== "string" || image.base64.length !== 4*Math.ceil(image.bytes/3) ||
      image.base64.length > 3200000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image.base64) ||
      image.base64.length/4*3-(image.base64.endsWith("==")?2:image.base64.endsWith("=")?1:0) !== image.bytes ||
      !image.base64.startsWith("iVBORw0KGgo")) return null;
  return `data:image/png;base64,${image.base64}`;
}
function validateGlassResponse(data, identity, material) {
  const m = data?.metadata;
  if (data?.success !== true || data.api_version !== "1.0.0" || data.engine !== "sharp" || data.mode !== "review_only" ||
      data.product?.id !== identity.product_id || data.template?.version_id !== identity.template_version_id ||
      data.template?.status !== "draft" || data.source_sha256 !== identity.source_sha256 ||
      data.isolated_sha256 !== identity.isolated_sha256 || m?.source_sha256 !== identity.source_sha256 ||
      m?.isolated_sha256 !== identity.isolated_sha256 || m?.material_hint !== material ||
      m?.review_ready !== true || m?.technical_passed !== true || m?.preview_only !== true || m?.display_only !== true ||
      m?.experimental !== true || m?.commercial_approved !== false || m?.requires_visual_review !== true ||
      m?.original_preserved !== true || m?.alpha_adjusted !== false || m?.rgb_adjusted !== false ||
      m?.glass_reconstructed !== false || m?.alpha_metrics_are_not_glass_transmission !== true ||
      m?.approved !== false || m?.automatic_approval !== false || m?.publish_allowed !== false ||
      m?.storage_written !== false || m?.external_upload_used !== false || m?.final_ad_created !== false ||
      m?.openai_used !== false || m?.runway_used !== false || m?.points_charged !== 0 || m?.ai_provider_cost_usd !== 0 ||
      !Array.isArray(m.warnings) || m.warnings.length > 20 || !m.warnings.every(w=>typeof w === "string") ||
      !data.previews || Object.keys(data.previews).length !== GLASS_KEYS.length ||
      !GLASS_KEYS.every(k=>glassImageSrc(data.previews[k])) ||
      GLASS_KEYS.reduce((n,k)=>n+data.previews[k].bytes,0)>2400000) {
    throw new Error("نتيجة مختبر الزجاج غير متوافقة مع الصورة أو ضوابط المراجعة");
  }
  const c=m.candidate;
  if (!c || ![c.width,c.height,c.visible_pixels,c.opaque_pixels,c.transparent_pixels,c.partial_alpha_pixels].every(Number.isSafeInteger) ||
      c.width<1 || c.height<1 || c.width>2048 || c.height>2048 || c.width*c.height>2000000 ||
      [c.visible_pixels,c.opaque_pixels,c.transparent_pixels,c.partial_alpha_pixels].some(n=>n<0) ||
      c.visible_pixels!==c.opaque_pixels+c.partial_alpha_pixels || c.visible_pixels+c.transparent_pixels!==c.width*c.height ||
      !c.visible_pixels || !c.transparent_pixels || !Number.isFinite(c.partial_ratio_of_visible) ||
      Math.abs(c.partial_ratio_of_visible-c.partial_alpha_pixels/c.visible_pixels)>1e-8 ||
      !Number.isSafeInteger(m.source?.width) || !Number.isSafeInteger(m.source?.height) ||
      m.source.width<1 || m.source.height<1 || m.source.width*m.source.height>25000000) {
    throw new Error("قياسات شفافية الزجاج غير صالحة");
  }
  return data;
}
function GlassPanel({ baseline, material, review, error, busy, busyEngine, enlarged, onMaterial, onReview }) {
  const identity=edgeIdentity(baseline), m=review?.metadata;
  const labels={original_reference:"الصورة الأصلية — مرجع", light:"خلفية بيضاء", dark:"خلفية داكنة", neutral:"خلفية رمادية"};
  const colors={original_reference:"#ffffff",light:"#ffffff",dark:"#18212E",neutral:"#B9BCC2"};
  return <section style={{...card,marginTop:14}} aria-label="مختبر فحص الزجاج والشفافية">
    <div style={{...subdued,color:"#166534",fontWeight:700}}>ZAHLA GLASS REVIEW · v{m?.engine_version || "1.0.0"}</div>
    <h3 style={{margin:"6px 0"}}>فحص الزجاج والشفافية — Sharp</h3>
    <p style={subdued}>مراجعة بصرية فقط للزجاج والعطور والمواد شبه الشفافة. لا يغير المختبر الألوان أو الشفافية ولا يعيد بناء الزجاج. المعاينات مركبة على خلفيات ثابتة وليست ملفات عزل للاستخدام في الإعلان.</p>
    <label style={{display:"block",margin:"10px 0"}}>نوع مادة المنتج<select style={field} value={material} disabled={busy} onChange={e=>onMaterial(e.target.value)}><option value="">حدد نوع المادة</option>{Object.entries(GLASS_MATERIALS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <button type="button" style={{...action,fontWeight:700,width:"100%",opacity:busy||!identity||!Object.hasOwn(GLASS_MATERIALS,material)?0.55:1}} disabled={busy||!identity||!Object.hasOwn(GLASS_MATERIALS,material)} onClick={onReview}>{busyEngine==="glass-review"?"جاري تجهيز معاينات الزجاج…":"فحص الزجاج على الخلفيات الثلاث"}</button>
    {!identity && <p style={subdued}>يلزم توفر نتيجة Sharp اجتازت الفحص التقني. إذا تعذر العزل يمكن استخدام الصورة الأصلية في تصميم مناسب بعد المراجعة.</p>}
    {error && <p role="alert" style={{color:"#a12620",overflowWrap:"anywhere"}}>{error}</p>}
    {review && m && <>
      <p role="status" style={{color:"#166534",fontWeight:700}}>تم تجهيز المعاينات والتحقق من بصمتي المصدر والعزل. لم يتم اعتماد أو حفظ النتيجة.</p>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,240px),1fr))",gap:10}}>
        {GLASS_KEYS.map(k=>{const img=review.previews[k];return <article key={k} style={{...card,padding:10}}><h4 style={{margin:"0 0 8px"}}>{labels[k]}</h4><div style={{background:colors[k],border:"1px solid #dce4ed",borderRadius:8,height:enlarged?440:280,overflow:"auto",display:"flex"}}><img src={glassImageSrc(img)} alt={labels[k]} draggable={false} style={enlarged?{display:"block",margin:"auto",maxWidth:"none",flexShrink:0,width:img.width,height:img.height}:{display:"block",margin:"auto",width:"100%",height:"100%",objectFit:"contain"}}/></div><p style={subdued}>معاينة للعرض فقط: <span dir="ltr">{dims(img.width,img.height)}</span></p></article>;})}
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:8,marginTop:12}}>
        <Metric label="أبعاد المصدر" value={dims(m.source.width,m.source.height)}/>
        <Metric label="أبعاد صورة العزل" value={dims(m.candidate.width,m.candidate.height)}/>
        <Metric label="البكسلات شبه الشفافة" value={m.candidate.partial_alpha_pixels.toLocaleString("en-US")}/>
        <Metric label="نسبتها من الجزء الظاهر" value={`${(m.candidate.partial_ratio_of_visible*100).toFixed(2)}%`}/>
        <Metric label="وقت الفحص" value={ms(m.processing_ms)}/>
        <Metric label="زمن الطلب الكامل" value={ms(m.total_request_ms)}/>
      </div>
      <p style={subdued}>قياسات ألفا تصف قناع العزل ولا تقيس انتقال الضوء الحقيقي عبر الزجاج.</p>
      <div style={{color:"#92400e",fontSize:13}}>{m.warnings.map((w,i)=><p key={`${w}-${i}`} style={{margin:"4px 0"}}>{GLASS_WARNINGS[w]||w}</p>)}</div>
      <p style={{...subdued,fontWeight:700}}>{m.recommendation==="request_higher_resolution_or_use_original_photo_layout"?"التوصية: توفير صورة أعلى دقة أو استخدام الصورة الأصلية في تصميم يناسبها.":"التوصية: قارن الحواف والانعكاسات والكتابة على الخلفيات الثلاث قبل اتخاذ القرار."}</p>
      <p style={subdued}>إذا لم تكن النتيجة مناسبة، استخدم الصورة الأصلية ضمن تصميم بديل بعد المراجعة. لا يوجد اختيار تلقائي أو نشر من هذا المختبر.</p>
      <details style={{marginTop:12}}><summary>التقرير التقني للزجاج (بدون الصور)</summary><pre dir="ltr" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",fontSize:11,background:"#f3f6f9",padding:10,maxHeight:380,overflow:"auto"}}>{JSON.stringify(m,null,2)}</pre></details>
    </>}
  </section>;
}

// Review-only enhancement of the original photo, independent of cutout success.
const ENHANCE_MATERIALS = { opaque: "منتج غير شفاف", ...GLASS_MATERIALS };
const ENHANCE_SKIP = {
  source_resolution_sufficient: "دقة الصورة الأصلية كافية؛ لم يتم تكبيرها.",
  source_too_small_request_better_photo: "الصورة صغيرة جداً؛ يفضل توفير صورة أوضح.",
  alpha_source_preserved_without_enhancement: "الصورة تحتوي على قناة شفافية؛ تم الحفاظ عليها دون تحسين.",
  upscale_not_suitable: "التكبير غير مناسب لهذه الأبعاد ضمن حدود المختبر.",
};
const ENHANCE_WARNINGS = {
  ...GLASS_WARNINGS,
  INTERPOLATED_PIXELS_NOT_RECOVERED_DETAIL: "البكسلات المضافة ناتجة عن الاستيفاء وليست تفاصيل أصلية مستعادة.",
  OUTPUT_STILL_BELOW_TARGET_SIDE: "الدقة بعد التكبير لا تزال أقل من الحد المستهدف.",
  GLASS_OR_UNKNOWN_MATERIAL_DETAIL_ADJUSTMENT_DISABLED: "لم يتم تعديل الحدة للزجاج أو المواد شبه الشفافة أو غير المعروفة.",
};
function enhancementIdentity(baseline) {
  const id=baseline?.product?.id, version=baseline?.template?.version_id, hash=baseline?.original?.sha256;
  if (!UUID.test(id||"") || !DRAFTS.some(d=>d.id===version) || baseline?.template?.status!=="draft" || !SHA256.test(hash||"")) return null;
  return {product_id:id,template_version_id:version,source_sha256:hash};
}
function validateEnhancementResponse(data, identity, material, refine) {
  const m=data?.metadata, s=m?.source, p=data?.previews;
  const processed=m?.processed===true && m?.enhancement_available===true;
  const skipped=m?.processed===false && m?.enhancement_available===false && Object.hasOwn(ENHANCE_SKIP,m.reason);
  const validSize=(o,maxSide,maxPixels)=>Number.isSafeInteger(o?.width)&&Number.isSafeInteger(o?.height)&&o.width>0&&o.height>0&&o.width<=maxSide&&o.height<=maxSide&&o.width*o.height<=maxPixels;
  if(data?.success!==true || data.api_version!=="1.0.0" || data.mode!=="review_only" || data.engine!=="sharp" ||
    data.product?.id!==identity.product_id || data.template?.version_id!==identity.template_version_id || data.template?.status!=="draft" ||
    data.source_sha256!==identity.source_sha256 || m?.source_sha256!==identity.source_sha256 || m?.material_hint!==material ||
    m?.engine_version!=="1.0.0" || m?.experimental!==true || m?.commercial_approved!==false || m?.requires_visual_review!==true ||
    m?.original_preserved!==true || m?.automatic_approval!==false || m?.approved!==false || m?.publish_allowed!==false ||
    m?.storage_written!==false || m?.final_ad_created!==false || m?.external_upload_used!==false || m?.generative_ai_used!==false ||
    m?.openai_used!==false || m?.runway_used!==false || m?.ai_provider_cost_usd!==0 || m?.points_charged!==0 ||
    m?.source_details_recovered!==false || m?.glass_reconstructed!==false || m?.background_removed!==false || m?.alpha_adjusted!==false ||
    m?.preview_only!==true || m?.display_only!==true || m?.original_photo_only!==true || m?.detail_refinement_requested!==refine ||
    !validSize(s,25000000,25000000) || typeof s.low_resolution!=="boolean" || typeof s.has_alpha!=="boolean" ||
    !Array.isArray(m.warnings) || m.warnings.length>20 || !m.warnings.every(w=>typeof w==="string") ||
    !p || Object.keys(p).length!==2 || !Object.hasOwn(p,"enhanced") || !glassImageSrc(p.original_reference) ||
    (!processed&&!skipped)) throw new Error("نتيجة تحسين الصور غير متوافقة مع الصورة أو ضوابط المختبر");
  if (processed) {
    const o=m.output;
    if(m.technical_passed!==true || m.reason!=="non_generative_upscale_review_required" || !SHA256.test(data.output_sha256||"") ||
      m.output_sha256!==data.output_sha256 || !validSize(o,1600,2560000) || o.format!=="png" ||
      !Number.isSafeInteger(o.bytes)||o.bytes<1||o.bytes>20971520 || s.has_alpha || !s.low_resolution ||
      o.width<s.width || o.height<s.height || o.width>2*s.width || o.height>2*s.height ||
      m.method!=="cubic_interpolation" || m.detail_adjustment_enabled!==(material==="opaque"&&refine) ||
      !Number.isSafeInteger(m.detail_adjusted_pixels)||m.detail_adjusted_pixels<0||m.detail_adjusted_pixels>o.width*o.height ||
      !Number.isSafeInteger(m.max_detail_rgb_delta)||m.max_detail_rgb_delta<0||m.max_detail_rgb_delta>6 ||
      (!m.detail_adjustment_enabled&&(m.detail_adjusted_pixels!==0||m.max_detail_rgb_delta!==0)) ||
      !glassImageSrc(p.enhanced) || p.original_reference.bytes+p.enhanced.bytes>2400000) throw new Error("معاينة التحسين أو قياساتها غير صالحة");
  } else if(m.technical_passed!==null || data.output_sha256!==null || p.enhanced!==null) {
    throw new Error("نتيجة تجاوز التحسين غير صالحة");
  }
  return data;
}
function EnhancementPanel({baseline,material,refine,review,error,busy,busyEngine,enlarged,onMaterial,onRefine,onReview}) {
  const identity=enhancementIdentity(baseline), m=review?.metadata;
  return <section style={{...card,marginTop:14}} aria-label="مختبر تحسين دقة الصور">
    <div style={{...subdued,color:"#166534",fontWeight:700}}>ZAHLA IMAGE ENHANCEMENT · v{m?.engine_version||"1.0.0"}</div>
    <h3 style={{margin:"6px 0"}}>تحسين دقة صورة المنتج الأصلية — Sharp</h3>
    <p style={subdued}>تكبير محافظ إلى ضعف الأبعاد كحد أقصى، دون توليد تفاصيل جديدة أو تغيير الصورة المحفوظة. المعاينة ليست نتيجة عزل ولا تستخدم في الإعلان تلقائياً.</p>
    <label style={{display:"block",margin:"10px 0"}}>نوع مادة المنتج<select style={field} value={material} disabled={busy} onChange={e=>onMaterial(e.target.value)}><option value="">حدد نوع المادة</option>{Object.entries(ENHANCE_MATERIALS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <label style={{display:"flex",gap:8,alignItems:"start",margin:"12px 0"}}><input type="checkbox" checked={refine} disabled={busy||material!=="opaque"} onChange={e=>onRefine(e.target.checked)}/>تحسين الحدة بشكل محافظ (للمنتج غير الشفاف فقط)</label>
    <button type="button" style={{...action,fontWeight:700,width:"100%",opacity:busy||!identity||!Object.hasOwn(ENHANCE_MATERIALS,material)?0.55:1}} disabled={busy||!identity||!Object.hasOwn(ENHANCE_MATERIALS,material)} onClick={onReview}>{busyEngine==="image-enhancement"?"جاري تجهيز معاينة التحسين…":"فحص وتحسين دقة الصورة"}</button>
    {!identity&&<p style={subdued}>أعد المقارنة الأساسية للتحقق من بصمة الصورة الأصلية.</p>}
    {error&&<p role="alert" style={{color:"#991b1b",overflowWrap:"anywhere"}}>{error}</p>}
    {review&&m&&<>
      <p role="status" style={{color:m.processed?"#166534":"#92400e",fontWeight:700}}>{m.processed?"تم تجهيز معاينة التحسين والتحقق من بصمة المصدر والناتج. لم تحفظ أو تعتمد النتيجة.":ENHANCE_SKIP[m.reason]}</p>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,240px),1fr))",gap:10}}>
        {["original_reference","enhanced"].filter(k=>review.previews[k]).map(k=>{const img=review.previews[k], label=k==="original_reference"?"الصورة الأصلية — مرجع":"بعد تحسين الدقة";return <article key={k} style={{...card,padding:10}}><h4 style={{margin:"0 0 8px"}}>{label}</h4><div style={{...BACKGROUNDS.checker,border:"1px solid #dce4ed",borderRadius:8,height:enlarged?440:280,overflow:"auto",display:"flex"}}><img src={glassImageSrc(img)} alt={label} draggable={false} style={enlarged?{display:"block",margin:"auto",maxWidth:"none",flexShrink:0,width:img.width,height:img.height}:{display:"block",margin:"auto",width:"100%",height:"100%",objectFit:"contain"}}/></div><p style={subdued}>معاينة للعرض فقط: <span dir="ltr">{dims(img.width,img.height)}</span></p></article>;})}
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:8,marginTop:12}}>
        <Metric label="أبعاد المصدر" value={dims(m.source.width,m.source.height)}/><Metric label="أبعاد الناتج" value={dims(m.output?.width,m.output?.height)}/>
        <Metric label="البكسلات التي عُدلت حدتها" value={m.detail_adjusted_pixels??"—"}/><Metric label="وقت المعالجة" value={ms(m.processing_ms)}/>
        <Metric label="زمن الطلب الكامل" value={ms(m.total_request_ms)}/><Metric label="رسوم مزودي AI (USD)" value={m.ai_provider_cost_usd}/>
      </div>
      {m.warnings.map((w,i)=><p key={`${w}-${i}`} style={{...subdued,color:"#92400e"}}>{ENHANCE_WARNINGS[w]||w}</p>)}
      <p style={subdued}>راجع الكتابة والشعار والحواف بالحجم المتاح. إذا لم تكن النتيجة كافية، استخدم صورة أوضح أو تصميماً يلائم الأصل. لا يوجد اعتماد تلقائي.</p>
      <details><summary style={{cursor:"pointer"}}>التقرير التقني لتحسين الصور (بدون الصور)</summary><pre dir="ltr" style={{background:"#f3f6f9",padding:12,fontSize:11,whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:480,overflow:"auto"}}>{JSON.stringify({api_version:review.api_version,product:review.product,template:review.template,source_sha256:review.source_sha256,output_sha256:review.output_sha256,metadata:m},null,2)}</pre></details>
    </>}
  </section>;
}

// Reuse the existing private preview API; never expose the signed link in reports.
const UNIFIED_OUTPUTS = { isolated_candidate: "منتج معزول — يحتاج مراجعة", original: "الصورة الأصلية", enhanced_original: "الصورة الأصلية بعد التكبير" };
function unifiedIdentity(baseline) {
  const identity = enhancementIdentity(baseline);
  return identity?.template_version_id === UNIFIED_DRAFT_ID ? identity : null;
}
function safePreviewUrl(value) {
  if (typeof value !== "string" || value.length > 8192) return null;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password ? value : null; }
  catch { return null; }
}
function validateUnifiedPreview(data, identity, material, cleanupExperiment = false) {
  const m = data?.metadata, u = m?.unified_vision, p = m?.product_image_processing;
  const kind = u?.output_kind;
  const cleanupValid = cleanupExperiment === true
    ? material === "opaque" && p?.engine_version === "1.2.0" &&
      u?.automatic_micro_cleanup_experiment === true && p?.automatic_micro_cleanup_experiment === true &&
      u?.asset_staging_allowed === false && typeof p?.automatic_cleanup_applied === "boolean" &&
      u?.automatic_cleanup_applied === p.automatic_cleanup_applied &&
      (p.automatic_cleanup_applied === false || (kind === "isolated_candidate" && p.processing_engine === "sharp" &&
        Array.isArray(p.warnings) && p.warnings.includes("AUTOMATIC_MICRO_CLEANUP_EXPERIMENTAL_REVIEW") &&
        Array.isArray(p.steps) && p.steps.some(step => step?.engine === "automatic_micro_cleanup_validation" &&
          step.reason === "accepted_preview_only" && step.output_sha256 === p.output_sha256 &&
          Number.isSafeInteger(step.removed_pixels) && step.removed_pixels > 0 && step.removed_pixels <= 128 &&
          step.visual_quality_proven === false)))
    : p?.automatic_cleanup_applied === false && p?.automatic_micro_cleanup_experiment !== true &&
      u?.automatic_micro_cleanup_experiment !== true && u?.automatic_cleanup_applied !== true && u?.asset_staging_allowed !== false;
  if (data?.success !== true || data.api_version !== "1.7.0" || !UUID.test(data.preview_id || "") ||
      data.product?.id !== identity.product_id || data.template?.version_id !== identity.template_version_id ||
      identity.template_version_id !== UNIFIED_DRAFT_ID || data.template?.status !== "draft" || data.template?.version_number !== 4 ||
      !safePreviewUrl(data.preview_url) || !Number.isSafeInteger(data.expires_in) || data.expires_in < 1 || data.expires_in > 86400 ||
      data.image?.mime_type !== "image/png" || data.image?.width !== 1080 || data.image?.height !== 1080 ||
      !Number.isSafeInteger(data.image?.file_size_bytes) || data.image.file_size_bytes < 1 ||
      m?.unified_vision_used !== true || m?.draft_preview !== true || m?.private_storage !== true ||
      m?.generation_mode !== "template" || m?.render_purpose !== "preview" || m?.final_ad_created !== false ||
      m?.openai_used !== false || m?.runway_used !== false || m?.points_charged !== 0 || m?.ai_provider_cost_usd !== 0 ||
      u?.experimental !== true || u?.commercial_approved !== false || u?.approved !== false ||
      u?.requires_visual_review !== true || u?.publish_allowed !== false ||
      u?.private_ad_preview_saved !== true || u?.reusable_product_asset_saved !== false ||
      u?.source_sha256 !== identity.source_sha256 || !SHA256.test(u?.output_sha256 || "") || !Object.hasOwn(UNIFIED_OUTPUTS,kind) ||
      p?.source_sha256 !== identity.source_sha256 || p?.output_sha256 !== u.output_sha256 || p?.output_kind !== kind ||
      p?.recommendation !== u.recommendation || p?.material_hint !== material || p?.unified_vision_used !== true ||
      p?.experimental !== true || p?.preview_only !== true || p?.requires_visual_review !== true ||
      p?.approved !== false || p?.commercial_approved !== false || p?.automatic_approval !== false ||
      !cleanupValid || p?.publish_allowed !== false || p?.storage_written !== false ||
      p?.original_preserved !== true || p?.glass_reconstructed !== false || p?.source_details_recovered !== false ||
      p?.final_ad_created !== false || p?.openai_used !== false || p?.runway_used !== false || p?.ai_provider_cost_usd !== 0 || p?.points_charged !== 0 ||
      !Array.isArray(p?.steps) || !Array.isArray(p?.warnings) || !p.warnings.every(w => typeof w === "string")) {
    throw new Error("نتيجة المعالجة الموحدة لا تطابق الطلب أو ضوابط المعاينة الخاصة");
  }
  if (kind === "isolated_candidate") {
    if (material !== "opaque" || p.processed !== true || p.background_removed !== true ||
        p.technical_passed !== true || p.quality?.passed !== true || u.recommendation !== "review_candidate" ||
        !["sharp", "onnx_u2netp"].includes(p.processing_engine)) throw new Error("نتيجة العزل غير صالحة للمراجعة");
  } else if (u.recommendation !== "original_photo_layout" || p.background_removed !== false ||
      (kind === "original" && (p.processed !== false || u.output_sha256 !== identity.source_sha256)) ||
      (kind === "enhanced_original" && (p.processed !== true || p.source?.low_resolution !== true))) {
    throw new Error("نتيجة استخدام الصورة الأصلية غير متوافقة");
  }
  return data;
}
function selectionSummary(processing) {
  const steps = Array.isArray(processing?.steps) ? processing.steps : [];
  const decision = steps.find(step => step?.engine === "candidate_selection");
  const descriptions = {
    keep_sharp_inconclusive: "تم تقييم البديل، ولم تثبت المقارنة تحسناً كافياً؛ تم الاحتفاظ بـ Sharp.",
    prefer_alternative_review_candidate: "اختير U2NETP وفق المقارنة التقنية؛ النتيجة تحتاج مراجعة بصرية.",
    alternative_unavailable: "تعذر استخدام البديل ضمن الضوابط الحالية؛ تم الاحتفاظ بـ Sharp.",
  };
  if (decision && Object.hasOwn(descriptions, decision.reason)) return descriptions[decision.reason];
  if (processing?.output_kind !== "isolated_candidate") return "تم استخدام مسار الصورة الأصلية بدلاً من العزل.";
  return "لا يتضمن التقرير قرار مفاضلة إضافياً مسجلاً؛ لا يعني ذلك أن المحرك الآخر أسوأ.";
}
// Staging is separate from approval and from ordinary ad previews.
function canStageProductAsset(review, identity, material, now = Date.now()) {
  if (!review || !identity || material !== "opaque" ||
      review.metadata?.unified_vision?.automatic_micro_cleanup_experiment === true ||
      review.metadata?.product_image_processing?.automatic_micro_cleanup_experiment === true ||
      !Number.isFinite(review.local_expires_at) || now >= review.local_expires_at) return false;
  try { validateUnifiedPreview(review, identity, material); }
  catch { return false; }
  return review.metadata.unified_vision.output_kind === "isolated_candidate";
}
function validateStagedProductAsset(data, identity, expectedHash) {
  const a = data?.asset;
  if (data?.success !== true || data.api_version !== "1.7.0" ||
      data.asset_api_version !== "1.0.0" || data.action !== "stage_product_asset" ||
      data.product?.id !== identity.product_id || data.template?.version_id !== identity.template_version_id ||
      data.template?.status !== "draft" || data.experimental !== true || data.commercial_approved !== false ||
      data.final_ad_created !== false || data.publish_allowed !== false || data.openai_used !== false ||
      data.runway_used !== false || data.points_charged !== 0 || data.ai_provider_cost_usd !== 0 ||
      !a || !UUID.test(a.asset_id || "") || a.source_sha256 !== identity.source_sha256 ||
      a.output_sha256 !== expectedHash || !SHA256.test(a.processing_fingerprint || "") ||
      !["pending_review", "approved", "rejected", "revoked"].includes(a.status) ||
      !Number.isSafeInteger(a.width) || !Number.isSafeInteger(a.height) || a.width < 1 || a.height < 1 ||
      a.width > 4096 || a.height > 4096 || a.width * a.height > 8294400 ||
      typeof a.storage_written !== "boolean" || typeof a.record_created !== "boolean" ||
      typeof a.existing_record_reused !== "boolean" || a.record_created === a.existing_record_reused ||
      (a.record_created && a.status !== "pending_review") || a.requires_visual_review !== true ||
      a.approved_by_this_operation !== false || a.publish_allowed !== false ||
      a.openai_used !== false || a.runway_used !== false || a.points_charged !== 0 || a.ai_provider_cost_usd !== 0) {
    throw new Error("استجابة الحفظ غير مطابقة؛ قد تكون العملية تمت على الخادم. تحقق من السجل قبل إعادة الطلب.");
  }
  return a;
}
const ASSET_STATUS_LABELS = { pending_review: "بانتظار المراجعة والاعتماد", approved: "معتمد سابقاً", rejected: "مرفوض سابقاً", revoked: "مسحوب الاعتماد سابقاً" };
function UnifiedPreviewPanel({baseline,material,review,error,busy,busyEngine,onMaterial,onReview,assetConfirmed,assetResult,assetError,onAssetConfirm,onStageAsset}) {
  const identity = unifiedIdentity(baseline);
  const m = review?.metadata, u = m?.unified_vision, p = m?.product_image_processing;
  const cleanupExperiment = u?.automatic_micro_cleanup_experiment === true;
  const cleanupStep = cleanupExperiment && p?.automatic_cleanup_applied === true
    ? p.steps.find(step => step?.engine === "automatic_micro_cleanup_validation" && step.reason === "accepted_preview_only" && step.output_sha256 === p.output_sha256)
    : null;
  const [expired,setExpired] = useState(false);
  useEffect(() => {
    setExpired(false);
    if (!review) return;
    const delay = review.local_expires_at - Date.now();
    if (delay <= 0) { setExpired(true); return; }
    const timer = setTimeout(() => setExpired(true), delay);
    return () => clearTimeout(timer);
  }, [review]);
  const allowed = Boolean(identity && Object.hasOwn(ENHANCE_MATERIALS,material));
  const url = review && !expired && Date.now() < review.local_expires_at ? safePreviewUrl(review.preview_url) : null;
  return <section style={{...card,marginTop:14}} aria-label="معاينة الإعلان بالمعالجة الموحدة">
    <div style={{...subdued,color:"#166534",fontWeight:700}}>ZAHLA UNIFIED VISION{p?.engine_version ? ` · v${p.engine_version}` : ""}</div>
    <h3 style={{margin:"6px 0"}}>٢. إنتاج معاينة الإعلان</h3>
    <p style={subdued}>حدد مادة المنتج ثم أنشئ معاينة V4 بإعداداته الافتراضية. يختار الخادم العزل أو الصورة الأصلية حسب الحالة. النتيجة تجريبية وتحتاج مراجعة بصرية.</p>
    <label style={{display:"block",margin:"10px 0"}}>نوع مادة المنتج<select style={field} value={material} disabled={busy||!identity} onChange={e=>onMaterial(e.target.value)}><option value="">حدد نوع المادة</option>{Object.entries(ENHANCE_MATERIALS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <button type="button" style={{...primary,width:"100%",opacity:busy||!allowed ? .55 : 1}} disabled={busy||!allowed} onClick={()=>onReview(false)}>{busyEngine==="unified-preview"?"جاري تجهيز الإعلان…":"إنتاج معاينة بالمعالجة الموحدة"}</button>
    <button type="button" style={{...action,width:"100%",marginTop:8,opacity:busy||!allowed||material!=="opaque" ? .55 : 1}}
      disabled={busy||!allowed||material!=="opaque"} onClick={()=>onReview(true)}>
      {busyEngine==="unified-cleanup-preview"?"جاري اختبار التنظيف…":"تجربة التنظيف التلقائي للشوائب"}
    </button>
    <p style={subdued}>اختبار خاص بالمنتجات غير الشفافة. يحذف فقط الشوائب التي تجتاز الضوابط المحافظة؛ قد لا يغير الصورة. لا يسمح بحفظ أصل المنتج أو اعتماده من هذه المعاينة.</p>
    {!identity&&<p style={subdued}>اختر V4 وشغّل المقارنة الأساسية للتحقق من بصمة الصورة.</p>}
    <p style={subdued}>لا يستخدم هذا المسار BiRefNet أو OpenAI أو Runway. المعاينة الإعلانية تحفظ بشكل خاص مؤقتاً؛ حفظ أصل المنتج يتطلب طلباً منفصلاً أدناه. لا تخصم نقاط.</p>
    {error&&<p role="alert" style={{color:"#991b1b",overflowWrap:"anywhere"}}>{error}</p>}
    {review&&u&&p&&<>
      <p role="status" style={{color:"#92400e",fontWeight:700}}>تم تجهيز معاينة خاصة للمراجعة البصرية — ليست إعلاناً معتمداً.</p>
      {url?<><img src={url} alt="معاينة إعلان V4 بالمعالجة الموحدة" referrerPolicy="no-referrer" draggable={false} style={{display:"block",width:"100%",height:"auto",borderRadius:10,border:"1px solid #dce4ed"}}/><p><a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">فتح المعاينة بالحجم الكامل</a></p></>:<p role="status" style={subdued}>انتهت صلاحية رابط المعاينة. يمكن إعادة إنتاجها عند الحاجة.</p>}
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:8,marginTop:12}}>
        <Metric label="مسار الصورة" value={UNIFIED_OUTPUTS[u.output_kind]}/><Metric label="محرك المعالجة" value={p.processing_engine||"—"}/>
        <Metric label="زمن معالجة الصورة" value={ms(p.processing_ms)}/><Metric label="زمن الطلب على الخادم" value={ms(m.processing_time_ms)}/>
        <Metric label="أبعاد الإعلان" value={dims(review.image.width,review.image.height)}/><Metric label="رسوم مزودي AI (USD)" value={m.ai_provider_cost_usd}/>
        <Metric label="النقاط المخصومة" value={m.points_charged}/><Metric label="التنظيف التلقائي" value={cleanupExperiment?(p.automatic_cleanup_applied===true?"تم تجريبياً":"لم يُطبق — احتُفظ بالنتيجة الآمنة"):"لم يُطلب"}/>
        {cleanupStep&&<Metric label="البكسلات المحذوفة" value={cleanupStep.removed_pixels}/>}
      </div>
      {m.creative_director?.applied === true && <div style={{...subdued,marginTop:10}}>النمط الإبداعي: <strong dir="auto">{String(m.creative_director.style || "—")}</strong>{m.creative_director.version ? ` · v${m.creative_director.version}` : ""}</div>}
      <div role="status" style={{background:"#f3f6f9",borderRadius:8,padding:12,marginTop:10}}><strong>سبب اختيار مسار المعالجة</strong><p style={{...subdued,margin:"5px 0 0"}}>{selectionSummary(p)}</p></div>
      {cleanupExperiment&&<p role="status" style={{...subdued,color:"#92400e"}}>نتيجة اختبار التنظيف فقط، وليست دليلاً على الجودة البصرية. {p.automatic_cleanup_applied===true?"راجع الصورة والحواف بعد التنظيف.":"لم يتم تطبيق حذف تلقائي في هذه النتيجة؛ راجع التنبيهات."} حفظ أصل المنتج والاعتماد غير متاحين.</p>}
      {u.output_kind!=="isolated_candidate"&&<p style={{...subdued,color:"#92400e"}}>تمت معاينة الصورة بخلفيتها الأصلية؛ هذا ليس عزلاً ناجحاً ولا استعادة لتفاصيل مفقودة.</p>}
      {p.warnings.map((w,i)=><p key={`${w}-${i}`} style={{...subdued,color:"#92400e"}}>{w}</p>)}
      <section style={{border:"1px solid #dce4ed",borderRadius:10,padding:12,margin:"14px 0"}} aria-label="حفظ أصل المنتج المعالج">
        <div style={{...subdued,color:"#166534",fontWeight:700}}>ZAHLA PRODUCT ASSETS · v1.0.0</div>
        <h3 style={{margin:"6px 0"}}>٣. حفظ الصورة المعالجة للمراجعة</h3>
        <p style={subdued}>يحفظ الخادم صورة المنتج المعزولة فقط، لا الإعلان. يعيد المعالجة ويتحقق من البصمتين قبل الحفظ. لا اعتماد أو نشر أو إعادة استخدام تلقائي من هذا الزر.</p>
        {cleanupExperiment ?
          <p style={{...subdued,color:"#92400e"}}>الحفظ معطل للمعاينة التجريبية حتى لو لم تتغير الصورة. لإجراء حفظ عادي، اطلب المعاينة الموحدة العادية من جديد.</p> :
          u.output_kind!=="isolated_candidate" || material!=="opaque" ?
          <p style={{...subdued,color:"#92400e"}}>الحفظ غير متاح للزجاج أو الصورة الأصلية البديلة في هذا المسار.</p> :
          <>
            {!url && !assetResult && <p style={subdued}>أعد إنتاج المعاينة قبل الحفظ لانتهاء صلاحيتها.</p>}
            <label style={{display:"flex",gap:8,alignItems:"flex-start",margin:"10px 0",fontSize:14}}>
              <input type="checkbox" checked={assetConfirmed} disabled={busy||!url||Boolean(assetResult)} onChange={e=>onAssetConfirm(e.target.checked)}/>
              راجعت المعاينة وأؤكد أن المنتج غير شفاف. أطلب حفظ هذه النتيجة للمراجعة فقط، وليس اعتماد جودتها النهائية.
            </label>
            <button type="button" style={{...primary,width:"100%",opacity:busy||!url||!assetConfirmed||Boolean(assetResult)||!canStageProductAsset(review,identity,material)? .55:1}}
              disabled={busy||!url||!assetConfirmed||Boolean(assetResult)||!canStageProductAsset(review,identity,material)} onClick={onStageAsset}>
              {busyEngine==="stage-product-asset"?"جاري التحقق والحفظ…":"حفظ الصورة المعالجة للمراجعة"}
            </button>
          </>}
        {assetError&&<p role="alert" style={{color:"#991b1b",overflowWrap:"anywhere"}}>{assetError}</p>}
        {assetResult&&<div role="status" style={{background:"#f3f6f9",borderRadius:8,padding:12,marginTop:10}}>
          <strong style={{color:assetResult.status==="rejected"||assetResult.status==="revoked"?"#92400e":"#166534"}}>{assetResult.record_created?"تم تسجيل الصورة المعالجة":"تم العثور على سجل محفوظ سابقاً"} — {ASSET_STATUS_LABELS[assetResult.status]}</strong>
          <p style={subdued}>لم يتم منح اعتماد جديد أو نشر إعلان. لا توجد رسوم مزودي AI أو نقاط مخصومة.</p>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:8}}>
            <Metric label="أبعاد أصل المنتج" value={dims(assetResult.width,assetResult.height)}/><Metric label="سجل موجود سابقاً" value={assetResult.existing_record_reused?"نعم":"لا"}/>
          </div>
          <details><summary style={{cursor:"pointer"}}>التقرير التقني للحفظ (بدون روابط)</summary><pre dir="ltr" style={{background:"#fff",padding:10,fontSize:11,whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{JSON.stringify(assetResult,null,2)}</pre></details>
        </div>}
      </section>
      <details><summary style={{cursor:"pointer"}}>التقرير التقني للمعالجة الموحدة (بدون رابط المعاينة)</summary><pre dir="ltr" style={{background:"#f3f6f9",padding:12,fontSize:11,whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:480,overflow:"auto"}}>{JSON.stringify({api_version:review.api_version,product:review.product,template:review.template,image:review.image,metadata:m},null,2)}</pre></details>
    </>}
  </section>;
}

export default function VisionLabPage() {
  const [access, setAccess] = useState("loading");
  const [loadError, setLoadError] = useState("");
  const [products, setProducts] = useState([]);
  const [productId, setProductId] = useState("");
  const [manualId, setManualId] = useState("");
  const [draftId, setDraftId] = useState(DRAFTS[0].id);
  const [background, setBackground] = useState("checker");
  const [enlarged, setEnlarged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [birefnetResult, setBiRefNetResult] = useState(null);
  const [birefnetError, setBiRefNetError] = useState("");
  const [edgeAnalysis, setEdgeAnalysis] = useState(null);
  const [edgePreview, setEdgePreview] = useState(null);
  const [edgeSelected, setEdgeSelected] = useState([]);
  const [edgeConfirmed, setEdgeConfirmed] = useState(false);
  const [edgeError, setEdgeError] = useState("");
  const [microAnalysis, setMicroAnalysis] = useState(null);
  const [microPreview, setMicroPreview] = useState(null);
  const [microSelected, setMicroSelected] = useState([]);
  const [microConfirmed, setMicroConfirmed] = useState(false);
  const [microError, setMicroError] = useState("");
  const [decontamStage, setDecontamStage] = useState("sharp");
  const [decontamAnalysis, setDecontamAnalysis] = useState(null);
  const [decontamPreview, setDecontamPreview] = useState(null);
  const [decontamOpaque, setDecontamOpaque] = useState(false);
  const [decontamConfirmed, setDecontamConfirmed] = useState(false);
  const [decontamError, setDecontamError] = useState("");
  const [glassMaterial, setGlassMaterial] = useState("");
  const [glassReview, setGlassReview] = useState(null);
  const [glassError, setGlassError] = useState("");
  const [enhanceMaterial,setEnhanceMaterial]=useState("");
  const [enhanceRefine,setEnhanceRefine]=useState(false);
  const [enhanceReview,setEnhanceReview]=useState(null);
  const [enhanceError,setEnhanceError]=useState("");
  const [unifiedMaterial,setUnifiedMaterial]=useState("");
  const [unifiedReview,setUnifiedReview]=useState(null);
  const [unifiedError,setUnifiedError]=useState("");
  const [assetConfirmed,setAssetConfirmed]=useState(false);
  const [assetResult,setAssetResult]=useState(null);
  const [assetError,setAssetError]=useState("");
  const [busyEngine, setBusyEngine] = useState(null);
  const [error, setError] = useState("");
  const requestRef = useRef(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    async function load() {
      setAccess("loading"); setLoadError(""); setProducts([]); setProductId(""); setManualId(""); setResult(null); setError(""); setBiRefNetResult(null); setBiRefNetError(""); clearEdge(); clearGlass(); clearEnhancement(); clearUnified();
      try {
        const supabase = createClient();
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (!live) return;
        if (authError || !auth?.user) { setAccess("denied"); return; }
        const { data: profile, error: profileError } = await supabase.from("profiles")
          .select("is_super_admin,account_status").eq("id", auth.user.id).maybeSingle();
        if (!live) return;
        if (profileError) throw new Error("تعذر التحقق من صلاحيات الحساب");
        if (profile?.is_super_admin !== true || profile.account_status !== "active") { setAccess("denied"); return; }
        setAccess("allowed");
        // Query only owned shops, subject to existing RLS. Server re-authorizes all lab requests.
        const { data: shops, error: shopsError } = await supabase.from("shops").select("id,name").eq("owner_id", auth.user.id).limit(200);
        if (!live) return;
        if (shopsError) throw new Error("تعذر تحميل متاجرك؛ يمكنك استخدام معرف المنتج إن كان متاحاً");
        if (!shops?.length) return;
        const { data: items, error: itemsError } = await supabase.from("products")
          .select("id,name,shop_id").in("shop_id", shops.map(s => s.id)).order("name", { ascending: true }).limit(200);
        if (!live) return;
        if (itemsError) throw new Error("تعذر تحميل المنتجات؛ يمكنك استخدام معرف المنتج إن كان متاحاً");
        const names = new Map(shops.map(s => [s.id, s.name]));
        setProducts((items || []).map(p => ({ ...p, shop_name: names.get(p.shop_id) || "" })));
      } catch (e) {
        if (live) { setLoadError(e instanceof Error ? e.message : "تعذر تحميل المختبر"); setAccess(a => a === "allowed" ? a : "error"); }
      }
    }
    load();
    return () => { live = false; requestRef.current?.abort(); };
  }, [reload]);

  function clearDecontam() { setDecontamAnalysis(null); setDecontamPreview(null); setDecontamOpaque(false); setDecontamConfirmed(false); setDecontamError(""); }
  function resetDecontam() { clearDecontam(); setDecontamStage("sharp"); }
  function clearMicro() { resetDecontam(); setMicroAnalysis(null); setMicroPreview(null); setMicroSelected([]); setMicroConfirmed(false); setMicroError(""); }
  function clearEdge() { clearMicro(); setEdgeAnalysis(null); setEdgePreview(null); setEdgeSelected([]); setEdgeConfirmed(false); setEdgeError(""); }
  function clearGlass() { setGlassMaterial(""); setGlassReview(null); setGlassError(""); }
  function clearEnhancement() { setEnhanceMaterial("");setEnhanceRefine(false);setEnhanceReview(null);setEnhanceError(""); }
  function clearAssetStage() { setAssetConfirmed(false); setAssetResult(null); setAssetError(""); }
  function clearUnified() { setUnifiedMaterial(""); setUnifiedReview(null); setUnifiedError(""); clearAssetStage(); }
  function clearComparison() { setResult(null); setError(""); setBiRefNetResult(null); setBiRefNetError(""); clearEdge(); clearGlass(); clearEnhancement(); clearUnified(); }
  function toggleEdge(id) {
    if (busy || requestRef.current) return;
    setEdgeSelected(old => old.includes(id) ? old.filter(x => x !== id) : old.length < 4 ? [...old, id] : old);
    setEdgeConfirmed(false); setEdgePreview(null); setEdgeError(""); clearMicro();
  }
  async function runEdge(mode) {
    if (busy || requestRef.current || access !== "allowed" || !result) return;
    const identity = edgeIdentity(result);
    const id = (manualId.trim() || productId).trim().toLowerCase();
    if (!identity || identity.product_id !== id || identity.template_version_id !== draftId) {
      setEdgeError("أعد المقارنة الأساسية قبل تحليل الحواف"); return;
    }
    const selected = [...edgeSelected];
    if (mode === "preview") {
      const m = edgeAnalysis?.metadata;
      const before = edgeAnalysis?.before_image;
      if (!m || edgeAnalysis.source_sha256 !== identity.source_sha256 || edgeAnalysis.isolated_sha256 !== identity.isolated_sha256 ||
          !imageSrc(before) || before.source_width !== m.width || before.source_height !== m.height ||
          !edgeConfirmed || selected.length < 1 || selected.length > 4 ||
          !selected.every(id => m.candidates.some(c => c.id === id)) ||
          m.candidates.filter(c => selected.includes(c.id)).reduce((n,c) => n+c.pixels,0) > Math.floor((m.foreground_pixels || 0)*.02)) {
        setEdgeError("راجع المناطق المختارة وأكد نوع المنتج أولاً"); return;
      }
    }
    if (mode === "analyze") clearEdge();
    else { setEdgePreview(null); setEdgeError(""); clearMicro(); }
    setBusy(true); setBusyEngine(`edge-${mode}`);
    const controller = new AbortController(); requestRef.current = controller;
    const timer = setTimeout(() => controller.abort(), 75000);
    try {
      const body = { ...identity, mode, ...(mode === "preview" ? { selected_ids: selected, confirm_opaque_product: true } : {}) };
      const response = await fetch(EDGE_API, { method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
        headers: { "Content-Type": "application/json" }, signal: controller.signal, body: JSON.stringify(body) });
      let data;
      try { data = await response.json(); } catch { throw new Error(`تعذر قراءة استجابة مختبر الحواف (${response.status})`); }
      if (!response.ok || data?.success !== true) throw new Error([data?.error || `فشل الطلب (${response.status})`, data?.code, data?.stage].filter(Boolean).join(" — "));
      validateEdgeResponse(data, identity, mode, selected);
      if (!controller.signal.aborted && requestRef.current === controller) {
        if (mode === "analyze") setEdgeAnalysis(data); else setEdgePreview(data);
      }
    } catch (e) {
      if (requestRef.current === controller) setEdgeError(controller.signal.aborted ? "انتهت مهلة الواجهة أو ألغي الطلب. قد يكون الخادم مستمراً؛ لا تكرر الطلب مباشرة." : (e instanceof Error ? e.message : "تعذر تشغيل مختبر الحواف"));
    } finally {
      clearTimeout(timer);
      if (requestRef.current === controller) { requestRef.current = null; setBusy(false); setBusyEngine(null); }
    }
  }
  function toggleMicro(id) {
    if (busy || requestRef.current) return;
    setMicroSelected(old => old.includes(id) ? old.filter(x => x !== id) : old.length < 4 ? [...old,id] : old);
    setMicroConfirmed(false); setMicroPreview(null); setMicroError(""); resetDecontam();
  }
  async function runMicro(mode) {
    if (busy || requestRef.current || access !== "allowed" || !result) return;
    const identity = edgeIdentity(result), gap = gapContext(result, edgePreview, edgeSelected);
    const id = (manualId.trim() || productId).trim().toLowerCase();
    const selected = [...microSelected];
    if (!identity || !gap || !edgeConfirmed || identity.product_id !== id || identity.template_version_id !== draftId) {
      setMicroError("راجع نتيجة تنظيف الفراغات أولاً"); return;
    }
    if (mode === "micro_preview" && !microSelectionValid(microAnalysis, selected, microConfirmed, gap)) {
      setMicroError("راجع البقايا المختارة وأكد أنها ليست أجزاء من المنتج"); return;
    }
    if (mode === "micro_analyze") clearMicro();
    else { setMicroPreview(null); setMicroError(""); resetDecontam(); }
    setBusy(true); setBusyEngine(mode === "micro_analyze" ? "micro-analyze" : "micro-preview");
    const controller = new AbortController(); requestRef.current = controller;
    const timer = setTimeout(() => controller.abort(), 75000);
    try {
      const body = { ...identity, ...gap, mode, confirm_opaque_product: true,
        ...(mode === "micro_preview" ? {selected_ids:selected, confirm_selected_artifacts:true} : {}) };
      const response = await fetch(EDGE_API, { method:"POST", credentials:"same-origin", cache:"no-store", redirect:"error",
        headers:{"Content-Type":"application/json"}, signal:controller.signal, body:JSON.stringify(body) });
      let data;
      try { data = await response.json(); } catch { throw new Error(`تعذر قراءة استجابة مختبر البقايا (${response.status})`); }
      if (!response.ok || data?.success !== true) throw new Error([data?.error || `فشل الطلب (${response.status})`,data?.code,data?.stage].filter(Boolean).join(" — "));
      validateEdgeResponse(data, identity, mode, selected, gap);
      if (!controller.signal.aborted && requestRef.current === controller) {
        if (mode === "micro_analyze") setMicroAnalysis(data); else setMicroPreview(data);
      }
    } catch (e) {
      if (requestRef.current === controller) setMicroError(controller.signal.aborted ? "انتهت مهلة الواجهة أو ألغي الطلب. قد يكون الخادم مستمراً؛ لا تكرر الطلب مباشرة." : (e instanceof Error ? e.message : "تعذر تشغيل مختبر البقايا"));
    } finally {
      clearTimeout(timer);
      if (requestRef.current === controller) { requestRef.current = null; setBusy(false); setBusyEngine(null); }
    }
  }
  async function runDecontam(mode) {
    if (busy || requestRef.current || access !== "allowed" || !result) return;
    const ctx = decontamContext(result, edgePreview, edgeSelected, microPreview, microSelected, decontamStage);
    const id = (manualId.trim() || productId).trim().toLowerCase();
    if (!ctx || ctx.product_id !== id || ctx.template_version_id !== draftId || !decontamOpaque) {
      setDecontamError("حدد الصورة المرجعية وأكد أن المنتج غير شفاف"); return;
    }
    if (mode === "decontam_preview" && (!decontamConfirmed || decontamAnalysis?.base_stage !== ctx.base_stage ||
        decontamAnalysis?.edge_base_sha256 !== ctx.edge_base_sha256 || decontamAnalysis?.metadata?.reason !== "edge_candidates_require_manual_review" ||
        !(decontamAnalysis.metadata.candidate_pixels > 0))) {
      setDecontamError("أعد تحليل الحواف وراجع التصحيح المحتمل أولاً"); return;
    }
    setDecontamPreview(null); setDecontamError("");
    if (mode === "decontam_analyze") { setDecontamAnalysis(null); setDecontamConfirmed(false); }
    setBusy(true); setBusyEngine(mode === "decontam_analyze" ? "decontam-analyze" : "decontam-preview");
    const controller = new AbortController(); requestRef.current = controller;
    const timer = setTimeout(() => controller.abort(), 75000);
    try {
      const body = {...ctx,mode,confirm_opaque_product:true,...(mode === "decontam_preview" ? {confirm_edge_color_preview:true} : {})};
      const response = await fetch(EDGE_API,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
        headers:{"Content-Type":"application/json"},signal:controller.signal,body:JSON.stringify(body)});
      let data;
      try { data = await response.json(); } catch { throw new Error(`تعذر قراءة استجابة مختبر الهالات (${response.status})`); }
      if (!response.ok || data?.success !== true) throw new Error([data?.error || `فشل الطلب (${response.status})`,data?.code,data?.stage].filter(Boolean).join(" — "));
      validateDecontamResponse(data,ctx,mode);
      if (!controller.signal.aborted && requestRef.current === controller) {
        if (mode === "decontam_analyze") setDecontamAnalysis(data); else setDecontamPreview(data);
      }
    } catch(e) {
      if (requestRef.current === controller) setDecontamError(controller.signal.aborted ? "انتهت مهلة الواجهة أو ألغي الطلب. قد يكون الخادم مستمراً؛ لا تكرر الطلب مباشرة." : (e instanceof Error ? e.message : "تعذر تشغيل مختبر الهالات"));
    } finally {
      clearTimeout(timer);
      if (requestRef.current === controller) { requestRef.current = null; setBusy(false); setBusyEngine(null); }
    }
  }
  async function runGlassReview() {
    if (busy || requestRef.current || access !== "allowed" || !result) return;
    const identity=edgeIdentity(result);
    const id=(manualId.trim()||productId).trim().toLowerCase();
    const material=glassMaterial;
    if (!identity || identity.product_id!==id || identity.template_version_id!==draftId ||
        result.template?.status!=="draft" || !Object.hasOwn(GLASS_MATERIALS,material)) {
      setGlassError("حدد نوع المادة وأعد المقارنة الأساسية عند الحاجة"); return;
    }
    setGlassReview(null); setGlassError(""); setBusy(true); setBusyEngine("glass-review");
    const controller=new AbortController(); requestRef.current=controller;
    const timer=setTimeout(()=>controller.abort(),75000);
    try {
      const response=await fetch(GLASS_API,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
        headers:{"Content-Type":"application/json"},signal:controller.signal,
        body:JSON.stringify({...identity,material_hint:material})});
      let data;
      try {data=await response.json();} catch {throw new Error(`تعذر قراءة استجابة مختبر الزجاج (${response.status})`);}
      if(!response.ok||data?.success!==true) throw new Error([data?.error||`فشل طلب الزجاج (${response.status})`,data?.code,data?.stage].filter(Boolean).join(" — "));
      validateGlassResponse(data,identity,material);
      if(!controller.signal.aborted&&requestRef.current===controller)setGlassReview(data);
    } catch(e) {
      if(requestRef.current===controller)setGlassError(controller.signal.aborted?"انتهت مهلة انتظار الواجهة أو ألغي الطلب؛ قد يكون الخادم مستمراً، لا تكرر الطلب مباشرة.":(e instanceof Error?e.message:"تعذر تشغيل مختبر الزجاج"));
    } finally {
      clearTimeout(timer);
      if(requestRef.current===controller){requestRef.current=null;setBusy(false);setBusyEngine(null);}
    }
  }
  async function runEnhancement() {
    if(busy||requestRef.current||access!=="allowed"||!result)return;
    const identity=enhancementIdentity(result), id=(manualId.trim()||productId).trim().toLowerCase();
    const material=enhanceMaterial, refine=material==="opaque"&&enhanceRefine;
    if(!identity||identity.product_id!==id||identity.template_version_id!==draftId||!Object.hasOwn(ENHANCE_MATERIALS,material)){
      setEnhanceError("حدد نوع المادة وأعد المقارنة الأساسية عند الحاجة");return;
    }
    setEnhanceReview(null);setEnhanceError("");setBusy(true);setBusyEngine("image-enhancement");
    const controller=new AbortController();requestRef.current=controller;
    const timer=setTimeout(()=>controller.abort(),75000);
    try {
      const response=await fetch(ENHANCE_API,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
        headers:{"Content-Type":"application/json"},signal:controller.signal,
        body:JSON.stringify({...identity,material_hint:material,refine_detail:refine})});
      let data;
      try{data=await response.json();}catch{throw new Error(`تعذر قراءة استجابة مختبر التحسين (${response.status})`);}
      if(!response.ok||data?.success!==true)throw new Error([data?.error||`فشل طلب التحسين (${response.status})`,data?.code,data?.stage].filter(Boolean).join(" — "));
      validateEnhancementResponse(data,identity,material,refine);
      if(!controller.signal.aborted&&requestRef.current===controller)setEnhanceReview(data);
    }catch(e){
      if(requestRef.current===controller)setEnhanceError(controller.signal.aborted?"انتهت مهلة انتظار الواجهة أو ألغي الطلب؛ قد يكون الخادم مستمراً، لا تكرر الطلب مباشرة.":(e instanceof Error?e.message:"تعذر تشغيل مختبر التحسين"));
    }finally{
      clearTimeout(timer);
      if(requestRef.current===controller){requestRef.current=null;setBusy(false);setBusyEngine(null);}
    }
  }
  async function runUnifiedPreview(cleanupExperiment = false) {
    if(busy||requestRef.current||access!=="allowed"||!result)return;
    const identity=unifiedIdentity(result), id=(manualId.trim()||productId).trim().toLowerCase();
    const material=unifiedMaterial;
    if (cleanupExperiment !== true && cleanupExperiment !== false) return;
    if (cleanupExperiment && material !== "opaque") { setUnifiedError("التنظيف التجريبي متاح للمنتج غير الشفاف فقط"); return; }
    if(!identity||identity.product_id!==id||identity.template_version_id!==draftId||!Object.hasOwn(ENHANCE_MATERIALS,material)) {
      setUnifiedError("حدد نوع المادة واختر V4 وأعد المقارنة الأساسية عند الحاجة");return;
    }
    setUnifiedReview(null);setUnifiedError("");clearAssetStage();setBusy(true);setBusyEngine(cleanupExperiment?"unified-cleanup-preview":"unified-preview");
    const controller=new AbortController();requestRef.current=controller;
    const requestedAt=Date.now(), timer=setTimeout(()=>controller.abort(),75000);
    try {
      const response=await fetch(UNIFIED_PREVIEW_API,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
        headers:{"Content-Type":"application/json"},signal:controller.signal,
        body:JSON.stringify({product_id:identity.product_id,template_version_id:identity.template_version_id,customization:{},
          unified_vision:{material_hint:material,source_sha256:identity.source_sha256,
            ...(cleanupExperiment?{automatic_micro_cleanup_preview:true}:{})}})});
      let data;
      try{data=await response.json();}catch{throw new Error(`تعذر قراءة استجابة المعاينة (${response.status})`);}
      if(!response.ok||data?.success!==true)throw new Error([data?.error||`فشل طلب المعاينة (${response.status})`,data?.code,data?.stage].filter(Boolean).join(" — "));
      validateUnifiedPreview(data,identity,material,cleanupExperiment);
      // Conservative expiry measured from request start, not server URL issuance.
      if(!controller.signal.aborted&&requestRef.current===controller)setUnifiedReview({...data,local_expires_at:requestedAt+data.expires_in*1000});
    }catch(e){
      if(requestRef.current===controller)setUnifiedError(controller.signal.aborted?"انتهت مهلة انتظار المعاينة أو ألغي الطلب؛ قد يكون الخادم مستمراً، لا تكرر الطلب مباشرة.":(e instanceof Error?e.message:"تعذر إنتاج المعاينة الموحدة"));
    }finally{
      clearTimeout(timer);
      if(requestRef.current===controller){requestRef.current=null;setBusy(false);setBusyEngine(null);}
    }
  }
  async function runStageProductAsset() {
    if (busy || requestRef.current || access !== "allowed" || !assetConfirmed || assetResult) return;
    const identity=unifiedIdentity(result), id=(manualId.trim()||productId).trim().toLowerCase();
    if (!identity || identity.product_id !== id || identity.template_version_id !== draftId ||
        !canStageProductAsset(unifiedReview,identity,unifiedMaterial)) {
      setAssetError("أعد المعاينة الصالحة لمنتج غير شفاف قبل الحفظ"); return;
    }
    const expectedHash=unifiedReview.metadata.unified_vision.output_sha256;
    setAssetError("");setAssetConfirmed(false);setBusy(true);setBusyEngine("stage-product-asset");
    const controller=new AbortController();requestRef.current=controller;
    const timer=setTimeout(()=>controller.abort(),75000);
    try {
      const response=await fetch(UNIFIED_PREVIEW_API,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
        headers:{"Content-Type":"application/json"},signal:controller.signal,
        body:JSON.stringify({product_id:identity.product_id,template_version_id:identity.template_version_id,customization:{},
          unified_vision:{material_hint:"opaque",source_sha256:identity.source_sha256},
          stage_product_asset:{expected_output_sha256:expectedHash}})});
      let data;
      try { data=await response.json(); } catch { throw new Error(`تعذر قراءة استجابة الحفظ (${response.status})؛ تحقق من السجل قبل إعادة الطلب.`); }
      if (!response.ok || data?.success!==true) throw new Error([data?.error||`فشل طلب الحفظ (${response.status})`,data?.code,data?.stage].filter(Boolean).join(" — "));
      const saved=validateStagedProductAsset(data,identity,expectedHash);
      if (!controller.signal.aborted && requestRef.current===controller) setAssetResult(saved);
    } catch(e) {
      if(requestRef.current===controller)setAssetError(controller.signal.aborted?"انتهت مهلة الانتظار أو ألغي الطلب؛ قد يكون الحفظ تم على الخادم. تحقق من السجل قبل إعادة الطلب.":(e instanceof Error?e.message:"تعذر حفظ الصورة؛ تحقق من السجل قبل إعادة الطلب."));
    } finally {
      clearTimeout(timer);
      if(requestRef.current===controller){requestRef.current=null;setBusy(false);setBusyEngine(null);}
    }
  }
  async function run(event) {
    event.preventDefault();
    if (busy || requestRef.current || access !== "allowed") return;
    const id = (manualId.trim() || productId).trim().toLowerCase();
    if (!UUID.test(id) || !DRAFTS.some(d => d.id === draftId)) { setError("اختر منتجاً أو أدخل معرف UUID صحيحاً"); return; }
    clearComparison(); setBusy(true); setBusyEngine("baseline");
    const controller = new AbortController();
    requestRef.current = controller;
    const timer = setTimeout(() => controller.abort(), 75000);
    try {
      const response = await fetch(API, { method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
        headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ product_id: id, template_version_id: draftId }) });
      let data;
      try { data = await response.json(); }
      catch { throw new Error(`تعذر قراءة استجابة المختبر (${response.status})`); }
      if (!response.ok || data?.success !== true) {
        throw new Error([data?.error || `فشل الطلب (${response.status})`, data?.code, data?.stage].filter(Boolean).join(" — "));
      }
      if (data.product?.id !== id || data.template?.version_id !== draftId || !Array.isArray(data.candidates) || !data.original || !data.metadata) throw new Error("نتيجة المختبر غير متوافقة مع الطلب");
      if (!controller.signal.aborted) setResult(data);
    } catch (e) {
      setError(controller.signal.aborted ? "انتهت مهلة انتظار الواجهة أو أُلغيت. قد يكون تنفيذ الخادم مستمراً؛ لا تكرر الطلب مباشرة." : (e instanceof Error ? e.message : "تعذر تشغيل المختبر"));
    } finally { clearTimeout(timer); if (requestRef.current === controller) { requestRef.current = null; setBusy(false); setBusyEngine(null); } }
  }

  // Run in a separate HTTP request. Preserve the baseline even if BiRefNet fails.
  async function runBiRefNet() {
    if (busy || requestRef.current || access !== "allowed" || !result) return;
    const id = (manualId.trim() || productId).trim().toLowerCase();
    if (!UUID.test(id) || !DRAFTS.some(d => d.id === draftId) ||
        result.product?.id !== id || result.template?.version_id !== draftId ||
        !/^[a-f0-9]{64}$/.test(result.original?.sha256 || "")) {
      setBiRefNetError("أعد تشغيل مقارنة Sharp وU2NETP أولاً للتحقق من الصورة الأصلية."); return;
    }
    setBiRefNetResult(null); setBiRefNetError(""); setBusy(true); setBusyEngine("birefnet");
    const controller = new AbortController();
    requestRef.current = controller;
    const timer = setTimeout(() => controller.abort(), 75000);
    try {
      const response = await fetch(BIREFNET_API, { method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
        headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ product_id: id, template_version_id: draftId }) });
      let data;
      try { data = await response.json(); }
      catch { throw new Error(`تعذر قراءة استجابة BiRefNet (${response.status})`); }
      if (!response.ok || data?.success !== true) {
        throw new Error([data?.error || `فشل طلب BiRefNet (${response.status})`, data?.code, data?.stage].filter(Boolean).join(" — "));
      }
      validateBiRefNetComparison(data, result, id, draftId);
      if (!controller.signal.aborted) setBiRefNetResult(data);
    } catch (e) {
      if (requestRef.current === controller) setBiRefNetError(controller.signal.aborted ? "انتهت مهلة انتظار BiRefNet أو أُلغي الطلب. قد يكون الخادم مستمراً؛ لا تكرر الطلب مباشرة." : (e instanceof Error ? e.message : "تعذر تشغيل BiRefNet"));
    } finally {
      clearTimeout(timer);
      if (requestRef.current === controller) { requestRef.current = null; setBusy(false); setBusyEngine(null); }
    }
  }

  const decontamContexts = Object.fromEntries(["sharp","gap","micro"].map(stage => [stage,
    decontamContext(result,edgePreview,edgeSelected,microPreview,microSelected,stage)]));
  const candidates = result ? result.candidates.map(c => c.engine === "birefnet" && birefnetResult ? birefnetResult.candidates[0] : c) : [];
  if (result && birefnetResult && !result.candidates.some(c => c.engine === "birefnet")) candidates.push(birefnetResult.candidates[0]);
  const smartVision = result ? evaluateSmartVision({ baseline: result, birefnet: birefnetResult }) : null;
  const report = result ? { smart_vision: smartVision, api_version: result.api_version, product: result.product, template: result.template,
    original: { bytes: result.original.bytes, sha256: result.original.sha256, display_available: result.original.display_available },
    candidates: result.candidates.map(c => ({ engine: c.engine, display_available: c.display_available, metadata: c.metadata })), metadata: result.metadata,
    birefnet_experiment: birefnetResult ? { api_version: birefnetResult.api_version, product: birefnetResult.product, template: birefnetResult.template,
      original: { bytes: birefnetResult.original.bytes, sha256: birefnetResult.original.sha256, display_available: birefnetResult.original.display_available },
      candidates: birefnetResult.candidates.map(c => ({ engine: c.engine, display_available: c.display_available, metadata: c.metadata })), metadata: birefnetResult.metadata,
      same_original_sha256: true } : null } : null;
  return <main dir="rtl" style={{ maxWidth: 1280, margin: "0 auto", padding: "20px 14px 48px", color: "#142338", fontFamily: "inherit", lineHeight: 1.6 }}>
    <header style={{ marginBottom: 18 }}>
      <div style={{ color: "#166534", fontSize: 13, fontWeight: 700 }}>ZAHLA VISION LAB · v{VERSION}</div>
      <h1 style={{ fontSize: 25, margin: "5px 0" }}>استوديو زهلة — مختبر المعاينة</h1>
      <p style={subdued}>مسار المعاينة التجريبي للسوبر أدمن. جهّز المنتج، ثم أنشئ معاينة خاصة. أدوات التشخيص المتقدمة متاحة عند الحاجة، ولا يوجد اعتماد تلقائي أو نشر.</p>
    </header>
    {access === "loading" && <section style={card} role="status">جاري التحقق من صلاحيات الحساب…</section>}
    {(access === "denied" || access === "error") && <section style={card} role="alert"><p>{loadError || "المختبر متاح لحساب سوبر أدمن نشط فقط. تأكد من تسجيل الدخول."}</p><button style={action} onClick={() => setReload(n => n + 1)}>إعادة التحقق</button></section>}
    {access === "allowed" && <>
      <form onSubmit={run} style={{ ...card, display: "grid", gap: 12 }}>
        <h2 style={{fontSize:19,margin:0}}>١. اختيار المنتج وتجهيز المقارنة</h2>
        <label>المنتج من متاجرك<select style={field} value={productId} disabled={busy} onChange={e => { setProductId(e.target.value); setManualId(""); clearComparison(); }}><option value="">اختر المنتج</option>{products.map(p => <option key={p.id} value={p.id}>{p.name || "منتج بدون اسم"}{p.shop_name ? ` — ${p.shop_name}` : ""}</option>)}</select></label>
        {loadError && <div style={{ color: "#92400e", fontSize: 13 }} role="status">{loadError}</div>}
        <details><summary style={{ cursor: "pointer", fontSize: 13 }}>إدخال معرف المنتج يدوياً (اختياري)</summary><input aria-label="معرف المنتج" style={{ ...field, marginTop: 8 }} dir="ltr" value={manualId} disabled={busy} onChange={e => { setManualId(e.target.value); clearComparison(); }} placeholder="Product UUID" /><p style={subdued}>المعرف اليدوي له الأولوية. تعرض القائمة حتى 200 منتج ضمن المتاجر المملوكة لحسابك، ولا يتجاوز الإدخال اليدوي صلاحيات الخادم.</p></details>
        <label>إصدار القالب التجريبي<select style={field} value={draftId} disabled={busy} onChange={e => { setDraftId(e.target.value); clearComparison(); }}>{DRAFTS.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
        <button type="submit" disabled={busy || !UUID.test((manualId.trim() || productId).trim())} style={{ ...primary, opacity: busy || !UUID.test((manualId.trim() || productId).trim()) ? .55 : 1 }}>{busyEngine === "baseline" ? "جاري مقارنة محركات العزل…" : result ? "إعادة تجهيز المقارنة (Sharp وU2NETP)" : "تجهيز المنتج (Sharp وU2NETP)"}</button>
        {result && <p role="status" style={{...subdued,margin:0,color:"#166534"}}>تم تجهيز المقارنة. {draftId===UNIFIED_DRAFT_ID?"انتقل إلى إنتاج المعاينة أدناه.":"افتح أدوات التشخيص لمراجعة V3."}</p>}
        <p style={{ ...subdued, margin: 0 }}>المقارنة تستخدم صورة المنتج المحفوظة. لا يتم رفع صورة جديدة أو تعديل بيانات المنتج. لا تستخدم OpenAI أو Runway ولا تخصم نقاطاً.</p>
      </form>
      {busy && <p role="status" style={subdued}>الطلب قيد التنفيذ. لا تغلق الصفحة أو تكرر الطلب.</p>}
      {error && <div role="alert" style={{ ...card, color: "#a12620", marginTop: 12, overflowWrap: "anywhere" }}>{error}</div>}
      {result && <section style={{ marginTop: 20 }}>
        <h2 style={{ fontSize: 20, marginBottom: 5 }}>معاينة: {result.product.name || "المنتج"}</h2>
        {draftId===UNIFIED_DRAFT_ID ? <UnifiedPreviewPanel baseline={result} material={unifiedMaterial} review={unifiedReview} error={unifiedError}
          busy={busy} busyEngine={busyEngine} onMaterial={value=>{if(!busy&&!requestRef.current){setUnifiedMaterial(value);setUnifiedReview(null);setUnifiedError("");clearAssetStage();}}}
          onReview={runUnifiedPreview} assetConfirmed={assetConfirmed} assetResult={assetResult} assetError={assetError}
          onAssetConfirm={value=>{if(!busy&&!requestRef.current&&!assetResult){setAssetConfirmed(value);}}}
          onStageAsset={runStageProductAsset} /> : <p style={subdued}>المعاينة الموحدة متاحة لقالب V4 فقط. افتح أدوات التشخيص أدناه لمراجعة نتائج V3.</p>}
        <details key={`${result.product.id}:${draftId}`} style={{...card,marginTop:16}}>
          <summary style={{cursor:"pointer",fontWeight:700,fontSize:16,padding:"8px 0"}}>أدوات التشخيص المتقدمة — للسوبر أدمن</summary>
          <div style={{display:"grid",gap:12,marginTop:12}}>
          <p style={{...subdued,margin:0}}>المعاينات قد تكون مصغرة؛ اجتياز الفحص التقني لا يعني أن القص سليم بصرياً. راجع حدود المنتج والكتابة والشفافية على كل خلفية. أدوات التشخيص مستقلة ولا تغير نتيجة الإعلان تلقائياً.</p>
        <button type="button" onClick={runBiRefNet} disabled={busy || !result} style={{ ...action, minHeight: 48, fontWeight: 700, opacity: busy || !result ? .55 : 1 }}>{busyEngine === "birefnet" ? "جاري اختبار BiRefNet…" : "اختبار BiRefNet 512 بشكل مستقل"}</button>
        <p style={{ ...subdued, margin: 0 }}>شغّل المقارنة الأساسية أولاً، ثم BiRefNet. يتحقق المختبر من تطابق بصمة الصورة الأصلية بين الطلبين. لا تُشغّل المحركات في طلب واحد.</p>
      {birefnetError && <div role="alert" style={{ ...card, color: "#a12620", marginTop: 12, overflowWrap: "anywhere" }}>BiRefNet: {birefnetError}</div>}
        <SmartVisionPanel advice={smartVision} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
          {[ ["checker", "شبكة الشفافية"], ["white", "خلفية بيضاء"], ["dark", "خلفية داكنة"] ].map(([key, label]) => <button key={key} type="button" aria-pressed={background === key} onClick={() => setBackground(key)} style={{ ...action, background: background === key ? "#e3f3e9" : "#fff", borderColor: background === key ? "#166534" : "#bfcbd8" }}>{label}</button>)}
          <button type="button" aria-pressed={enlarged} onClick={() => setEnlarged(v => !v)} style={action}>{enlarged ? "احتواء المعاينة" : "فحص بالحجم المتاح"}</button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", gap: 12 }}>
          <article style={card}><h3 style={{ margin: "0 0 8px", fontSize: 17 }}>الصورة الأصلية</h3><p style={{ ...subdued, marginTop: 0 }}>مرجع المقارنة</p><Preview image={result.original.display_image} label="الصورة الأصلية" background={background} enlarged={enlarged} /><p style={subdued}>أبعاد المصدر: <span dir="ltr">{dims(result.original.display_image?.source_width, result.original.display_image?.source_height)}</span></p></article>
          {candidates.map(c => <Candidate key={c.engine} candidate={c} background={background} enlarged={enlarged} />)}
        </div>
        <EdgePanel baseline={result} analysis={edgeAnalysis} preview={edgePreview} selected={edgeSelected} confirmed={edgeConfirmed}
          error={edgeError} busy={busy} busyEngine={busyEngine} background={background} enlarged={enlarged}
          onAnalyze={() => runEdge("analyze")} onPreview={() => runEdge("preview")} onToggle={toggleEdge}
          onConfirm={value => { if (!busy && !requestRef.current) { setEdgeConfirmed(value); setEdgePreview(null); setEdgeError(""); clearMicro(); } }} />
        <MicroPanel gap={gapContext(result, edgePreview, edgeSelected)} analysis={microAnalysis} preview={microPreview}
          selected={microSelected} confirmed={microConfirmed} error={microError} busy={busy} busyEngine={busyEngine}
          background={background} enlarged={enlarged} onAnalyze={() => runMicro("micro_analyze")}
          onPreview={() => runMicro("micro_preview")} onToggle={toggleMicro}
          onConfirm={value => { if (!busy && !requestRef.current) { setMicroConfirmed(value); setMicroPreview(null); setMicroError(""); resetDecontam(); } }} />
        <DecontamPanel contexts={decontamContexts} stage={decontamStage} analysis={decontamAnalysis} preview={decontamPreview}
          opaque={decontamOpaque} confirmed={decontamConfirmed} error={decontamError} busy={busy} busyEngine={busyEngine}
          background={background} enlarged={enlarged}
          onStage={value=>{if(!busy&&!requestRef.current){clearDecontam();setDecontamStage(value);}}}
          onOpaque={value=>{if(!busy&&!requestRef.current){clearDecontam();setDecontamOpaque(value);}}}
          onConfirm={value=>{if(!busy&&!requestRef.current){setDecontamConfirmed(value);setDecontamPreview(null);setDecontamError("");}}}
          onAnalyze={()=>runDecontam("decontam_analyze")} onPreview={()=>runDecontam("decontam_preview")} />
        <GlassPanel baseline={result} material={glassMaterial} review={glassReview} error={glassError} busy={busy} busyEngine={busyEngine}
          enlarged={enlarged} onMaterial={value=>{if(!busy&&!requestRef.current){setGlassMaterial(value);setGlassReview(null);setGlassError("");}}}
          onReview={runGlassReview} />
        <EnhancementPanel baseline={result} material={enhanceMaterial} refine={enhanceRefine} review={enhanceReview}
          error={enhanceError} busy={busy} busyEngine={busyEngine} enlarged={enlarged}
          onMaterial={value=>{if(!busy&&!requestRef.current){setEnhanceMaterial(value);setEnhanceRefine(false);setEnhanceReview(null);setEnhanceError("");}}}
          onRefine={value=>{if(!busy&&!requestRef.current&&enhanceMaterial==="opaque"){setEnhanceRefine(value);setEnhanceReview(null);setEnhanceError("");}}}
          onReview={runEnhancement} />
        <div style={{ ...card, marginTop: 12 }}>
          <h3 style={{ marginTop: 0 }}>قياسات Sharp وU2NETP</h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
            <Metric label="زمن الطلب الكامل" value={ms(result.metadata.total_request_ms)} />
            <Metric label="زمن المقارنة" value={ms(result.metadata.total_elapsed_ms)} />
            <Metric label="RSS قبل المقارنة" value={mb(result.metadata.memory_before?.rss_bytes)} />
            <Metric label="RSS بعد المقارنة" value={mb(result.metadata.memory_after?.rss_bytes)} />
            <Metric label="النقاط المخصومة" value={result.metadata.points_charged ?? "—"} />
            <Metric label="رسوم مزودي AI (USD)" value={result.metadata.ai_provider_cost_usd ?? "—"} />
          </div>
          {birefnetResult && <>
            <h3>قياسات BiRefNet المستقلة</h3>
            <p style={{ ...subdued, color: "#166534" }}>بصمة SHA-256 للصورة الأصلية وحجمها متطابقان مع المقارنة الأساسية.</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
              <Metric label="زمن الطلب الكامل" value={ms(birefnetResult.metadata.total_request_ms)} />
              <Metric label="زمن المعالجة والفحص" value={ms(birefnetResult.metadata.total_elapsed_ms)} />
              <Metric label="RSS قبل" value={mb(birefnetResult.metadata.memory_before?.rss_bytes)} />
              <Metric label="RSS بعد" value={mb(birefnetResult.metadata.memory_after?.rss_bytes)} />
              <Metric label="النقاط المخصومة" value={birefnetResult.metadata.points_charged ?? "—"} />
              <Metric label="رسوم مزودي AI (USD)" value={birefnetResult.metadata.ai_provider_cost_usd ?? "—"} />
            </div>
          </>}
          <p style={subdued}>قياسات RSS وCPU تخص عملية الخادم؛ ليست ذروة الذاكرة أو فاتورة الاستضافة. عدم وجود رسوم AI لا يعني انعدام تكاليف المعالجة والاستضافة.</p>
          <details><summary style={{ cursor: "pointer" }}>التقرير الكامل (بدون بيانات الصور Base64)</summary><pre dir="ltr" style={{ background: "#f3f6f9", padding: 12, fontSize: 11, whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 480, overflow: "auto" }}>{JSON.stringify(report, null, 2)}</pre></details>
        </div>
          </div>
        </details>
      </section>}
    </>}
  </main>;
}
