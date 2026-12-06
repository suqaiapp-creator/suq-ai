/*
 * مزامنة التعليق مع الفيديو: لكل مقطع نص نحصل على صوت من المحرك المحلي، ونقيس مدته الفعلية،
 * فإن زادت عن نافذته نجرّب صيغة أقصر، وإلا نسرّعه قليلاً (حد أقصى 1.15×) أو نُسقطه — ولا نقطع الكلام.
 */
export const MAX_RATE = 1.15;

export async function renderVoiceover({ segments, synth, audioCtx, speed = 1, onProgress = () => {} }) {
  const clips = [], report = [];
  let prevEnd = -1;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i], L = seg.window[1] - seg.window[0];
    const texts = [seg.text, ...(seg.alts || []).filter((a) => a !== seg.text)];
    let done = null;
    for (const text of texts) {
      const r = await synth({ text, speed });
      const dur = r.samples.length / r.sampleRate, rate = Math.max(1, dur / L);
      if (rate <= MAX_RATE) { done = { text, r, dur, rate }; break; }
      report.push({ id: seg.id, tried: text, dur: +dur.toFixed(2), window: +L.toFixed(2), action: "shorter" });
    }
    onProgress((i + 1) / segments.length);
    if (!done) { report.push({ id: seg.id, action: "dropped" }); continue; }
    const start = Math.max(seg.window[0], prevEnd + 0.12), playDur = done.dur / done.rate;
    const buffer = audioCtx.createBuffer(1, done.r.samples.length, done.r.sampleRate); buffer.getChannelData(0).set(done.r.samples);
    clips.push({ id: seg.id, text: done.text, start, end: start + playDur, rate: done.rate, buffer });
    prevEnd = start + playDur;
    report.push({ id: seg.id, text: done.text, start: +start.toFixed(2), end: +(start + playDur).toFixed(2), rate: +done.rate.toFixed(2) });
  }
  return { clips, report };
}
