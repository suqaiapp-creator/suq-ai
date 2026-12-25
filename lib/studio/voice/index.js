/*
 * ZAHLA Voice Engine (مستقل عن النموذج): كتابة النص → قاموس النطق → اختيار المحرك → توليد/كاش → ملاءمة اللقطات → خفض الموسيقى → مسار صوت.
 */
import fs from "node:fs"; import path from "node:path"; import { spawnSync } from "node:child_process";
import { writeScript, writeScriptV2 } from "./copy.js"; import { spoken, LEXICON_VERSION } from "./lexicon.js"; import { chooseEngine } from "./engines/registry.js"; import { pathFor, has } from "./cache.js";
export { writeScript, writeScriptV2, spoken, chooseEngine };
const engineLang = (l) => (l === "en" ? "en" : "ar");
export function wavInfo(f) { const b = fs.readFileSync(f); const sr = b.readUInt32LE(24), n = (b.length - 44) / 2; return { sr, sec: n / sr }; }
function fitClip(src, dst, maxSec, maxTempo = 1.14) {
  const { sec } = wavInfo(src); if (sec <= maxSec) { fs.copyFileSync(src, dst); return { tempo: 1, sec, overflow: false }; }
  const t = Math.min(maxTempo, sec / maxSec); spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", src, "-filter:a", `atempo=${t.toFixed(3)}`, dst]);
  const sec2 = wavInfo(dst).sec; return { tempo: +t.toFixed(3), sec: sec2, overflow: sec2 > maxSec + 0.05 };
}
/**
 * opts: { name, sub, lang("en"|"ar-ae"|"ar-gulf"), gender, style, kind, slots, total, outDir, variant, overrides:{shot:text}, prefer, lexiconExtra }
 * يُرجع manifest: { engine, voice, lines:[{shot,start,maxDur,text,spokenText,wav,sec,tempo,overflow,cached}], duck:[{start,end}], status, why }
 */
export function renderVoice(o) {
  const { name, sub, lang, gender = "female", style = "natural", kind = "default", slots, total, outDir, variant = 0, overrides = {}, prefer, lexiconExtra = [], brief = {} } = o;
  fs.mkdirSync(outDir, { recursive: true });
  const sc = writeScriptV2({ ...brief, name, sub, lang, style, kind, slots, variant, total }); let lines = sc.lines.map((l) => ({ ...l, text: overrides[l.shot] ?? l.text }));
  const pick = chooseEngine({ lang, gender, style, prefer });
  if (!pick.engine) return { status: "no-engine", why: pick.why, lines, duck: [], engine: null, copyReport: sc.report };
  const E = pick.engine, st = E.style(pick.styleUsed), voice = E.voices[lang === "en" ? "en" : lang]?.[gender]?.[variant % E.voices[lang === "en" ? "en" : lang][gender].length];
  const jobs = [];
  for (const l of lines) {
    l.spokenText = spoken(l.text, engineLang(lang), lexiconExtra);
    const key = { engine: E.id, voice, text: l.spokenText, style: pick.styleUsed, speed: st.speed, pause_ms: st.pause_ms, lex: LEXICON_VERSION };
    l.raw = pathFor(key); l.cached = has(key); if (!l.cached) jobs.push({ text: l.spokenText, voice, speed: st.speed, pause_ms: st.pause_ms, bar_ms: st.bar_ms, out: l.raw });
  }
  const timing = jobs.length ? E.synthBatch(jobs) : [];
  for (const l of lines) {
    l.wav = path.join(outDir, `${String(lines.indexOf(l) + 1).padStart(2, "0")}_${l.shot}.wav`);
    Object.assign(l, fitClip(l.raw, l.wav, l.maxDur)); const g = timing.find((t) => t.out === l.raw); if (g) l.gen_s = g.gen_s;
  }
  const duck = lines.map((l) => ({ start: Math.max(0, l.start - 0.12), end: l.start + l.sec + 0.25 }));
  return { status: "ok", engine: E.id, engineLabel: E.label, license: E.license, voice, lang, gender, style: pick.styleUsed, styleRequested: style, why: pick.why, lines, duck, experimental: true, copyReport: sc.report };
}
/** مسار صوت أحادي 44.1k بطول total من المقاطع (للدمج مع الموسيقى أو للتسليم منفصلاً) */
export function voiceTrack(manifest, total, SR = 44100) {
  const out = new Float32Array(Math.ceil(total * SR));
  for (const l of manifest.lines) { const r = spawnSync("ffmpeg", ["-loglevel", "error", "-i", l.wav, "-f", "f32le", "-ac", "1", "-ar", String(SR), "-"], { maxBuffer: 1 << 28 }); const f = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length >> 2), o = Math.round(l.start * SR); for (let i = 0; i < f.length && o + i < out.length; i++) out[o + i] += f[i]; }
  return out;
}
export function toWav16(f32, SR = 44100) { const b = Buffer.alloc(44 + f32.length * 2); b.write("RIFF", 0); b.writeUInt32LE(36 + f32.length * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(f32.length * 2, 40); for (let i = 0; i < f32.length; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(f32[i] * 32767))), 44 + i * 2); return b; }
