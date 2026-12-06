"use client";
/*
 * لوحة التعليق الصوتي للتاجر: اللغة → اللهجة → الصوت (مع عينة قبل التنزيل) → النص (توليد/تعديل/تشكيل/أسلوب)
 * → السرعة والمستوى → الاستماع وإعادة التوليد. كل شيء على جهاز التاجر؛ لا API مدفوع ولا رجوع تلقائي لصوت آخر.
 * يعرض فقط الأصوات التي يعتمدها الخادم (ترخيص + جودة + توافق). وضع المختبر (Preview للسوبر أدمن) يضع علامة «تجريبي».
 */
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { buildVoiceScript } from "../../lib/studio/voice/script";
import { renderVoiceover } from "../../lib/studio/voice/plan";
import { loadVoiceCatalog, DIALECT_LABEL, scriptDialect } from "../../lib/studio/voice/catalog";
import { createVoiceSession, unloadVoice, isRunnable } from "../../lib/studio/voice/engines";
import { cachedState, deleteVoiceFiles, fmtMB, voiceBytes, pruneStaleFiles } from "../../lib/studio/voice/engines/store";
import { checkVoiceDevice, reasonText } from "../../lib/studio/voice/engines/device";
import { createAudioContext } from "../../lib/studio/scene/audio";

const L = {
  ar: {
    title: "تعليق صوتي", none: "بدون تعليق", ar: "العربية", en: "English", dialect: "اللهجة", voice: "الصوت", sample: "عينة", sampleHint: "تُشغَّل بدون تنزيل النموذج",
    noVoices: "لا توجد أصوات معتمدة لهذه اللغة بعد. النص أدناه يُولَّد ويمكن تعديله.", unavailable: "مكتبة الأصوات غير متاحة حالياً.",
    lab: "تجريبي — غير معتمد (يظهر لك فقط)", onDevice: "محمّل على الجهاز", size: "الحجم", female: "نسائي", male: "رجالي",
    script: "نص التعليق (سطر لكل جملة)", textStyle: "أسلوب النص", auto: "تلقائي", luxury: "فاخر", energetic: "حماسي", calm: "هادئ",
    textStyleNote: "يغيّر الصياغة والإيقاع فقط، لا نبرة الصوت.", regenText: "↻ نص آخر", tashkeel: "تشكيل تلقائي للنص العربي", tashkeelNow: "تشكيل النص الآن",
    tashkeelNeed: "هذا الصوت يحتاج تشكيلاً ويُطبَّق تلقائياً قبل التوليد.", tashkeelNo: "هذا الصوت لا يحتاج تشكيلاً.",
    speed: "سرعة الإلقاء", volume: "مستوى الصوت", listen: "▶ استمع للتعليق", regen: "↻ أعد توليد الصوت", del: "حذف الصوت من الجهاز", delDone: "حُذف الصوت من الجهاز.",
    dl: "جاري التنزيل", verify: "جاري التحقق من الملفات", init: "جاري تجهيز المحرك", gen: "جاري توليد الصوت", once: "يُنزَّل مرة واحدة ويُحفظ على جهازك، ولا يُحمَّل غيره.",
    big: "حجم كبير: يفضّل استخدام Wi‑Fi.", notCached: "تعذّر حفظ الصوت على الجهاز؛ سيعمل في هذه الجلسة فقط.", replaced: "تم استبدال الصوت المحمَّل.",
    pick: "اختر صوتاً", fits: "يُضبط طول التعليق تلقائياً على مدة الفيديو.",
  },
  en: {
    title: "Voice-over", none: "No voice-over", ar: "Arabic", en: "English", dialect: "Dialect", voice: "Voice", sample: "Sample", sampleHint: "Plays without downloading the model",
    noVoices: "No approved voices for this language yet. The script below is still generated and editable.", unavailable: "The voice library is unavailable right now.",
    lab: "Experimental — not approved (visible to you only)", onDevice: "On this device", size: "Size", female: "Female", male: "Male",
    script: "Voice-over script (one line per sentence)", textStyle: "Script style", auto: "Auto", luxury: "Luxury", energetic: "Energetic", calm: "Calm",
    textStyleNote: "Changes wording and pacing only, not the voice tone.", regenText: "↻ Another script", tashkeel: "Auto diacritics for Arabic text", tashkeelNow: "Add diacritics now",
    tashkeelNeed: "This voice needs diacritics; they are added automatically before generation.", tashkeelNo: "This voice does not need diacritics.",
    speed: "Speaking speed", volume: "Volume", listen: "▶ Listen to the voice-over", regen: "↻ Regenerate voice", del: "Remove voice from this device", delDone: "Voice removed from this device.",
    dl: "Downloading", verify: "Verifying files", init: "Preparing engine", gen: "Generating voice", once: "Downloaded once and kept on your device. Only the voice you pick is downloaded.",
    big: "Large download: Wi‑Fi recommended.", notCached: "Could not store the voice on this device; it works for this session only.", replaced: "The loaded voice was replaced.",
    pick: "Pick a voice", fits: "The voice-over is fitted to the video length automatically.",
  },
};
const card = { background: "#faf8ff", border: "1px solid #e2dcf7", borderRadius: 12, padding: 10, marginTop: 8 };
const seg = { display: "flex", gap: 6, background: "#ece7ff", padding: 4, borderRadius: 12, marginTop: 8 };
const segBtn = (on) => ({ flex: 1, minHeight: 40, padding: "8px 4px", border: 0, borderRadius: 9, fontWeight: 700, fontSize: 13.5, cursor: "pointer", background: on ? "#fff" : "transparent", color: on ? "#6a4df0" : "#6d6590" });
const btn = { display: "block", width: "100%", minHeight: 44, padding: 11, borderRadius: 12, border: 0, background: "#6a4df0", color: "#fff", fontWeight: 700, fontSize: 15, marginTop: 8, cursor: "pointer" };
const alt = { background: "#ece7ff", color: "#6a4df0" };
const input = { width: "100%", padding: 12, borderRadius: 12, border: "1px solid #d9d2f3", fontSize: 16, marginTop: 8, boxSizing: "border-box", background: "#fff", color: "#1d1440" };

const VoicePanel = forwardRef(function VoicePanel({ lang = "ar", result, seconds = 10, hidden = false, onError = () => {} }, ref) {
  const t = L[lang === "en" ? "en" : "ar"], ar = lang !== "en";
  const [mode, setMode] = useState("none");                       // none | ar | en
  const [catalog, setCatalog] = useState({ voices: [], catalog: "ok", lab: false });
  const [dialect, setDialect] = useState("");
  const [slug, setSlug] = useState("");
  const [cached, setCached] = useState({});                       // slug -> bool
  const [speed, setSpeed] = useState(1);
  const [volume, setVolume] = useState(100);
  const [style, setStyle] = useState("auto");
  const [variant, setVariant] = useState(0);
  const [tash, setTash] = useState(true);
  const [text, setText] = useState("");
  const [prog, setProg] = useState(null);                         // {label, pct}
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const sessionRef = useRef({ slug: null, api: null });
  const memo = useRef(new Map());
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState("");

  useEffect(() => { loadVoiceCatalog().then((c) => { setCatalog(c); if (c.catalog !== "unavailable") pruneStaleFiles(c.voices).catch(() => {}); }); }, []);
  useEffect(() => () => { audioRef.current?.pause(); unloadVoice(); }, []);

  const vLang = mode === "none" ? null : mode;
  const voices = useMemo(() => (vLang ? catalog.voices.filter((v) => v.lang === vLang && isRunnable(v)) : []), [catalog, vLang]);
  const dialects = useMemo(() => { const set = new Set(); voices.forEach((v) => (v.dialect || []).forEach((d) => set.add(d))); return [...set]; }, [voices]);
  const shown = useMemo(() => voices.filter((v) => !dialect || (v.dialect || []).includes(dialect)), [voices, dialect]);
  const voice = useMemo(() => voices.find((v) => v.slug === slug) || null, [voices, slug]);

  // عند تغيير اللغة: لا نختار صوتاً تلقائياً — يختاره التاجر بنفسه (لا رجوع صامت)
  useEffect(() => { setDialect(""); setSlug(""); setMsg(""); }, [mode]);
  useEffect(() => { (async () => { const m = {}; for (const v of voices) m[v.slug] = v.engine_id === "sherpa" ? false : (await cachedState(v)).cached; setCached(m); })(); }, [voices]);

  const scriptObj = useMemo(() => (result?.copy && vLang ? buildVoiceScript({ copy: result.copy, group: result.plan?.group || "general", lang: vLang, dialect: voice ? scriptDialect(voice) : (dialect === "msa" ? "msa" : "gulf"), D: seconds, seed: result.plan?.seed || 1, style, variant }) : null),
    [result?.copy, result?.plan?.group, result?.plan?.seed, vLang, voice, dialect, seconds, style, variant]);
  const scriptKey = scriptObj ? `${vLang}|${scriptDialect(voice)}|${seconds}|${style}|${variant}|${result?.plan?.seed}|${result?.copy?.title}` : "";
  useEffect(() => { if (scriptObj) setText(scriptObj.segments.map((x) => x.text).join("\n")); }, [scriptKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const needsTash = !!voice?.needs_tashkeel;
  const wantTash = needsTash ? true : false;

  function progress(p) {
    if (!p || !p.total) return;
    const pct = Math.round((p.loaded / p.total) * 100);
    const label = p.phase === "verify" ? t.verify : p.phase === "init" ? t.init : p.phase === "done" ? t.init : t.dl;
    setProg({ label, pct: p.phase === "init" ? 100 : pct });
  }
  async function ensureSession() {
    if (!voice) throw new Error(t.pick);
    const cur = sessionRef.current;
    if (cur.slug === voice.slug && cur.api) return cur.api;
    cur.api?.dispose?.(); sessionRef.current = { slug: null, api: null }; memo.current.clear();
    const api = await createVoiceSession(voice, { onProgress: progress });
    sessionRef.current = { slug: voice.slug, api };
    if (api.info?.notCached) setMsg(t.notCached);
    setCached((c) => ({ ...c, [voice.slug]: !api.info?.notCached }));
    return api;
  }
  const errText = (e) => { const m = String(e?.message || e); return m === "voice_replaced" ? t.replaced : reasonText(m, lang) === m ? m : reasonText(m, lang); };

  // synth مع ذاكرة مؤقتة: المعاينة ثم إنشاء الفيديو لا يعيدان توليد نفس الجملة
  const makeSynth = (api, force) => async ({ text: tx, speed: sp }) => {
    const key = `${voice.slug}|${tx}|${(sp * speed).toFixed(3)}|${wantTash}`;
    if (!force && memo.current.has(key)) return memo.current.get(key);
    const r = await api.synth({ text: tx, speed: sp * speed, diacritize: wantTash });
    memo.current.set(key, r); return r;
  };
  function segments() {
    if (!scriptObj) return [];
    const lines = text.split("\n").map((x) => x.trim()).filter(Boolean);
    const segs = scriptObj.segments.map((sg, i) => ({ ...sg, text: lines[i] ?? "", alts: lines[i] && lines[i] === sg.text ? sg.alts : [] })).filter((sg) => sg.text);
    if (lines.length > segs.length && segs.length) segs[segs.length - 1].text += " " + lines.slice(segs.length).join(" ");
    return segs;
  }
  async function render(audioCtx, force = false) {
    const api = await ensureSession();
    setProg({ label: t.gen, pct: 100 });
    const { clips } = await renderVoiceover({ segments: segments(), synth: makeSynth(api, force), audioCtx, speed: voice.default_speed * (scriptObj?.rate || 1), onProgress: (x) => setProg({ label: t.gen, pct: Math.round(x * 100) }) });
    return { clips, volume: volume / 100 };
  }

  useImperativeHandle(ref, () => ({
    active: () => mode !== "none" && !!voice,
    // release=true: بعد التوليد نُنهي عامل النموذج ونفرّغ ذاكرته قبل ريندر الفيديو (الكليبات AudioBuffer مستقلة عنه) — يخفف ضغط الذاكرة على الآيفون
    prepare: async (audioCtx, { release = false } = {}) => {
      try { const r = await render(audioCtx); if (release) { sessionRef.current = { slug: null, api: null }; memo.current.clear(); await unloadVoice(); } return r; }
      finally { setProg(null); }
    },
  }));

  async function listen(force = false) {
    setBusy(true); setMsg(""); onError("");
    try {
      const ctx = createAudioContext(); await ctx.resume?.();
      const r = await render(ctx, force); const t0 = ctx.currentTime + 0.1;
      const out = ctx.createGain(); out.gain.value = Math.max(0, volume / 100) * 1.2; out.connect(ctx.destination);
      r.clips.forEach((c) => { const s = ctx.createBufferSource(); s.buffer = c.buffer; s.playbackRate.value = c.rate; s.connect(out); s.start(t0 + c.start); });
      setMsg(r.clips.map((c) => `${c.start.toFixed(1)}s ▸ ${c.text}`).join("  |  "));
      setTimeout(() => ctx.close(), (r.clips.at(-1)?.end || 1) * 1000 + 800);
    } catch (e) { onError(errText(e)); } finally { setBusy(false); setProg(null); }
  }
  async function diacritizeNow() {
    setBusy(true); onError("");
    try { const api = await ensureSession(); const out = []; for (const line of text.split("\n")) out.push(line.trim() ? await api.diacritize(line) : ""); setText(out.join("\n")); }
    catch (e) { onError(errText(e)); } finally { setBusy(false); setProg(null); }
  }
  async function removeVoice() {
    if (!voice) return;
    if (sessionRef.current.slug === voice.slug) { await unloadVoice(); sessionRef.current = { slug: null, api: null }; memo.current.clear(); }
    await deleteVoiceFiles(voice); setCached((c) => ({ ...c, [voice.slug]: false })); setMsg(t.delDone);
  }
  function playSample(v) {
    if (!v.sample_url) return;
    if (playing === v.slug) { audioRef.current?.pause(); setPlaying(""); return; }
    audioRef.current?.pause();
    const a = new Audio(v.sample_url); audioRef.current = a; setPlaying(v.slug);
    a.onended = () => setPlaying(""); a.onerror = () => setPlaying(""); a.play().catch(() => setPlaying(""));
  }

  const dev = voice ? checkVoiceDevice(voice) : null;
  return (
    <div style={{ display: hidden ? "none" : "block", marginTop: 8 }}>
      <h2 style={{ fontSize: 15, margin: "8px 0 0", fontWeight: 700 }}>{t.title}</h2>
      <div style={seg}>{[["none", t.none], ["ar", t.ar], ["en", t.en]].map(([k, l]) => <button key={k} onClick={() => setMode(k)} style={segBtn(mode === k)}>{l}</button>)}</div>

      {mode !== "none" && <>
        {catalog.catalog === "unavailable" && !voices.length && <p style={{ fontSize: 12, color: "#b3261e", margin: "6px 0 0" }}>{t.unavailable}</p>}
        {!voices.length && catalog.catalog !== "unavailable" && <p style={{ fontSize: 12, color: "#b3261e", margin: "6px 0 0" }}>{t.noVoices}</p>}

        {dialects.length > 1 && <div style={seg}>
          <button onClick={() => setDialect("")} style={segBtn(!dialect)}>{t.auto}</button>
          {dialects.map((d) => <button key={d} onClick={() => setDialect(d)} style={segBtn(dialect === d)}>{(DIALECT_LABEL[d] || [d, d])[ar ? 0 : 1]}</button>)}
        </div>}

        {shown.map((v) => {
          const on = v.slug === slug, d = checkVoiceDevice(v);
          return (
            <div key={v.slug} style={{ ...card, borderColor: on ? "#6a4df0" : "#e2dcf7", borderWidth: on ? 2 : 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <button onClick={() => setSlug(v.slug)} aria-pressed={on} style={{ flex: 1, textAlign: ar ? "right" : "left", background: "none", border: 0, padding: 0, cursor: "pointer", color: "#1d1440", minHeight: 44 }}>
                  <div style={{ fontWeight: 700, fontSize: 14.5 }}>{on ? "● " : "○ "}{ar ? v.name_ar : v.name_en}</div>
                  <div style={{ fontSize: 12, color: "#6d6590" }}>{v.gender === "female" ? t.female : t.male} · {(v.dialect || []).map((x) => (DIALECT_LABEL[x] || [x, x])[ar ? 0 : 1]).join(" / ")}{v.model_size_bytes ? ` · ${t.size}: ${fmtMB(voiceBytes(v) || v.model_size_bytes)}` : ""}{cached[v.slug] ? ` · ✓ ${t.onDevice}` : ""}</div>
                </button>
                {v.sample_url && <button onClick={() => playSample(v)} aria-label={t.sample} style={{ minWidth: 64, minHeight: 44, borderRadius: 12, border: 0, background: "#ece7ff", color: "#6a4df0", fontWeight: 700, cursor: "pointer" }}>{playing === v.slug ? "■" : "▶"} {t.sample}</button>}
              </div>
              {v.lab && <div style={{ fontSize: 11.5, color: "#b3261e", marginTop: 4 }}>⚠ {t.lab}</div>}
              {!d.ok && <div style={{ fontSize: 11.5, color: "#b3261e", marginTop: 4 }}>{reasonText(d.reason, lang)}</div>}
              {d.ok && d.warn && on && <div style={{ fontSize: 11.5, color: "#8a6d00", marginTop: 4 }}>{reasonText(d.warn, lang)}</div>}
            </div>
          );
        })}
        {shown.length > 0 && <p style={{ fontSize: 11.5, color: "#6d6590", margin: "6px 0 0" }}>{t.sampleHint}. {t.once}{voice && voiceBytes(voice) > 50e6 && !cached[voice.slug] ? " " + t.big : ""}</p>}

        {scriptObj && <>
          <div style={{ fontSize: 12.5, color: "#4a4270", marginTop: 8 }}>{t.textStyle}</div>
          <div style={seg}>{[["auto", t.auto], ["luxury", t.luxury], ["energetic", t.energetic], ["calm", t.calm]].map(([k, l]) => <button key={k} onClick={() => setStyle(k)} style={segBtn(style === k)}>{l}</button>)}</div>
          <p style={{ fontSize: 11.5, color: "#6d6590", margin: "4px 0 0" }}>{t.textStyleNote} {t.fits}</p>
          <textarea style={{ ...input, minHeight: 100, direction: vLang === "ar" ? "rtl" : "ltr" }} value={text} onChange={(e) => setText(e.target.value)} placeholder={t.script} />
          <button style={{ ...btn, ...alt, minHeight: 40 }} onClick={() => setVariant((v) => v + 1)} disabled={busy}>{t.regenText}</button>
          {vLang === "ar" && voice && <p style={{ fontSize: 11.5, color: "#6d6590", margin: "4px 0 0" }}>{needsTash ? t.tashkeelNeed : t.tashkeelNo}</p>}
          {vLang === "ar" && needsTash && <button style={{ ...btn, ...alt, minHeight: 40 }} onClick={diacritizeNow} disabled={busy}>{t.tashkeelNow}</button>}
        </>}

        <label style={{ display: "block", fontSize: 13, color: "#4a4270", marginTop: 10 }}>{t.speed}: {speed.toFixed(2)}×
          <input type="range" min="0.8" max="1.25" step="0.05" value={speed} onChange={(e) => { setSpeed(+e.target.value); }} style={{ width: "100%" }} /></label>
        <label style={{ display: "block", fontSize: 13, color: "#4a4270", marginTop: 6 }}>{t.volume}: {volume}%
          <input type="range" min="0" max="150" step="5" value={volume} onChange={(e) => setVolume(+e.target.value)} style={{ width: "100%" }} /></label>

        {prog && <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 12, color: "#4a4270" }}>{prog.label}… {prog.pct}%</div>
          <div style={{ height: 6, background: "#e2dcf7", borderRadius: 4, overflow: "hidden" }}><div style={{ width: `${prog.pct}%`, height: "100%", background: "#6a4df0" }} /></div>
        </div>}

        <button style={{ ...btn, opacity: busy || !voice || !scriptObj || (dev && !dev.ok) ? 0.5 : 1 }} disabled={busy || !voice || !scriptObj || (dev && !dev.ok)} onClick={() => listen(false)}>{busy ? "…" : t.listen}</button>
        <button style={{ ...btn, ...alt, minHeight: 40, opacity: busy || !voice || !scriptObj ? 0.5 : 1 }} disabled={busy || !voice || !scriptObj} onClick={() => listen(true)}>{t.regen}</button>
        {voice && cached[voice.slug] && <button style={{ ...btn, ...alt, minHeight: 40, color: "#b3261e" }} onClick={removeVoice} disabled={busy}>{t.del}</button>}
        {msg && <p style={{ fontSize: 11.5, color: "#6d6590", margin: "6px 0 0", wordBreak: "break-word" }}>{msg}</p>}
      </>}
    </div>
  );
});
export default VoicePanel;
