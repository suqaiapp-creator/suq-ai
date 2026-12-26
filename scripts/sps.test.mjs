import assert from "node:assert/strict";
import { spsSizeFromAvcC } from "../lib/studio/scene/sps.js";
const hex = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));
// avcC حقيقية من ffmpeg/libx264
assert.deepEqual(spsSizeFromAvcC(hex("01640028ffe1001b67640028acd9404402af966c0440000003004000000f03c60c6580")), { w: 1080, h: 1350 });
assert.deepEqual(spsSizeFromAvcC(hex("0164001effe100196764001eacd94080106c0440000003004000000f03c58b6580")), { w: 512, h: 512 });
assert.equal(spsSizeFromAvcC(new Uint8Array([0, 1, 2])), null);
console.log("sps 3/3");
