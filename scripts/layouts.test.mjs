// عدّ التكوينات البصرية المختلفة فعلاً (بصمة: موضع المنتج × حجمه × موضع النص × محاذاته) — لا بالأسماء
import { DIRECTIONS as D1 } from "../lib/studio/recipes/directions.js";
import { DIRECTIONS2 } from "../lib/studio/recipes/directions2.js";
import { DIRECTIONS3 } from "../lib/studio/recipes/directions3.js";
import { extraLayouts, archetypeOf } from "../lib/studio/recipes/layouts-extra.js";
const all = { ...D1, ...DIRECTIONS2, ...DIRECTIONS3 }; let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log("FAIL", m); } };
const per = {};
for (const kind of ["tall", "port", "square", "land"]) { const set = new Set(extraLayouts(kind).map(archetypeOf)); for (const d of Object.values(all)) for (const L of d.layouts(kind, {}, 0) || []) set.add(archetypeOf(L)); per[kind] = set.size; }
console.log("archetypes per kind", JSON.stringify(per));
ok(per.tall >= 15 && per.port >= 15 && per.square >= 15, "portrait/square need >=15 distinct layouts");
ok(per.land >= 12, "landscape needs >=12 distinct layouts");
console.log(bad ? `${bad} FAILED` : "layouts OK");
process.exit(bad ? 1 : 0);
