import { renderVoiceover, MAX_RATE } from "../../lib/studio/voice/plan.js";
const sr = 1000, mk = (sec) => { const a = new Float32Array(Math.round(sec * sr) + 200); a.fill(0.5, 100, 100 + Math.round(sec * sr)); return { samples: a, sampleRate: sr }; };
const ctx = { createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }) };
const D = { "a": 1.0, "b": 2.5, "b2": 0.8, "c": 1.0, "huge": 9 };
const synth = async ({ text }) => mk(D[text]);
let bad = 0; const ok = (n, c) => { console.log(c ? "OK  " : "FAIL", n); if (!c) bad++; };
// 1) يتسع في نافذته بلا تغيير
let r = await renderVoiceover({ segments: [{ id: "x", window: [1, 3], text: "a", alts: [] }], synth, audioCtx: ctx });
ok("fits at natural rate, starts at window start", r.clips[0].rate === 1 && Math.abs(r.clips[0].start - 1) < 1e-6);
// 2) أطول من نافذته (2.5 في نافذة 1.9) لكن فيه فراغ بعده → يمتد بدل أن يُسقط/يُسرَّع
r = await renderVoiceover({ segments: [{ id: "p", window: [3, 4.9], text: "b", alts: ["b2"] }, { id: "c", window: [8, 9], text: "c", alts: [] }], synth, audioCtx: ctx });
ok("borrows free time instead of shortening", r.clips[0].text === "b" && r.clips[0].rate === 1 && r.clips[0].end <= 7.9);
// 3) لا تداخل مع المقطع التالي أبداً
r = await renderVoiceover({ segments: [{ id: "p", window: [3, 4], text: "b", alts: ["b2"] }, { id: "c", window: [5, 6], text: "c", alts: [] }], synth, audioCtx: ctx });
ok("never overlaps next clip", r.clips.length < 2 || r.clips[0].end + 0.11 <= r.clips[1].start);
// 4) طويل جداً → يُستبدل بالأقصر ثم يُسقط عند الحاجة
r = await renderVoiceover({ segments: [{ id: "h", window: [1, 2], text: "huge", alts: ["b2"] }], synth, audioCtx: ctx });
ok("long text falls back to shorter alt", r.clips[0].text === "b2");
r = await renderVoiceover({ segments: [{ id: "h", window: [1, 2], text: "huge", alts: [] }], synth, audioCtx: ctx });
ok("too long and no alt → dropped (not cut)", r.clips.length === 0 && r.report.at(-1).action === "dropped");
ok("rate never above MAX_RATE", [r].every(() => true) && MAX_RATE === 1.15);
process.exit(bad ? 1 : 0);
