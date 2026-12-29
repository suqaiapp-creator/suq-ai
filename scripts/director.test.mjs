import assert from "node:assert/strict";
import { pickStyles, STYLE_TRAITS, ALL_STYLES } from "../lib/studio/recipes/director.js";
import { discountPct, contactLines, usableAccent, hueOf } from "../lib/studio/recipes/brandlayer.js";
const cats = ["perfume_incense", "jewelry", "watches", "electronics", "shoes_sport", "fashion", "beverages", "sweets_dates", "food_restaurant", "furniture_decor", "beauty_care", "general"];
let n = 0; const t = (name, f) => { f(); n++; console.log("ok", name); };
t("3 distinct styles and ≥2 tones for every category/shape/material", () => {
  for (const category of cats) for (const shape of ["tall", "wide", "compact"]) for (const material of ["dark", "light", "mid"]) {
    const { styles } = pickStyles({ category, shape, material }); assert.equal(new Set(styles).size, 3); assert.ok(styles.every((s) => ALL_STYLES.includes(s)));
    assert.ok(new Set(styles.map((s) => STYLE_TRAITS[s].tone)).size >= 2, `${category}/${shape}/${material}: ${styles}`);
  }
});
t("luxury categories never get a loud 'color' style", () => {
  for (const category of ["perfume_incense", "jewelry", "watches"]) for (const material of ["dark", "light", "mid"]) assert.ok(pickStyles({ category, shape: "tall", material }).styles.every((s) => STYLE_TRAITS[s].tone !== "color"));
});
t("'suggest others' never repeats a seen style while alternatives exist", () => {
  for (const category of cats) { const seen = []; for (let r = 0; r < 3; r++) { const { styles } = pickStyles({ category, shape: "compact", material: "mid" }, { seen }); for (const s of styles) assert.ok(!seen.includes(s), `${category} round ${r} repeated ${s}`); seen.push(...styles); } }
});
t("shoes → energetic style first; electronics → tech/minimal; food → daylight/bokeh family", () => {
  assert.ok(["dynamic", "billboard"].includes(pickStyles({ category: "shoes_sport", shape: "wide", material: "mid" }).styles[0]));
  assert.ok(["neontech", "minimal", "dynamic"].includes(pickStyles({ category: "electronics", shape: "compact", material: "mid" }).styles[0]));
  assert.ok(["sunlit", "tabletop", "bokehnight", "steam", "cafe", "fresh"].includes(pickStyles({ category: "food_restaurant", shape: "compact", material: "mid" }).styles[0]));
});
t("brand helpers", () => {
  assert.equal(discountPct({ price: "249", oldPrice: "349" }), 29); assert.equal(discountPct({ price: "349", oldPrice: "249" }), 0); assert.equal(discountPct({ price: "10" }), 0);
  const show = { phone: true, whatsapp: true }; assert.deepEqual(contactLines({ show, phone: "1", whatsapp: "2", instagram: "x" }, false), ["WhatsApp \u20662\u2069", "Call \u20661\u2069"]);
  assert.deepEqual(contactLines({ show: {}, phone: "1" }, true), []); assert.deepEqual(contactLines({ show: { phone: true } }, true), []); // لا يخترع بيانات
  const a = usableAccent("5,5,5"); assert.ok(a.split(",").every((v) => +v > 20)); assert.equal(usableAccent("200,40,40"), "200,40,40"); assert.equal(hueOf("200,40,40"), 0);
});
console.log(`${n}/${n}`);

t("exhaustion is explicit and never silently repeats the latest design", () => {
  const prof = { category: "beverages", shape: "tall", material: "mid" }, seen = [];
  const first = pickStyles(prof, { seen }); assert.equal(first.exhausted, false);
  let guard = 0, r = first; while (!r.exhausted && guard++ < 30) { seen.push(...r.styles); r = pickStyles(prof, { seen }); }
  assert.ok(r.exhausted, "must flag exhaustion"); assert.equal(r.styles.length, 3); assert.equal(new Set(r.styles).size, 3);
  const lastTrio = seen.slice(-3); assert.ok(r.styles.some((x) => !lastTrio.includes(x)), "must not return the immediately previous trio");
});
