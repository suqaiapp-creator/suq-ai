/*
 * مزامنة التعليق مع الفيديو: لكل مقطع نص نحصل على صوت من المحرك المحلي، ونقيس مدته الفعلية،
 * فإن زادت عن نافذته نجرّب صيغة أقصر، وإلا نسرّعه قليلاً (حد أقصى 1.15×) أو نُسقطه — ولا نقطع الكلام.
 */
export const MAX_RATE = 1.15;

/** يقصّ الصمت في أول المقطع وآخره (نماذج Piper تضيف ~0.25ث في البداية) فيبدأ الكلام في لحظته المجدولة وتتحسن ملاءمة النافذة. */
export function trimSilence(samples, sampleRate, { thresholdDb = -42, padSec = 0.05 } = {}) {
  let peak = 0; for (let i = 0; i < samples.length; i++) { const a = Math.abs(samples[i]); if (a > peak) peak = a; }
  if (!peak) return samples;
  const thr = peak * Math.pow(10, thresholdDb / 20), pad = Math.round(padSec * sampleRate);
  let a = 0, b = samples.length - 1;
  while (a < b && Math.abs(samples[a]) < thr) a++;
  while (b > a && Math.abs(samples[b]) < thr) b--;
  return samples.subarray(Math.max(0, a - pad), Math.min(samples.length, b + 1 + pad));
}

export async function renderVoiceover({ segments, synth, audioCtx, speed = 1, onProgress = () => {} }) {
  const clips = [], report = [];
  let prevEnd = -1;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i], w0 = seg.window[0], w1 = seg.window[1];
    // النافذة الاسمية مرتبطة بلقطة؛ إن ضاقت نستعير وقتاً فارغاً: نبدأ حتى 0.6ث أبكر (بعد المقطع السابق) ونمتد حتى قبل نافذة المقطع التالي.
    const nextStart = segments[i + 1] ? segments[i + 1].window[0] - 0.12 : w1;
    const startMin = Math.max(w0 - 0.6, prevEnd + 0.12), endMax = Math.max(w1, nextStart);
    const texts = [seg.text, ...(seg.alts || []).filter((a) => a !== seg.text)];
    let done = null;
    for (const text of texts) {
      const r0 = await synth({ text, speed });
      const r = { ...r0, samples: trimSilence(r0.samples, r0.sampleRate) };
      const dur = r.samples.length / r.sampleRate, room = endMax - startMin;
      if (dur <= room) { // بسرعته الطبيعية: يبدأ في بداية نافذته، ويتقدّم فقط إن لزم ليكتمل قبل الحد
        const start = Math.max(startMin, Math.min(Math.max(w0, prevEnd + 0.12), endMax - dur));
        done = { text, r, dur, rate: 1, start }; break;
      }
      const rate = dur / room;
      if (rate <= MAX_RATE) { done = { text, r, dur, rate, start: startMin }; break; }
      report.push({ id: seg.id, tried: text, dur: +dur.toFixed(2), window: +(w1 - w0).toFixed(2), room: +room.toFixed(2), action: "shorter" });
    }
    onProgress((i + 1) / segments.length);
    if (!done) { report.push({ id: seg.id, action: "dropped" }); continue; }
    const { r, rate, start } = done, playDur = done.dur / rate;
    const buffer = audioCtx.createBuffer(1, r.samples.length, r.sampleRate); buffer.getChannelData(0).set(r.samples);
    clips.push({ id: seg.id, text: done.text, start, end: start + playDur, rate, buffer });
    prevEnd = start + playDur;
    report.push({ id: seg.id, text: done.text, start: +start.toFixed(2), end: +(start + playDur).toFixed(2), rate: +rate.toFixed(2) });
  }
  return { clips, report };
}
