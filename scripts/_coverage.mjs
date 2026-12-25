// فحص التغطية الفعلية: لكل فئة × (3 خيارات) × (4 مقاسات) يُرسم إطار ويُسجَّل QA؛ يطبع جدولاً مختصراً
import fs from "fs";
const { buildAuto, PRODUCTS } = await import("./recipes-render.mjs"); const { createCanvas } = await import("@napi-rs/canvas");
const rows = process.argv[2] ? process.argv[2].split(",") : ["chanel","daisy","fruit","camera","vans","watch","cans","dessert","ring","cap","plant","wheel","mystery"];
const FM = ["1:1", "4:5", "9:16", "16:9"], out = process.argv[3] || "/tmp/zr/cov"; fs.mkdirSync(out, { recursive: true }); const bad = [];
for (const name of rows) {
  let line = name.padEnd(8);
  for (const fmt of FM) {
    const rec = [];
    for (let o = 0; o < 3; o++) {
      try { const { ad, W, H, plan } = await buildAuto(name, fmt, "ar", o, 15); const cv = createCanvas(W, H), c = cv.getContext("2d"); ad.poster(c); const q = ad.qa();
        if (fmt === "9:16" || o === 0) fs.writeFileSync(`${out}/${name}_${fmt.replace(":", "x")}_${o}.jpg`, await cv.encode("jpeg", 82));
        if (q.textOverlapWithProduct > 0.02 || q.textContrast < 3 || q.productHeightFrac < 0.28) bad.push(`${name} ${fmt} ${plan.options[o].recipe}: ov=${q.textOverlapWithProduct} ct=${q.textContrast} h=${q.productHeightFrac}`);
        rec.push(plan.options[o].recipe[0] + plan.options[o].recipe[1]); if (o === 0) line = line.replace(/$/, ""); if (fmt === "9:16" && o === 0) line += ` [${plan.detection.category}${plan.needsConfirm ? "!CONFIRM" : ""} ${plan.options.map(x=>x.recipe).join("/")}]`;
      } catch (e) { bad.push(`${name} ${fmt} opt${o}: ERROR ${e.message.slice(0, 80)}`); }
    }
  }
  console.log(line);
}
console.log("ISSUES", bad.length); bad.forEach((b) => console.log(" ", b));
