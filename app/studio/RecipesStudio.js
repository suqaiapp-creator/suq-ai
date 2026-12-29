"use client";
/*
 * استوديو الوصفات الإبداعية (تجريبي، للسوبر أدمن فقط): نفس خط الاستوديو المتكامل لكن بمحرك الوصفات (خلفيات/إضاءة/ظلال/انعكاسات/لقطات).
 * كل الرسم والتصدير على جهاز المستخدم (Canvas + WebCodecs). V3 والاستوديو المتكامل يبقيان كما هما كاحتياطي.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { buildBrowserAd, preflight, analyzeFull, FORMATS, releaseBlurPool } from "../../lib/studio/recipes/browser";
import { CATEGORIES, categoryLabel } from "../../lib/studio/analysis/product";
import { exportSceneVideo, exportSupport } from "../../lib/studio/scene/export";
import { saveProject, snapshotBlob, listProjects, deleteProject } from "../../lib/studio/projects/client";
import { reasonText } from "../../lib/studio/voice/engines/device";
import { createClient } from "../../lib/supabase/client";

const FMT = [["1:1", "1:1"], ["4:5", "4:5"], ["9:16", "9:16"], ["16:9", "16:9"]];
const T = {
  ar: { title: "استوديو الوصفات (تجريبي للسوبر أدمن)", sub: "محرك خلفيات وإضاءة وظلال وانعكاسات يعمل على جهازك. التصميم الحالي يبقى احتياطاً.", name: "اسم المنتج", sub2: "سطر وصف (اختياري)",
    lang: "لغة الإعلان", size: "المقاس", dur: "المدة", opt: "التصميم", optM: "التصاميم المقترحة لمنتجك", mTitle: "إنشاء إعلان", mSub: "نحلل منتجك مجاناً على جهازك ونقترح تصاميم مناسبة، ثم تصدّر صورة أو فيديو وتحفظه في مشاريعك.", dxT: "تفاصيل التصدير (تشخيص)", dxHint: "الملف خرج من التطبيق بالمقاس أعلاه. إن اختلف المقاس عند فحصه خارج التطبيق فقارن «البصمة» بـ shasum -a 256 على الملف المستلم: تطابقها = لم يتغير الملف، واختلافها = عدّله ما بعد التصدير (إرسال/مشاركة/تطبيق). للحفظ بلا ضغط استخدم «حفظ إلى الملفات».", dxBad: "الملف تغيّر في الذاكرة قبل التسليم. أعد التصدير.", stageSrv: "تعذر تجهيز صورة المنتج على الخادم (المرحلة 1 من 3). قد تكون الصورة كبيرة أو الاتصال ضعيفاً.", stageDl: "تعذر تنزيل صورة المنتج المقصوصة (المرحلة 2 من 3). تحقق من الاتصال.", stageDec: "تعذر فتح الصورة المقصوصة على هذا الجهاز (المرحلة 3 من 3).", retry: "إعادة المحاولة (لا حاجة لإعادة إضافة المنتج أو تأكيد المسؤولية)", respTitle: "تأكيد المسؤولية", respText: "بعض معلومات المنتج غير مكتملة أو لم يتم التحقق منها بشكل كافٍ. يمكنك المتابعة بعد تأكيد مسؤوليتك عن صحة معلومات المنتج ومشروعيته.", respBtn: "أؤكد المسؤولية ويمكنني المتابعة", respBusy: "جاري الحفظ...", allMine: "كل مشاريعي", prepAuto: "جاري تجهيز منتجك وتحليله…", prepare: "جهّز المنتج", preparing: "جاري قص المنتج…", play: "▶ معاينة", stop: "⏹ إيقاف", music: "موسيقى ومؤثرات",
    img: "تصدير صورة", vid: "تصدير فيديو", busyV: "جاري تصدير الفيديو", save: "حفظ / مشاركة", res: "الدقة الفعلية", mb: "الحجم", noProduct: "اختر منتجاً أولاً.", needResp: "هذا المنتج يحتاج تأكيد مسؤولية في الوضع الكلاسيكي أولاً.",
    unsup: "هذا الجهاز لا يستطيع تصدير هذا المقاس كفيديو كامل:", expBad: "تعذر التصدير:", okSup: "التصدير مدعوم لهذا المقاس على جهازك", checking: "جاري فحص دعم الجهاز…", sec: "ث", mine: "مشاريعي المحفوظة", saveAcc: "حفظ في حسابي", saving: "جاري الحفظ", saved: "تم الحفظ في حسابك", dup: "هذا الفيديو محفوظ مسبقاً (لم يُكرَّر)", open: "فتح للتعديل", dl: "تنزيل / مشاركة", del: "حذف", delSure: "حذف هذا المشروع نهائياً؟", none: "لا مشاريع محفوظة بعد", usage: "المساحة", of: "من", video_too_large: "حجم الفيديو أكبر من الحد المسموح", invalid_file_type: "الملف المرفوع ليس بالصيغة المتوقعة؛ لم يُحفظ", src_too_large: "صورة المنتج كبيرة جداً للحفظ", upload_failed: "انقطع رفع الملفات؛ مشروعك السابق سالم، أعد المحاولة", files_missing: "لم تكتمل الملفات المرفوعة؛ أعد المحاولة", upload_busy: "هناك رفع سابق غير مكتمل؛ انتظر دقائق ثم أعد المحاولة", snapFail: "تعذر تحميل صورة المنتج المحفوظة مع المشروع؛ تحقق من الاتصال وأعد المحاولة", snapMissing: "صورة المنتج الأصلية لهذا المشروع غير متوفرة. إن تابعت سيُستخدم صورة المنتج الحالية وقد يختلف شكل الإعلان عن النسخة المحفوظة. هل تتابع؟", too_many_projects: "وصلت للحد الأقصى من المشاريع؛ احذف مشروعاً قديماً", storage_full: "مساحة التخزين ممتلئة؛ احذف مشروعاً قديماً", product_not_yours: "هذا المنتج ليس لمحلك", an: "تحليل المنتج", anCat: "الفئة", anConfirm: "تأكيد الفئة", anColors: "الألوان", anQ: "جودة الصورة", anFeat: "ميزات من وصفك (اضغط لإضافتها)", desc: "وصف المنتج (اختياري، لاقتراح الميزات)", anLong: "عبارات أطول من الشارة (قصّرها يدوياً):", advisory: "تحتاج أن تكون صحيحة وقابلة للإثبات", good: "لا ملاحظات على الصورة", silent: "تصدير فيديو صامت", silentWarn: "ترميز الصوت AAC غير مدعوم في هذا المتصفح. يمكنك تصدير الفيديو بدون صوت (لن تُضاف موسيقى). الصورة والمقاس والدقة بلا تغيير.", silentOk: "أوافق على تصدير فيديو بدون صوت", steps: ["قص المنتج على السيرفر", "تحميل الصورة", "بناء التصميم"], feat: "ميزة", price: "السعر", oldPrice: "السعر القديم", dropped: "لم تتسع كل الميزات في الشريط فظهر بعضها فقط.", exporting: "لا تغلق الصفحة أثناء التصدير", critical: "تنبيه: القص يلامس حافة الصورة؛ قد يظهر المنتج مقطوعاً. صورة أوضح أفضل." },
  en: { title: "Recipes studio (experimental, super admin)", sub: "Backgrounds, lighting, shadows and reflections engine running on your device. The current design stays as fallback.", name: "Product name", sub2: "Tagline (optional)",
    lang: "Ad language", size: "Size", dur: "Duration", opt: "Design", optM: "Suggested designs for your product", mTitle: "Create an ad", mSub: "We analyze your product for free on your device and suggest fitting designs; then export an image or video and save it to your projects.", dxT: "Export details (diagnostics)", dxHint: "The file left the app at the size above. If a different size shows when inspected outside the app, compare the fingerprint with shasum -a 256 on the received file: equal = file unchanged, different = modified after export (send/share/app). To save without compression use “Save to Files”.", dxBad: "The file changed in memory before delivery. Please re-export.", stageSrv: "Could not prepare the product image on the server (stage 1 of 3). The photo may be large or the connection weak.", stageDl: "Could not download the cut-out image (stage 2 of 3). Check your connection.", stageDec: "Could not open the cut-out image on this device (stage 3 of 3).", retry: "Retry (no need to re-add the product or re-confirm responsibility)", respTitle: "Responsibility confirmation", respText: "Some product information is incomplete or not fully verified. You can continue after confirming you are responsible for the accuracy and legality of the product information.", respBtn: "I confirm responsibility and want to continue", respBusy: "Saving...", allMine: "All my projects", prepAuto: "Preparing and analyzing your product…", prepare: "Prepare product", preparing: "Cutting out the product…", play: "▶ Preview", stop: "⏹ Stop", music: "Music & effects",
    img: "Export image", vid: "Export video", busyV: "Exporting video", save: "Save / Share", res: "Actual resolution", mb: "Size", noProduct: "Choose a product first.", needResp: "This product needs a responsibility confirmation in classic mode first.",
    unsup: "This device cannot export this size as a full video:", expBad: "Export failed:", okSup: "Export is supported for this size on your device", checking: "Checking device support…", sec: "s", mine: "My saved projects", saveAcc: "Save to my account", saving: "Saving", saved: "Saved to your account", dup: "This video is already saved (not duplicated)", open: "Open to edit", dl: "Download / Share", del: "Delete", delSure: "Delete this project permanently?", none: "No saved projects yet", usage: "Storage", of: "of", video_too_large: "Video exceeds the allowed size", invalid_file_type: "Uploaded file is not the expected format; not saved", src_too_large: "Product image is too large to save", upload_failed: "Upload was interrupted; your previous project is safe, please retry", files_missing: "Uploaded files were incomplete; please retry", upload_busy: "A previous upload is still pending; wait a few minutes and retry", snapFail: "Could not load the product image saved with this project; check your connection and retry", snapMissing: "The original product image for this project is unavailable. If you continue, the current product image will be used and the ad may look different from the saved version. Continue?", too_many_projects: "Project limit reached; delete an old one", storage_full: "Storage is full; delete an old project", product_not_yours: "This product is not in your shop", an: "Product analysis", anCat: "Category", anConfirm: "Confirm category", anColors: "Colors", anQ: "Photo quality", anFeat: "Features from your description (tap to add)", desc: "Product description (optional, to suggest features)", anLong: "Phrases too long for a badge (shorten manually):", advisory: "must be true and provable", good: "No photo issues", silent: "Export silent video", silentWarn: "AAC audio encoding is not supported in this browser. You can export the video without sound (no music). Image, size and resolution are unchanged.", silentOk: "I agree to export a video without sound", steps: ["Cutting out the product", "Loading image", "Building design"], feat: "Feature", price: "Price", oldPrice: "Old price", dropped: "Not all features fit the strip; only some are shown.", exporting: "Keep this page open while exporting", critical: "Warning: the cutout touches the image edge and may look cropped. A clearer photo is better." },
};
const T2 = { ar: { more: "اقترح تصاميم أخرى", moreHint: "٣ تصاميم جديدة تختلف بالتكوين والإضاءة والحركة", round: "المجموعة", brandT: "هوية متجرك داخل الإعلان", bLogo: "الشعار", bName: "اسم المتجر", bPrice: "السعر والخصم", bOrder: "زر اطلب الآن", bPhone: "رقم الهاتف", bWa: "واتساب", bSocial: "إنستغرام", bWeb: "الموقع", exhaust: "انتهت التصاميم الجديدة لهذا المنتج — هذه أقدم تصاميم عُرضت لك، والضغط التالي يبدأ جولة جديدة.", bNote: "بيانات التواصل لا تظهر إلا إذا فعّلتها. الفيديوهات المصدَّرة سابقاً لا تتغير." },
  en: { more: "Suggest other designs", moreHint: "3 new designs that differ in composition, lighting and motion", round: "Set", brandT: "Your shop identity in the ad", bLogo: "Logo", bName: "Shop name", bPrice: "Price & discount", bOrder: "Order button", bPhone: "Phone", bWa: "WhatsApp", bSocial: "Instagram", bWeb: "Website", exhaust: "No new designs left for this product — these are the oldest ones you saw; the next press starts a new round.", bNote: "Contact details only show if you enable them. Previously exported videos do not change." } };
const BKEYS = [["logo", "bLogo"], ["name", "bName"], ["price", "bPrice"], ["order", "bOrder"], ["phone", "bPhone"], ["whatsapp", "bWa"], ["social", "bSocial"], ["website", "bWeb"]];
const BDEF = { logo: true, name: true, price: true, order: true, phone: false, whatsapp: false, social: false, website: false };
const card = { background: "#fff", border: "1px solid #D3E2D6", borderRadius: 16, padding: 14, marginTop: 12 };
const h2 = { fontSize: 15, margin: "0 0 8px", fontWeight: 700 };
const inp = { width: "100%", padding: 12, borderRadius: 12, border: "1px solid #C6D8CA", fontSize: 16, marginTop: 6, boxSizing: "border-box", background: "#fff", color: "#0C2A1E" };
const btn = { boxShadow: "0 2px 0 #D9AE45", display: "block", width: "100%", minHeight: 48, padding: 13, borderRadius: 14, border: 0, background: "#0E5A3F", color: "#fff", fontWeight: 700, fontSize: 16, marginTop: 10, cursor: "pointer" };
const alt = { background: "#E6F0E8", color: "#0E5A3F", boxShadow: "none" };
const seg = { display: "flex", gap: 6, background: "#E6F0E8", padding: 4, borderRadius: 12, marginTop: 6, flexWrap: "wrap" };
const sb = (on) => ({ flex: 1, minHeight: 40, padding: "8px 6px", border: 0, borderRadius: 9, fontWeight: 700, fontSize: 13.5, cursor: "pointer", background: on ? "#fff" : "transparent", color: on ? "#0E5A3F" : "#56705F" });
const REASONS = { ar: { no_webcodecs: "المتصفح لا يدعم WebCodecs", no_h264_encoder: "لا يوجد مرمّز H.264 لهذا المقاس", no_audio_encoder: "لا يوجد مرمّز صوت AAC (أوقف الموسيقى لفيديو صامت أو جرّب Safari/Chrome حديث)", support_check_failed: "تعذر فحص الدعم" },
  en: { no_webcodecs: "Browser lacks WebCodecs", no_h264_encoder: "No H.264 encoder for this size", no_audio_encoder: "No AAC audio encoder (turn music off for a silent video, or try a recent Safari/Chrome)", support_check_failed: "Support check failed" } };
const ERR = { ar: { video_too_large: "حجم الفيديو أكبر من حد التخزين الحالي. نزّله على جهازك بدل الحفظ، أو اختر مدة أقصر.", export_size_mismatch: "الملف الناتج بمقاس مختلف عن المطلوب، لم يُسلَّم. جرّب مقاساً آخر.", export_invalid: "فشل فحص ملف الفيديو بعد التصدير. أعد المحاولة.", aborted: "أُلغي التصدير.", image_load_failed: "تعذر تحميل صورة المنتج.", render_failed: "تعذر تجهيز المنتج على السيرفر. أعد المحاولة.", QuotaExceededError: "ذاكرة الجهاز لا تكفي لهذا المقاس. جرّب مدة أقصر أو مقاساً أصغر.", EncodingError: "تعذر ترميز الفيديو على هذا الجهاز.", NotSupportedError: "الجهاز لا يدعم هذا الإعداد." },
  en: { video_too_large: "The video is larger than the current storage limit. Download it to your device instead of saving, or choose a shorter duration.", export_size_mismatch: "The output size differs from the requested one; it was not delivered. Try another size.", export_invalid: "The exported video failed validation. Please retry.", aborted: "Export cancelled.", image_load_failed: "Could not load the product image.", render_failed: "Could not prepare the product on the server. Please retry.", QuotaExceededError: "Not enough device memory for this size. Try a shorter duration or smaller size.", EncodingError: "Video encoding failed on this device.", NotSupportedError: "This device does not support that setting." } };
const friendly = (m, lang) => { const L = ERR[lang]; const k = Object.keys(L).find((x) => String(m).includes(x)); return k ? L[k] : (lang === "en" ? "Something went wrong: " : "حدث خطأ: ") + String(m).slice(0, 90); };
const canvasToBlob = (c, type = "image/png") => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("blob_failed"))), type));

export default function RecipesStudio({ productId, product, shareOrSave, uiLang = "ar", setProductId, merchant = false, userId = null, shopId = null, shop = null }) {
  const t = { ...T[uiLang === "en" ? "en" : "ar"], ...T2[uiLang === "en" ? "en" : "ar"] };
  const supabase = useMemo(() => createClient(), []);
  const [needResp, setNeedResp] = useState(false), [respBusy, setRespBusy] = useState(false);
  const [lang, setLang] = useState(uiLang === "en" ? "en" : "ar");
  const [format, setFormat] = useState("1:1");
  const [dur, setDur] = useState(10);
  const [optIdx, setOptIdx] = useState(0);
  const [seen, setSeen] = useState([]), [styles, setStyles] = useState(null), [bShow, setBShow] = useState(BDEF), [logoBmp, setLogoBmp] = useState(null);
  const stylesRef = useRef(null); // ثلاثية الأنماط الحالية كما بُنيت فعلاً (تُحفظ مع المشروع)
  useEffect(() => { // شعار المتجر الحالي (رابط موقّع قصير العمر، للمالك فقط) — قراءة فقط بلا أي تغيير في قاعدة البيانات
    if (!merchant || !shopId) return; let off = false;
    (async () => { try { const j = await (await fetch("/api/shop/logo", { cache: "no-store" })).json(); if (!j?.logo_url) return; const bmp = await createImageBitmap(await (await fetch(j.logo_url)).blob()); if (!off) setLogoBmp(bmp); } catch {} })();
    return () => { off = true; };
  }, [merchant, shopId]);
  const brand = useMemo(() => (merchant && shop ? { name: shop.name || "", logo: logoBmp, phone: shop.phone || "", whatsapp: shop.whatsapp || "", instagram: shop.instagram || "", website: shop.website || "", show: bShow } : null), [merchant, shop, logoBmp, bShow]);
  const [f, setF] = useState({ title: "", sub: "", f1: "", f2: "", f3: "", price: "", oldPrice: "" });
  const [projects, setProjects] = useState(null);
  const [savedId, setSavedId] = useState(null);
  const [saveStep, setSaveStep] = useState(-1);
  const [pending, setPending] = useState(null);
  const [snapOf, setSnapOf] = useState(null); // مشروع مفتوح من لقطته المحفوظة: معرّف منتجه الأصلي
  const [desc, setDesc] = useState("");
  const [forceCat, setForceCat] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [prepStep, setPrepStep] = useState(-1);
  const [silentOk, setSilentOk] = useState(false);
  const [audioFail, setAudioFail] = useState(false);
  const guard = useRef(false);
  const [cut, setCut] = useState(null);
  const [built, setBuilt] = useState(null);
  const [busy, setBusy] = useState("");
  const [prog, setProg] = useState(0);
  const [err, setErr] = useState(""), [canRetry, setCanRetry] = useState(false);
  const [music, setMusic] = useState(true);
  const [previewing, setPreviewing] = useState(false);
  const [sup, setSup] = useState(null);
  const [supSilent, setSupSilent] = useState(null);
  const [out, setOut] = useState({ image: null, video: null });
  const canvasRef = useRef(null), rafRef = useRef(0);
  const reset = () => setOut({ image: null, video: null, saved: null });

  useEffect(() => { setSavedId(null); setSnapOf(null); setCut(null); setBuilt(null); reset(); setErr(""); setF({ title: product?.name || "", sub: "", f1: "", f2: "", f3: "", price: product?.price != null ? String(+Number(product.price).toFixed(2)) : "", oldPrice: "" }); setSilentOk(false); setAudioFail(false); setDesc(String(product?.description || "").slice(0, 400)); setForceCat(null); setAnalysis(null); setNeedResp(false); setSeen([]); setStyles(null); setOptIdx(0); }, [productId]); // eslint-disable-line

  // فحص دعم التصدير لكل مقاس فعلياً على هذا الجهاز (بدون تخفيض صامت للدقة)
  useEffect(() => { let off = false; setSup(null); setSupSilent(null); const [W, H] = FORMATS[format]; exportSupport(W, H, { needAudio: music && !audioFail }).then(async (r) => { if (off) return; setSup(r); setSupSilent(r.ok ? null : r.reason === "no_audio_encoder" ? await exportSupport(W, H, { needAudio: false }) : null); }); return () => { off = true; }; }, [format, music, audioFail]);

  const [autoPrep, setAutoPrep] = useState(0);
  const loadProjects = () => listProjects().then((r) => setProjects(r)).catch(() => setProjects({ items: [], usage: { projects: 0, bytes: 0 }, limits: { maxProjects: 30, maxTotalBytes: 629145600 }, error: true }));
  useEffect(() => { loadProjects(); }, []);
  const applyProject = (it, prep = true) => { const p = it.project; setLang(p.lang); setFormat(p.format); setDur(p.dur); setOptIdx(p.optIdx || 0); setStyles(Array.isArray(p.styles) && p.styles.length >= 3 ? p.styles : null); setSeen(Array.isArray(p.seen) ? p.seen : []); setBShow({ ...BDEF, ...(p.brandShow || {}) }); setMusic(!!p.music); setForceCat(p.forceCat || null); setDesc(p.desc || ""); setF({ title: p.title || "", sub: p.sub || "", f1: p.features?.[0] || "", f2: p.features?.[1] || "", f3: p.features?.[2] || "", price: p.price || "", oldPrice: p.oldPrice || "" }); setSavedId(it.id); reset(); setSilentOk(false); setAudioFail(false); if (prep) { setSnapOf(null); setAutoPrep((n) => n + 1); } window.scrollTo?.({ top: 0, behavior: "smooth" }); };
  async function openProject(it) {
    if (it.src_url) { // نفس صورة المنتج وقت الإنشاء: لقطة محفوظة، بلا إعادة قص ولا اعتماد على صورة المنتج الحالية
      try { setErr(""); setBusy("prep"); const bmp = await createImageBitmap(await (await fetch(it.src_url)).blob()); applyProject(it, false); setCut(bmp); setSnapOf({ id: it.project.product?.id || null, image_url: it.project.product?.image_url || null }); }
      catch (e) { setErr(t.snapFail); } finally { setBusy(""); } // فشل التحميل (شبكة): لا بديل صامت بصورة المنتج الحالية؛ يعيد التاجر المحاولة
      return;
    }
    // اللقطة الأصلية غير متوفرة: لا نستبدلها بصورة المنتج الحالية بصمت؛ نطلب موافقة صريحة لأن الإعلان قد يختلف
    if (!window.confirm(t.snapMissing)) return;
    const pid = it.project.product?.id; if (pid && pid !== productId && setProductId) { setPending(it); setProductId(pid); } else applyProject(it);
  }
  useEffect(() => { if (pending && productId === pending.project.product?.id) { applyProject(pending); setPending(null); } }, [productId, pending]); // eslint-disable-line
  useEffect(() => { if (autoPrep > 0) prepare(); }, [autoPrep]); // eslint-disable-line
  // مسار التاجر: بعد اختيار المنتج يُجهَّز ويُحلَّل تلقائياً (محلي مجاني) دون ضغط إضافي؛ لا يعمل عند فتح مشروع محفوظ أو إن كان التجهيز جارياً
  const autoFor = useRef(null), openParam = useRef((() => { try { return new URLSearchParams(window.location.search).get("project") || ""; } catch { return ""; } })());
  useEffect(() => { if (!merchant || !productId || openParam.current || autoFor.current === productId) return; autoFor.current = productId; setAutoPrep((n) => n + 1); }, [merchant, productId]); // eslint-disable-line
  useEffect(() => { // فتح مشروع من «مشاريعي» عبر ?project=
    if (!openParam.current || !projects?.items) return; const it = projects.items.find((x) => x.id === openParam.current); openParam.current = ""; try { const u = new URL(window.location.href); u.searchParams.delete("project"); window.history.replaceState({}, "", u.pathname + (u.search || "")); } catch {}
    if (it) openProject(it);
  }, [projects]); // eslint-disable-line
  const thumbBlob = async () => { const { ad, W, H } = built, sc = 480 / W, c = document.createElement("canvas"); c.width = 480; c.height = Math.round(H * sc); const full = document.createElement("canvas"); full.width = W; full.height = H; ad.poster(full.getContext("2d")); c.getContext("2d").drawImage(full, 0, 0, c.width, c.height); full.width = 0; return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("blob_failed"))), "image/jpeg", 0.82)); };
  async function saveToAccount() {
    if (guard.current || !out.video || !built) return; guard.current = true; setErr(""); setSaveStep(0);
    try {
      const thumb = await thumbBlob(), src = await snapshotBlob(cut), pid = snapOf ? snapOf.id : productId;
      const project = { product: { id: pid, image_url: (snapOf ? snapOf.image_url : product?.image_url) || null }, title: f.title, sub: f.sub, desc, lang, format, dur, optIdx, forceCat, styles: stylesRef.current, seen, brandShow: brand ? bShow : null, features: [f.f1, f.f2, f.f3], price: f.price, oldPrice: f.oldPrice, music: music && !out.video.silent, silent: !!out.video.silent, W: built.W, H: built.H, seconds: built.ad.total };
      const r = await saveProject({ video: out.video.blob, thumb, src, project, replaceId: savedId, onStep: setSaveStep });
      setSavedId(r.id); setOut((o) => ({ ...o, saved: r.duplicate ? "dup" : "ok" })); loadProjects();
    } catch (e) { setErr(t[e.code] || friendly(e.message || e, uiLang === "en" ? "en" : "ar")); } finally { setSaveStep(-1); guard.current = false; }
  }
  async function shareProject(it) { try { const b = await (await fetch(it.video_url)).blob(); await shareOrSave(b, "zahla-" + it.id.slice(0, 8) + ".mp4", "video/mp4"); } catch (e) { setErr(friendly(e.message || e, uiLang === "en" ? "en" : "ar")); } }
  async function removeProject(it) { if (!window.confirm(t.delSure)) return; try { await deleteProject(it.id); if (savedId === it.id) setSavedId(null); loadProjects(); } catch (e) { setErr(t[e.code] || friendly(e.message || e, uiLang === "en" ? "en" : "ar")); } }
  async function acceptResponsibility() { // نفس إجراء الاستوديو الكلاسيكي (جدول الإقرارات الحالي وسياسة 1.0)، ثم نكمل التجهيز تلقائياً
    if (!userId || !shopId || !productId || respBusy) return; setRespBusy(true); setErr("");
    try { const { error: e } = await supabase.from("product_responsibility_acceptances").upsert({ user_id: userId, shop_id: shopId, product_id: productId, policy_version: "1.0" }, { onConflict: "user_id,product_id" }); if (e) throw e; setNeedResp(false); setRespBusy(false); setAutoPrep((n) => n + 1); }
    catch (e) { setErr(friendly(e?.message || e, uiLang === "en" ? "en" : "ar")); setRespBusy(false); }
  }
  async function prepare() {
    if (!productId) { setErr(t.noProduct); return; }
    if (guard.current) return; guard.current = true;
    setErr(""); setCanRetry(false); setBusy("prep"); setPrepStep(0); reset(); setBuilt(null); setCut(null); setSnapOf(null);
    let stage = "srv"; const T0 = Date.now(), tm = {};
    try {
      const res = await fetch("/api/studio/render", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ product_id: productId, format: "1:1", language: lang, title: f.title, show_discount: false }) });
      tm.render = Date.now() - T0; tm.status = res.status;
      const data = await res.json();
      if (res.status === 409 && data.code === "RESPONSIBILITY_ACCEPTANCE_REQUIRED") { if (merchant && userId && shopId) setNeedResp(true); else setErr(t.needResp); return; }
      if (!res.ok || !data.success || !data.cutout_url) throw new Error(data.error || "render_failed");
      setPrepStep(1); stage = "dl";
      let blob = null;
      for (let i = 0; i < 2 && !blob; i++) { try { const r = await fetch(data.cutout_url + (i ? (data.cutout_url.includes("?") ? "&" : "?") + "r=" + Date.now() : ""), { mode: "cors" }); if (!r.ok) throw new Error("http_" + r.status); blob = await r.blob(); } catch (e2) { if (i) throw e2; } }
      tm.download = Date.now() - T0; stage = "dec"; setCut(await createImageBitmap(blob)); setPrepStep(2); tm.decode = Date.now() - T0; console.info("[prepare]", JSON.stringify(tm));
    } catch (e) { const code = String(e?.message || e); const known = Object.keys(ERR[uiLang === "en" ? "en" : "ar"]).some((x) => code.includes(x)); console.info("[prepare] failed", JSON.stringify({ ...tm, stage, err: code.slice(0, 80) })); setErr(known ? friendly(code, uiLang === "en" ? "en" : "ar") : stage === "dl" ? t.stageDl : stage === "dec" ? t.stageDec : t.stageSrv); setCanRetry(true); } finally { setBusy(""); setPrepStep(-1); guard.current = false; }
  }

  useEffect(() => { if (!cut) { setAnalysis(null); return; } try { setAnalysis(analyzeFull(cut, { name: f.title || product?.name || "", category: product?.category || "", description: desc, lang, forceCategory: forceCat })); } catch { setAnalysis(null); } }, [cut, f.title, desc, lang, forceCat]); // eslint-disable-line
  const addFeature = (txt) => { const k = ["f1", "f2", "f3"].find((x) => !f[x].trim() && f[x] !== txt); if (k && ![f.f1, f.f2, f.f3].includes(txt)) { setF((p) => ({ ...p, [k]: txt })); reset(); } };
  // إعادة البناء عند تغيّر الخيار/المقاس/اللغة/المدة (الطبقات الثابتة تُبنى مرة داخل createAd)
  useEffect(() => {
    if (!cut) return; let off = false; setBusy((b) => b || "build");
    buildBrowserAd({ cut, name: f.title || product?.name || "", sub: f.sub, lang, format, optIdx, duration: dur, price: f.price.replace(/[^\d.]/g, ""), oldPrice: f.oldPrice.replace(/[^\d.]/g, ""), features: [f.f1, f.f2, f.f3].map((x) => x.trim()).filter(Boolean), currency: lang === "ar" ? "د.إ" : "AED", forceCategory: forceCat, description: desc, category: product?.category || "", seen, styles, brand: brand ? { ...brand, price: f.price.replace(/[^\d.]/g, ""), oldPrice: f.oldPrice.replace(/[^\d.]/g, ""), currency: lang === "ar" ? "د.إ" : "AED" } : null }).then((b) => { if (!off) { stylesRef.current = b.plan.options.map((o) => o.recipe); setBuilt(b); setErr(""); } }).catch((e) => !off && setErr("build_failed:" + String(e.message || e).slice(0, 100))).finally(() => !off && setBusy((b) => (b === "build" ? "" : b)));
    return () => { off = true; };
  }, [cut, lang, format, optIdx, dur, f.title, f.sub, f.f1, f.f2, f.f3, f.price, f.oldPrice, forceCat, desc, seen, styles, brand]); // eslint-disable-line

  useEffect(() => {
    cancelAnimationFrame(rafRef.current);
    const cv = canvasRef.current; if (!cv || !built || busy === "video") return;
    const { ad, W, H } = built, sc = Math.min(1, 720 / Math.max(W, H)); cv.width = Math.round(W * sc); cv.height = Math.round(H * sc);
    const full = document.createElement("canvas"); full.width = W; full.height = H; const fc = full.getContext("2d"), ctx = cv.getContext("2d"); let t0 = performance.now(), off = false;
    const draw = (s) => { fc.setTransform(1, 0, 0, 1, 0, 0); ad.frame(fc, s); ctx.drawImage(full, 0, 0, cv.width, cv.height); };
    draw(previewing ? 0 : ad.total * 0.3);
    if (previewing) { const tick = () => { if (off) return; draw(((performance.now() - t0) / 1000) % ad.total); rafRef.current = requestAnimationFrame(tick); }; rafRef.current = requestAnimationFrame(tick); }
    return () => { off = true; cancelAnimationFrame(rafRef.current); };
  }, [built, previewing, busy]);

  const critical = built && built.cq && built.cq.ok === false;
  async function exportImage() {
    setErr(""); setBusy("image");
    try { const { ad, W, H } = built, c = document.createElement("canvas"); c.width = W; c.height = H; ad.poster(c.getContext("2d")); const blob = await canvasToBlob(c); setOut((o) => ({ ...o, image: { blob, res: `${W}×${H}`, mb: +(blob.size / 1048576).toFixed(1) } })); }
    catch (e) { setErr(t.expBad + " " + friendly(e.message || e, uiLang === "en" ? "en" : "ar")); } finally { setBusy(""); releaseBlurPool(); }
  }
  async function exportVideo() {
    if (guard.current) return; guard.current = true;
    setErr(""); setBusy("video"); setProg(0); setPreviewing(false);
    const withAudio = music && !silentMode;
    try {
      const { ad, W, H, audio } = built;
      const pf = await preflight(ad, W, H); if (!pf.ok) throw new Error(uiLang === "en" ? "Assets were not ready (a frame came out blank). Nothing was exported — try again." : "الخامات ما جهزت (لقطة طلعت فاضية). ما صدّرنا شي — جرّب مرة ثانية.");
      const r = await exportSceneVideo({ plan: { W, H }, renderer: { frame: ad.frame, dispose() {} }, seconds: ad.total, fps: 30, onProgress: setProg, music: false, sfx: false, customAudio: withAudio ? (D) => audio(D) : null });
      setOut((o) => ({ ...o, video: { dx: r.diag, bytes: r.blob.size, blob: r.blob, url: URL.createObjectURL(r.blob), res: r.diag.file, secs: r.diag.check?.movieDuration ? Math.round(r.diag.check.movieDuration * 10) / 10 : ad.total, mb: r.diag.fileMB ?? +(r.blob.size / 1048576).toFixed(1), silent: !withAudio, audio: withAudio ? r.diag.audio : (uiLang === "en" ? "no sound (silent, user-approved)" : "بدون صوت (بموافقتك)"), ms: r.diag.renderMs, heap: r.diag.heapMB } }));
    } catch (e) {
      const m = String(e.message || e);
      if (withAudio && /no_audio_encoder|AacConfigError|AudioEncoder|audio/i.test(m)) { setAudioFail(true); setSilentOk(false); setErr(t.silentWarn); }
      else { const rt = reasonText(m, uiLang); setErr(rt !== m ? rt : m.startsWith("export_unsupported") ? t.unsup + " " + (REASONS[uiLang === "en" ? "en" : "ar"][m.slice(19)] || m.slice(19)) : t.expBad + " " + friendly(m, uiLang === "en" ? "en" : "ar")); }
    } finally { setBusy(""); guard.current = false; releaseBlurPool(); }
  }
  useEffect(() => () => { if (out.video?.url) URL.revokeObjectURL(out.video.url); }, [out.video]);
  useEffect(() => () => { cancelAnimationFrame(rafRef.current); releaseBlurPool(); }, []);

  const opts = built?.plan?.options || [];
  const silentMode = music && ((sup && !sup.ok && sup.reason === "no_audio_encoder" && supSilent?.ok) || audioFail);
  const canExport = sup && (sup.ok || (silentMode && (supSilent?.ok || audioFail))) && (!silentMode || silentOk);
  const ready = !!built;
  return (
    <div dir={uiLang === "en" ? "ltr" : "rtl"} data-testid="recipes-studio" style={{ paddingBottom: "calc(110px + env(safe-area-inset-bottom))" }}>
      <div style={{ ...card, background: "#FFF9E6", borderColor: "#D9AE45" }}><b style={{ fontSize: 15 }}>{merchant ? t.mTitle : t.title}</b><p style={{ margin: "4px 0 0", fontSize: 12.5, color: "#56705F" }}>{merchant ? t.mSub : t.sub}</p></div>
      {needResp && <div style={{ ...card, borderColor: "#f0d58a", background: "#fff9e6" }} role="alert"><b>{t.respTitle}</b><p style={{ fontSize: 13, lineHeight: 1.8, margin: "6px 0 10px" }}>{t.respText}</p><button style={btn} disabled={respBusy} onClick={acceptResponsibility}>{respBusy ? t.respBusy : t.respBtn}</button></div>}
      {err && <div style={{ ...card, borderColor: "#f5b5b5", color: "#b3261e" }} role="alert">{err}{canRetry && !busy && <button type="button" style={{ ...btn, marginTop: 10 }} onClick={prepare}>{t.retry}</button>}</div>}
      <div style={card}>
        <h2 style={h2}>{t.lang}</h2>
        <div style={seg}>{[["ar", "العربية"], ["en", "English"]].map(([k, l]) => <button key={k} style={sb(lang === k)} onClick={() => { setLang(k); reset(); }}>{l}</button>)}</div>
        <input style={inp} placeholder={t.name} value={f.title} onChange={(e) => { setF((p) => ({ ...p, title: e.target.value })); reset(); }} maxLength={70} />
        <input style={inp} placeholder={t.sub2} value={f.sub} onChange={(e) => { setF((p) => ({ ...p, sub: e.target.value })); reset(); }} maxLength={90} />
        <textarea style={{ ...inp, minHeight: 64, resize: "vertical" }} placeholder={t.desc} value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={400} />
        {["f1", "f2", "f3"].map((k, i) => <input key={k} style={inp} placeholder={`${t.feat} ${i + 1}`} value={f[k]} onChange={(e) => { setF((p) => ({ ...p, [k]: e.target.value })); reset(); }} maxLength={24} />)}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}><input style={inp} inputMode="decimal" placeholder={t.price} value={f.price} onChange={(e) => { setF((p) => ({ ...p, price: e.target.value })); reset(); }} maxLength={9} /><input style={inp} inputMode="decimal" placeholder={t.oldPrice} value={f.oldPrice} onChange={(e) => { setF((p) => ({ ...p, oldPrice: e.target.value })); reset(); }} maxLength={9} /></div>
        <div style={{ fontSize: 13, color: "#2E4D3D", marginTop: 10 }}>{t.size}</div>
        <div style={seg}>{FMT.map(([k, l]) => <button key={k} style={sb(format === k)} onClick={() => { setFormat(k); reset(); }}>{l}</button>)}</div>
        <div style={{ fontSize: 12.5, marginTop: 6, color: sup == null ? "#56705F" : sup.ok ? "#2E6B4A" : silentMode ? "#8a6d1d" : "#b3261e" }}>{sup == null ? t.checking : sup.ok ? "✓ " + t.okSup : silentMode ? "⚠ " + (REASONS[uiLang === "en" ? "en" : "ar"].no_audio_encoder) : "⛔ " + t.unsup + " " + (REASONS[uiLang === "en" ? "en" : "ar"][sup.reason] || sup.reason)}</div>
        <div style={{ fontSize: 13, color: "#2E4D3D", marginTop: 10 }}>{t.dur}</div>
        <div style={seg}>{[5, 10, 15, 30].map((d) => <button key={d} style={sb(dur === d)} onClick={() => { setDur(d); reset(); }}>{d} {t.sec}</button>)}</div>
        <button style={{ ...btn, opacity: busy === "prep" ? 0.6 : 1 }} disabled={!!busy || !productId} onClick={prepare}>{busy === "prep" ? `${t.steps[Math.max(0, prepStep)]} (${Math.max(0, prepStep) + 1}/3)` : cut ? t.prepare + " ↻" : t.prepare}</button>
        {busy === "build" && <div style={{ fontSize: 12.5, color: "#56705F", marginTop: 6 }}>{t.steps[2]}…</div>}
      </div>
      {analysis && <div style={card} data-testid="analysis-card">
        <h2 style={h2}>{t.an}</h2>
        <div style={{ fontSize: 13.5 }}>{t.anCat}: <b>{analysis.category.label}</b>{analysis.category.needsConfirm ? " ⚠" : ""}</div>
        {<div style={seg}>{[analysis.category.id, ...analysis.category.alternatives.map((a) => a.id), ...CATEGORIES].filter((x, i, a) => a.indexOf(x) === i).slice(0, 12).map((id) => <button key={id} style={sb((forceCat || analysis.category.id) === id)} onClick={() => { setForceCat(id); setSeen([]); setStyles(null); setOptIdx(0); reset(); }}>{categoryLabel(id, uiLang === "en" ? "en" : "ar")}</button>)}</div>}
        <div style={{ fontSize: 13.5, marginTop: 8, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>{t.anColors}: {analysis.colors.map((c) => <span key={c.hex} style={{ display: "inline-flex", gap: 4, alignItems: "center" }}><i style={{ width: 14, height: 14, borderRadius: 7, background: c.hex, display: "inline-block", border: "1px solid #0003" }} />{uiLang === "en" ? c.en : c.ar} {Math.round(c.share * 100)}%</span>)}</div>
        <div style={{ fontSize: 13.5, marginTop: 8 }}>{t.anQ}: <b>{analysis.quality.score}/100</b></div>
        {analysis.quality.issues.length === 0 ? <div style={{ fontSize: 12.5, color: "#2E6B4A" }}>✓ {t.good}</div> : analysis.quality.issues.map((i, k) => <div key={k} style={{ fontSize: 12.5, marginTop: 4, color: i.severity === "warn" ? "#8a6d1d" : "#2E4D3D" }}>{i.severity === "warn" ? "⚠ " : "• "}{i.text}</div>)}
        {analysis.features.suggested.length > 0 && <><div style={{ fontSize: 13, marginTop: 8 }}>{t.anFeat}</div><div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>{analysis.features.suggested.map((x) => <button key={x.text} style={{ ...sb(false), flex: "0 0 auto", background: "#E6F0E8", padding: "8px 12px" }} onClick={() => addFeature(x.text)}>{x.text}{x.advisory ? " ⚠" : ""}</button>)}</div></>}
        {analysis.features.tooLong.length > 0 && <div style={{ fontSize: 12, color: "#56705F", marginTop: 6 }}>{t.anLong} {analysis.features.tooLong.join(" · ")}</div>}
      </div>}
      {ready && <div style={card}>
        {opts.length > 1 && <><div style={{ fontSize: 13, color: "#2E4D3D" }}>{merchant ? t.optM : t.opt}</div><div style={seg}>{opts.map((o, i) => <button key={i} style={sb(optIdx === i)} onClick={() => { setOptIdx(i); reset(); }}>{i + 1}</button>)}</div></>}
        {opts.length > 1 && <><button type="button" data-testid="suggest-more" style={{ ...btn, ...alt, marginTop: 8 }} disabled={!!busy} onClick={() => { setSeen((s0) => (built?.plan?.exhausted ? [...(stylesRef.current || [])] : [...new Set([...s0, ...(stylesRef.current || [])])].slice(-24))); setStyles(null); setOptIdx(0); setPreviewing(false); reset(); }}>↻ {t.more}</button><div style={{ fontSize: 11.5, color: "#56705F", marginTop: 4 }}>{built?.plan?.exhausted ? <b style={{ color: "#9a5b00" }}>{t.exhaust}</b> : t.moreHint}{!built?.plan?.exhausted && seen.length ? ` · ${t.round} ${Math.floor(seen.length / 3) + 1}` : ""}</div></>}
        {brand && <div style={{ marginTop: 10 }}><div style={{ fontSize: 13, color: "#2E4D3D", fontWeight: 700 }}>{t.brandT}</div><div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>{BKEYS.map(([k, lk]) => <button key={k} type="button" style={{ ...sb(!!bShow[k]), flex: "0 0 auto", border: "1px solid #C6D8CA", padding: "8px 12px" }} onClick={() => { setBShow((b) => ({ ...b, [k]: !b[k] })); reset(); }}>{bShow[k] ? "✓ " : ""}{t[lk]}</button>)}</div><div style={{ fontSize: 11.5, color: "#56705F", marginTop: 4 }}>{t.bNote}</div></div>}
        <canvas ref={canvasRef} data-testid="recipes-canvas" style={{ width: "100%", borderRadius: 14, marginTop: 10, background: "#1b1410", display: "block" }} />
        <button style={{ ...btn, ...alt }} disabled={busy === "video"} onClick={() => setPreviewing((v) => !v)}>{previewing ? t.stop : t.play}</button>
        <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, fontSize: 13.5 }}><input type="checkbox" checked={music} onChange={(e) => { setMusic(e.target.checked); reset(); }} /> {t.music}</label>
        {critical && <div style={{ marginTop: 8, fontSize: 13, color: "#b3261e" }}>⚠ {t.critical}</div>}
        <button style={{ ...btn, ...alt, opacity: busy ? 0.6 : 1 }} disabled={!!busy} onClick={exportImage}>{busy === "image" ? "…" : t.img}</button>
        {out.image && <><div style={{ fontSize: 12.5, color: "#2E4D3D", marginTop: 4 }}>{t.res}: <b dir="ltr">{out.image.res}</b> · {t.mb}: <b dir="ltr">{out.image.mb} MB</b></div><button style={btn} onClick={() => shareOrSave(out.image.blob, "zahla-recipe.png", "image/png")}>{t.save} (PNG)</button></>}
        {silentMode && <div style={{ marginTop: 8, border: "1px solid #D9AE45", borderRadius: 12, padding: 10, fontSize: 13 }}>⚠ {t.silentWarn}<label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, fontWeight: 700 }}><input type="checkbox" checked={silentOk} onChange={(e) => setSilentOk(e.target.checked)} /> {t.silentOk}</label></div>}
        <button style={{ ...btn, opacity: busy || !canExport ? 0.6 : 1 }} disabled={!!busy || !canExport} onClick={exportVideo}>{busy === "video" ? `${t.busyV} ${Math.round(prog * 100)}%` : silentMode ? t.silent : t.vid}</button>
        {busy === "video" && <div style={{ fontSize: 12.5, color: "#56705F", marginTop: 4 }}>{t.exporting}</div>}
        {out.video && <>
          <video src={out.video.url} controls playsInline style={{ width: "100%", borderRadius: 14, marginTop: 10, background: "#000" }} />
          <div style={{ fontSize: 12.5, color: "#2E4D3D", marginTop: 4 }}>{t.res}: <b dir="ltr">{out.video.res}</b> · {out.video.secs}{t.sec} · {t.mb}: <b dir="ltr">{out.video.mb} MB</b> · <span dir="ltr">{out.video.audio}</span></div>
          <details style={{ fontSize: 12, color: "#2E4D3D", marginTop: 6 }} data-testid="export-diag"><summary style={{ cursor: "pointer" }}>{t.dxT}</summary><div dir="ltr" style={{ lineHeight: 1.7, marginTop: 4 }}>
            Canvas: {out.video.dx?.canvas} · Encoder config: {out.video.dx?.encoderConfig} · Encoder output: {out.video.dx?.encoderCoded || "n/a"} · SPS: {out.video.dx?.spsSize || "n/a"}<br />MP4 header: {out.video.dx?.check?.video ? `${out.video.dx.check.video.w}×${out.video.dx.check.video.h}` : "n/a"} · Probe: {out.video.dx?.probe} · {out.video.dx?.vcodec}<br />Bytes: {out.video.bytes} · SHA-256: {out.video.dx?.sha || "n/a"}</div><div style={{ marginTop: 4 }}>{t.dxHint}</div></details>
          <button style={btn} onClick={() => { if (out.video.blob.size !== out.video.bytes) { setErr(t.dxBad); return; } console.info("[deliver]", JSON.stringify({ bytes: out.video.blob.size, res: out.video.res, sha: out.video.dx?.sha })); shareOrSave(out.video.blob, "zahla-recipe.mp4", "video/mp4"); }}>{t.save} (MP4)</button>
          <button style={{ ...btn, ...alt, opacity: saveStep >= 0 ? 0.6 : 1 }} disabled={saveStep >= 0 || !!busy} onClick={saveToAccount}>{saveStep >= 0 ? `${t.saving} (${saveStep + 1}/3)` : t.saveAcc}</button>
          {out.saved && <div style={{ fontSize: 12.5, color: "#2E6B4A", marginTop: 4 }}>✓ {out.saved === "dup" ? t.dup : t.saved}</div>}</>}
      </div>}
      <details style={card} data-testid="projects">
        <summary style={{ cursor: "pointer", fontWeight: 800, fontSize: 15 }}>{t.mine}{projects ? ` (${projects.usage.projects})` : ""}</summary>
        {projects && <div style={{ fontSize: 12, color: "#56705F" }}>{projects.usage.projects}/{projects.limits.maxProjects} · {t.usage}: {(projects.usage.bytes / 1048576).toFixed(1)} MB {t.of} {Math.round(projects.limits.maxTotalBytes / 1048576)} MB</div>}
        {projects && projects.items.length === 0 && <div style={{ fontSize: 13, marginTop: 6 }}>{t.none}</div>}
        {(projects?.items || []).map((it) => <div key={it.id} style={{ display: "flex", gap: 10, marginTop: 10, alignItems: "center", borderTop: "1px solid #E6F0E8", paddingTop: 10 }}>
          {it.thumbnail_url && <img src={it.thumbnail_url} alt="" style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 10, background: "#1b1410" }} />}
          <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 700, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.title}</div><div style={{ fontSize: 12, color: "#56705F" }} dir="ltr">{it.project.format} · {it.project.seconds}s · {((it.project.bytes?.video || 0) / 1048576).toFixed(1)} MB</div>
            <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}><button style={{ ...sb(false), flex: "0 0 auto", background: "#E6F0E8", padding: "8px 10px" }} onClick={() => openProject(it)}>{t.open}</button><button style={{ ...sb(false), flex: "0 0 auto", background: "#E6F0E8", padding: "8px 10px" }} onClick={() => shareProject(it)}>{t.dl}</button><button style={{ ...sb(false), flex: "0 0 auto", background: "#FBE9E7", color: "#b3261e", padding: "8px 10px" }} onClick={() => removeProject(it)}>{t.del}</button></div></div></div>)}
      {merchant && <a href="/designs" style={{ display: "inline-block", marginTop: 10, color: "#0E5A3F", fontWeight: 700 }}>{t.allMine} ›</a>}
      </details>
    </div>
  );
}
