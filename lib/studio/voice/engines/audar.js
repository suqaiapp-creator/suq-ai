/*
 * محرك Audar البعيد (تجريبي): الاستدعاء عبر /api/studio/audar ← خدمة Audar على جهازك المستقل (CPU، بلا اشتراك).
 * نفس واجهة بقية المحركات: createVoiceSession → { synth({text, speed}), diacritize, dispose, info }.
 * يدعم العربية والإنجليزية بالصوت نفسه. لا رجوع تلقائياً إلى محرك آخر: الأخطاء تُعرض بسببها.
 */
export function parseWav(buf) {
  const v = new DataView(buf);
  if (buf.byteLength < 44 || v.getUint32(0) !== 0x52494646 || v.getUint32(8) !== 0x57415645) throw new Error("audar_bad_audio");
  let off = 12, fmt = null, data = null;
  while (off + 8 <= buf.byteLength) {
    const id = v.getUint32(off), size = v.getUint32(off + 4, true), body = off + 8;
    if (id === 0x666d7420) fmt = { ch: v.getUint16(body + 2, true), sr: v.getUint32(body + 4, true), bits: v.getUint16(body + 14, true), tag: v.getUint16(body, true) };
    else if (id === 0x64617461) { data = { start: body, len: Math.min(size, buf.byteLength - body) }; break; }
    off = body + size + (size & 1);
  }
  if (!fmt || !data || fmt.bits !== 16 || fmt.tag !== 1) throw new Error("audar_bad_audio");
  const n = Math.floor(data.len / 2 / fmt.ch), out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = v.getInt16(data.start + i * 2 * fmt.ch, true) / 32768;
  return { samples: out, sampleRate: fmt.sr };
}

export async function createAudarSession(voice, { lang = "ar", signal = null, fetchImpl = null, url = "/api/studio/audar" } = {}) {
  const f = fetchImpl || ((...a) => fetch(...a));
  const call = async (text, l) => {
    let r;
    try { r = await f(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ voice: voice.audar_voice, lang: l, text }), signal }); }
    catch (e) { throw new Error(e?.name === "AbortError" ? "aborted" : "audar_unreachable"); }
    if (!r.ok) { let code = "audar_failed"; try { code = (await r.json()).error || code; } catch {} throw new Error(code); }
    const t0 = performance.now(), wav = parseWav(await r.arrayBuffer());
    return { ...wav, ms: Math.round(performance.now() - t0) };
  };
  return {
    info: { engine: "audar-remote", warn: "lab" },
    synth: ({ text, lang: l }) => call(text, l || lang),  // السرعة تُطبَّق في خط الإنتاج عبر rate (تسريع ≤1.15×)
    diacritize: async (t) => t,
    dispose: () => {},
  };
}
