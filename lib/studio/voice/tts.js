/*
 * محوّل محرك الصوت المحلي (Piper/VITS عبر sherpa-onnx WebAssembly) — يعمل داخل جهاز المستخدم، بدون سيرفر ولا API.
 * كل صوت حزمة WASM مستقلة في /public/tts/<voice>/ ، تُحمَّل في iframe معزول (لأن كل حزمة تعرّف Module عامّاً).
 * الأصوات المتاحة تُعرَّف في /public/tts/manifest.json — ولا يُدرج فيه إلا صوت تحقّق مالك المشروع من ترخيصه التجاري.
 */
export async function loadVoiceManifest() {
  try { const r = await fetch("/tts/manifest.json", { cache: "no-store" }); if (!r.ok) return { voices: [] }; const m = await r.json(); return { voices: (m.voices || []).filter((v) => v.licenseVerified === true) }; }
  catch { return { voices: [] }; }
}
export const voicesFor = (manifest, lang, dialect = null) => manifest.voices.filter((v) => v.lang === lang && (!dialect || !v.dialect || v.dialect.includes(dialect)));

export function createLocalTts(voice, { timeoutMs = 60000 } = {}) {
  return new Promise((resolve, reject) => {
    const f = document.createElement("iframe");
    f.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;border:0;left:-9px;top:-9px";
    f.src = `/tts/frame.html?base=${encodeURIComponent(voice.base)}&sid=${voice.sid || 0}`;
    const pending = new Map(); let n = 0;
    const timer = setTimeout(() => { cleanup(); reject(new Error("tts_load_timeout")); }, timeoutMs);
    const onMsg = (e) => {
      if (e.source !== f.contentWindow) return; const d = e.data || {};
      if (d.type === "ready") { clearTimeout(timer); resolve(api); }
      else if (d.type === "error") { clearTimeout(timer); const p = pending.get(d.id); if (p) { pending.delete(d.id); p.reject(new Error(d.message)); } else { cleanup(); reject(new Error("tts_load_failed: " + d.message)); } }
      else if (d.type === "audio") { const p = pending.get(d.id); if (p) { pending.delete(d.id); p.resolve({ samples: new Float32Array(d.samples), sampleRate: d.sampleRate }); } }
    };
    const cleanup = () => { window.removeEventListener("message", onMsg); f.remove(); };
    const api = {
      voice,
      synth: ({ text, speed = 1 }) => new Promise((res, rej) => { const id = ++n; pending.set(id, { resolve: res, reject: rej }); f.contentWindow.postMessage({ type: "speak", id, text, speed }, "*"); }),
      dispose: cleanup,
    };
    window.addEventListener("message", onMsg);
    document.body.appendChild(f);
  });
}
