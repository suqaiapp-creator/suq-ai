import { clamp, lerp, easeOut } from "../scene/util";
import { shotsFor, camAt, uiState, drawTitleBehind, drawUI } from "../scene/draw";
import { makeCamera, projectProductRect } from "./world";

const inter = (a, b) => { const w = Math.min(a.x1, b.left + b.width) - Math.max(a.x0, b.left), h = Math.min(a.y1, b.top + b.height) - Math.max(a.y0, b.top); return w > 0 && h > 0 ? (w * h) / Math.max(1, b.width * b.height) : 0; };
/* منع تداخل النصوص مع المنتج أثناء حركة الكاميرا: كل مجموعة نص تخفت بقدر ما يغطيها المنتج المُسقَط */
function avoidOverlap(plan, stage, anim, G) {
  const rect = projectProductRect(stage.world, makeCamera(stage.world, anim)), T = plan.text;
  const boxes = { head: [T.sub?.box, !T.title?.behind && T.title?.box, T.brand?.box], feats: [...(T.features || []).map((f) => f.box), ...(T.featuresList || []).map((f) => f.box)], buy: [T.price?.box, T.cta?.box, plan.footer && { left: 0, top: plan.footer.top, width: plan.W, height: plan.footer.height }] };
  const out = {};
  for (const g of Object.keys(boxes)) { let ov = 0; for (const b of boxes[g]) if (b) ov = Math.max(ov, inter(rect, b)); out[g] = { ...G[g], v: G[g].v * Math.max(0, 1 - ov * (g === "feats" ? 1.2 : 3)) }; }
  return out;
}

/* تركيب إطار كامل: بيئة 3D ← عنوان خلف المنتج ← المنتج ← واجهة ثنائية الأبعاد ← انتقالات. نفس خطة التصميم ونفس الواجهة. */
function frame(c, plan, assets, stage, t, D, tr) {
  const { W, H } = plan, still = t == null;
  const shots = still ? null : shotsFor(D, plan.role, plan.motion);
  const cam = still ? null : camAt(plan, shots, t, 1.3);
  let G = still ? { head: { p: 1, v: 1 }, feats: { p: 1, v: 1 }, buy: { p: 1, v: 1 } } : uiState(shots, t);
  let anim = {};
  if (cam) {
    let z = cam.z; if (tr && tr.type === "zoom") z *= 1 + 0.3 * tr.k * tr.k;
    // حركات مستقلة: المنتج (دوران خفيف مستقل)، الإضاءة (تنقّل المصدر)، النص (انجراف معاكس)
    const sway = Math.sin(t * 1.3) * 0.022;
    anim = { z, yaw: -(cam.px / W) * 1.5 + cam.yaw + sway, roll: cam.rot, shiftY: cam.py * 0.6, focusY: cam.shot.cam.f };
    G = avoidOverlap(plan, stage, anim, G);
  }
  const lk = cam?.shot?.look;
  const fx = { lightShift: cam ? [cam.light + Math.sin(t * 0.8) * 0.15, 0, 0] : [0, 0, 0], exposure: lk ? lk.exp : 1, tint: lk?.tint, glint: !still && cam.shot?.glint ? clamp((t - cam.shot.start) / (cam.shot.len * 0.9), 0, 1) : 0, blur: cam ? cam.blur : 0 };
  c.save(); c.clearRect(0, 0, W, H);
  stage.render(0, anim, fx); c.drawImage(stage.canvas, 0, 0, W, H);
  if (plan.text.title?.behind && G.head.v > 0.02) drawTitleBehind(c, plan, assets.fonts, G.head);
  stage.render(1, anim, fx); c.drawImage(stage.canvas, 0, 0, W, H);
  if (cam?.shot?.lights) {
    const a = (1 - easeOut(clamp((t - cam.shot.start) / (cam.shot.len * 0.85), 0, 1))) * 0.9;
    if (a > 0.01) { const p = plan.product, cx = p.cx, cy = p.baseY - p.dh * 0.5, r = Math.max(W, H) * (0.18 + 0.9 * (1 - a)); const g = c.createRadialGradient(cx, cy, r * 0.05, cx, cy, r); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, `rgba(0,0,0,${a.toFixed(3)})`); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  }
  if (!still) { c.save(); const k = 1 + 0.006 * Math.sin(t * 0.9), dx = Math.sin(t * 0.7) * W * 0.004, dy = Math.cos(t * 0.6) * H * 0.003; c.translate(W / 2 + dx, H / 2 + dy); c.scale(k, k); c.translate(-W / 2, -H / 2); drawUI(c, plan, assets.fonts, G, t, D, assets, still); c.restore(); }
  else drawUI(c, plan, assets.fonts, G, t, D, assets, still);
  if (tr) {
    if (tr.type === "flash" || tr.type === "zoom") { c.fillStyle = `rgba(255,255,255,${(Math.pow(tr.k, 1.6) * (tr.type === "flash" ? 0.9 : 0.5)).toFixed(3)})`; c.fillRect(0, 0, W, H); }
    else if (tr.type === "wipe") { const x0 = -W * 0.35 + ((tr.ph + 1) / 2) * W * 1.7; const g = c.createLinearGradient(x0, 0, x0 + W * 0.45, H * 0.3); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, `rgba(255,255,255,${(0.7 * tr.k + 0.12).toFixed(3)})`); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  }
  c.restore();
}

export function drawScene3D(c, plan, assets, stage, t = null, D = 5) {
  if (t == null) return frame(c, plan, assets, stage, null, D, null);
  const shots = shotsFor(D, plan.role, plan.motion), half = D >= 10 ? 0.19 : 0.15;
  let tr = null;
  for (let i = 1; i < shots.length; i++) { const d = t - shots[i].start; if (Math.abs(d) < half) { tr = { type: shots[i].trans, ph: d / half, k: 1 - Math.abs(d) / half }; break; } }
  if (tr && tr.type === "whip") {
    if (!assets.tmp3) assets.tmp3 = assets.makeCanvas(c.canvas.width, c.canvas.height);
    const tc = assets.tmp3.getContext("2d"); tc.setTransform(c.getTransform ? c.getTransform() : new DOMMatrix());
    frame(tc, plan, assets, stage, t, D, tr);
    // انزلاق أفقي لإطار واحد بلا نسخ متراكبة: لا ظهور شبحي للمنتج أو النص
    const off = (tr.ph < 0 ? -1 : 1) * plan.W * 0.17 * tr.k * tr.k;
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, c.canvas.width, c.canvas.height);
    const s = c.canvas.width / plan.W;
    const Wp = c.canvas.width; c.drawImage(assets.tmp3, off * s, 0); c.drawImage(assets.tmp3, off * s + (off < 0 ? Wp : -Wp), 0);
    c.restore(); return;
  }
  frame(c, plan, assets, stage, t, D, tr);
}
