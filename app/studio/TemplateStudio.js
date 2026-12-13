"use client";
/*
 * الاستوديو المتكامل (تجريبي): من المنتج إلى تنزيل الإعلان في بطاقة واحدة، فوق المحركات الحالية دون تعديلها:
 *   المنتج ← اللغة ← الصوت (ذكر/أنثى + عينة) ← النص (تلقائي من بيانات المنتج وقابل للتعديل) ← التصميم/الخلفية/المقاس ← معاينة ← تصدير صورة وفيديو Full HD.
 * القص والنصوص المنظّفة من /api/studio/render (نفس القواعد: ملكية، إقرار مسؤولية، لا نقاط)، الرسم من lib/studio/templates،
 * الفيديو عبر exportSceneVideo (renderer مخصص) والصوت عبر VoicePanel (Audar تجريبي + بقية المحركات).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import VoicePanel from "./VoicePanel";
import { createTemplate, loadTemplateFonts, TEMPLATES } from "../../lib/studio/templates";
import { BACKGROUNDS, FORMAT_LIST, steamFor } from "../../lib/studio/templates/library";
import { exportSceneVideo } from "../../lib/studio/scene/export";
import { createAudioContext } from "../../lib/studio/scene/audio";
import { checkCutout } from "../../lib/studio/qa/cutout-checks";
import { MESSAGES } from "../../lib/studio/qa/severity";
import { reasonText } from "../../lib/studio/voice/engines/device";

const D = 15;
/* نوافذ الكلام لقوالب الاستوديو (D=15) مرتبطة بلقطاتها: تعريف، لقطة التفاصيل، السعر، الدعوة للشراء */
const WINDOWS = { intro: [0.9, 5.2], feat: [5.6, 9.8], feat3: [8.2, 10.0], price: [10.3, 13.4], cta: [13.55, 14.9] };
const VOICE_OPTS = { bed: 0.85, duckGain: 0.32, duckRelease: 0.45 }; // خفض موسيقى ألطف وثابت (مقاس: −10dB، الصوت أعلى 14–19dB)

const L = {
  ar: { title: "استوديو زهلة المتكامل (تجريبي)", sub: "من المنتج إلى الإعلان في صفحة واحدة. الصوت التجريبي غير معتمد تجارياً.",
    s1: "١. لغة الإعلان", ar: "العربية", en: "English", s2: "٢. الصوت (رجالي / نسائي)", s3: "٣. نص الإعلان", s3n: "يُملأ تلقائياً من بيانات المنتج، وتعدّله كما تريد.",
    s4: "٤. التصميم والخلفية والمقاس", design: "التصميم", bg: "الخلفية", size: "المقاس", s5: "٥. المعاينة والتصدير",
    name: "اسم المنتج", subtitle: "سطر وصف (اختياري)", feat: "ميزة", price: "السعر", oldPrice: "السعر القديم (للخصم)", cta: "عبارة الدعوة", contact: "رقم/حساب التواصل", loc: "الموقع",
    prepare: "جهّز التصميم", preparing: "جاري قص المنتج…", ready: "المنتج جاهز", music: "موسيقى خلفية", musicLevel: "مستوى الموسيقى",
    img: "تصدير صورة Full HD", vid: "تصدير فيديو Full HD", busyV: "جاري تصدير الفيديو", save: "حفظ / مشاركة", play: "▶ معاينة", stop: "⏹ إيقاف",
    needResp: "هذا المنتج يحتاج تأكيد مسؤولية قبل التصميم. افتح الوضع الكلاسيكي وأكّد المسؤولية، ثم ارجع.", noProduct: "اختر منتجاً أولاً.",
    expBad: "تعذر التصدير على هذا الجهاز:", noWC: "هذا المتصفح لا يدعم تصدير الفيديو الدقيق (WebCodecs). جرّب Safari/Chrome حديث.", audioOnDevice: "الصوت يُولَّد قبل التصدير ويتزامن تلقائياً مع المشاهد.",
    warn: "تنبيه جودة القص", blocked: "التصدير موقوف: في قص المنتج عيب حرج. جرّب صورة أوضح للمنتج ثم أعد التجهيز.", fixed: "كل التصاميم تُحسب على جهازك؛ لا نقاط تُخصم.", spoken: "نص الصوت يُعدَّل داخل لوحة الصوت أدناه.", noShop: "اسم المتجر يظهر تلقائياً من بيانات محلك.",
    cafe: "مشهد فوتوغرافي", steam: "بخار (للمشروبات الساخنة)", res: "الدقة الفعلية", dur: "المدة", mb: "الحجم" },
  en: { title: "ZAHLA Integrated Studio (experimental)", sub: "From product to finished ad on one page. Experimental voices are not commercially approved.",
    s1: "1. Ad language", ar: "Arabic", en: "English", s2: "2. Voice (male / female)", s3: "3. Ad text", s3n: "Filled from the product data automatically; edit freely.",
    s4: "4. Design, background and size", design: "Design", bg: "Background", size: "Size", s5: "5. Preview and export",
    name: "Product name", subtitle: "Tagline (optional)", feat: "Feature", price: "Price", oldPrice: "Old price (for discount)", cta: "Call to action", contact: "Contact", loc: "Location",
    prepare: "Prepare design", preparing: "Cutting out the product…", ready: "Product ready", music: "Background music", musicLevel: "Music level",
    img: "Export Full HD image", vid: "Export Full HD video", busyV: "Exporting video", save: "Save / Share", play: "▶ Preview", stop: "⏹ Stop",
    needResp: "This product needs a responsibility confirmation first. Open classic mode, confirm, then come back.", noProduct: "Choose a product first.",
    expBad: "Export failed on this device:", noWC: "This browser lacks precise video export (WebCodecs). Try a recent Safari/Chrome.", audioOnDevice: "Voice is generated before export and auto-synced to the scenes.",
    warn: "Cutout quality warning", blocked: "Export blocked: the product cutout has a critical defect. Use a clearer product photo and prepare again.", fixed: "Everything is rendered on your device; no points are deducted.", spoken: "Edit the spoken text in the voice panel below.", noShop: "Your shop name is added automatically.",
    cafe: "Photo scene", steam: "Steam (hot drinks)", res: "Actual resolution", dur: "Duration", mb: "Size" },
};
const card = { background: "#fff", border: "1px solid #D3E2D6", borderRadius: 16, padding: 14, marginTop: 12 };
const h2 = { fontSize: 15, margin: "0 0 8px", fontWeight: 700 };
const inp = { width: "100%", padding: 12, borderRadius: 12, border: "1px solid #C6D8CA", fontSize: 16, marginTop: 6, boxSizing: "border-box", background: "#fff", color: "#0C2A1E" };
const btn = { boxShadow: "0 2px 0 #D9AE45", display: "block", width: "100%", minHeight: 48, padding: 13, borderRadius: 14, border: 0, background: "#0E5A3F", color: "#fff", fontWeight: 700, fontSize: 16, marginTop: 10, cursor: "pointer" };
const alt = { background: "#E6F0E8", color: "#0E5A3F", boxShadow: "none" };
const seg = { display: "flex", gap: 6, background: "#E6F0E8", padding: 4, borderRadius: 12, marginTop: 6, flexWrap: "wrap" };
const sb = (on) => ({ flex: 1, minHeight: 40, padding: "8px 6px", border: 0, borderRadius: 9, fontWeight: 700, fontSize: 13.5, cursor: "pointer", background: on ? "#fff" : "transparent", color: on ? "#0E5A3F" : "#56705F" });
const toWest = (v) => String(v ?? "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/٫/g, ".").replace(/[٬,]/g, "");
const loadImg = (url) => new Promise((res, rej) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = () => rej(new Error("image_load_failed")); i.src = url; });
const canvasToBlob = (c, type = "image/png") => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("blob_failed"))), type));

export default function TemplateStudio({ productId, product, shareOrSave, uiLang = "ar" }) {
  const t = L[uiLang === "en" ? "en" : "ar"];
  const [lang, setLang] = useState(uiLang === "en" ? "en" : "ar");
  const [design, setDesign] = useState("cafe");
  const [bg, setBg] = useState("walnut");
  const [format, setFormat] = useState("1:1");
  const [steam, setSteam] = useState(true);
  const [f, setF] = useState({ title: "", subtitle: "", f1: "", f2: "", f3: "", price: "", oldPrice: "", cta: "", contact: "", location: "" });
  const [server, setServer] = useState(null);     // { copy, group, cutout_url }
  const [cut, setCut] = useState(null);           // ImageBitmap
  const [plate, setPlate] = useState(null);
  const [busy, setBusy] = useState("");
  const [prog, setProg] = useState(0);
  const [err, setErr] = useState("");
  const [warns, setWarns] = useState([]);
  const [music, setMusic] = useState(true);
  const [musicLevel, setMusicLevel] = useState(70);
  const [previewing, setPreviewing] = useState(false);
  const [out, setOut] = useState({ image: null, video: null });
  const canvasRef = useRef(null), rafRef = useRef(0), voiceRef = useRef(null);
  const set = (k) => (e) => { setF((p) => ({ ...p, [k]: e.target.value })); setOut({ image: null, video: null }); };

  useEffect(() => { setServer(null); setCut(null); setOut({ image: null, video: null }); setErr(""); setWarns([]);
    setF({ title: product?.name || "", subtitle: "", f1: "", f2: "", f3: "", price: product?.price != null ? String(+Number(product.price).toFixed(2)) : "", oldPrice: "", cta: "", contact: "", location: "" }); }, [productId]); // eslint-disable-line
  useEffect(() => { setF((p) => ({ ...p, cta: "" })); }, [lang]);
  useEffect(() => { const b = BACKGROUNDS.find((x) => x.id === bg); if (!b) return; let off = false; loadImg(b.url).then((i) => !off && setPlate(i)).catch(() => !off && setPlate(null)); return () => { off = true; }; }, [bg]);
  useEffect(() => { if (server) setSteam(steamFor(server.group)); }, [server]);

  // النسخة النهائية للنص: حقول التاجر + بيانات المحل من السيرفر (اسم المتجر، التواصل)
  const copy = useMemo(() => {
    const s = server?.copy || {}, cur = lang === "ar" ? "د.إ" : "AED";
    return { title: f.title.trim() || s.title || "", subtitle: f.subtitle.trim(), features: [f.f1, f.f2, f.f3].map((x) => x.trim()).filter(Boolean),
      price: toWest(f.price).replace(/[^\d.]/g, ""), oldPrice: toWest(f.oldPrice).replace(/[^\d.]/g, ""), cta: f.cta.trim() || (lang === "ar" ? "اطلبه الحين" : "Order now"),
      shopName: s.shopName || "", contact: f.contact.trim() || s.whatsapp || s.instagram || "", location: f.location.trim() || s.location || "", social: f.contact.trim() ? "" : (s.whatsapp && s.instagram ? s.instagram : ""), currency: lang === "ar" ? "درهم" : "AED" };
  }, [f, server, lang]);
  // نص كاتب الصوت يستعمل السعر مع العملة (نفس صيغة محرك الاستوديو الحالي)
  const voiceCopy = useMemo(() => {
    const cur = lang === "ar" ? "د.إ" : "AED"; const o = Number(copy.oldPrice), p = Number(copy.price);
    const disc = o > p && p > 0 ? Math.round(((o - p) / o) * 100) : 0;
    return { ...copy, price: copy.price ? `${copy.price} ${cur}` : "", discount: disc >= 1 && disc <= 90 ? `${disc}%` : "" };
  }, [copy, lang]);

  async function prepare() {
    if (!productId) { setErr(t.noProduct); return; }
    setErr(""); setBusy("prep"); setOut({ image: null, video: null }); setServer(null); setCut(null); setWarns([]);
    try {
      await loadTemplateFonts();
      const res = await fetch("/api/studio/render", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ product_id: productId, format: "1:1", language: lang, title: f.title, price: toWest(f.price), show_discount: false }) });
      const data = await res.json();
      if (res.status === 409 && data.code === "RESPONSIBILITY_ACCEPTANCE_REQUIRED") { setErr(t.needResp); return; }
      if (!res.ok || !data.success || !data.cutout_url) throw new Error(data.error || "render_failed");
      const bmp = await createImageBitmap(await (await fetch(data.cutout_url, { mode: "cors" })).blob());
      // فحص قص خفيف قبل التصدير (نفس فاحص الاستوديو الحالي): نعرض التنبيه ولا نخفيه
      try { const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; const x = c.getContext("2d"); x.drawImage(bmp, 0, 0); const r = checkCutout(x.getImageData(0, 0, c.width, c.height)); setWarns((r.issues || []).map((i) => ({ critical: i.severity === "critical", text: (MESSAGES[i.code] || [i.code])[0] + (MESSAGES[i.code]?.[1] ? " — " + MESSAGES[i.code][1] : "") }))); } catch {}
      setServer({ copy: data.copy, group: data.plan?.group || data.style_group || "general", cutout_url: data.cutout_url }); setCut(bmp);
    } catch (e) { setErr(String(e.message || e).slice(0, 160)); } finally { setBusy(""); }
  }

  const build = (fmt = format) => createTemplate({ template: design, product: cut, copy, lang, format: fmt, D, seed: 7, assets: { plate }, opts: { steam } });

  // معاينة حية
  useEffect(() => {
    cancelAnimationFrame(rafRef.current);
    const cv = canvasRef.current; if (!cv || !cut || !plate || busy === "video") return;
    let tpl; try { tpl = build(); } catch (e) { setErr("template_failed:" + String(e.message || e).slice(0, 80)); return; }
    const sc = Math.min(1, 720 / Math.max(tpl.W, tpl.H)); cv.width = Math.round(tpl.W * sc); cv.height = Math.round(tpl.H * sc);
    const full = document.createElement("canvas"); full.width = tpl.W; full.height = tpl.H; const fc = full.getContext("2d"), ctx = cv.getContext("2d"); let t0 = performance.now(), off = false;
    const draw = (sec) => { fc.setTransform(1, 0, 0, 1, 0, 0); tpl.frame(fc, sec); ctx.drawImage(full, 0, 0, cv.width, cv.height); };
    draw(previewing ? 0 : D * 0.82);
    if (previewing) { const tick = () => { if (off) return; const s = ((performance.now() - t0) / 1000) % D; draw(s); rafRef.current = requestAnimationFrame(tick); }; rafRef.current = requestAnimationFrame(tick); }
    return () => { off = true; cancelAnimationFrame(rafRef.current); };
  }, [cut, plate, design, format, lang, copy, steam, previewing, busy]); // eslint-disable-line

  const blocked = warns.some((w) => w.critical); // بوابة الجودة: عيب قص حرج = لا تصدير (نفس قاعدة الاستوديو الكلاسيكي)
  async function exportImage() {
    if (blocked) { setErr(t.blocked); return; }
    setErr(""); setBusy("image");
    try {
      const tpl = build(), c = document.createElement("canvas"); c.width = tpl.W; c.height = tpl.H; tpl.still(c.getContext("2d"));
      const blob = await canvasToBlob(c); setOut((o) => ({ ...o, image: { blob, res: `${tpl.W}×${tpl.H}`, mb: +(blob.size / 1048576).toFixed(1) } }));
    } catch (e) { setErr(t.expBad + " " + String(e.message || e).slice(0, 100)); } finally { setBusy(""); }
  }
  async function exportVideo() {
    if (blocked) { setErr(t.blocked); return; }
    setErr(""); setBusy("video"); setProg(0); setPreviewing(false);
    try {
      const tpl = build();
      let voice = null;
      if (voiceRef.current?.active?.()) { const ac = createAudioContext(); await ac?.resume?.(); voice = await voiceRef.current.prepare(ac, { release: true }); try { ac?.close(); } catch {} }
      const r = await exportSceneVideo({ plan: { W: tpl.W, H: tpl.H }, renderer: { frame: tpl.frame, dispose() {} }, seconds: D, fps: 30, onProgress: setProg, music, sfx: false, voice, musicLevel: musicLevel / 100 });
      setOut((o) => ({ ...o, video: { blob: r.blob, url: URL.createObjectURL(r.blob), res: r.diag.file, secs: r.diag.check?.movieDuration ? Math.round(r.diag.check.movieDuration * 10) / 10 : D, mb: r.diag.fileMB ?? +(r.blob.size / 1048576).toFixed(1), audio: r.diag.audio } }));
    } catch (e) {
      const m = String(e.message || e); const rt = reasonText(m, uiLang); if (rt !== m) { setErr(rt); return; } setErr(m.startsWith("export_unsupported") ? t.noWC + " (" + m.slice(0, 60) + ")" : t.expBad + " " + m.slice(0, 140));
    } finally { setBusy(""); }
  }
  useEffect(() => () => { if (out.video?.url) URL.revokeObjectURL(out.video.url); }, [out.video]);

  const ready = !!(server && cut);
  const vp = useMemo(() => ({ copy: voiceCopy, plan: { group: server?.group || "general", seed: 7 } }), [voiceCopy, server]);
  return (
    <div dir={uiLang === "en" ? "ltr" : "rtl"}>
      <div style={{ ...card, background: "#FFF9E6", borderColor: "#D9AE45" }}><b style={{ fontSize: 15 }}>{t.title}</b><p style={{ margin: "4px 0 0", fontSize: 12.5, color: "#56705F" }}>{t.sub} {t.fixed}</p></div>
      {err && <div style={{ ...card, borderColor: "#f5b5b5", color: "#b3261e" }} role="alert">{err}</div>}

      <div style={card}><h2 style={h2}>{t.s1}</h2>
        <div style={seg}>{[["ar", t.ar], ["en", t.en]].map(([k, l]) => <button key={k} style={sb(lang === k)} onClick={() => { setLang(k); setOut({ image: null, video: null }); }}>{l}</button>)}</div></div>

      <div style={card}><h2 style={h2}>{t.s2}</h2>
        <VoicePanel ref={voiceRef} lang={uiLang} result={ready ? vp : null} seconds={D} windows={WINDOWS} voiceOpts={VOICE_OPTS} genderFilter compactTitle adLang={lang} onError={setErr} />
        <p style={{ fontSize: 12, color: "#56705F", margin: "6px 0 0" }}>{t.spoken} {t.audioOnDevice}</p></div>

      <div style={card}><h2 style={h2}>{t.s3}</h2><p style={{ fontSize: 12, color: "#56705F", margin: "0 0 4px" }}>{t.s3n} {t.noShop}</p>
        <input style={inp} placeholder={t.name} value={f.title} onChange={set("title")} maxLength={70} />
        <input style={inp} placeholder={t.subtitle} value={f.subtitle} onChange={set("subtitle")} maxLength={90} />
        {["f1", "f2", "f3"].map((k, i) => <input key={k} style={inp} placeholder={`${t.feat} ${i + 1}`} value={f[k]} onChange={set(k)} maxLength={24} />)}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}><input style={inp} inputMode="decimal" placeholder={t.price} value={f.price} onChange={set("price")} /><input style={inp} inputMode="decimal" placeholder={t.oldPrice} value={f.oldPrice} onChange={set("oldPrice")} /></div>
        <input style={inp} placeholder={t.cta} value={f.cta} onChange={set("cta")} maxLength={24} />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}><input style={inp} placeholder={t.contact} value={f.contact} onChange={set("contact")} maxLength={30} /><input style={inp} placeholder={t.loc} value={f.location} onChange={set("location")} maxLength={40} /></div></div>

      <div style={card}><h2 style={h2}>{t.s4}</h2>
        <div style={{ fontSize: 13, color: "#2E4D3D" }}>{t.design}</div>
        <div style={seg}>{Object.values(TEMPLATES).filter((x) => x.id === "cafe").map((x) => <button key={x.id} style={sb(design === x.id)} onClick={() => setDesign(x.id)}>{uiLang === "en" ? x.en : x.ar}</button>)}</div>
        <div style={{ fontSize: 13, color: "#2E4D3D", marginTop: 8 }}>{t.bg}</div>
        <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4, marginTop: 6 }}>{BACKGROUNDS.map((b) => <button key={b.id} onClick={() => setBg(b.id)} aria-pressed={bg === b.id} style={{ flex: "0 0 auto", width: 78, border: bg === b.id ? "2px solid #0E5A3F" : "1px solid #C6D8CA", borderRadius: 12, padding: 3, background: "#fff", cursor: "pointer" }}><img alt="" src={b.url} style={{ width: "100%", height: 52, objectFit: "cover", borderRadius: 9 }} /><div style={{ fontSize: 11, color: "#2E4D3D" }}>{uiLang === "en" ? b.en : b.ar}</div></button>)}</div>
        <div style={{ fontSize: 13, color: "#2E4D3D", marginTop: 8 }}>{t.size}</div>
        <div style={seg}>{FORMAT_LIST.map((x) => <button key={x.id} style={sb(format === x.id)} onClick={() => { setFormat(x.id); setOut({ image: null, video: null }); }}>{uiLang === "en" ? x.en : x.ar}</button>)}</div>
        <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10, fontSize: 13.5 }}><input type="checkbox" checked={steam} onChange={(e) => setSteam(e.target.checked)} /> {t.steam}</label></div>

      <div style={card}><h2 style={h2}>{t.s5}</h2>
        <button style={{ ...btn, opacity: busy ? 0.6 : 1 }} disabled={!!busy || !productId} onClick={prepare}>{busy === "prep" ? t.preparing : ready ? t.prepare + " ↻" : t.prepare}</button>
        {warns.length > 0 && <div style={{ marginTop: 8, border: `1px solid ${warns.some((w) => w.critical) ? "#f5b5b5" : "#D9AE45"}`, borderRadius: 12, padding: 10, fontSize: 13 }}><b>{t.warn}</b>{warns.map((w, i) => <div key={i}>{w.critical ? "⛔ " : "⚠ "}{w.text}</div>)}</div>}
        {ready && <>
          <canvas ref={canvasRef} style={{ width: "100%", borderRadius: 14, marginTop: 10, background: "#1b1410", display: "block" }} />
          <button style={{ ...btn, ...alt }} disabled={busy === "video"} onClick={() => setPreviewing((v) => !v)}>{previewing ? t.stop : t.play}</button>
          <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, fontSize: 13.5 }}><input type="checkbox" checked={music} onChange={(e) => setMusic(e.target.checked)} /> {t.music}</label>
          {music && <label style={{ display: "block", fontSize: 13.5, marginTop: 4 }}>{t.musicLevel}: {musicLevel}%<input type="range" min="10" max="100" value={musicLevel} onChange={(e) => setMusicLevel(+e.target.value)} style={{ width: "100%" }} /></label>}
          <button style={{ ...btn, ...alt, opacity: busy ? 0.6 : 1 }} disabled={!!busy || blocked} onClick={exportImage}>{busy === "image" ? "…" : t.img}</button>
          {out.image && <><div style={{ fontSize: 12.5, color: "#2E4D3D", marginTop: 4 }}>{t.res}: <b dir="ltr">{out.image.res}</b> · {t.mb}: <b dir="ltr">{out.image.mb} MB</b></div><button style={btn} onClick={() => shareOrSave(out.image.blob, "zahla-ad.png", "image/png")}>{t.save} (PNG)</button></>}
          <button style={{ ...btn, opacity: busy ? 0.6 : 1 }} disabled={!!busy || blocked} onClick={exportVideo}>{busy === "video" ? `${t.busyV} ${Math.round(prog * 100)}%` : t.vid}</button>
          {out.video && <>
            <video src={out.video.url} controls playsInline style={{ width: "100%", borderRadius: 14, marginTop: 10, background: "#000" }} />
            <div style={{ fontSize: 12.5, color: "#2E4D3D", marginTop: 4 }}>{t.res}: <b dir="ltr">{out.video.res}</b> · {t.dur}: <b>{out.video.secs}s</b> · {t.mb}: <b dir="ltr">{out.video.mb} MB</b> · <span dir="ltr">{out.video.audio}</span></div>
            <button style={btn} onClick={() => shareOrSave(out.video.blob, "zahla-ad.mp4", "video/mp4")}>{t.save} (MP4)</button></>}
        </>}
      </div>
    </div>
  );
}
