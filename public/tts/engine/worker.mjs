// Module Web Worker: يحمّل محرك صوت واحداً فقط (Piper أو Nabra) ويولّد الكلام بعيداً عن خيط الواجهة.
// الرسائل: init {engine, files} → ready | synth {id,text,speed,diacritize} → audio | dispose
const BASE = new URL("../", import.meta.url).pathname; // /tts/
const post = (m, t) => self.postMessage(m, t || []);
let ort = null, engine = null, tashkeel = null, kind = null;

async function loadOrt() {
  if (ort) return ort;
  ort = await import(BASE + "vendor/ort/ort.wasm.min.mjs");
  ort.env.wasm.wasmPaths = BASE + "vendor/ort/";
  ort.env.wasm.numThreads = 1; // الخيوط المتعددة تحتاج crossOriginIsolated (غير مفعّل)
  ort.env.wasm.proxy = false;
  return ort;
}
async function init(msg) {
  await dispose();
  const o = await loadOrt(); kind = msg.engine; const f = msg.files;
  if (kind === "piper") {
    const { PiperEngine } = await import("./piper.mjs");
    const create = (await import(BASE + "vendor/piper/piper_phonemize.mjs")).default;
    engine = new PiperEngine(o, create, BASE + "vendor/piper/");
    await engine.init({ model: f.model, config: f.config });
  } else if (kind === "nabra") {
    const { NabraEngine } = await import("./nabra.mjs");
    const create = (await import("./vendor/espeak-ng-ar.mjs")).default;
    engine = new NabraEngine(o, create);
    await engine.init({ model: f.model, voice: f.voice, config: f.config });
    if (f.tashkeel) { const { Tashkeel } = await import("./tashkeel.mjs"); tashkeel = await Tashkeel.create(o, f.tashkeel, f.tashkeelConfig); }
  } else throw new Error("unknown_engine " + kind);
}
async function dispose() { try { await engine?.dispose?.(); await tashkeel?.dispose?.(); } catch {} engine = null; tashkeel = null; }

let queue = Promise.resolve();
self.onmessage = (e) => {
  const m = e.data || {};
  queue = queue.then(async () => {
    try {
      if (m.type === "init") { await init(m); post({ type: "ready", id: m.id }); }
      else if (m.type === "synth") {
        if (!engine) throw new Error("not_ready");
        const dz = kind === "nabra" && m.diacritize && tashkeel ? (t) => tashkeel.diacritize(t) : null;
        const t0 = performance.now();
        const r = kind === "nabra" ? await engine.synth(m.text, m.speed || 1, dz) : await engine.synth(m.text, m.speed || 1, m.over || null);
        post({ type: "audio", id: m.id, samples: r.samples.buffer, sampleRate: r.sampleRate, ms: Math.round(performance.now() - t0) }, [r.samples.buffer]);
      } else if (m.type === "diacritize") {
        if (!tashkeel) throw new Error("no_tashkeel");
        post({ type: "text", id: m.id, text: await tashkeel.diacritize(m.text) });
      } else if (m.type === "dispose") { await dispose(); post({ type: "disposed", id: m.id }); }
    } catch (err) { post({ type: "error", id: m.id, message: String(err?.message || err) }); }
  });
};
