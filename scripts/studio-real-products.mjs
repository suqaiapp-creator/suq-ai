// اختبار المحرك على صور منتجات حقيقية (محلي، بلا أي خدمة خارجية).
// الاستخدام:  node scripts/studio-real-products.mjs <مجلد الصور> <مجلد الإخراج> [manifest.json]
// manifest (اختياري): { "photo.jpg": { "category":"عطور", "ar":{title,subtitle,features:[..]}, "en":{...} } }
// بلا manifest: يُستخدم اسم الملف كعنوان، بلا مزايا (لا نختلق مواصفات) ويُفحص التصميم كما هو.
import { register } from "node:module"; import { pathToFileURL } from "node:url"; import path from "node:path"; import fs from "node:fs";
register(pathToFileURL(path.resolve("scripts/lib/scene-loader.mjs")).href);
const [, , IN, OUT, MAN] = process.argv;
if (!IN || !OUT) { console.error("usage: node scripts/studio-real-products.mjs <photos dir> <out dir> [manifest.json]"); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const sharp = (await import("sharp")).default;
const { createPlan } = await import("../lib/studio/scene/director.js");
const { TEMPLATES } = await import("../lib/studio/scene/templates.js");
const { analyzeProduct } = await import("../lib/studio/scene/analysis.js");
const { makeSceneAssets, renderSceneImage } = await import("../lib/studio/scene/server.js");
const { cutoutProduct } = await import("../lib/studio/cutout.js"); // نفس قصّ الاستوديو الحقيقي (u2netp محلي)؛ CUT=original يعطّله
const manifest = MAN ? JSON.parse(fs.readFileSync(MAN, "utf8")) : {};
const FORMS = [["1:1", "ar"], ["4:5", "en"], ["9:16", "ar"], ["16:9", "en"]];
const report = [];
for (const file of fs.readdirSync(IN).filter((f) => /\.(png|jpe?g|webp)$/i.test(f))) {
  const rawBuf = fs.readFileSync(path.join(IN, file));
  const cut = await cutoutProduct(rawBuf, { keepOriginal: process.env.CUT === "original" });
  const buf = cut.buffer;
  console.log(file, "cutout:", cut.processed, cut.reason);
  const meta = await sharp(buf).metadata(), an = await analyzeProduct(buf), assets = await makeSceneAssets({ productBuffer: buf });
  const m = manifest[file] || {}, name = path.parse(file).name;
  for (const tpl of ["auto", ...(process.env.ALL_TEMPLATES ? TEMPLATES.map((t) => t.id) : [])]) for (const [fmt, lang] of FORMS) {
    const L = m[lang] || { title: name, subtitle: "", features: [] };
    const copy = { ...L, price: "", oldPrice: "", discount: "", cta: "", shopName: "", ...(process.env.WITH_AD ? { price: lang === "ar" ? "149 د.إ" : "149 AED", cta: lang === "ar" ? "اطلب الآن" : "Order now", discount: "25%", oldPrice: lang === "ar" ? "199 د.إ" : "199 AED" } : {}) };
    const plan = createPlan({ product: { id: name, name: L.title, category: m.category || "" }, analysis: an, copy, format: fmt, language: lang, seed: 3, productSize: { width: meta.width, height: meta.height }, hasContact: false, request: { template: tpl } });
    const png = await renderSceneImage(plan, assets);
    const out = `${name}_${tpl}_${fmt.replace(":", "x")}_${lang}.jpg`;
    await sharp(png).jpeg({ quality: 92 }).toFile(path.join(OUT, out));
    report.push({ file, cutout: { processed: cut.processed, reason: cut.reason }, tpl: plan.tpl?.id || tpl, fmt, lang, audit: plan.audit, dropped: plan.dropped, score: plan.qa.score, out });
  }
}
fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 1));
const bad = report.filter((r) => r.audit.length || r.dropped.length);
console.log(`renders ${report.length}, with audit issues or dropped info: ${bad.length}`);
for (const r of bad) console.log(r.out, r.audit.join(" "), r.dropped.join(","));
