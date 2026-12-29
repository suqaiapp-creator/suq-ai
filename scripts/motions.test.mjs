// عدّ الحركات والانتقالات المختلفة فعلاً (بلا تقريب/تبعيد خالص) والتأكد أن كلاً منها منفَّذ
import fs from "node:fs";
import { TRANSITIONS, CAMERA_MOVES } from "../lib/studio/recipes/engine.js";
import { camP } from "../lib/studio/recipes/recipes.js";
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log("FAIL", m); } };
const eng = fs.readFileSync(new URL("../lib/studio/recipes/engine.js", import.meta.url), "utf8");
for (const t of TRANSITIONS) ok(t === "cross" || t === "dip" || eng.includes(`kind === "${t}"`) || (t === "glow" && eng.includes('"glow"')), "transition not implemented: " + t);
for (const m of CAMERA_MOVES) { ok(typeof camP[m] === "function", "camera move missing: " + m); }
ok(new Set(TRANSITIONS).size === TRANSITIONS.length && new Set(CAMERA_MOVES).size === CAMERA_MOVES.length, "duplicates");
const ctx = { W: 1080, H: 1350, lang: "ar", focusA: [500, 600], focusB: [500, 500], focusC: [500, 800] };
// كل حركة كاميرا تنتج حركة فعلية غير التقريب فقط (إزاحة أو دوران) ولا تنتج NaN
for (const m of CAMERA_MOVES.filter((x) => !["focusPan"].includes(x))) { const f = m === "truck" ? camP.truck(1.05, -0.05, 0.05) : m === "orbit" ? camP.orbit(1.02, 1.06, 0.02) : m === "whipIn" ? camP.whipIn(1.04) : m === "drift" ? camP.drift(1.05, -0.02, 0.02) : m === "driftDiag" ? camP.driftDiag(1.05) : m === "dutch" ? camP.dutch(1.04, 0.02) : m === "rise" ? camP.rise(1, 1.06) : m === "arc" || m === "swing" || m === "spiral" ? camP[m](1.04, 0.02) : m === "parallax" ? camP.parallax(1.04, 0.04) : camP[m](1.04);
  const a = f(0.1, ctx, 1), b = f(0.9, ctx, 3); for (const k of ["zoom", "dx", "dy", "roll"]) for (const v of [a[k], b[k]]) ok(v === undefined || Number.isFinite(v), `${m} ${k} NaN`); const moved = ["dx", "dy", "roll"].some((k) => Math.abs((a[k] || 0) - (b[k] || 0)) > 1e-4 || m === "handheld"); ok(moved, m + " does not move the camera (zoom-only?)"); }
console.log(`transitions=${TRANSITIONS.length} cameraMoves(non-zoom)=${CAMERA_MOVES.length} total=${TRANSITIONS.length + CAMERA_MOVES.length}`);
ok(TRANSITIONS.length + CAMERA_MOVES.length >= 30, "need >=30 motions/transitions");
console.log(bad ? `${bad} FAILED` : "motions OK"); process.exit(bad ? 1 : 0);
