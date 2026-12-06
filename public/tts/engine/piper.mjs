// Piper (VITS) engine on onnxruntime-web. Phonemes come from piper-phonemize (espeak-ng, GPL-3.0) compiled to WASM.
import { splitSentences, concatPcm } from "./common.mjs";

export class PiperEngine {
  constructor(ort, createPhonemize, vendorBase) { this.ort = ort; this.createPhonemize = createPhonemize; this.vendorBase = vendorBase; }
  async init({ model, config }) {
    this.cfg = JSON.parse(typeof config === "string" ? config : new TextDecoder().decode(config));
    this.sampleRate = this.cfg.audio?.sample_rate || 22050;
    this.session = await this.ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ["wasm"] });
    this.multi = Object.keys(this.cfg.speaker_id_map || {}).length > 0;
  }
  // ids لكل جملة. نُنشئ وحدة WASM جديدة لكل نداء (هكذا تعمل piper-phonemize: main() يُستدعى مرة واحدة لكل وحدة).
  async phonemeIds(text) {
    const lines = [];
    const mod = await this.createPhonemize({
      print: (d) => { try { lines.push(JSON.parse(d).phoneme_ids); } catch { /* سطر غير JSON */ } },
      printErr: () => {},
      locateFile: (u) => this.vendorBase + u,
    });
    mod.callMain(["-l", this.cfg.espeak?.voice || "en-us", "--input", JSON.stringify([{ text }]), "--espeak_data", "/espeak-ng-data"]);
    return lines;
  }
  async synth(text, speed = 1, over = null) {
    const inf = { ...(this.cfg.inference || { noise_scale: 0.667, length_scale: 1, noise_w: 0.8 }), ...(over || {}) };
    const scales = new Float32Array([inf.noise_scale, inf.length_scale / Math.max(0.5, Math.min(1.6, speed)), inf.noise_w]);
    const parts = [];
    for (const s of splitSentences(text)) {
      for (const ids of await this.phonemeIds(s)) {
        if (!ids?.length) continue;
        const feeds = {
          input: new this.ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]),
          input_lengths: new this.ort.Tensor("int64", BigInt64Array.from([BigInt(ids.length)]), [1]),
          scales: new this.ort.Tensor("float32", scales, [3]),
        };
        if (this.multi) feeds.sid = new this.ort.Tensor("int64", BigInt64Array.from([0n]), [1]);
        const out = await this.session.run(feeds);
        parts.push(Float32Array.from(out[Object.keys(out)[0]].data));
      }
    }
    if (!parts.length) throw new Error("empty_phonemes");
    return { samples: concatPcm(parts, this.sampleRate), sampleRate: this.sampleRate };
  }
  dispose() { return this.session?.release?.(); }
}
