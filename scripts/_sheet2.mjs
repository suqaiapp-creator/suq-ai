import fs from "fs";
const { buildAuto } = await import("./recipes-render.mjs");
const { createCanvas } = await import("@napi-rs/canvas");
const [,, name, lang, opt, dur, out] = process.argv;
const { ad, W, H } = await buildAuto(name, "9:16", lang, +opt, +dur);
const cv = createCanvas(W, H), c = cv.getContext("2d"), cols = 10, tw = 108, th = 192, rows = 2, sh = createCanvas(cols * tw, rows * th), sx = sh.getContext("2d");
for (let i = 0; i < cols * rows; i++) { const t = +(0.15 + i * (ad.total - 0.3) / (cols * rows - 1)).toFixed(2); ad.frame(c, t); sx.drawImage(cv, (i % cols) * tw, Math.floor(i / cols) * th, tw, th); }
fs.writeFileSync(out, await sh.encode("jpeg", 78)); console.log(ad.total, ad.shots.map((s) => s.name + ":" + s.dur).join(" "));
