import { register } from "node:module"; import { pathToFileURL } from "node:url"; import path from "node:path";
register(pathToFileURL(path.resolve("scripts/lib/scene-loader.mjs")).href);
const sharp = (await import("sharp")).default;
const { createPlan } = await import("../../lib/studio/scene/director.js");
const { TEMPLATES } = await import("../../lib/studio/scene/templates.js");
const { analyzeProduct } = await import("../../lib/studio/scene/analysis.js");
const shapes = { tall: [380, 900], wide: [1000, 480], square: [700, 700] };
const out = [];
for (const [sn, [w, h]] of Object.entries(shapes)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect x="10" y="10" width="${w - 20}" height="${h - 20}" rx="${Math.min(w, h) * 0.12}" fill="#c0507a"/></svg>`;
  const buf = await sharp(Buffer.from(svg)).png().toBuffer(), an = await analyzeProduct(buf);
  for (const t of TEMPLATES) for (const [fmt, lang] of [["1:1", "ar"], ["4:5", "en"], ["9:16", "ar"], ["16:9", "en"]]) for (const clean of [false, true]) {
    const copy = { title: lang === "ar" ? "منتج تجريبي فاخر" : "Premium Test Product", subtitle: lang === "ar" ? "وصف قصير للمنتج" : "Short product description", features: lang === "ar" ? ["ميزة أولى", "ميزة ثانية", "ميزة ثالثة"] : ["First feature", "Second feature", "Third feature"], shopName: lang === "ar" ? "متجر" : "Shop", ...(clean ? {} : { price: "149 AED", oldPrice: "199 AED", discount: "25%", cta: lang === "ar" ? "اطلب" : "Order" }) };
    const plan = createPlan({ product: { id: "p", name: "x", category: t.group === "fragrance" ? "عطور" : "" }, analysis: an, copy, format: fmt, language: lang, seed: 3, productSize: { width: w, height: h }, hasContact: !clean, request: { template: t.id } });
    if (plan.audit.length || plan.dropped.length) out.push({ shape: sn, t: t.id, fmt, clean, audit: plan.audit, dropped: plan.dropped });
  }
}
console.log(JSON.stringify(out));
