"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "../../../lib/supabase/client";
import { evaluateSmartVision, SMART_VISION_VERSION } from "../../../lib/templates/smart-vision-engine";

const VERSION = "1.2.0";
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
  const [busyEngine, setBusyEngine] = useState(null);
  const [error, setError] = useState("");
  const requestRef = useRef(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    async function load() {
      setAccess("loading"); setLoadError(""); setProducts([]); setProductId(""); setManualId(""); setResult(null); setError(""); setBiRefNetResult(null); setBiRefNetError("");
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

  function clearComparison() { setResult(null); setError(""); setBiRefNetResult(null); setBiRefNetError(""); }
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
      <h1 style={{ fontSize: 25, margin: "5px 0" }}>مختبر جودة عزل المنتجات</h1>
      <p style={subdued}>مختبر تجريبي للسوبر أدمن — مقارنة مستقلة، لا ينتج إعلاناً نهائياً ولا يختار محركاً فائزاً تلقائياً.</p>
    </header>
    {access === "loading" && <section style={card} role="status">جاري التحقق من صلاحيات الحساب…</section>}
    {(access === "denied" || access === "error") && <section style={card} role="alert"><p>{loadError || "المختبر متاح لحساب سوبر أدمن نشط فقط. تأكد من تسجيل الدخول."}</p><button style={action} onClick={() => setReload(n => n + 1)}>إعادة التحقق</button></section>}
    {access === "allowed" && <>
      <form onSubmit={run} style={{ ...card, display: "grid", gap: 12 }}>
        <label>المنتج من متاجرك<select style={field} value={productId} disabled={busy} onChange={e => { setProductId(e.target.value); setManualId(""); clearComparison(); }}><option value="">اختر المنتج</option>{products.map(p => <option key={p.id} value={p.id}>{p.name || "منتج بدون اسم"}{p.shop_name ? ` — ${p.shop_name}` : ""}</option>)}</select></label>
        {loadError && <div style={{ color: "#92400e", fontSize: 13 }} role="status">{loadError}</div>}
        <details><summary style={{ cursor: "pointer", fontSize: 13 }}>إدخال معرف المنتج يدوياً (اختياري)</summary><input aria-label="معرف المنتج" style={{ ...field, marginTop: 8 }} dir="ltr" value={manualId} disabled={busy} onChange={e => { setManualId(e.target.value); clearComparison(); }} placeholder="Product UUID" /><p style={subdued}>المعرف اليدوي له الأولوية. تعرض القائمة حتى 200 منتج ضمن المتاجر المملوكة لحسابك، ولا يتجاوز الإدخال اليدوي صلاحيات الخادم.</p></details>
        <label>إصدار القالب التجريبي<select style={field} value={draftId} disabled={busy} onChange={e => { setDraftId(e.target.value); clearComparison(); }}>{DRAFTS.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
        <button type="submit" disabled={busy || !UUID.test((manualId.trim() || productId).trim())} style={{ ...primary, opacity: busy || !UUID.test((manualId.trim() || productId).trim()) ? .55 : 1 }}>{busyEngine === "baseline" ? "جاري مقارنة محركات العزل…" : "تشغيل مقارنة Sharp وU2NETP"}</button>
        <button type="button" onClick={runBiRefNet} disabled={busy || !result} style={{ ...action, minHeight: 48, fontWeight: 700, opacity: busy || !result ? .55 : 1 }}>{busyEngine === "birefnet" ? "جاري اختبار BiRefNet…" : "اختبار BiRefNet 512 بشكل مستقل"}</button>
        <p style={{ ...subdued, margin: 0 }}>شغّل المقارنة الأساسية أولاً، ثم BiRefNet. يتحقق المختبر من تطابق بصمة الصورة الأصلية بين الطلبين. لا تُشغّل المحركات في طلب واحد.</p>
        <p style={{ ...subdued, margin: 0 }}>المقارنة تستخدم صورة المنتج المحفوظة. لا يتم رفع صورة جديدة أو تعديل بيانات المنتج. لا تستخدم OpenAI أو Runway ولا تخصم نقاطاً.</p>
      </form>
      {busy && <p role="status" style={subdued}>الطلب قيد التنفيذ. لا تغلق الصفحة أو تكرر الطلب.</p>}
      {error && <div role="alert" style={{ ...card, color: "#a12620", marginTop: 12, overflowWrap: "anywhere" }}>{error}</div>}
      {birefnetError && <div role="alert" style={{ ...card, color: "#a12620", marginTop: 12, overflowWrap: "anywhere" }}>BiRefNet: {birefnetError}</div>}
      {result && <section style={{ marginTop: 20 }}>
        <h2 style={{ fontSize: 20, marginBottom: 5 }}>نتائج المقارنة: {result.product.name || "المنتج"}</h2>
        <p style={subdued}>المعاينات قد تكون مصغرة؛ اجتياز الفحص التقني لا يعني أن القص سليم بصرياً. راجع حدود المنتج والكتابة والشفافية على كل خلفية.</p>
        <SmartVisionPanel advice={smartVision} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
          {[ ["checker", "شبكة الشفافية"], ["white", "خلفية بيضاء"], ["dark", "خلفية داكنة"] ].map(([key, label]) => <button key={key} type="button" aria-pressed={background === key} onClick={() => setBackground(key)} style={{ ...action, background: background === key ? "#e3f3e9" : "#fff", borderColor: background === key ? "#166534" : "#bfcbd8" }}>{label}</button>)}
          <button type="button" aria-pressed={enlarged} onClick={() => setEnlarged(v => !v)} style={action}>{enlarged ? "احتواء المعاينة" : "فحص بالحجم المتاح"}</button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", gap: 12 }}>
          <article style={card}><h3 style={{ margin: "0 0 8px", fontSize: 17 }}>الصورة الأصلية</h3><p style={{ ...subdued, marginTop: 0 }}>مرجع المقارنة</p><Preview image={result.original.display_image} label="الصورة الأصلية" background={background} enlarged={enlarged} /><p style={subdued}>أبعاد المصدر: <span dir="ltr">{dims(result.original.display_image?.source_width, result.original.display_image?.source_height)}</span></p></article>
          {candidates.map(c => <Candidate key={c.engine} candidate={c} background={background} enlarged={enlarged} />)}
        </div>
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
      </section>}
    </>}
  </main>;
}
