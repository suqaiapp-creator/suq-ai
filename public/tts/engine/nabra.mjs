// Nabra-7M-Distill engine (Kokoro/StyleTTS2 architecture, Arabic MSA). Needs diacritized text (see tashkeel.mjs).
import { splitSentences, concatPcm } from "./common.mjs";
import { espeakPhonemize, cleanPhonemes, tokenize } from "./nabra-g2p.mjs";

const STYLE_DIM = 256, MAX_PH = 510;
export class NabraEngine {
  constructor(ort, createEspeak) { this.ort = ort; this.createEspeak = createEspeak; this.sampleRate = 24000; }
  async init({ model, voice, config }) {
    this.vocab = JSON.parse(typeof config === "string" ? config : new TextDecoder().decode(config)).vocab;
    this.voice = new Float32Array(voice.slice(0));
    this.session = await this.ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ["wasm"] });
    this.espeak = await this.createEspeak();
    const rc = this.espeak.ccall("nabra_init", "number", ["string", "string"], ["/espeak-ng-data", "ar"]);
    if (rc !== 0) throw new Error("espeak_init_failed_" + rc);
  }
  async synth(text, speed = 1, diacritizeFn = null) {
    const parts = [];
    for (let s of splitSentences(text, 300)) {
      s = s.replace(/\[[^\]]*\]/g, " ").replace(/[A-Za-z]+/g, " ").replace(/\s+/g, " ").trim(); // كما في تدريب النموذج: لا مقاطع لاتينية
      if (!s) continue;
      if (diacritizeFn) s = await diacritizeFn(s);
      let cps = Array.from(cleanPhonemes(espeakPhonemize(this.espeak, s)));
      if (!cps.length) continue;
      if (cps.length > MAX_PH) cps = cps.slice(0, MAX_PH);
      const ids = tokenize(cps.join(""), this.vocab);
      const row = Math.min(cps.length - 1, this.voice.length / STYLE_DIM - 1);
      const feeds = {
        input_ids: new this.ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]),
        style: new this.ort.Tensor("float32", this.voice.slice(row * STYLE_DIM, (row + 1) * STYLE_DIM), [1, STYLE_DIM]),
        speed: new this.ort.Tensor("float32", new Float32Array([Math.max(0.5, Math.min(1.6, speed))]), [1]),
      };
      const out = await this.session.run(feeds);
      parts.push(Float32Array.from(out.waveform.data));
    }
    if (!parts.length) throw new Error("empty_phonemes");
    return { samples: concatPcm(parts, this.sampleRate), sampleRate: this.sampleRate };
  }
  dispose() { return this.session?.release?.(); }
}
