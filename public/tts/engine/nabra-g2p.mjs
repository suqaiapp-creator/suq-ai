// Nabra-7M text front-end: text -> espeak-ng (ar) IPA -> Nabra token ids.
// Port of nabra-tts (Apache-2.0, github.com/Oddadmix/nabra-tts) src/g2p/*, which itself ports phonemizer + misaki behaviour.
// The espeak-ng WASM build (GPL-3.0-or-later) is vendor/espeak-ng-ar.mjs, loaded dynamically at runtime.

const DEFAULT_MARKS = ';:,.!?¡¿—…"«»“”(){}[]';
const escapeClass = (s) => s.replace(/[\\\]\[^-]/g, "\\$&");
const MARKS_RE = () => new RegExp(`(\\s*[${escapeClass(DEFAULT_MARKS)}]+\\s*)+`, "gu");

function preserveLine(line, num) {
  const matches = [...line.matchAll(MARKS_RE())];
  if (matches.length === 0) return [[line], []];
  if (matches.length === 1 && matches[0][0] === line) return [[], [{ index: num, mark: line, position: "A" }]];
  const marks = matches.map((m, i) => {
    let position = "I";
    if (i === 0 && line.startsWith(m[0])) position = "B";
    else if (i === matches.length - 1 && line.endsWith(m[0])) position = "E";
    return { index: num, mark: m[0], position };
  });
  const preserved = [];
  for (const mark of marks) { const split = line.split(mark.mark); preserved.push(split[0]); line = split.slice(1).join(mark.mark); }
  return [[...preserved, line], marks];
}
export function preserve(lines) {
  const text = [], marks = [];
  lines.forEach((line, num) => { const [l, m] = preserveLine(line, num); text.push(...l); marks.push(...m); });
  return [text.filter(Boolean), marks];
}
export function restore(text, marks) {
  const sep = " "; text = [...text]; marks = [...marks]; const out = []; let pos = 0;
  while (text.length || marks.length) {
    if (!marks.length) { for (let line of text) { if (!line.endsWith(sep)) line += sep; out.push(line); } text = []; }
    else if (!text.length) { out.push(marks.map((m) => m.mark).join("")); marks = []; }
    else {
      const current = marks[0];
      if (current.index === pos) {
        const mark = current.mark; marks = marks.slice(1);
        if (text[0].endsWith(sep)) text[0] = text[0].slice(0, -sep.length);
        if (current.position === "B") text[0] = mark + text[0];
        else if (current.position === "E") { out.push(text[0] + mark + (mark.endsWith(sep) ? "" : sep)); text = text.slice(1); pos += 1; }
        else if (current.position === "A") { out.push(mark + (mark.endsWith(sep) ? "" : sep)); pos += 1; }
        else if (text.length === 1) text[0] = text[0] + mark;
        else { const first = text[0]; text = text.slice(1); text[0] = first + mark + text[0]; }
      } else { out.push(text[0]); text = text.slice(1); pos += 1; }
    }
  }
  return out;
}

const PHONEME_MODE = 0x02 | (1 << 7) | (0x0361 << 8);
const E2M = Object.entries({ "a^ɪ": "I", "a^ʊ": "W", "d^z": "ʣ", "d^ʒ": "ʤ", "e^ɪ": "A", "o^ʊ": "O", "ə^ʊ": "Q", "s^s": "S", "t^s": "ʦ", "t^ʃ": "ʧ", "ɔ^ɪ": "Y" }).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
const FIXUPS = { "̪": "", "ˤ": "", "[": "", "]": "", "{": "", "}": "" };
export const EXTRA_SYMBOLS = { "ʕ": 7, "ħ": 8 };
const rep = (s, a, b) => s.split(a).join(b);

function postprocessLine(line) {
  line = rep(line.trim().replace(/\n/g, " "), "  ", " ");
  line = line.replace(/_+/g, "_").replace(/_ /g, " ").replace(/\(.+?\)/g, "");
  if (!line) return "";
  let out = ""; for (const w of line.split(" ")) out += rep(w.trim(), "͡", "^") + " ";
  return out;
}
export function espeakPhonemize(mod, text) {
  text = text.replace(/«/g, "“").replace(/»/g, "”").replace(/\(/g, "«").replace(/\)/g, "»");
  const [chunks, marks] = preserve([text]);
  const ph = chunks.map((c) => postprocessLine(mod.ccall("nabra_text_to_phonemes", "string", ["string", "number"], [c, PHONEME_MODE])));
  const restored = restore(ph, marks);
  if (!restored.length) return "";
  let ps = restored[0].trim();
  for (const [a, b] of E2M) ps = rep(ps, a, b);
  ps = rep(ps, "^", ""); ps = rep(ps, "-", "");
  return ps.replace(/«/g, "(").replace(/»/g, ")");
}
export function cleanPhonemes(ps) {
  ps = ps.replace(/(?<=\S)\.(?=\S)/g, "");
  for (const [f, t] of Object.entries(FIXUPS)) ps = rep(ps, f, t);
  return ps;
}
export function tokenize(phonemes, vocab) {
  const T = { ...vocab, ...EXTRA_SYMBOLS }; const ids = [0];
  for (const ch of phonemes) { const id = T[ch]; if (id !== undefined) ids.push(id); }
  ids.push(0); return ids;
}
