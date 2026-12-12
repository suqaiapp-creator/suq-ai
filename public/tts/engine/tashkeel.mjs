// Arabic auto-diacritization (tashkeel) — JS port of the ichkil text pipeline (MIT, github/ichkil).
// Model: ichkil v0.3 ONNX (input_ids int64 [1,T] -> logits float32 [1,T,16]). Runs fully on-device.
const AR_LETTER = /[ء-غف-ي]/;
const AR_DIAC = /[ؐ-ًؚ-ٰٟۖ-ۭ]/g;
const CHAR_MAP = { "ٱ": "ا", "ی": "ي", "ک": "ك", "ہ": "ه", " ": " " };
const COMBO = ["", "", "َ", "ُ", "ِ", "ْ", "ّ", "َّ", "ُّ", "ِّ", "ً", "ٌ", "ٍ", "ًّ", "ٌّ", "ٍّ"];

export function normalizeText(text) {
  let t = String(text ?? "").normalize("NFC");
  t = Array.from(t, (c) => CHAR_MAP[c] ?? c).join("").replace(/[​-‏﻿]/g, "");
  return t.replace(/\s+/g, " ").trim();
}
export function stripDiacritics(text) { return normalizeText(text).replace(AR_DIAC, "").replace(/ـ/g, ""); }
export const hasArabic = (t) => AR_LETTER.test(t);

export class Tashkeel {
  constructor(ort, session, config) { this.ort = ort; this.session = session; this.sym2id = config.sym2id; this.n = config.num_tags || 16; this.unk = this.sym2id["<unk>"] ?? 1; this.max = config.max_seq_len || 1024; }
  static async create(ort, modelBytes, configText) {
    const cfg = JSON.parse(configText);
    const session = await ort.InferenceSession.create(new Uint8Array(modelBytes), { executionProviders: ["wasm"] });
    return new Tashkeel(ort, session, cfg);
  }
  async diacritize(text) {
    const base = stripDiacritics(text);
    if (!base) return String(text ?? "");
    const chars = Array.from(base);
    let out = "";
    // نقسم النص الطويل على حدود المسافات لئلا نتجاوز طول النموذج
    const parts = []; let cur = [];
    for (const ch of chars) { cur.push(ch); if (cur.length >= this.max - 8 && ch === " ") { parts.push(cur); cur = []; } }
    if (cur.length) parts.push(cur);
    for (const p of parts) {
      const ids = BigInt64Array.from(p, (c) => BigInt(this.sym2id[c] ?? this.unk));
      const res = await this.session.run({ input_ids: new this.ort.Tensor("int64", ids, [1, ids.length]) });
      const logits = res.logits.data;
      for (let i = 0; i < p.length; i++) {
        const ch = p[i];
        if (!AR_LETTER.test(ch)) { out += ch; continue; }
        let best = 0, bv = logits[i * this.n];
        for (let k = 1; k < this.n; k++) { const v = logits[i * this.n + k]; if (v > bv) { bv = v; best = k; } }
        out += ch + COMBO[best];
      }
    }
    return out;
  }
  dispose() { return this.session.release?.(); }
}
