"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import { PALETTES, FORMATS } from "../../lib/studio/themes";
import { drawAdFrame, recordAdVideo, VIDEO_SECONDS } from "../../lib/studio/video-draw";
import { drawScene } from "../../lib/studio/scene/draw";
import { createAudioContext } from "../../lib/studio/scene/audio";
import { buildVoiceScript } from "../../lib/studio/voice/script";
import { renderVoiceover } from "../../lib/studio/voice/plan";
import { loadVoiceManifest, voicesFor, createLocalTts } from "../../lib/studio/voice/tts";
import { recordSceneVideo, renderStill3D, diagText, loadStudioFonts, pickVideoMime, loadImage, BROWSER_FONTS } from "../../lib/studio/scene/video";

/* استوديو الإعلانات المجاني: صورة بالسيرفر (بدون ذكاء اصطناعي) وفيديو في المتصفح — عربي / English */

const T = {
  ar: {
    dir: "rtl", other: "English", home: "← الرئيسية", title: "استوديو الإعلانات",
    sub: "صورة وفيديو احترافيين بدون تكلفة ذكاء اصطناعي ومن غير خصم نقاط.",
    loading: "جاري التحميل...", loadErr: "تعذر تحميل المنتجات", noProducts: "ما عندك منتجات.", addProduct: "أضف منتج",
    s1: "1. المنتج", tip: "أفضل نتيجة: صورة واضحة للمنتج بإضاءة جيدة (الخلفية تُزال تلقائياً).",
    s2: "2. المقاس والشكل", f11: "مربع 1:1", f45: "بوست 4:5", f916: "ستوري 9:16", auto: "تلقائي ✨", hero: "بطل المنتج", behind: "عنوان خلف المنتج", split: "جانبي", reroll: "🎲 تصميم آخر", dur: "مدة الفيديو", sec: "ث",
    autoNote: "التلقائي يختار الألوان والبيئة والتكوين الأنسب لفئة المنتج ولونه، وكل ضغطة تعطيك تصميماً مختلفاً.",
    contactTitle: "بيانات التواصل في الإعلان", cWhatsapp: "واتساب", cInstagram: "انستقرام", cLocation: "الموقع", cWebsite: "الموقع الإلكتروني",
    respTitle: "تأكيد المسؤولية", respText: "بعض معلومات المنتج غير مكتملة أو لم يتم التحقق منها بشكل كافٍ. يمكنك المتابعة بعد تأكيد مسؤوليتك عن صحة معلومات المنتج ومشروعيته.", respBtn: "☑️ أؤكد المسؤولية ويمكنني المتابعة", respOk: "✓ تم تأكيد المسؤولية، أعد إنشاء الصورة.", respBusy: "جاري الحفظ...",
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
    s2: "2. Size & style", f11: "Square 1:1", f45: "Post 4:5", f916: "Story 9:16", auto: "Auto ✨", hero: "Hero", behind: "Title behind", split: "Side by side", reroll: "🎲 Another design", dur: "Video length", sec: "s",
    autoNote: "Auto picks the colors, environment and layout that best fit the product, and every tap gives a different design.",
    contactTitle: "Contact details on the ad", cWhatsapp: "WhatsApp", cInstagram: "Instagram", cLocation: "Location", cWebsite: "Website",
    respTitle: "Responsibility confirmation", respText: "Some product information is incomplete or not fully verified. You can continue after confirming you are responsible for the accuracy and legality of the product information.", respBtn: "☑️ I confirm responsibility and want to continue", respOk: "✓ Responsibility confirmed. Create the image again.", respBusy: "Saving...",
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
  page: { minHeight: "100dvh", background: "#f5f2ff", padding: "calc(16px + env(safe-area-inset-top)) calc(14px + env(safe-area-inset-right)) calc(60px + env(safe-area-inset-bottom)) calc(14px + env(safe-area-inset-left))", fontFamily: "system-ui, -apple-system, Tahoma, Arial, sans-serif", color: "#1d1440", boxSizing: "border-box" },
  wrap: { maxWidth: 560, margin: "0 auto" },
  card: { background: "#fff", border: "1px solid #e2dcf7", borderRadius: 16, padding: 14, marginTop: 12 },
  h2: { fontSize: 15, margin: "0 0 8px", fontWeight: 700 },
  input: { width: "100%", padding: "12px", borderRadius: 12, border: "1px solid #d9d2f3", fontSize: 16, marginTop: 8, boxSizing: "border-box", background: "#fff", color: "#1d1440" },
  btn: { display: "block", width: "100%", minHeight: 48, padding: 13, borderRadius: 14, border: 0, background: "#6a4df0", color: "#fff", fontWeight: 700, fontSize: 16, marginTop: 10, cursor: "pointer" },
  alt: { background: "#ece7ff", color: "#6a4df0" },
  seg: { display: "flex", gap: 6, background: "#ece7ff", padding: 4, borderRadius: 12 },
  row2: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 },
};
const segBtn = (on) => ({ flex: 1, minHeight: 40, padding: "8px 4px", border: 0, borderRadius: 9, fontWeight: 700, fontSize: 13.5, cursor: "pointer", background: on ? "#fff" : "transparent", color: on ? "#6a4df0" : "#6d6590" });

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
  const [keepOrig, setKeepOrig] = useState(false);
  const [seconds, setSeconds] = useState(5);
  const [progress, setProgress] = useState(0);
  const assetsRef = useRef(null);
  const [contact, setContact] = useState({ whatsapp: true, instagram: true, location: true, website: true });
  const [needResp, setNeedResp] = useState(false);
  const [respDone, setRespDone] = useState(false);
  const [userId, setUserId] = useState(null);
  const [shopId, setShopId] = useState(null);
  const [f, setF] = useState({ title: "", subtitle: "", f1: "", f2: "", f3: "", discount: "", oldPrice: "", cta: "", location: "" });
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState(null);
  const [cutImage, setCutImage] = useState(null);
  const [still3d, setStill3d] = useState(null);
  const [vq, setVq] = useState("auto");
  const [voiceOn, setVoiceOn] = useState(false);
  const [dialect, setDialect] = useState("gulf");
  const [gender, setGender] = useState("any");
  const [manifest, setManifest] = useState({ voices: [] });
  const [scriptText, setScriptText] = useState("");
  const [voiceMsg, setVoiceMsg] = useState("");
  const [previewing, setPreviewing] = useState(false);
  const ttsRef = useRef({ id: null, api: null });
  const [music, setMusic] = useState(false);
  const [video, setVideo] = useState(null); // {blob, mime, url}
  const t = T[lang];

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
    const { data: shop } = await supabase.from("shops").select("id").eq("owner_id", user.id).maybeSingle();
    if (!shop) return router.replace("/setup-shop");
    setShopId(shop.id);
    const { data, error: e } = await supabase.from("products").select("id, name, price, image_url").eq("shop_id", shop.id).order("created_at", { ascending: false });
    if (e) setError("load"); else { setProducts(data || []); if (data?.[0]) setProductId(data[0].id); }
    setLoading(false);
  })(); }, []);

  useEffect(() => () => { if (video?.url) URL.revokeObjectURL(video.url); }, [video]);

  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const product = products.find((p) => p.id === productId);
  const errText = error === "load" ? t.loadErr : error;

  async function generateImage() {
    if (!productId) return;
    setBusy("image"); setError(""); setNeedResp(false); setResult(null); setCutImage(null); setVideo(null);
    try {
      const res = await fetch("/api/studio/render", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product_id: productId, format, ...(layout !== "auto" ? { composition: layout } : {}), language: lang, contact, title: f.title, subtitle: f.subtitle, features: [f.f1, f.f2, f.f3], discount: f.discount, old_price: f.oldPrice, ...(keepOrig ? { cut_mode: "original" } : {}), ...(f.cta.trim() ? { cta: f.cta } : {}), location: f.location }),
      });
      const data = await res.json();
      if (res.status === 409 && data.code === "RESPONSIBILITY_ACCEPTANCE_REQUIRED") { setNeedResp(true); setRespDone(false); return; }
      if (!res.ok || !data.success) throw new Error(data.error || t.errGen);
      setNeedResp(false);
      setResult(data);
      assetsRef.current = null;
      if (data.cutout_url) {
        try {
          const blob = await (await fetch(data.cutout_url, { mode: "cors" })).blob();
          setCutImage(await createImageBitmap(blob));
        } catch { setCutImage(null); }
      }
    } catch (e) { setError(e.message); } finally { setBusy(""); }
  }

  useEffect(() => { loadVoiceManifest().then(setManifest); }, []);
  const vLang = (result?.language || lang) === "en" ? "en" : "ar";
  const availVoices = voicesFor(manifest, vLang, vLang === "ar" ? dialect : null).filter((v) => gender === "any" || v.gender === gender);
  const scriptObj = result?.copy ? buildVoiceScript({ copy: result.copy, group: result.plan?.group || "general", lang: vLang, dialect, D: seconds, seed: result.plan?.seed || 1 }) : null;
  // النص المقترح يتحدّث تلقائياً عند تغيير المدة/اللهجة/اللغة (تعديل المستخدم اليدوي يبقى حتى تتغير هذه المعطيات)
  const scriptKey = scriptObj ? `${vLang}|${dialect}|${seconds}|${result?.plan?.seed}|${result?.copy?.title}` : "";
  useEffect(() => { if (scriptObj) setScriptText(scriptObj.segments.map((x) => x.text).join("\n")); }, [scriptKey]);

  async function prepareVoice(audioCtx) {
    const voice = availVoices[0];
    if (!voice) throw new Error(lang === "en" ? "No licensed local voice is installed for this language." : "لا يوجد صوت محلي مرخّص مثبّت لهذه اللغة.");
    if (ttsRef.current.id !== voice.id) { ttsRef.current.api?.dispose(); ttsRef.current = { id: voice.id, api: await createLocalTts(voice) }; }
    const lines = scriptText.split("\n").map((x) => x.trim()).filter(Boolean);
    const segs = scriptObj.segments.map((sg, i) => ({ ...sg, text: lines[i] ?? "", alts: lines[i] && lines[i] === sg.text ? sg.alts : [] })).filter((sg) => sg.text);
    if (lines.length > segs.length && segs.length) segs[segs.length - 1].text += " " + lines.slice(segs.length).join(" ");
    return renderVoiceover({ segments: segs, synth: ttsRef.current.api.synth, audioCtx, speed: (voice.speed || 1) * scriptObj.rate });
  }
  async function previewVoice() {
    setPreviewing(true); setVoiceMsg(""); setError("");
    try {
      const ctx = createAudioContext(); const { clips } = await prepareVoice(ctx); const t0 = ctx.currentTime + 0.1;
      clips.forEach((c) => { const src = ctx.createBufferSource(); src.buffer = c.buffer; src.playbackRate.value = c.rate; src.connect(ctx.destination); src.start(t0 + c.start); });
      setVoiceMsg(clips.map((c) => `${c.start.toFixed(1)}s ▸ ${c.text}`).join("  |  "));
      setTimeout(() => ctx.close(), (clips.at(-1)?.end || 1) * 1000 + 800);
    } catch (e) { setError(String(e.message || e)); } finally { setPreviewing(false); }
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
  }, [result, cutImage, busy]);

  async function generateVideo() {
    if (!result) return;
    if (!pickVideoMime()) { setError(t.errVid); return; }
    setBusy("video"); setError(""); setVideo(null); setProgress(0);
    const audioCtx = music || voiceOn ? createAudioContext() : null; // يُنشأ داخل نقرة المستخدم (شرط iOS)
    cancelAnimationFrame(rafRef.current);
    try {
      if (result.plan && result.cutout_url) {
        let voice = null;
        if (voiceOn) { setVoiceMsg(lang === "en" ? "Generating voice-over locally…" : "جاري توليد التعليق الصوتي محلياً…"); voice = await prepareVoice(audioCtx); }
        const { blob, mime, width, height, seconds: realSec, diag } = await recordSceneVideo({ plan: result.plan, productUrl: result.cutout_url, logoUrl: result.logo_data_url || null, seconds, fps: 30, onProgress: setProgress, quality: vq, audioCtx, music, sfx: music, voice });
        setVideo({ blob, mime, url: URL.createObjectURL(blob), info: `${diag.file || `${width}×${height}`} · ${Math.round(realSec)}${t.sec}`, diag: diagText(diag, lang === "ar"), warn: diag.engine !== "3d-webgl2" || (diag.file && !String(diag.file).startsWith(String(width))) });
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
    try { await shareOrSave(still3d?.blob || (await (await fetch(result.image_url)).blob()), "suq-ad.png", "image/png"); }
    catch { window.open(result.image_url, "_blank", "noopener"); }
  }
  const saveVideo = () => video && shareOrSave(video.blob, `suq-ad.${video.mime.includes("mp4") ? "mp4" : "webm"}`, video.mime);

  if (loading) return <main dir={t.dir} style={S.page}><div style={S.wrap}>{t.loading}</div></main>;

  return (
    <main dir={t.dir} lang={lang} style={S.page}><div style={S.wrap}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Link href="/dashboard" style={{ color: "#6a4df0", fontWeight: 700, textDecoration: "none", padding: "8px 0" }}>{t.home}</Link>
        <button onClick={toggleLang} style={{ border: "1px solid #d9d2f3", background: "#fff", color: "#6a4df0", borderRadius: 10, padding: "8px 14px", fontWeight: 700, minHeight: 40, cursor: "pointer" }}>{t.other}</button>
      </div>
      <h1 style={{ fontSize: 22, margin: "8px 0 2px" }}>{t.title}</h1>
      <p style={{ margin: 0, color: "#6d6590", fontSize: 13 }}>{t.sub}</p>

      {errText && <div style={{ ...S.card, borderColor: "#f5b5b5", color: "#b3261e" }} role="alert">{errText}</div>}

      <div style={S.card}>
        <h2 style={S.h2}>{t.s1}</h2>
        {products.length === 0 ? <p>{t.noProducts} <Link href="/add-product">{t.addProduct}</Link></p> : (
          <select value={productId} onChange={(e) => { setProductId(e.target.value); setNeedResp(false); setRespDone(false); }} style={S.input}>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        {product?.image_url && <img alt={product.name} src={product.image_url} style={{ width: 96, height: 96, objectFit: "cover", borderRadius: 12, marginTop: 10 }} />}
        <p style={{ fontSize: 12, color: "#6d6590", margin: "8px 0 0" }}>{t.tip}</p>
      </div>

      <div style={S.card}>
        <h2 style={S.h2}>{t.s2}</h2>
        <div style={S.seg}>{Object.keys(FORMATS).map((k) => <button key={k} onClick={() => setFormat(k)} style={segBtn(format === k)}>{k === "1:1" ? t.f11 : k === "4:5" ? t.f45 : t.f916}</button>)}</div>
        <div style={{ ...S.seg, marginTop: 8, flexWrap: "wrap" }}>{["auto", "hero", "behind", "split"].map((k) => <button key={k} onClick={() => setLayout(k)} style={{ ...segBtn(layout === k), minWidth: 72 }}>{t[k]}</button>)}</div>
        <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10, fontSize: 13.5, color: "#4a4270" }}><input type="checkbox" checked={keepOrig} onChange={(e) => setKeepOrig(e.target.checked)} /> {lang === "en" ? "Keep the original photo (no cutout)" : "إبقاء الصورة الأصلية كاملة (بدون قص)"}</label>
        <p style={{ fontSize: 12, color: "#6d6590", margin: "8px 0 0" }}>{t.autoNote}</p>
      </div>

      <div style={S.card}>
        <h2 style={S.h2}>{t.s3}</h2>
        <input style={S.input} placeholder={t.ph.title} value={f.title} onChange={set("title")} maxLength={70} />
        <input style={S.input} placeholder={t.ph.subtitle} value={f.subtitle} onChange={set("subtitle")} maxLength={90} />
        <input style={S.input} placeholder={t.ph.f1} value={f.f1} onChange={set("f1")} maxLength={24} />
          <input style={S.input} placeholder={t.ph.oldPrice} value={f.oldPrice} onChange={set("oldPrice")} maxLength={14} />
        <input style={S.input} placeholder={t.ph.f2} value={f.f2} onChange={set("f2")} maxLength={24} />
        <input style={S.input} placeholder={t.ph.f3} value={f.f3} onChange={set("f3")} maxLength={24} />
        <div style={S.row2}>
          <input style={S.input} placeholder={t.ph.discount} value={f.discount} onChange={set("discount")} maxLength={24} />
          <input style={S.input} placeholder={t.ph.cta} value={f.cta} onChange={set("cta")} maxLength={24} />
        </div>
        <input style={S.input} placeholder={t.ph.location} value={f.location} onChange={set("location")} maxLength={40} />
        <p style={{ fontSize: 12, color: "#6d6590", margin: "8px 0 0" }}>{t.shopNote}</p>
        <h2 style={{ ...S.h2, marginTop: 14 }}>{t.contactTitle}</h2>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {[["whatsapp", t.cWhatsapp], ["instagram", t.cInstagram], ["location", t.cLocation], ["website", t.cWebsite]].map(([k, label]) => (
            <label key={k} style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44, padding: "0 12px", borderRadius: 12, border: "1px solid #d9d2f3", background: contact[k] ? "#ece7ff" : "#fff", cursor: "pointer", fontWeight: 700, fontSize: 14 }}>
              <input type="checkbox" checked={contact[k]} onChange={(e) => setContact((c) => ({ ...c, [k]: e.target.checked }))} style={{ width: 20, height: 20 }} />{label}
            </label>
          ))}
        </div>
        {needResp && (
          <div style={{ marginTop: 12, border: "1px solid #f0d58a", background: "#fff9e6", borderRadius: 12, padding: 12 }} role="alert">
            <strong>{t.respTitle}</strong>
            <p style={{ fontSize: 13, lineHeight: 1.8, margin: "6px 0 10px" }}>{t.respText}</p>
            {respDone
              ? <span style={{ color: "#15803d", fontWeight: 700 }}>{t.respOk}</span>
              : <button style={{ ...S.btn, background: "#15803d", marginTop: 0 }} disabled={busy === "resp"} onClick={acceptResponsibility}>{busy === "resp" ? t.respBusy : t.respBtn}</button>}
          </div>
        )}
        <button style={{ ...S.btn, opacity: busy ? 0.6 : 1 }} disabled={!!busy || !productId} onClick={generateImage}>{busy === "image" ? t.genBusy : t.gen}</button>
      </div>

      {result && (
        <div style={S.card}>
          <h2 style={S.h2}>{t.result}</h2>
          {!result.cutout_processed && <p style={{ fontSize: 13, color: "#8a5a00", background: "#fff4d6", padding: 8, borderRadius: 10 }}>{t.noCut}</p>}
          <img alt={t.alt} src={still3d?.url || result.image_url} style={{ width: "100%", borderRadius: 12 }} />
          <p style={{ fontSize: 11, margin: "4px 0 0", textAlign: "center", color: still3d?.url ? "#6d6590" : "#b3261e", wordBreak: "break-word" }} dir="ltr">{still3d?.url ? `3D · WebGL2 · GPU: ${still3d.gpu || "?"} · ${still3d.width}×${still3d.height}` : still3d?.fallback ? `${lang === "en" ? "⚠ fallback server image" : "⚠ صورة السيرفر الاحتياطية"} · ${still3d.reason}` : (lang === "en" ? "rendering 3D…" : "جاري التصيير ثلاثي الأبعاد…")} · {result.engine || ""}</p>
          <button style={S.btn} onClick={saveImage}>{t.saveImg}</button>
          <button style={{ ...S.btn, ...S.alt, opacity: busy ? 0.6 : 1 }} disabled={!!busy} onClick={generateImage}>{busy === "image" ? t.genBusy : t.reroll}</button>

          <h2 style={{ ...S.h2, marginTop: 18 }}>{t.video}</h2>
          <div style={{ fontSize: 13, color: "#6d6590", margin: "0 0 6px" }}>{t.dur}</div>
          <div style={{ ...S.seg, marginBottom: 10 }}>{[5, 10, 15].map((n) => <button key={n} onClick={() => setSeconds(n)} style={segBtn(seconds === n)}>{n} {t.sec}</button>)}</div>
          <div style={{ display: "flex", justifyContent: "center", background: "#ece7ff", padding: 10, borderRadius: 12 }}>
            {video
              ? <video src={video.url} controls playsInline muted loop autoPlay style={{ maxWidth: "100%", maxHeight: "60vh", borderRadius: 8 }} />
              : <canvas ref={canvasRef} style={{ maxWidth: "100%", maxHeight: "60vh", borderRadius: 8 }} />}
          </div>
          {video?.info && <p style={{ fontSize: 12, color: "#6d6590", margin: "6px 0 0", textAlign: "center" }} dir="ltr">{video.info}</p>}
          {video?.diag && <p style={{ fontSize: 11, color: video.warn ? "#b3261e" : "#6d6590", margin: "4px 0 0", textAlign: "center", wordBreak: "break-word" }} dir="ltr">{video.diag}</p>}
          {video
            ? <button style={S.btn} onClick={saveVideo}>{t.saveVid}</button>
            : <>
              <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, fontSize: 13.5, color: "#4a4270" }}><input type="checkbox" checked={voiceOn} disabled={!availVoices.length} onChange={(e) => setVoiceOn(e.target.checked)} /> {lang === "en" ? "Voice-over (local, no API)" : "تعليق صوتي (محلي، بدون API)"}</label>
              {!availVoices.length && <p style={{ fontSize: 12, color: "#b3261e", margin: "4px 0 0" }}>{lang === "en" ? "No licensed local voice is installed for this language yet (see docs/VOICEOVER.md). The script below is still generated." : "لا يوجد صوت محلي مرخّص مثبّت لهذه اللغة بعد (راجع docs/VOICEOVER.md). النص أدناه يُولَّد ويمكن تعديله."}</p>}
              {vLang === "ar" && <div style={{ ...S.seg, marginTop: 6 }}>{[["gulf", "خليجي"], ["msa", "فصحى"]].map(([k, l]) => <button key={k} onClick={() => setDialect(k)} style={segBtn(dialect === k)}>{l}</button>)}</div>}
              <div style={{ ...S.seg, marginTop: 6 }}>{[["any", lang === "en" ? "Any" : "أي صوت"], ["female", lang === "en" ? "Female" : "نسائي"], ["male", lang === "en" ? "Male" : "رجالي"]].map(([k, l]) => <button key={k} onClick={() => setGender(k)} style={segBtn(gender === k)}>{l}</button>)}</div>
              {scriptObj && <textarea style={{ ...S.input, minHeight: 96, marginTop: 6, direction: vLang === "ar" ? "rtl" : "ltr" }} value={scriptText} onChange={(e) => setScriptText(e.target.value)} placeholder={lang === "en" ? "Voice-over script (one line per sentence)" : "نص التعليق (سطر لكل جملة)"} />}
              {scriptObj && <button style={{ ...S.btn, ...S.alt, minHeight: 40, opacity: previewing || !availVoices.length ? 0.5 : 1 }} disabled={previewing || !availVoices.length} onClick={previewVoice}>{previewing ? "…" : lang === "en" ? "▶ Preview voice" : "▶ معاينة الصوت"}</button>}
              {voiceMsg && <p style={{ fontSize: 11.5, color: "#6d6590", margin: "4px 0 0" }}>{voiceMsg}</p>}
              <div style={{ ...S.seg, marginTop: 8 }}>{[["auto", lang === "en" ? "Auto" : "تلقائي"], ["1080", "1080p"]].map(([k, l]) => <button key={k} onClick={() => setVq(k)} style={segBtn(vq === k)}>{l}</button>)}</div>
        <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, fontSize: 13.5, color: "#4a4270" }}><input type="checkbox" checked={music} onChange={(e) => setMusic(e.target.checked)} /> {lang === "en" ? "Music + sound effects (generated in-app, royalty-free)" : "موسيقى وتأثيرات صوتية (مولّدة داخل التطبيق، بلا حقوق)"}</label>
        
              <button style={{ ...S.btn, ...S.alt, opacity: busy ? 0.6 : 1 }} disabled={!!busy} onClick={generateVideo}>{busy === "video" ? `${t.mkBusy} ${Math.round(progress * 100)}%` : t.mkVideo}</button>
            </>}
          <p style={{ fontSize: 12, color: "#6d6590", margin: "8px 0 0" }}>{t.vidNote}</p>
        </div>
      )}
    </div></main>
  );
}
