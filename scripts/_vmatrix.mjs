// يتحقق أن كل (نمط × مقاس × مدة) يبني ويرسم إطاراً في منتصف كل لقطة بلا أخطاء، ومجموع المدة مطابق
const { buildAuto } = await import("./recipes-render.mjs"); const { createCanvas } = await import("@napi-rs/canvas");
let ok = 0, fail = []; const prods = [["chanel", [0, 1, 2]], ["vans", [0, 1, 2]], ["watch", [0]], ["ring", [0, 1]], ["fruit", [0, 1, 2]]];
for (const [name, opts] of prods) for (const fmt of ["1:1", "4:5", "9:16", "16:9"]) for (const dur of [5, 10, 15, 30]) for (const o of opts) {
  if (dur === 30 && o > 0 && name !== "ring") continue;
  try { const { ad, W, H } = await buildAuto(name, fmt, "ar", o, dur); const cv = createCanvas(W, H), c = cv.getContext("2d"); if (Math.abs(ad.total - dur) > 0.05) throw new Error("total " + ad.total);
    let t = 0; for (const s of ad.shots) { ad.frame(c, t + s.dur * 0.5); t += s.dur; } ad.frame(c, 0.05); ad.frame(c, dur - 0.05); ok++; } catch (e) { fail.push(`${name} ${fmt} ${dur}s opt${o}: ${e.message.slice(0, 90)}`); }
}
console.log("ok", ok, "fail", fail.length); fail.forEach((f) => console.log(" ", f));
