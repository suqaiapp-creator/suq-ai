/*
 * مدير المحركات: واجهة واحدة لكل المحركات.
 *   createVoiceSession(voice, {onProgress}) -> { synth({text, speed}), diacritize(text), dispose(), info }
 * محرك واحد محمَّل في أي وقت (الـ Worker يُعاد تهيئته عند تغيير الصوت) — لا تحمَّل النماذج معاً.
 * محرك sherpa الحالي محفوظ (iframe) كما كان ولم يُعدَّل. لا رجوع تلقائي إلى صوت آخر.
 */
import { loadVoiceFiles } from "./store";
import { checkVoiceDevice } from "./device";
import { createLocalTts } from "../tts";
import { createAudarSession } from "./audar";

const ENGINE_KIND = { "piper-ort": "piper", "nabra-ort": "nabra" };
export const isRunnable = (v) => v?.engine_id === "sherpa" || v?.engine_id === "audar-remote" || !!ENGINE_KIND[v?.engine_id];

let W = null, nextId = 0, active = { slug: null, legacy: null };
const pending = new Map();
function worker() {
  if (W) return W;
  W = new Worker("/tts/engine/worker.mjs", { type: "module" });
  W.onmessage = (e) => { const m = e.data || {}; const p = pending.get(m.id); if (!p) return; pending.delete(m.id); m.type === "error" ? p.rej(new Error(m.message)) : p.res(m); };
  W.onerror = (e) => { const err = new Error(e.message || "worker_error"); for (const p of pending.values()) p.rej(err); pending.clear(); W = null; };
  return W;
}
const call = (msg, transfer = []) => new Promise((res, rej) => { const id = ++nextId; pending.set(id, { res, rej }); try { worker().postMessage({ ...msg, id }, transfer); } catch (e) { pending.delete(id); rej(e); } });

export async function unloadVoice() {
  active.legacy?.dispose?.(); active = { slug: null, legacy: null };
  if (W) { try { await call({ type: "dispose" }); } catch { /* */ } W.terminate(); W = null; pending.clear(); }
}

export async function createVoiceSession(voice, { onProgress = () => {}, signal, lang } = {}) {
  if (voice?.engine_id === "audar-remote") return createAudarSession(voice, { lang, signal }); // تجريبي: خدمة على جهاز مستقل، لا تنزيل نموذج في المتصفح
  const dev = checkVoiceDevice(voice); if (!dev.ok) throw new Error(dev.reason);
  if (active.slug && active.slug !== voice.slug) await unloadVoice();

  if (voice.engine_id === "sherpa") {                    // المحرك الحالي — بلا تغيير
    const api = await createLocalTts(voice); active = { slug: voice.slug, legacy: api };
    return { info: { engine: "sherpa", warn: dev.warn }, synth: (a) => api.synth(a), diacritize: async (t) => t, dispose: () => unloadVoice() };
  }
  const kind = ENGINE_KIND[voice.engine_id]; if (!kind) throw new Error("engine_unavailable");

  const { files, notCached } = await loadVoiceFiles(voice, { onProgress, signal });
  const f = kind === "piper"
    ? { model: files.model, config: new TextDecoder().decode(files.config) }
    : { model: files.model, voice: files.voice, config: new TextDecoder().decode(files.config), tashkeel: files.tashkeel, tashkeelConfig: files.tashkeel_config ? new TextDecoder().decode(files.tashkeel_config) : null };
  const tr = [f.model, f.voice, f.tashkeel].filter((x) => x instanceof ArrayBuffer);
  onProgress({ phase: "init", loaded: 1, total: 1, file: "" });
  await call({ type: "init", engine: kind, files: f }, tr);
  active = { slug: voice.slug, legacy: null };
  const guard = () => { if (active.slug !== voice.slug) throw new Error("voice_replaced"); };
  return {
    info: { engine: voice.engine_id, notCached, warn: dev.warn },
    synth: async ({ text, speed = 1, diacritize = true, over = null }) => { guard(); const r = await call({ type: "synth", text, speed, diacritize, over }); return { samples: new Float32Array(r.samples), sampleRate: r.sampleRate, ms: r.ms }; },
    diacritize: async (text) => { guard(); return (await call({ type: "diacritize", text })).text; },
    dispose: () => unloadVoice(),
  };
}
