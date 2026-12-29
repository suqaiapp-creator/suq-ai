"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import { PALETTES, FORMATS } from "../../lib/studio/themes";
import { SCENES, SCENE_IDS } from "../../lib/studio/scene/scenes";
import { TEMPLATES } from "../../lib/studio/scene/templates";
import { drawAdFrame, recordAdVideo, VIDEO_SECONDS } from "../../lib/studio/video-draw";
import { drawScene } from "../../lib/studio/scene/draw";
import { createAudioContext } from "../../lib/studio/scene/audio";
import VoicePanel from "./VoicePanel";
import Icon from "../../components/Icon";
import Stepper from "../../components/Stepper";
import TemplateStudio from "./TemplateStudio";
import { exportSceneVideo } from "../../lib/studio/scene/export";
import RecipesStudio from "./RecipesStudio";
import { runQualityGate } from "../../lib/studio/qa/gate";
import { MESSAGES, LIMIT_NOTES } from "../../lib/studio/qa/severity";
import { createCampaignRenderer, sceneCountFor } from "../../lib/studio/scene/campaign";
import { recordSceneVideo, renderStill3D, diagText, loadStudioFonts, pickVideoMime, loadImage, BROWSER_FONTS } from "../../lib/studio/scene/video";

/* استوديو الإعلانات المجاني: صورة بالسيرفر (بدون ذكاء اصطناعي) وفيديو في المتصفح — عربي / English */

const T = {
  ar: {
    dir: "rtl", other: "English", home: "← الرئيسية", title: "استوديو الإعلانات",
    sub: "صورة وفيديو احترافيين بدون تكلفة ذكاء اصطناعي ومن غير خصم نقاط.",
    loading: "جاري التحميل...", loadErr: "تعذر تحميل المنتجات", noProducts: "ما عندك منتجات.", addProduct: "أضف منتج",
    s1: "1. المنتج", tip: "أفضل نتيجة: صورة واضحة للمنتج بإضاءة جيدة (الخلفية تُزال تلقائياً).",
    s2: "2. المقاس والشكل", f11: "مربع 1:1", f45: "بوست 4:5", f916: "ستوري 9:16", auto: "تلقائي", hero: "بطل المنتج", behind: "عنوان خلف المنتج", split: "جانبي", reroll: "تصميم آخر", dur: "مدة الفيديو", sec: "ث",
    autoNote: "التلقائييختار الألوان والبيئة والتكوين الأنسب لفئة المنتج ولونه، وكل ضغطة تعطيك تصميماً مختلفاً.",
    contactTitle: "بيانات التواصل في الإعلان", cWhatsapp: "واتساب", cInstagram: "انستقرام", cLocation: "الموقع", cWebsite: "الموقع الإلكتروني",
    respTitle: "تأكيد المسؤولية", respText: "بعض معلومات المنتج غير مكتملة أو لم يتم التحقق منها بشكل كافٍ. يمكنك المتابعة بعد تأكيد مسؤوليتك عن صحة معلومات المنتج ومشروعيته.", respBtn: "أؤكد المسؤولية ويمكنني المتابعة", respOk: "تم تأكيد المسؤولية، أعد إنشاء الصورة.", respBusy: "جاري الحفظ...",
    s3: "3. النصوص (اختياري، نكمّلها تلقائياً من بيانات المنتج)",
    ph: { title: "العنوان", subtitle: "وصف قصير", f1: "ميزة 1", f2: "ميزة 2", f3: "ميزة 3", discount: "الخصم (خصم 20% · وفر 50 د.إ · توصيل مجاني · 1+1)", oldPrice: "السعر قبل الخصم (اختياري)", cta: "نص الزر (اطلبه الحين)", location: "الموقع (مثال: دبي، الإمارات)" },
    shopNote: "الشعار والواتساب والانستقرام تُؤخذ من بيانات المحل.",
    gen: "إنشاء الصورة (مجاناً)", genBusy: "جاري إنشاء التصميم...", result: "النتيجة",
    noCut: "ما انفصلت الخلفية تلقائياً، فعرضنا الصورة بإطار. جرّب صورة أوضح للمنتج.",
    saveImg: "حفظ / مشاركة الصورة", video: "الفيديو", mkVideo: "إنشاء الفيديو", mkBusy: "جاري تسجيل الفيديو...",
    saveVid: "حفظ / مشاركة الفيديو", vidNote: "الفيديو يُنشأ على جهازك مباشرة بدون أي تكلفة. على الآيفون: اضغط حفظ ثم «حفظ الفيديو».",
    errGen: "تعذر إنشاء التصميم", errCut: "تعذر تحميل صورة المنتج للفيديو. أعد إنشاء التصميم.", errVid: "متصفحك ما يدعم تصدير الفيديو. جرّب Safari أو Chrome حديث.",
    alt: "التصميم",
  },
  en: {
    dir: "ltr", other: "العربية", home: "← Home", title: "Ad Studio",
    sub: "Professional image and video ads with no AI cost and no points deducted.",
    loading: "Loading...", loadErr: "Could not load products", noProducts: "You have no products.", addProduct: "Add a product",
    s1: "1. Product", tip: "Best results: a clear product photo with good lighting (the background is removed automatically).",
    s2: "2. Size & style", f11: "Square 1:1", f45: "Post 4:5", f916: "Story 9:16", auto: "Auto", hero: "Hero", behind: "Title behind", split: "Side by side", reroll: "Another design", dur: "Video length", sec: "s",
    autoNote: "Autopicks the colors, environment and layout that best fit the product, and every tap gives a different design.",
    contactTitle: "Contact details on the ad", cWhatsapp: "WhatsApp", cInstagram: "Instagram", cLocation: "Location", cWebsite: "Website",
    respTitle: "Responsibility confirmation", respText: "Some product information is incomplete or not fully verified. You can continue after confirming you are responsible for the accuracy and legality of the product information.", respBtn: "I confirm responsibility and want to continue", respOk: "Responsibility confirmed. Create the image again.", respBusy: "Saving...",
    s3: "3. Text (optional — auto-filled from the product)",
    ph: { title: "Headline", subtitle: "Short description", f1: "Feature 1", f2: "Feature 2", f3: "Feature 3", discount: "Discount (20% OFF · Save AED 50 · Free delivery · 1+1)", oldPrice: "Price before discount (optional)", cta: "Button text (Order now)", location: "Location (e.g. Dubai, UAE)" },
    shopNote: "Logo, WhatsApp and Instagram come from your shop details.",
    gen: "Create image (free)", genBusy: "Creating design...", result: "Result",
    noCut: "The background could not be removed automatically, so the photo is shown in a frame. Try a clearer product photo.",
    saveImg: "Save / share image", video: "Video", mkVideo: "Create video", mkBusy: "Recording video...",
    saveVid: "Save / share video", vidNote: "The video is created on your device at no cost. On iPhone: tap Save, then “Save Video”.",
    errGen: "Could not create the design", errCut: "Could not load the product image for the video. Create the design again.", errVid: "Your browser cannot export video. Try a recent Safari or Chrome.",
    alt: "Design",
  },
};

const S = {
  page: { minHeight: "100dvh", background: "#F2F6EE", padding: "calc(16px + env(safe-area-inset-top)) calc(14px + env(safe-area-inset-right)) calc(60px + env(safe-area-inset-bottom)) calc(14px + env(safe-area-inset-left))", fontFamily: "system-ui, -apple-system, Tahoma, Arial, sans-serif", color: "#0C2A1E", boxSizing: "border-box" },
  wrap: { maxWidth: 560, margin: "0 auto" },
  card: { background: "#fff", border: "1px solid #D3E2D6", borderRadius: 16, padding: 14, marginTop: 12 },
  h2: { fontSize: 15, margin: "0 0 8px", fontWeight: 700 },
  input: { width: "100%", padding: "12px", borderRadius: 12, border: "1px solid #C6D8CA", fontSize: 16, marginTop: 8, boxSizing: "border-box", background: "#fff", color: "#0C2A1E" },
  btn: { boxShadow: "0 2px 0 #D9AE45", display: "block", width: "100%", minHeight: 48, padding: 13, borderRadius: 14, border: 0, background: "#0E5A3F", color: "#fff", fontWeight: 700, fontSize: 16, marginTop: 10, cursor: "pointer" },
  alt: { background: "#E6F0E8", color: "#0E5A3F" },
  seg: { display: "flex", gap: 6, background: "#E6F0E8", padding: 4, borderRadius: 12 },
  lab: { fontSize: 13, fontWeight: 700, color: "#2E4D3D", margin: "8px 0 4px" },
  row2: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 },
};
const segBtn = (on) => ({ flex: 1, minHeight: 40, padding: "8px 4px", border: 0, borderRadius: 9, fontWeight: 700, fontSize: 13.5, cursor: "pointer", background: on ? "#fff" : "transparent", color: on ? "#0E5A3F" : "#56705F" });

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 8000);
}

/* آيفون: ورقة المشاركة (حفظ في الصور / الملفات). غيره: تنزيل مباشر. */
async function shareOrSave(blob, name, type) {
  try {
    const file = new File([blob], name, { type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file] });
      return;
    }
  } catch (e) {
    if (e && e.name === "AbortError") return; // المستخدم أغلق الورقة
  }
  saveBlob(blob, name);
}

const AR_D = "٠١٢٣٤٥٦٧٨٩";
const toWest = (v) => String(v ?? "").replace(/[٠-٩]/g, (d) => AR_D.indexOf(d)).replace(/٫/g, ".").replace(/[٬,]/g, "");
const numOf = (v) => { const m = toWest(v).match(/\d+(?:\.\d+)?/); const n = m ? parseFloat(m[0]) : NaN; return Number.isFinite(n) ? n : null; };
const fmtNum = (n) => (Number.isInteger(n) ? String(n) : String(+n.toFixed(2)));
// السعر القديم المناسب لنسبة خصم: تقريب لأقرب درهم (أو نصف درهم للأسعار الصغيرة) ليبقى رقماً طبيعياً
const oldFromPct = (price, pct) => { const raw = price / (1 - pct / 100); return price >= 100 ? Math.round(raw) : Math.round(raw * 2) / 2; };
const pctFrom = (oldP, price) => Math.round(((oldP - price) / oldP) * 100);

export default function StudioPage() {
  const router = useRouter();
  const supabase = createClient();
  const canvasRef = useRef(null);
  const rafRef = useRef(null);

  const [lang, setLang] = useState("ar");
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [productId, setProductId] = useState("");
  const [format, setFormat] = useState("1:1");
  const [layout, setLayout] = useState("auto");
  const [scene, setScene] = useState("auto");
  const [tpl, setTpl] = useState("auto"); // قالب زهلة: auto = اختيار ذكي، none = المسار القديم
  const [keepOrig, setKeepOrig] = useState(false);
  const [preciseCut, setPreciseCut] = useState(false);
  const [seconds, setSeconds] = useState(5);
  const [progress, setProgress] = useState(0);
  const assetsRef = useRef(null);
  const [contact, setContact] = useState({ whatsapp: true, instagram: true, location: true, website: true });
  const [needResp, setNeedResp] = useState(false);
  const [respDone, setRespDone] = useState(false);
  const [userId, setUserId] = useState(null);
  const [shopId, setShopId] = useState(null);
  const [shopInfo, setShopInfo] = useState(null);
  const [f, setF] = useState({ title: "", subtitle: "", f1: "", f2: "", f3: "", discount: "", oldPrice: "", price: "", cta: "", location: "" });
  const [showDiscount, setShowDiscount] = useState(true);
  const [showPrice, setShowPrice] = useState(true);
  const [showCta, setShowCta] = useState(true);
  const [stale, setStale] = useState(false);
  const [discHint, setDiscHint] = useState("");
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState(null);
  const [cutImage, setCutImage] = useState(null);
  const [still3d, setStill3d] = useState(null);
  const [vq, setVq] = useState("1080");
  const [exportChoice, setExportChoice] = useState(null);
  const [resultPid, setResultPid] = useState(null); // معرّف المنتج الذي أُنشئ له التصميم الحالي
  const [qa, setQa] = useState(null); // تقرير بوابة الجودة قبل التصدير
  const voiceRef = useRef(null);
  const [voiceMsg, setVoiceMsg] = useState("");
  const [music, setMusic] = useState(false);
  const [musicLevel, setMusicLevel] = useState(70);
  const [previewing, setPreviewing] = useState(false);
  const [video, setVideo] = useState(null); // {blob, mime, url}
  const [mode, setMode] = useState("classic"); // classic = الاستوديو الحالي (للتجار) | studio = المتكامل التجريبي (سوبر أدمن فقط)
  const [isLab, setIsLab] = useState(false);
  const [caps, setCaps] = useState({ merchant_recipes: false }), [capsReady, setCapsReady] = useState(false);
  useEffect(() => { fetch("/api/capabilities", { cache: "no-store" }).then((r) => (r.ok ? r.json() : {})).then((c) => { setCaps((p) => ({ ...p, ...c })); if (c.merchant_recipes) setMode("recipes"); }).catch(() => {}).finally(() => setCapsReady(true)); }, []);
  const effMode = !capsReady ? "wait" : !isLab && caps.merchant_recipes ? "recipes" : mode; // التاجر: الوصفات فقط حين يُفعَّل المفتاح؛ السوبر أدمن: يختار (الكلاسيكي احتياطي)
  const t = T[lang];
  const [flow, setFlow] = useState({ type: "image", autogen: false, fromCreate: false });
  const [showVideo, setShowVideo] = useState(false);
  const [saved, setSaved] = useState(false);
  const autoRan = useRef(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("suq-lang");
      if (saved === "en" || saved === "ar") setLang(saved);
      else if ((navigator.language || "").toLowerCase().startsWith("en")) setLang("en");
    } catch {}
  }, []);
  function toggleLang() {
    const next = lang === "ar" ? "en" : "ar";
    setLang(next);
    try { localStorage.setItem("suq-lang", next); } catch {}
  }

  useEffect(() => { (async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return router.replace("/login");
    setUserId(user.id);
    try { const { data: prof } = await supabase.from("profiles").select("is_super_admin, account_status").eq("id", user.id).maybeSingle(); if (prof?.is_super_admin === true && prof.account_status === "active") setIsLab(true); } catch {}
    const { data: shop } = await supabase.from("shops").select("id, name, phone, whatsapp, instagram, website, currency").eq("owner_id", user.id).maybeSingle();
    if (!shop) return router.replace("/setup-shop");
    setShopId(shop.id); setShopInfo(shop);
    const { data, error: e } = await supabase.from("products").select("*").eq("shop_id", shop.id).order("created_at", { ascending: false });
    if (e) setError("load"); else {
      setProducts(data || []);
      let wanted = "";
      try { wanted = new URLSearchParams(window.location.search).get("product") || ""; } catch {}
      if (wanted) {
        // لا نختار منتجاً مختلفاً بصمت: إن كان المعرّف غير صالح أو غير متاح يظهر تنبيه ويختار التاجر بنفسه
        const ok = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(wanted) && (data || []).some((p) => p.id === wanted);
        if (ok) setProductId(wanted);
        else setError("badProduct");
      } else if (data?.[0]) setProductId(data[0].id);
    }
    setLoading(false);
  })(); }, []);

  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      const fm = q.get("format"); if (fm && FORMATS[fm]) setFormat(fm);
      const sc = q.get("scene"); if (sc && SCENE_IDS.includes(sc)) setScene(sc);
      const ty = q.get("type") === "video" ? "video" : "image";
      setFlow({ type: ty, autogen: q.get("autogen") === "1", fromCreate: !!q.get("product") });
      if (ty === "video") setShowVideo(true);
    } catch {}
  }, []);
  // وصول من مسار الإنشاء: نولّد التصميم تلقائياً مرة واحدة
  useEffect(() => {
    if (!flow.autogen || autoRan.current || loading || !productId || result || busy) return;
    autoRan.current = true;
    generateImage();
  }, [flow.autogen, loading, productId]);

  useEffect(() => () => { if (video?.url) URL.revokeObjectURL(video.url); }, [video]);

  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  useEffect(() => { // عند اختيار منتج: السعر الحالي من بياناته، ونصفّر السعر القديم والخصم حتى لا تبقى قيم منتج سابق
    const pr = products.find((x) => x.id === productId);
    setF((p) => ({ ...p, price: pr?.price != null ? fmtNum(Number(pr.price)) : "", oldPrice: "", discount: "" })); setDiscHint(""); setStale(false);
  }, [productId, products.length]);
  // ربط الأسعار بالخصم: أي تعديل يُعاد حسابه فوراً، ويُعتبر التصميم والفيديو الحاليان قديمين حتى يُعاد الإنشاء
  const markStale = () => { setStale(true); setVideo(null); setPreviewing(false); };
  const onPrice = (field) => (e) => {
    const v = toWest(e.target.value).replace(/[^\d.]/g, "");
    setF((p) => {
      const n = { ...p, [field]: v }; const pr = numOf(n.price), old = numOf(n.oldPrice);
      if (pr && old && old > pr) { const pc = pctFrom(old, pr); if (pc >= 1 && pc <= 90) { n.discount = `${pc}%`; setDiscHint(""); } else { n.discount = ""; setDiscHint(lang === "en" ? "Discount must be between 1% and 90%." : "نسبة الخصم يجب أن تكون بين 1% و90%."); } }
      else if (old) { n.discount = ""; setDiscHint(lang === "en" ? "The old price must be higher than the current price." : "السعر القديم يجب أن يكون أعلى من السعر الحالي."); }
      else { if (/^\d+%$/.test(toWest(n.discount).trim())) n.discount = ""; setDiscHint(""); }
      return n;
    });
    markStale();
  };
  const onDiscount = (e) => {
    const raw = e.target.value; const w = toWest(raw).trim();
    setF((p) => {
      const n = { ...p, discount: raw }; const pr = numOf(n.price);
      if (/^\d{1,3}\s*%?$/.test(w)) { // نسبة مئوية: نحسب السعر القديم المطابق
        const pc = parseFloat(w);
        if (pr && pc >= 1 && pc <= 90) { n.oldPrice = fmtNum(oldFromPct(pr, pc)); setDiscHint(""); }
        else { n.oldPrice = ""; setDiscHint(pc > 90 ? (lang === "en" ? "Discount must be between 1% and 90%." : "نسبة الخصم يجب أن تكون بين 1% و90%.") : !pr ? (lang === "en" ? "Enter the current price first." : "أدخل السعر الحالي أولاً.") : ""); }
      } else { setDiscHint(""); } // عرض نصي (توصيل مجاني، 1+1...) لا يرتبط بالأسعار
      return n;
    });
    markStale();
  };
  const toggleDiscount = (on) => { setShowDiscount(on); markStale(); };
  const product = products.find((p) => p.id === productId);
  const errText = error === "load" ? t.loadErr : error === "badProduct" ? (lang === "en" ? "The requested product is invalid or not available in your shop. Please choose a product below." : "المنتج المطلوب غير صالح أو غير متاح في محلك. اختر المنتج من القائمة.") : error;

  async function generateImage(override) {
    if (!productId) return;
    const forceOrig = override && typeof override === "object" && "original" in override ? !!override.original : null;
    const useOrig = forceOrig === null ? keepOrig : forceOrig;
    if (forceOrig !== null) setKeepOrig(forceOrig);
    const usePrecise = override && typeof override === "object" && "precise" in override ? !!override.precise : preciseCut;
    if (override && typeof override === "object" && "precise" in override) { setPreciseCut(usePrecise); if (usePrecise) setKeepOrig(false); }
    setStale(false); setQa(null); setBusy("image"); setError(""); setNeedResp(false); setResult(null); setCutImage(null); setVideo(null);
    try {
      const res = await fetch("/api/studio/render", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product_id: productId, format, ...(layout !== "auto" ? { composition: layout } : {}), ...(scene !== "auto" ? { scene } : {}), ...(tpl !== "none" ? { template: tpl } : {}), language: lang, contact, title: f.title, subtitle: f.subtitle, features: [f.f1, f.f2, f.f3], discount: showDiscount ? (/^\d{1,3}\s*$/.test(toWest(f.discount).trim()) ? `${toWest(f.discount).trim()}%` : toWest(f.discount)) : "", old_price: showDiscount ? toWest(f.oldPrice) : "", show_discount: showDiscount, show_price: showPrice, show_cta: showCta, ...(numOf(f.price) ? { price: numOf(f.price) } : {}), ...(useOrig ? { cut_mode: "original" } : usePrecise ? { cut_mode: "precise" } : {}), ...(f.cta.trim() ? { cta: f.cta } : {}), location: f.location }),
      });
      const data = await res.json();
      if (res.status === 409 && data.code === "RESPONSIBILITY_ACCEPTANCE_REQUIRED") { setNeedResp(true); setRespDone(false); return; }
      if (!res.ok || !data.success) throw new Error(data.error || t.errGen);
      setNeedResp(false);
      setResult(data); setResultPid(productId);
      assetsRef.current = null;
      if (data.cutout_url) {
        try {
          const blob = await (await fetch(data.cutout_url, { mode: "cors" })).blob();
          setCutImage(await createImageBitmap(blob));
        } catch { setCutImage(null); }
      }
    } catch (e) { setError(e.message); } finally { setBusy(""); }
  }

  // الصورة الثابتة بمحرك 3D (على جهاز المستخدم): بديلها صورة السيرفر
  useEffect(() => {
    setStill3d(null);
    if (!result?.plan || !cutImage) return;
    let off = false;
    renderStill3D({ plan: result.plan, productImage: cutImage, logoUrl: result.logo_data_url || null }).then((r) => { if (!off && r) setStill3d(r); });
    return () => { off = true; };
  }, [result, cutImage]);

  const frameArgs = () => ({ palette: result.palette, layout: result.layout, format: result.format, language: result.language || "ar", copy: result.copy, image: cutImage });

  // معاينة متحركة للفيديو (محرك المشاهد الجديد، أو القديم كبديل)
  useEffect(() => {
    cancelAnimationFrame(rafRef.current);
    const cv = canvasRef.current;
    if (!result || !cv || busy === "video") return;
    let cancelled = false;
    const plan = result.plan;
    if (previewing && plan && cutImage && result.plans?.length) {
      // معاينة الحملة كاملة قبل التصدير: نفس المُركّب بدقة منخفضة وبدون صوت
      let rend = null;
      (async () => {
        await loadStudioFonts();
        let logo = null; if (result.logo_data_url) { try { logo = await loadImage(result.logo_data_url); } catch {} }
        if (cancelled) return;
        const dims = FORMATS[result.format];         const scale = (dims.width >= dims.height ? 540 : Math.round(540 * dims.width / dims.height)) / dims.width;
        rend = createCampaignRenderer({ plans: result.plans, product: cutImage, logo, fonts: BROWSER_FONTS, makeCanvas: (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }, D: seconds, scale, samples: 4, stageScale: 0.5 });
        cv.width = rend.W; cv.height = rend.H;
        const ctx = cv.getContext("2d"); let start = performance.now();
        const loop = (now) => {
          if (cancelled) return;
          let tt = (now - start) / 1000;
          if (tt >= seconds) { start = now; tt = 0; }
          rend.frame(ctx, tt);
          rafRef.current = requestAnimationFrame(loop);
        };
        rafRef.current = requestAnimationFrame(loop);
      })();
      return () => { cancelled = true; cancelAnimationFrame(rafRef.current); try { rend?.dispose(); } catch {} };
    }
    (async () => {
      let assets = null;
      if (plan && cutImage) {
        await loadStudioFonts();
        let logo = null;
        if (result.logo_data_url) { try { logo = await loadImage(result.logo_data_url); } catch {} }
        assets = { product: cutImage, logo, fonts: BROWSER_FONTS, makeCanvas: (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }, cache: null, maxZoom: 1.2 };
      }
      if (cancelled) return;
      const dims = FORMATS[result.format];
      cv.width = 540; cv.height = Math.round((540 * dims.height) / dims.width);
      const ctx = cv.getContext("2d");
      const start = performance.now();
      const loop = (now) => {
        if (cancelled) return;
        const tt = ((now - start) / 1000) % 6;
        if (assets) { const k = cv.width / plan.W; ctx.setTransform(k, 0, 0, k, 0, 0); drawScene(ctx, plan, assets, Math.min(tt, 5), 5); ctx.setTransform(1, 0, 0, 1, 0, 0); }
        else drawAdFrame(ctx, cv.width, cv.height, Math.min(tt, VIDEO_SECONDS), frameArgs());
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    })();
    return () => { cancelled = true; cancelAnimationFrame(rafRef.current); };
  }, [result, cutImage, busy, previewing, seconds]);

  async function generateVideo(opts = {}) {
    if (stale) { setError(lang === "en" ? "Prices or discount changed. Regenerate the design first." : "تغيّرت الأسعار أو الخصم. أعد إنشاء التصميم أولاً."); return; }
    if (!result) return;
    setPreviewing(false); setBusy("video"); setError(""); setVideo(null); setProgress(0); setExportChoice(null);
    const wantVoice = !opts.silent && !!voiceRef.current?.active?.();
    const wantMusic = music && !opts.silent;
    const audioCtx = wantMusic || wantVoice ? createAudioContext() : null; // يُنشأ داخل نقرة المستخدم (شرط iOS)
    cancelAnimationFrame(rafRef.current);
    setQa(null);
    try {
      // بوابة الجودة قبل التصدير (لا تعدّل المصدِّر ولا النقاط): العيوب الحرجة توقف التصدير حتى يقرر التاجر؛ الملاحظات الجمالية لا توقفه
      if (result.plans?.length > 1 && cutImage) { // لا مسار لتجاوز العيوب الحرجة: الحل بالصورة الأصلية أو إعادة الإنشاء
        try {
          await loadStudioFonts();
          let original = null; if (product?.image_url) { try { original = await loadImage(product.image_url); } catch {} }
          const rep = await runQualityGate({ plans: result.plans, product: cutImage, original, copy: { price: f.price, oldPrice: f.oldPrice, discount: result.plan?.text?.discount?.text || "" }, D: seconds, fonts: BROWSER_FONTS, makeCanvas: (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }, expectedProductId: productId, planProductId: resultPid });
          setQa(rep);
          if (!rep.pass) { return; } // يبقى التقرير ظاهراً مع خيارات القرار
        } catch (e) { setQa({ pass: false, gateError: true, critical: [], advisory: [], limits: [], notChecked: [], error: String(e?.message || e).slice(0, 80) }); return; } // عطل الفحص = لا تصدير بلا فحص مكتمل
      }
      if (!(result.plans?.length > 1 && cutImage)) { setQa({ pass: false, gateError: true, critical: [], advisory: [], limits: [], notChecked: [], error: "no_plan_or_cutout" }); return; } // لا فحص ممكن = لا تصدير
      if (result.plan && result.cutout_url) {
        let voice = null;
        if (wantVoice) { setVoiceMsg(lang === "en" ? "Generating voice-over locally…" : "جاري توليد التعليق الصوتي محلياً…"); voice = await voiceRef.current.prepare(audioCtx, { release: true }); }
        const common = { plan: result.plan, productUrl: result.cutout_url, logoUrl: result.logo_data_url || null, seconds, fps: 30, onProgress: setProgress, music: wantMusic, sfx: wantMusic, voice, plans: result.plans || null, musicLevel: musicLevel / 100 };
        let out = null, fallbackWhy = null;
        if (!opts.recorder) {
          try { out = await exportSceneVideo(common); } // المسار الأساسي: دقة ثابتة = مقاس الخطة تماماً، بلا تخفيض
          catch (e) {
            const msg = String(e.message || e); if (msg === "aborted") throw e;
            // ملف صدّر لكنه فشل فحص الأبعاد/الصوت/المدة/التزامن: نعرض السبب ولا نعلن نجاحاً ولا نبدّل بصمت
            if (msg.startsWith("export_invalid") || msg.startsWith("export_size_mismatch")) { setError((lang === "en" ? "Export failed verification: " : "فشل فحص الفيديو المصدَّر: ") + msg.slice(0, 120)); return; }
            // الجهاز يدعم الفيديو بدقة كاملة لكن لا يدعم ترميز الصوت: القرار للتاجر (صامت بدقة كاملة، أو بصوت عبر مسجّل قد يخفّض الدقة)
            if (msg === "export_unsupported:no_audio_encoder" && (wantMusic || wantVoice)) { setExportChoice({ why: msg }); return; }
            fallbackWhy = msg.slice(0, 80);
          }
        }
        if (!out) { // لا تخفيض صامت: المسار البديل يُعلَن ويُفحص، وعند اختيار 1080p لا يُقبل أقل منه
          if (!pickVideoMime()) { setError(t.errVid); return; }
          setProgress(0);
          out = await recordSceneVideo({ ...common, quality: vq, audioCtx });
          out.diag.exportFallback = fallbackWhy || (opts.recorder ? "user_chose_recorder_with_audio" : null);
          const real = String(out.diag.file || "");
          if (vq === "1080" && (!real.startsWith(String(result.plan.W)) || out.width < result.plan.W)) { setError((lang === "en" ? `1080p was requested but this device produced ${real || out.width + "px"}. Not delivered.` : `طلبت 1080p لكن هذا الجهاز أنتج ${real || out.width + "px"}، لم يُسلَّم الملف.`)); return; }
          if ((wantMusic || wantVoice) && out.diag.audio === "off") { setError(lang === "en" ? "Audio was requested but the recording has no audio track." : "طُلب صوت لكن التسجيل خرج بلا مسار صوت."); return; }
        }
        const { blob, mime, width, height, seconds: realSec, diag } = out;
        const exact = diag.mode === "webcodecs-offline";
        const realRes = String(diag.file || `${width}×${height}`);
        const rw = parseInt(realRes, 10) || width;
        const lowRes = rw < result.plan.W; // الدقة الفعلية للملف أقل من مقاس الخطة
        const secsReal = diag.check?.movieDuration ? Math.round(diag.check.movieDuration * 10) / 10 : Math.round(realSec * 10) / 10;
        const meta = {
          res: realRes, want: `${result.plan.W}×${result.plan.H}`, secs: secsReal, wantSecs: seconds,
          engine: (exact ? "WebCodecs (تصدير دقيق)" : "MediaRecorder (تسجيل مباشر)") + " · " + (diag.engine === "3d-webgl2" ? "3D WebGL2" : "2D احتياطي"),
          mb: diag.fileMB ?? +(blob.size / 1048576).toFixed(1), scenes: diag.scenes || 1,
          audio: diag.audio && diag.audio !== "off" ? `${diag.audio}${diag.acodec ? " · " + diag.acodec : ""}` : (lang === "en" ? "none" : "بدون"), lowRes, shortDur: Math.abs(secsReal - seconds) > 0.6,
        };
        setVideo({ blob, mime, url: URL.createObjectURL(blob), meta, info: "", diag: exact ? `export ${diag.file} · ${diag.engine} · ${diag.vcodec}/${diag.acodec} · ${diag.renderMs}ms${diag.heapMB ? ` · heap ${diag.heapMB}MB` : ""}` : `${diagText(diag, lang === "ar")} · fallback: ${fallbackWhy}`, warn: !exact || diag.engine !== "3d-webgl2" || lowRes });
        if (!exact) setError(lang === "en" ? "This device can't do full-quality export; a faster recorder was used and resolution may be lower than requested." : "هذا الجهاز لا يدعم التصدير بالجودة الكاملة، استُخدم مسجّل أسرع وقد تكون الدقة أقل من المطلوبة.");
      } else {
        if (!cutImage) { setError(t.errCut); return; }
        const cv = canvasRef.current, ctx = cv.getContext("2d");
        const { blob, mime } = await recordAdVideo(cv, (s2) => drawAdFrame(ctx, cv.width, cv.height, s2, frameArgs()));
        setVideo({ blob, mime, url: URL.createObjectURL(blob) });
      }
    } catch (e) { setError(e.message === "image_load_failed" ? t.errCut : (t.errVid)); } finally { setBusy(""); }
  }

  async function acceptResponsibility() {
    if (!userId || !shopId || !productId) return;
    setBusy("resp"); setError("");
    try {
      const { error: e } = await supabase.from("product_responsibility_acceptances").upsert(
        { user_id: userId, shop_id: shopId, product_id: productId, policy_version: "1.0" },
        { onConflict: "user_id,product_id" }
      );
      if (e) throw e;
      setRespDone(true);
    } catch (e) { setError(e?.message || t.errGen); } finally { setBusy(""); }
  }

  async function saveImage() {
    setSaved(true);
    try { await shareOrSave(still3d?.blob || (await (await fetch(result.image_url)).blob()), "suq-ad.png", "image/png"); }
    catch { window.open(result.image_url, "_blank", "noopener"); }
  }
  const saveVideo = () => video && (setSaved(true), shareOrSave(video.blob, `suq-ad.${video.mime.includes("mp4") ? "mp4" : "webm"}`, video.mime));

  if (loading) return <main dir={t.dir} style={S.page}><div style={S.wrap}>{t.loading}</div></main>;

  return (
    <main dir={t.dir} lang={lang} style={S.page}><div style={S.wrap}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <Link href={flow.fromCreate ? "/create" : "/dashboard"} style={{ color: "var(--z-primary)", fontWeight: 700, textDecoration: "none", padding: "8px 0", display: "inline-flex", alignItems: "center", gap: 6 }}><Icon name={lang === "en" ? "arrowL" : "arrowR"} size={20} />{lang === "en" ? "Back" : "رجوع"}</Link>
        <button onClick={toggleLang} style={{ border: "1px solid var(--z-line)", background: "#fff", color: "var(--z-primary)", borderRadius: 10, padding: "8px 14px", fontWeight: 700, minHeight: 40, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}><Icon name="globe" size={18} />{t.other}</button>
      </div>
      <h1 style={{ fontSize: 22, margin: "4px 0 10px", fontWeight: 800 }}>{effMode === "recipes" ? (lang === "en" ? "Create your ad" : "إنشاء إعلانك") : lang === "en" ? "Customize & preview" : "التخصيص والمعاينة"}</h1>
      {effMode !== "recipes" && <Stepper steps={lang === "en" ? ["Product", "Type", "Template", "Customize", "Preview", "Save"] : ["المنتج", "النوع", "القالب", "التخصيص", "المعاينة", "الحفظ"]} current={saved ? 5 : result ? 4 : 3} />}

      {errText && <div style={{ ...S.card, borderColor: "#f5b5b5", color: "#b3261e" }} role="alert">{errText}</div>}

      <div style={S.card}>
        {!flow.fromCreate && <h2 style={S.h2}>{t.s1}</h2>}
        {flow.fromCreate && product ? <div style={{ fontWeight: 800, fontSize: 16 }}>{product.name}</div> : products.length === 0 ? <p>{t.noProducts} <Link href="/add-product">{t.addProduct}</Link></p> : (
          <select value={productId} onChange={(e) => { setProductId(e.target.value); setNeedResp(false); setRespDone(false); if (error === "badProduct") setError(""); }} style={S.input}>
            {!productId && <option value="">{lang === "en" ? "— Choose a product —" : "— اختر المنتج —"}</option>}
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        {product?.image_url && <img alt={product.name} src={product.image_url} style={{ width: 96, height: 96, objectFit: "cover", borderRadius: 12, marginTop: 10 }} />}
        {!flow.fromCreate && <p style={{ fontSize: 12, color: "#56705F", margin: "8px 0 0" }}>{t.tip}</p>}
      </div>

      {isLab && <div style={{ ...S.seg, marginTop: 12 }}>
        <button style={segBtn(mode === "studio")} onClick={() => setMode("studio")}>{lang === "en" ? "Integrated studio" : "الاستوديو المتكامل"}</button>
        <button style={segBtn(mode === "recipes")} onClick={() => setMode("recipes")}>{caps.merchant_recipes ? (lang === "en" ? "Recipes" : "الوصفات") : lang === "en" ? "Recipes (exp.)" : "الوصفات (تجريبي)"}</button>
        <button style={segBtn(mode === "classic")} onClick={() => setMode("classic")}>{lang === "en" ? "Classic" : "الكلاسيكي"}</button>
      </div>}
      {effMode === "recipes" && <RecipesStudio productId={productId} product={product} shareOrSave={shareOrSave} uiLang={lang} setProductId={setProductId} merchant={!isLab} userId={userId} shopId={shopId} shop={shopInfo} />}
      {isLab && effMode === "studio" && <TemplateStudio productId={productId} product={product} shareOrSave={shareOrSave} uiLang={lang} />}
      {effMode === "classic" && <>
      <div style={S.card}>
        <h2 style={S.h2}>{lang === "en" ? "Size" : "المقاس"}</h2>
        <div style={S.seg}>{Object.keys(FORMATS).map((k) => <button key={k} onClick={() => setFormat(k)} style={segBtn(format === k)}>{k === "1:1" ? t.f11 : k === "4:5" ? t.f45 : k === "16:9" ? (lang === "en" ? "Wide 16:9" : "عريض 16:9") : t.f916}</button>)}</div>
        <details style={{ marginTop: 10 }}><summary style={{ cursor: "pointer", fontWeight: 700, color: "var(--z-primary)", minHeight: 40, display: "flex", alignItems: "center", gap: 6 }}><Icon name="sliders" size={18} />{lang === "en" ? "Advanced options" : "خيارات متقدمة"}</summary>
        <div style={{ ...S.seg, marginTop: 8, flexWrap: "wrap" }}>{["auto", "hero", "behind", "split"].map((k) => <button key={k} onClick={() => setLayout(k)} style={{ ...segBtn(layout === k), minWidth: 72 }}>{t[k]}</button>)}</div>
        <div style={{ fontSize: 13, color: "#56705F", margin: "10px 0 4px" }}>{lang === "en" ? "Template" : "القالب"}</div>
        <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 4 }}>{[{ id: "auto", name: { ar: "تلقائي ذكي", en: "Smart auto" } }, ...TEMPLATES, { id: "none", name: { ar: "بدون قالب", en: "No template" } }].map((x) => <button key={x.id} onClick={() => setTpl(x.id)} style={{ flex: "0 0 auto", minHeight: 40, padding: "8px 12px", borderRadius: 10, border: tpl === x.id ? "2px solid #D9AE45" : "1px solid #C6D8CA", background: tpl === x.id ? "#0E5A3F" : "#fff", color: tpl === x.id ? "#FBF3D9" : "#0E5A3F", fontWeight: 700, fontSize: 13, whiteSpace: "nowrap" }}>{x.name[lang === "en" ? "en" : "ar"]}</button>)}</div>
        {result?.dropped?.length ? <div style={{ fontSize: 12.5, color: "#8A4B00", marginTop: 6 }}>{lang === "en" ? "Some details didn't fit this template: " : "بعض التفاصيل لم تتسع في هذا القالب: "}{result.dropped.map((d) => (d === "features" ? (lang === "en" ? "features" : "المزايا") : d === "subtitle" ? (lang === "en" ? "description" : "الوصف") : d)).join("، ")} — {lang === "en" ? "pick another template or size to show them." : "جرّب قالباً أو مقاساً آخر لإظهارها."}</div> : null}
        {result?.copy_warnings?.some((w) => w.code === "claim_unverified") ? <div style={{ fontSize: 12.5, color: "#8A4B00", marginTop: 6 }}>{lang === "en" ? "Your text contains claims (guarantee/best/original…). Make sure they are true and provable." : "نصك فيه ادعاءات (ضمان/الأفضل/أصلي…). تأكد أنها صحيحة وقابلة للإثبات."}</div> : null}
        {result?.copy_warnings?.some((w) => w.code !== "claim_unverified") ? <div style={{ fontSize: 12.5, color: "#8A4B00", marginTop: 6 }}>{lang === "en" ? "Some of your text was shortened or ignored: " : "بعض نصوصك قُصّت أو أُهملت: "}{result.copy_warnings.filter((w) => w.code !== "claim_unverified").map((w) => (w.code === "feature_truncated" ? `«${w.text}»` : w.code === "features_ignored" ? (lang === "en" ? `${w.count} extra feature(s)` : `${w.count} ميزة زائدة`) : w.code === "claim_unverified" ? "" : w.code === "emoji_removed" ? (lang === "en" ? "emoji (not supported in the image)" : "إيموجي (غير مدعومة في الصورة)") : w.code === "title_truncated" ? (lang === "en" ? "title" : "العنوان") : (lang === "en" ? "description" : "الوصف"))).join("، ")}</div> : null}
        <div style={{ fontSize: 13, color: "#56705F", margin: "10px 0 4px" }}>{lang === "en" ? "Scene" : "المشهد"}</div>
        <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 4 }}>{["auto", ...SCENE_IDS].map((k) => <button key={k} onClick={() => setScene(k)} style={{ flex: "0 0 auto", minHeight: 40, padding: "8px 12px", borderRadius: 10, border: scene === k ? "2px solid #D9AE45" : "1px solid #C6D8CA", background: scene === k ? "#0E5A3F" : "#fff", color: scene === k ? "#FBF3D9" : "#0E5A3F", fontWeight: 700, fontSize: 13, cursor: "pointer", whiteSpace: "nowrap" }}>{k === "auto" ? (lang === "en" ? "Auto" : "تلقائي") : (lang === "en" ? SCENES[k].en : SCENES[k].ar)}</button>)}</div>
        <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10, fontSize: 13.5, color: "#2E4D3D" }}><input type="checkbox" checked={keepOrig} onChange={(e) => setKeepOrig(e.target.checked)} /> {lang === "en" ? "Keep the original photo (no cutout)" : "إبقاء الصورة الأصلية كاملة (بدون قص)"}</label>
        <p style={{ fontSize: 12, color: "#56705F", margin: "8px 0 0" }}>{t.autoNote}</p>
        </details>
      </div>

      <div style={S.card}>
        <h2 style={S.h2}>{t.s3}</h2>
        <input style={S.input} placeholder={t.ph.title} value={f.title} onChange={set("title")} maxLength={70} />
        <details style={{ marginTop: 6 }}><summary style={{ cursor: "pointer", fontWeight: 700, color: "var(--z-primary)", minHeight: 40, display: "flex", alignItems: "center", gap: 6 }}><Icon name="edit" size={18} />{lang === "en" ? "More text (description, features, button)" : "نصوص إضافية (وصف، مزايا، زر)"}</summary>
        <input style={S.input} placeholder={t.ph.subtitle} value={f.subtitle} onChange={set("subtitle")} maxLength={90} />
        <input style={S.input} placeholder={t.ph.f1} value={f.f1} onChange={set("f1")} maxLength={24} />
        <input style={S.input} placeholder={t.ph.f2} value={f.f2} onChange={set("f2")} maxLength={24} />
        <input style={S.input} placeholder={t.ph.f3} value={f.f3} onChange={set("f3")} maxLength={24} />
        <div style={S.row2}>
          <div style={{ flex: 1 }}><div style={S.lab}>{lang === "en" ? "Button text" : "نص الزر"}</div><input style={S.input} placeholder={t.ph.cta} value={f.cta} onChange={set("cta")} maxLength={24} /></div>
        </div>
        </details>
        <div style={{ marginTop: 12, padding: 10, borderRadius: 12, border: "1px solid #D3E2D6", background: "#F8FBF6" }}>
          <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 6 }}>{lang === "en" ? "Price and discount" : "السعر والخصم"}</div>
          <label style={{ display: "flex", gap: 8, alignItems: "center", margin: "4px 0 8px", fontSize: 14, fontWeight: 700 }}><input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} /> {lang === "en" ? "Show price in the ad" : "إظهار السعر في الإعلان"}</label>
          <label style={{ display: "flex", gap: 8, alignItems: "center", margin: "0 0 8px", fontSize: 14, fontWeight: 700 }}><input type="checkbox" checked={showCta} onChange={(e) => setShowCta(e.target.checked)} /> {lang === "en" ? "Show the order button" : "إظهار زر الطلب"}</label>
          <div style={S.lab}>{lang === "en" ? "Current price (AED)" : "السعر الحالي (د.إ)"}</div>
          <input style={S.input} inputMode="decimal" placeholder={lang === "en" ? "e.g. 399" : "مثال: 399"} value={f.price} onChange={onPrice("price")} maxLength={10} />
          <label style={{ display: "flex", gap: 8, alignItems: "center", margin: "10px 0 6px", fontSize: 14, fontWeight: 700 }}><input type="checkbox" checked={showDiscount} onChange={(e) => toggleDiscount(e.target.checked)} /> {lang === "en" ? "Show discount in the ad" : "إظهار الخصم في الإعلان"}</label>
          {showDiscount && <>
            <div style={S.lab}>{lang === "en" ? "Old price before discount (AED)" : "السعر القديم قبل الخصم (د.إ)"}</div>
            <input style={S.input} inputMode="decimal" placeholder={lang === "en" ? "e.g. 499" : "مثال: 499"} value={f.oldPrice} onChange={onPrice("oldPrice")} maxLength={10} />
            <div style={S.lab}>{lang === "en" ? "Discount % (or offer text such as Free delivery)" : "نسبة الخصم % (أو نص عرض مثل: توصيل مجاني)"}</div>
            <input style={S.input} placeholder={lang === "en" ? "e.g. 20" : "مثال: 20"} value={f.discount} onChange={onDiscount} maxLength={24} />
            {discHint && <p style={{ fontSize: 12.5, color: "#b3261e", margin: "4px 0 0" }}>{discHint}</p>}
            <p style={{ fontSize: 12, color: "#56705F", margin: "4px 0 0" }}>{lang === "en" ? "Changing the discount updates the old price; changing either price recalculates the discount." : "تعديل الخصم يحدّث السعر القديم، وتعديل أي سعر يعيد حساب الخصم."}</p>
          </>}
        </div>
        <details style={{ marginTop: 6 }}><summary style={{ cursor: "pointer", fontWeight: 700, color: "var(--z-primary)", minHeight: 40, display: "flex", alignItems: "center", gap: 6 }}><Icon name="info" size={18} />{lang === "en" ? "Contact details on the ad" : "بيانات التواصل في الإعلان"}</summary>
        <input style={S.input} placeholder={t.ph.location} value={f.location} onChange={set("location")} maxLength={40} />
        <p style={{ fontSize: 12, color: "#56705F", margin: "8px 0 0" }}>{t.shopNote}</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {[["whatsapp", t.cWhatsapp], ["instagram", t.cInstagram], ["location", t.cLocation], ["website", t.cWebsite]].map(([k, label]) => (
            <label key={k} style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44, padding: "0 12px", borderRadius: 12, border: "1px solid #C6D8CA", background: contact[k] ? "#E6F0E8" : "#fff", cursor: "pointer", fontWeight: 700, fontSize: 14 }}>
              <input type="checkbox" checked={contact[k]} onChange={(e) => setContact((c) => ({ ...c, [k]: e.target.checked }))} style={{ width: 20, height: 20 }} />{label}
            </label>
          ))}
        </div>
        </details>
        {needResp && (
          <div style={{ marginTop: 12, border: "1px solid #f0d58a", background: "#fff9e6", borderRadius: 12, padding: 12 }} role="alert">
            <strong>{t.respTitle}</strong>
            <p style={{ fontSize: 13, lineHeight: 1.8, margin: "6px 0 10px" }}>{t.respText}</p>
            {respDone
              ? <span style={{ color: "#15803d", fontWeight: 700 }}>{t.respOk}</span>
              : <button style={{ ...S.btn, background: "#15803d", marginTop: 0 }} disabled={busy === "resp"} onClick={acceptResponsibility}>{busy === "resp" ? t.respBusy : t.respBtn}</button>}
          </div>
        )}
        <button style={{ ...S.btn, opacity: busy ? 0.6 : 1 }} disabled={!!busy || !productId} onClick={() => generateImage()}>{busy === "image" ? t.genBusy : t.gen}</button>
      </div>

      {result && (
        <div style={S.card}>
          <h2 style={S.h2}>{t.result}</h2>
          {stale && <div style={{ background: "#fff4d6", border: "1px solid #ecc86a", borderRadius: 12, padding: 10, margin: "8px 0", fontSize: 13.5 }}>
            {lang === "en" ? "Prices or discount changed — this design and video are outdated." : "تغيّرت الأسعار أو الخصم، فالتصميم والفيديو الحاليان قديمان."}
            <button style={{ ...S.btn, marginTop: 8 }} disabled={!!busy} onClick={() => generateImage()}>{lang === "en" ? "Regenerate with new values" : "إعادة الإنشاء بالقيم الجديدة"}</button>
          </div>}
          {result.discount_note && ["old_price_not_higher", "discount_implausible", "old_price_invalid", "price_invalid"].includes(result.discount_note) && <p style={{ fontSize: 13, color: "#8a5a00", background: "#fff4d6", padding: 8, borderRadius: 10 }}>{lang === "en" ? "The discount was not shown because the old price is missing, invalid or not higher than the current price." : "ما ظهر الخصم لأن السعر القديم غير صالح أو غير أعلى من السعر الحالي."}</p>}
          {result.original_url && result.cutout_url && (
            <div style={{ display: "flex", gap: 8, margin: "8px 0", alignItems: "stretch" }}>
              {[[lang === "en" ? "Before" : "قبل", result.original_url, "#fff"], [lang === "en" ? "After (cutout)" : "بعد القص", result.cutout_url, "repeating-conic-gradient(#d9d9d9 0% 25%, #f4f4f4 0% 50%) 50% / 16px 16px"]].map(([lab, src, bg]) => (
                <div key={lab} style={{ flex: 1, textAlign: "center", fontSize: 12, color: "#56705F" }}>
                  <div style={{ background: bg, borderRadius: 10, height: 150, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}><img alt={lab} src={src} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} /></div>{lab}
                </div>))}
            </div>)}
          {result.cutout_reason && <p style={{ fontSize: 12, color: "#56705F", margin: "0 0 6px" }} dir="ltr">{`cutout: ${result.cutout_engine === "precise" ? "precise (BiRefNet-lite)" : result.cutout_reason}${result.cutout_precise_fallback ? ` · precise unavailable: ${result.cutout_precise_fallback}` : ""}`}</p>}
          {!result.cutout_processed && <p style={{ fontSize: 13, color: "#8a5a00", background: "#fff4d6", padding: 8, borderRadius: 10 }}>{t.noCut}</p>}
          <img alt={t.alt} src={still3d?.url || result.image_url} style={{ width: "100%", borderRadius: 12 }} />
          <p style={{ fontSize: 11, margin: "4px 0 0", textAlign: "center", color: still3d?.url ? "#56705F" : "#b3261e", wordBreak: "break-word" }} dir="ltr">{still3d?.url ? `3D · WebGL2 · GPU: ${still3d.gpu || "?"} · ${still3d.width}×${still3d.height}` : still3d?.fallback ? `${lang === "en" ? "fallback server image" : "صورة السيرفر الاحتياطية"} · ${still3d.reason}` : (lang === "en" ? "rendering 3D…" : "جاري التصيير ثلاثي الأبعاد…")} · {result.engine || ""}</p>
          <button style={S.btn} onClick={saveImage}><span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8 }}><Icon name="share" size={20} />{t.saveImg}</span></button>
          <button style={{ ...S.btn, ...S.alt, opacity: busy ? 0.6 : 1 }} disabled={!!busy} onClick={() => generateImage()}>{busy === "image" ? t.genBusy : t.reroll}</button>
          {!keepOrig && <button style={{ ...S.btn, ...S.alt, opacity: busy ? 0.6 : 1 }} disabled={!!busy} onClick={() => generateImage({ precise: true })}>{lang === "en" ? "Precise cutout (fruit, plants, glass)" : "قصّ دقيق (فواكه، نباتات، زجاج)"}</button>}
          {keepOrig
            ? <button style={{ ...S.btn, ...S.alt, opacity: busy ? 0.6 : 1 }} disabled={!!busy} onClick={() => generateImage({ original: false })}>{lang === "en" ? "Try background removal again" : "جرّب إزالة الخلفية مرة أخرى"}</button>
            : <button style={{ ...S.btn, ...S.alt, opacity: busy ? 0.6 : 1 }} disabled={!!busy} onClick={() => generateImage({ original: true })}>{lang === "en" ? "↩ Undo cutout — keep the original photo" : "↩ تراجع عن إزالة الخلفية — أبقِ الصورة الأصلية"}</button>}

          {!showVideo ? <button style={{ ...S.btn, ...S.alt }} onClick={() => setShowVideo(true)}><span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8 }}><Icon name="video" size={20} />{lang === "en" ? "Make a video from this design" : "أنشئ فيديو من هذا التصميم"}</span></button> : <>
          <h2 style={{ ...S.h2, marginTop: 18 }}>{t.video}</h2>
          <div style={{ fontSize: 13, color: "#56705F", margin: "0 0 6px" }}>{t.dur}</div>
          <div style={{ ...S.seg, marginBottom: 10 }}>{[5, 10, 15, 30].map((n) => <button key={n} onClick={() => setSeconds(n)} style={segBtn(seconds === n)}>{n} {t.sec}</button>)}</div>
          <div style={{ display: "flex", justifyContent: "center", background: "#E6F0E8", padding: 10, borderRadius: 12 }}>
            {video
              ? <video src={video.url} controls playsInline loop style={{ maxWidth: "100%", maxHeight: "60vh", borderRadius: 8 }} />
              : <canvas ref={canvasRef} style={{ maxWidth: "100%", maxHeight: "60vh", borderRadius: 8 }} />}
          </div>
          <VoicePanel ref={voiceRef} lang={lang} result={result} seconds={seconds} hidden={!!video} onError={setError} />
          {qa?.gateError && <div style={{ marginTop: 10, border: "1px solid #f5b5b5", background: "#fff1f0", borderRadius: 12, padding: 12, fontSize: 13, lineHeight: 1.8 }} role="alert">
            <strong>{lang === "en" ? "Quality check did not complete — export stopped" : "لم يكتمل فحص الجودة — أُوقف التصدير"}</strong>
            <div>{lang === "en" ? "Export is not allowed without a complete check. Retry the check, or regenerate the design." : "لا يُسمح بالتصدير بلا فحص مكتمل. أعد الفحص، أو أعد إنشاء التصميم."} <small dir="ltr">({qa.error})</small></div>
            <button style={S.btn} onClick={() => generateVideo()}>{lang === "en" ? "Retry check" : "أعد الفحص"}</button>
            <button style={{ ...S.btn, ...S.alt }} onClick={() => generateImage()}>{lang === "en" ? "Regenerate design" : "أعد إنشاء التصميم"}</button>
          </div>}
          {qa && !qa.gateError && (qa.critical?.length > 0 || qa.advisory?.length > 0 || qa.notChecked?.length > 0 || qa.limits?.length > 0) && <div style={{ marginTop: 10, border: `1px solid ${qa.pass ? "#D9AE45" : "#f5b5b5"}`, background: qa.pass ? "#FFF9E6" : "#fff1f0", borderRadius: 12, padding: 12, fontSize: 13, lineHeight: 1.8 }} role="alert">
            <strong>{qa.pass ? (lang === "en" ? "Quality notes (export allowed)" : "ملاحظات جودة (التصدير مسموح)") : (lang === "en" ? "Export stopped: critical quality problems" : "توقف التصدير: عيوب جودة حرجة")}</strong>
            {qa.critical.map((x, i) => <div key={"c" + i} style={{ color: "#b3261e" }}>{MESSAGES[x.code]?.[0] || x.code} <small dir="ltr">({x.where})</small><div style={{ color: "#555" }}>↳ {MESSAGES[x.code]?.[1]}</div></div>)}
            {qa.advisory.slice(0, 6).map((x, i) => <div key={"a" + i}>{MESSAGES[x.code]?.[0] || x.code}</div>)}
            {qa.limits?.map((k) => <div key={k} style={{ color: "#777", fontSize: 12 }}>ℹ {LIMIT_NOTES[k] || k}</div>)}
            {qa.notChecked?.length > 0 && <div style={{ color: "#777" }}>{lang === "en" ? "Not checked: " : "لم يُفحص: "}{qa.notChecked.join("، ")}</div>}
            {!qa.pass && <div style={{ marginTop: 6 }}>
              <button style={S.btn} onClick={() => generateImage({ original: true })}>{lang === "en" ? "Use the original photo" : "استخدم الصورة الأصلية"}</button>
              <small style={{ display: "block", color: "#777" }}>{lang === "en" ? "After regenerating, press export again: the check re-runs on the new design." : "بعد إعادة الإنشاء اضغط تصدير من جديد: يُعاد الفحص على التصميم الجديد."}</small>
              <button style={{ ...S.btn, ...S.alt }} onClick={() => generateImage()}>{lang === "en" ? "Regenerate design" : "أعد إنشاء التصميم"}</button>
            </div>}
          </div>}
          {exportChoice && <div style={{ marginTop: 10, border: "1px solid #D9AE45", background: "#FFF9E6", borderRadius: 12, padding: 12 }} role="alert">
            <div style={{ fontSize: 14, marginBottom: 6 }}>{lang === "en" ? "This device can't encode audio at full quality. Choose:" : "هذا الجهاز لا يدعم ترميز الصوت بالجودة الكاملة. اختر:"}</div>
            <button style={S.btn} onClick={() => generateVideo({ silent: true })}>{lang === "en" ? `Full ${result?.plan?.W}p video, no sound` : `فيديو بدقة كاملة ${result?.plan?.W}p بدون صوت`}</button>
            <button style={{ ...S.btn, ...S.alt }} onClick={() => generateVideo({ recorder: true })}>{lang === "en" ? "With sound (recorder — resolution is checked, not lowered silently)" : "مع الصوت (مسجّل — تُفحص الدقة ولا تُخفَّض بصمت)"}</button>
          </div>}
          {video?.meta && <div style={{ marginTop: 8, border: `1px solid ${video.meta.lowRes || video.meta.shortDur ? "#f5b5b5" : "#D3E2D6"}`, background: video.meta.lowRes || video.meta.shortDur ? "#fff1f0" : "#F2F6EE", borderRadius: 12, padding: 10, fontSize: 13, lineHeight: 1.9 }}>
            <strong>{lang === "en" ? "Export details" : "معلومات الفيديو المصدَّر"}</strong>
            <div>{lang === "en" ? "Actual resolution" : "الدقة الفعلية"}: <b dir="ltr">{video.meta.res}</b> {video.meta.lowRes ? `(${lang === "en" ? "requested" : "المطلوب"} ${video.meta.want})` : ""}</div>
            <div>{lang === "en" ? "Duration" : "المدة"}: <b>{video.meta.secs} {t.sec}</b> {video.meta.shortDur ? `(${lang === "en" ? "requested" : "المطلوب"} ${video.meta.wantSecs})` : ""}</div>
            <div>{lang === "en" ? "Engine" : "المحرك"}: <b>{video.meta.engine}</b></div>
            <div>{lang === "en" ? "File size" : "حجم الملف"}: <b dir="ltr">{video.meta.mb} MB</b> · {lang === "en" ? "Scenes" : "المشاهد"}: <b>{video.meta.scenes}</b> · {lang === "en" ? "Audio" : "الصوت"}: <b dir="ltr">{video.meta.audio}</b></div>
            {video.meta.lowRes && <div style={{ color: "#b3261e", fontWeight: 700 }}>{lang === "en" ? "This file is lower than the requested resolution. Do not publish it; re-export without sound for full resolution." : "هذا الملف بدقة أقل من المطلوب. لا تنشره؛ أعد التصدير بدون صوت للحصول على الدقة الكاملة."}</div>}
          </div>}
          {video?.diag && <p style={{ fontSize: 11, color: video.warn ? "#b3261e" : "#56705F", margin: "4px 0 0", textAlign: "center", wordBreak: "break-word" }} dir="ltr">{video.diag}</p>}
          {video
            ? <>
              {video.meta?.lowRes && <button style={{ ...S.btn, background: "#0E5A3F" }} disabled={!!busy} onClick={() => generateVideo({ silent: true })}>{lang === "en" ? "Re-export full resolution (no sound)" : "إعادة التصدير بدقة كاملة (بدون صوت)"}</button>}
              <button style={{ ...S.btn, ...(video.meta?.lowRes ? S.alt : {}) }} onClick={saveVideo}>{video.meta?.lowRes ? (lang === "en" ? `Save low-resolution copy (${video.meta.res})` : `حفظ نسخة منخفضة الدقة (${video.meta.res})`) : t.saveVid}</button>
            </>
            : <>
              <div style={{ ...S.seg, marginTop: 8 }}>{[["auto", lang === "en" ? "Auto" : "تلقائي"], ["1080", "1080p"]].map(([k, l]) => <button key={k} onClick={() => setVq(k)} style={segBtn(vq === k)}>{l}</button>)}</div>
        <button style={{ ...S.btn, ...S.alt, marginTop: 8 }} disabled={!!busy || !result?.plans?.length} onClick={() => setPreviewing((v) => !v)}>{previewing ? (lang === "en" ? "⏹ Stop preview" : "⏹ إيقاف المعاينة") : (lang === "en" ? `▶ Preview the ${sceneCountFor(seconds)}-scene ad before export` : `▶ معاينة الإعلان (${sceneCountFor(seconds)} مشاهد) قبل التصدير`)}</button>
        {music && <div style={{ marginTop: 8, fontSize: 13.5, color: "#2E4D3D" }}><label>{lang === "en" ? "Music level" : "مستوى الموسيقى"}: {musicLevel}%<input type="range" min="10" max="100" value={musicLevel} onChange={(e) => setMusicLevel(Number(e.target.value))} style={{ width: "100%" }} /></label></div>
        }
        <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, fontSize: 13.5, color: "#2E4D3D" }}><input type="checkbox" checked={music} onChange={(e) => setMusic(e.target.checked)} /> {lang === "en" ? "Music + sound effects (generated in-app, royalty-free)" : "موسيقى وتأثيرات صوتية (مولّدة داخل التطبيق، بلا حقوق)"}</label>
        
              {busy === "video" && voiceMsg && <p style={{ fontSize: 12, color: "#56705F", margin: "6px 0 0", textAlign: "center" }}>{voiceMsg}</p>}
              <button style={{ ...S.btn, ...S.alt, opacity: busy ? 0.6 : 1 }} disabled={!!busy} onClick={() => generateVideo()}>{busy === "video" ? `${t.mkBusy} ${Math.round(progress * 100)}%` : t.mkVideo}</button>
            </>}
          <p style={{ fontSize: 12, color: "#56705F", margin: "8px 0 0" }}>{t.vidNote}</p>
          </>}
        </div>
      )}
      </>}
    </div></main>
  );
}
