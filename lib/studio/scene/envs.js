import { rng, noise1, mix, rgba, clamp, lerp } from "./util";

/*
 * بيئات الإعلان: كلها مرسومة برمجياً (تدرجات، عروق، ألياف، شبكات، ضوء) — بلا صور ولا مولد ذكاء اصطناعي ولا أصول خارجية.
 * paintEnv: الخلفية الثابتة (تُخزَّن مؤقتاً في الفيديو).  paintFx: مؤثرات متحركة خفيفة.
 */
function rr(c, x, y, w, h, r) {
  const k = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + k, y); c.lineTo(x + w - k, y); c.quadraticCurveTo(x + w, y, x + w, y + k);
  c.lineTo(x + w, y + h - k); c.quadraticCurveTo(x + w, y + h, x + w - k, y + h);
  c.lineTo(x + k, y + h); c.quadraticCurveTo(x, y + h, x, y + h - k);
  c.lineTo(x, y + k); c.quadraticCurveTo(x, y, x + k, y); c.closePath();
}
export { rr as roundRectPath };

function lin(c, x0, y0, x1, y1, stops) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  return g;
}
function rad(c, x, y, r0, r1, stops, x2 = x, y2 = y) {
  const g = c.createRadialGradient(x, y, r0, x2, y2, r1);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  return g;
}

function wallFloor(c, W, H, env, P) {
  const hz = env.horizon ?? H * 0.64;
  c.fillStyle = lin(c, 0, 0, 0, hz, [[0, P.wall[0]], [1, P.wall[1]]]);
  c.fillRect(0, 0, W, hz + 2);
  c.fillStyle = lin(c, 0, hz, 0, H, [[0, P.floor[0]], [1, P.floor[1]]]);
  c.fillRect(0, hz, W, H - hz);
  // ضبابية خط الأفق: انتقال ناعم بين الجدار والأرضية
  c.fillStyle = lin(c, 0, hz - H * 0.05, 0, hz + H * 0.05, [[0, rgba(P.wall[1], 0)], [0.5, rgba(P.wall[1], 0.55)], [1, rgba(P.floor[0], 0)]]);
  c.fillRect(0, hz - H * 0.05, W, H * 0.1);
  // بركة ضوء ناعمة من اتجاه المصدر
  const lx = env.light.x * W;
  c.fillStyle = rad(c, lx, hz * 0.55, 0, Math.max(W, H) * 0.75, [[0, rgba(P.dark ? P.accent : "#FFFFFF", P.dark ? 0.26 : 0.5)], [1, rgba(P.accent, 0)]]);
  c.fillRect(0, 0, W, H);
}

function vignette(c, W, H, strength = 0.32, dark = true) {
  c.fillStyle = rad(c, W / 2, H * 0.46, Math.min(W, H) * 0.32, Math.max(W, H) * 0.78, [[0, "rgba(0,0,0,0)"], [1, dark ? `rgba(0,0,0,${strength})` : `rgba(60,40,20,${strength * 0.45})`]]);
  c.fillRect(0, 0, W, H);
}

function marble(c, W, H, env, P, r) {
  const hz = env.horizon ?? H * 0.62;
  const veinCol = P.dark ? "#FFFFFF" : P.ink;
  const n1 = noise1(env.seed), n2 = noise1(env.seed + 77);
  // غيوم لونية
  for (let i = 0; i < 9; i++) {
    const x = r() * W, y = r() * H, rad0 = W * (0.18 + r() * 0.3);
    c.fillStyle = rad(c, x, y, 0, rad0, [[0, rgba(veinCol, 0.05 + r() * 0.05)], [1, rgba(veinCol, 0)]]);
    c.fillRect(0, 0, W, H);
  }
  // عروق
  const veins = 9 + Math.floor(r() * 6);
  for (let v = 0; v < veins; v++) {
    const major = v < 3;
    let x = r() * W * 1.1 - W * 0.05, y = -20;
    const dir = (r() - 0.5) * 0.9 + 0.35;
    c.beginPath(); c.moveTo(x, y);
    const steps = 40, len = H * 1.15 / steps;
    let ang = Math.PI / 2 + dir * 0.5;
    for (let s = 0; s < steps; s++) {
      ang += (n1(v * 31 + s * 0.35) - 0.5) * 0.9 + (n2(v * 13 + s * 0.2) - 0.5) * 0.3;
      ang = clamp(ang, 0.5, 2.6);
      x += Math.cos(ang) * len; y += Math.sin(ang) * len;
      c.lineTo(x, y);
    }
    c.strokeStyle = rgba(veinCol, major ? 0.16 + r() * 0.08 : 0.05 + r() * 0.07);
    c.lineWidth = major ? 1.6 + r() * 1.6 : 0.5 + r() * 0.7;
    c.stroke();
  }
  // لمعان الأرضية
  c.fillStyle = lin(c, 0, hz, 0, H, [[0, rgba("#FFFFFF", P.dark ? 0.06 : 0.28)], [1, rgba("#FFFFFF", 0)]]);
  c.fillRect(0, hz, W, H - hz);
}

function metal(c, W, H, env, P, r) {
  const base = P.dark ? "#2a2f38" : "#c9ced6";
  c.fillStyle = lin(c, 0, 0, W, H, [[0, mix(base, P.accent, 0.08)], [0.5, mix(base, "#FFFFFF", P.dark ? 0.12 : 0.4)], [1, mix(base, "#000000", 0.35)]]);
  c.fillRect(0, 0, W, H);
  // خدوش أفقية (فرشاة معدن)
  for (let i = 0; i < 520; i++) {
    const y = r() * H, x = r() * W, l = W * (0.2 + r() * 0.7);
    c.strokeStyle = rgba(r() > 0.5 ? "#FFFFFF" : "#000000", 0.015 + r() * 0.05);
    c.lineWidth = 0.6 + r() * 0.9;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + l, y + (r() - 0.5) * 2); c.stroke();
  }
  // شريط ضوء قطري
  const bx = env.light.x * W;
  c.save(); c.translate(bx, H * 0.3); c.rotate(-0.35);
  c.fillStyle = lin(c, -W * 0.25, 0, W * 0.25, 0, [[0, "rgba(255,255,255,0)"], [0.5, `rgba(255,255,255,${P.dark ? 0.14 : 0.35})`], [1, "rgba(255,255,255,0)"]]);
  c.fillRect(-W * 0.25, -H, W * 0.5, H * 2);
  c.restore();
  wallFloorSoftHorizon(c, W, H, env, P);
}
function wallFloorSoftHorizon(c, W, H, env, P) {
  const hz = env.horizon ?? H * 0.64;
  c.fillStyle = lin(c, 0, hz - H * 0.03, 0, H, [[0, "rgba(0,0,0,0)"], [1, rgba("#000000", P.dark ? 0.35 : 0.14)]]);
  c.fillRect(0, hz - H * 0.03, W, H - hz + H * 0.03);
}

function wood(c, W, H, env, P, r) {
  const hz = env.horizon ?? H * 0.6;
  // جدار دافئ
  c.fillStyle = lin(c, 0, 0, 0, hz, [[0, P.wall[0]], [1, P.wall[1]]]);
  c.fillRect(0, 0, W, hz + 2);
  c.fillStyle = rad(c, env.light.x * W, hz * 0.5, 0, W * 0.8, [[0, rgba(P.dark ? P.accent : "#FFFFFF", 0.3)], [1, rgba(P.accent, 0)]]);
  c.fillRect(0, 0, W, hz);
  // طاولة خشب: ألواح مع ألياف
  const tone = env.woodTone || "#8a5a33";
  c.fillStyle = lin(c, 0, hz, 0, H, [[0, mix(tone, "#000000", P.dark ? 0.35 : 0.05)], [1, mix(tone, "#000000", P.dark ? 0.6 : 0.3)]]);
  c.fillRect(0, hz, W, H - hz);
  const planks = 6, ph = (H - hz) / planks;
  for (let p = 0; p < planks; p++) {
    const y0 = hz + p * ph;
    const shade = (r() - 0.5) * 0.18;
    c.fillStyle = rgba(shade > 0 ? "#FFFFFF" : "#000000", Math.abs(shade) * 0.55);
    c.fillRect(0, y0, W, ph);
    const nz = noise1(env.seed + p * 17);
    for (let g = 0; g < 26; g++) {
      const gy = y0 + r() * ph;
      c.beginPath(); c.moveTo(0, gy);
      for (let x = 0; x <= W; x += W / 24) c.lineTo(x, gy + (nz(x * 0.01 + g) - 0.5) * ph * 0.22);
      c.strokeStyle = rgba(r() > 0.5 ? "#000000" : "#FFFFFF", 0.04 + r() * 0.06);
      c.lineWidth = 0.7 + r() * 1.4; c.stroke();
    }
    c.fillStyle = "rgba(0,0,0,0.38)"; c.fillRect(0, y0, W, 2);
    c.fillStyle = "rgba(255,255,255,0.07)"; c.fillRect(0, y0 + 2, W, 2);
  }
  // لمعان الطاولة
  c.fillStyle = lin(c, 0, hz, 0, hz + (H - hz) * 0.5, [[0, "rgba(255,230,190,0.22)"], [1, "rgba(255,230,190,0)"]]);
  c.fillRect(0, hz, W, (H - hz) * 0.5);
}

function glass(c, W, H, env, P, r) {
  wallFloor(c, W, H, env, P);
  const n = 4 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const w = W * (0.22 + r() * 0.3), h = H * (0.35 + r() * 0.4);
    const x = r() * W, y = r() * H * 0.7, a = (r() - 0.5) * 0.7;
    c.save(); c.translate(x, y); c.rotate(a);
    rr(c, -w / 2, -h / 2, w, h, W * 0.03);
    c.fillStyle = lin(c, -w / 2, -h / 2, w / 2, h / 2, [[0, rgba("#FFFFFF", P.dark ? 0.12 : 0.34)], [1, rgba(P.accent, P.dark ? 0.08 : 0.1)]]);
    c.fill();
    c.strokeStyle = rgba("#FFFFFF", P.dark ? 0.32 : 0.7); c.lineWidth = 1.6; c.stroke();
    c.restore();
  }
}

function tech(c, W, H, env, P) {
  const hz = env.horizon ?? H * 0.62;
  c.fillStyle = lin(c, 0, 0, 0, H, [[0, P.wall[0]], [1, "#03040a"]]);
  c.fillRect(0, 0, W, H);
  c.fillStyle = rad(c, W / 2, hz, 0, W * 0.8, [[0, rgba(P.accent, 0.38)], [1, rgba(P.accent, 0)]]);
  c.fillRect(0, 0, W, H);
  // شبكة بمنظور على الأرضية
  c.save();
  c.beginPath(); c.rect(0, hz, W, H - hz); c.clip();
  c.strokeStyle = rgba(P.accent, 0.4); c.lineWidth = 1.2;
  const vp = W / 2;
  for (let i = -16; i <= 16; i++) { c.beginPath(); c.moveTo(vp + i * W * 0.012, hz); c.lineTo(vp + i * W * 0.2, H); c.stroke(); }
  for (let k = 1; k <= 9; k++) {
    const y = hz + Math.pow(k / 9, 2.2) * (H - hz);
    c.strokeStyle = rgba(P.accent, 0.12 + 0.3 * (k / 9)); c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke();
  }
  c.restore();
  // خط أفق متوهج
  c.fillStyle = lin(c, 0, hz - 6, 0, hz + 6, [[0, rgba(P.accent, 0)], [0.5, rgba(P.accent2, 0.95)], [1, rgba(P.accent, 0)]]);
  c.fillRect(0, hz - 6, W, 12);
  // أعمدة ضوء رأسية
  for (let i = 0; i < 5; i++) {
    const x = W * (0.12 + i * 0.19);
    c.fillStyle = lin(c, x, 0, x, hz, [[0, rgba(P.accent, 0)], [1, rgba(P.accent, 0.1)]]);
    c.fillRect(x - 2, 0, 4, hz);
  }
}

function geometric(c, W, H, env, P, r) {
  const hz = env.horizon ?? H * 0.66;
  c.fillStyle = lin(c, 0, 0, 0, H, [[0, P.bg[0]], [1, P.bg[1]]]);
  c.fillRect(0, 0, W, H);
  const lx = env.light.x;
  // أشكال جريئة في الحزام الأوسط خلف المنتج (بعيداً عن منطقة العنوان)
  c.fillStyle = rgba(P.accent, 0.82);
  c.beginPath(); c.arc(lx > 0.5 ? W * 0.3 : W * 0.7, hz - H * 0.16, W * 0.24, 0, Math.PI * 2); c.fill();
  c.fillStyle = rgba(P.accent2, 0.5);
  const ax = lx > 0.5 ? W * 0.76 : W * 0.24, aw = W * 0.12, ay = hz - H * 0.34;
  c.beginPath(); c.moveTo(ax - aw, hz); c.lineTo(ax - aw, ay); c.arc(ax, ay, aw, Math.PI, 0); c.lineTo(ax + aw, hz); c.closePath(); c.fill();
  c.save(); c.translate(W / 2, hz - H * 0.1); c.rotate(-0.5);
  c.fillStyle = rgba(P.ink, 0.05); c.fillRect(-W, -H * 0.03, W * 2, H * 0.06); c.restore();
  c.fillStyle = lin(c, 0, hz, 0, H, [[0, rgba(P.dark ? "#000000" : "#FFFFFF", P.dark ? 0.25 : 0.4)], [1, rgba(P.dark ? "#000000" : P.accent, P.dark ? 0.5 : 0.18)]]);
  c.fillRect(0, hz, W, H - hz);
  for (let i = 0; i < 12; i++) {
    c.fillStyle = rgba(r() > 0.5 ? P.accent2 : P.ink, 0.07 + r() * 0.08);
    c.beginPath(); c.arc(r() * W, H * 0.12 + r() * (hz - H * 0.2), W * (0.006 + r() * 0.016), 0, Math.PI * 2); c.fill();
  }
}

function blobs(c, W, H, env, P, r) {
  c.fillStyle = lin(c, 0, 0, W, H, [[0, P.bg[0]], [1, P.bg[1]]]);
  c.fillRect(0, 0, W, H);
  for (let i = 0; i < 6; i++) {
    const x = r() * W, y = r() * H * 0.9, rd = W * (0.25 + r() * 0.35);
    c.fillStyle = rad(c, x, y, 0, rd, [[0, rgba(i % 2 ? P.accent : P.accent2, P.dark ? 0.34 : 0.4)], [1, rgba(P.accent, 0)]]);
    c.fillRect(0, 0, W, H);
  }
  const hz = env.horizon ?? H * 0.68;
  c.fillStyle = lin(c, 0, hz, 0, H, [[0, rgba("#FFFFFF", P.dark ? 0.04 : 0.35)], [1, rgba("#000000", P.dark ? 0.35 : 0.1)]]);
  c.fillRect(0, hz, W, H - hz);
}

function luxury(c, W, H, env, P, r) {
  const hz = env.horizon ?? H * 0.66;
  c.fillStyle = lin(c, 0, 0, 0, H, [[0, mix(P.bg[0], "#000000", 0.25)], [1, "#020203"]]);
  c.fillRect(0, 0, W, H);
  // طيّات ستارة ناعمة
  const folds = 9;
  for (let i = 0; i < folds; i++) {
    const x = (i / folds) * W, w = W / folds;
    c.fillStyle = lin(c, x, 0, x + w, 0, [[0, "rgba(0,0,0,0.28)"], [0.5, rgba(P.accent, 0.06)], [1, "rgba(0,0,0,0.28)"]]);
    c.fillRect(x, 0, w, hz);
  }
  // توهج ذهبي خلف المنتج
  c.fillStyle = rad(c, env.light.x * W, hz * 0.6, 0, W * 0.7, [[0, rgba(P.accent, 0.5)], [0.5, rgba(P.accent, 0.12)], [1, rgba(P.accent, 0)]]);
  c.fillRect(0, 0, W, H);
  // أرضية لامعة داكنة
  c.fillStyle = lin(c, 0, hz, 0, H, [[0, mix(P.bg[0], "#000000", 0.4)], [1, "#000000"]]);
  c.fillRect(0, hz, W, H - hz);
  c.fillStyle = lin(c, 0, hz - 3, 0, hz + 3, [[0, rgba(P.accent2, 0)], [0.5, rgba(P.accent2, 0.5)], [1, rgba(P.accent2, 0)]]);
  c.fillRect(0, hz - 3, W, 6);
}

export function paintEnv(c, W, H, env, P) {
  const r = rng(env.seed);
  c.save();
  switch (env.type) {
    case "marble": wallFloor(c, W, H, env, P); marble(c, W, H, env, P, r); break;
    case "metal": metal(c, W, H, env, P, r); break;
    case "wood": wood(c, W, H, env, P, r); break;
    case "glass": glass(c, W, H, env, P, r); break;
    case "tech": tech(c, W, H, env, P); break;
    case "geometric": geometric(c, W, H, env, P, r); break;
    case "blobs": blobs(c, W, H, env, P, r); break;
    case "luxury": luxury(c, W, H, env, P, r); break;
    default: wallFloor(c, W, H, env, P); // studio / podium
  }
  vignette(c, W, H, env.type === "geometric" || env.type === "blobs" ? 0.12 : 0.34, P.dark);
  c.restore();
}

/* ---------- منصة العرض (podium) ---------- */
export function paintPodium(c, pod, P, env) {
  const { cx, topY, w, h } = pod;
  const ry = w * 0.12, rx = w / 2;
  const lx = env.light.x; // 0 يسار .. 1 يمين
  const base = mix(P.dark ? P.bg[0] : P.bg[1], P.dark ? "#FFFFFF" : "#000000", P.dark ? 0.1 : 0.06);
  const body = c.createLinearGradient(cx - rx, 0, cx + rx, 0);
  const hi = clamp(lx, 0.15, 0.85);
  body.addColorStop(0, mix(base, "#000000", 0.45));
  body.addColorStop(hi, mix(base, "#FFFFFF", P.dark ? 0.22 : 0.5));
  body.addColorStop(1, mix(base, "#000000", 0.55));
  // ظل الأرض تحت المنصة
  c.fillStyle = rad(c, cx, topY + h + ry * 0.4, 0, rx * 1.35, [[0, "rgba(0,0,0,0.5)"], [1, "rgba(0,0,0,0)"]]);
  c.save(); c.translate(0, topY + h + ry * 0.4); c.scale(1, 0.22); c.translate(0, -(topY + h + ry * 0.4)); c.beginPath(); c.arc(cx, topY + h + ry * 0.4, rx * 1.35, 0, Math.PI * 2); c.fill(); c.restore();
  // الجسم
  c.beginPath();
  c.moveTo(cx - rx, topY);
  c.lineTo(cx - rx, topY + h);
  c.ellipse(cx, topY + h, rx, ry, 0, Math.PI, 0, true);
  c.lineTo(cx + rx, topY);
  c.closePath();
  c.fillStyle = body; c.fill();
  // خط ذهبي/لوني رفيع بالأسفل
  c.beginPath(); c.ellipse(cx, topY + h * 0.9, rx, ry * 0.98, 0, 0, Math.PI, false);
  c.strokeStyle = rgba(P.accent2, 0.55); c.lineWidth = Math.max(1.5, w * 0.004); c.stroke();
  // السطح العلوي
  c.beginPath(); c.ellipse(cx, topY, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = rad(c, cx + (lx - 0.5) * rx * 0.8, topY - ry * 0.2, 0, rx * 1.05, [[0, mix(base, "#FFFFFF", P.dark ? 0.55 : 0.85)], [1, mix(base, "#FFFFFF", P.dark ? 0.15 : 0.35)]]);
  c.fill();
  c.strokeStyle = rgba("#FFFFFF", P.dark ? 0.55 : 0.9); c.lineWidth = Math.max(1.5, w * 0.005); c.stroke();
}

export function paintDisc(c, disc, P, env) {
  const { cx, cy, w } = disc;
  const rx = w / 2, ry = w * 0.1;
  c.fillStyle = rad(c, cx, cy + ry, 0, rx * 1.2, [[0, "rgba(0,0,0,0.38)"], [1, "rgba(0,0,0,0)"]]);
  c.save(); c.translate(cx, cy + ry); c.scale(1, 0.24); c.translate(-cx, -(cy + ry)); c.beginPath(); c.arc(cx, cy + ry, rx * 1.2, 0, Math.PI * 2); c.fill(); c.restore();
  c.beginPath(); c.ellipse(cx, cy + ry * 0.7, rx, ry, 0, 0, Math.PI * 2); c.fillStyle = mix(P.accent, "#000000", 0.35); c.fill();
  c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = rad(c, cx, cy - ry * 0.3, 0, rx, [[0, mix(P.accent2, "#FFFFFF", 0.35)], [1, P.accent]]); c.fill();
}

/* ---------- مؤثرات متحركة خفيفة ---------- */
function star(c, x, y, s, a) {
  c.save(); c.translate(x, y); c.globalAlpha *= a;
  c.beginPath();
  c.moveTo(0, -s); c.quadraticCurveTo(s * 0.12, -s * 0.12, s, 0); c.quadraticCurveTo(s * 0.12, s * 0.12, 0, s);
  c.quadraticCurveTo(-s * 0.12, s * 0.12, -s, 0); c.quadraticCurveTo(-s * 0.12, -s * 0.12, 0, -s); c.closePath();
  c.fill(); c.restore();
}

export function paintFx(c, W, H, plan, P, t) {
  const tt = t == null ? 1.7 : t;
  const fx = plan.fx || [];
  const r = rng(plan.seed + 991);
  const hz = plan.env.horizon ?? H * 0.62;
  c.save();
  if (fx.includes("beams")) {
    const n = 3;
    for (let i = 0; i < n; i++) {
      const x = W * (0.2 + r() * 0.6), sw = Math.sin(tt * 0.5 + i * 2) * W * 0.03, wTop = W * 0.03, wBot = W * (0.14 + r() * 0.1);
      c.beginPath(); c.moveTo(x - wTop + sw, -10); c.lineTo(x + wTop + sw, -10); c.lineTo(x + wBot + sw * 2, hz); c.lineTo(x - wBot + sw * 2, hz); c.closePath();
      c.fillStyle = lin(c, 0, 0, 0, hz, [[0, rgba("#FFFFFF", P.dark ? 0.15 : 0.22)], [1, rgba("#FFFFFF", 0)]]);
      c.fill();
    }
  }
  if (fx.includes("bokeh")) {
    for (let i = 0; i < 16; i++) {
      const x = r() * W, y0 = r() * H * 0.75, rd = W * (0.015 + r() * 0.045), sp = 0.12 + r() * 0.2;
      const y = y0 - ((tt * sp * 30) % (H * 0.1));
      c.fillStyle = rad(c, x, y, 0, rd, [[0, rgba(r() > 0.5 ? P.accent2 : "#FFFFFF", 0.28)], [0.7, rgba(P.accent2, 0.1)], [1, rgba(P.accent2, 0)]]);
      c.beginPath(); c.arc(x, y, rd, 0, Math.PI * 2); c.fill();
    }
  }
  if (fx.includes("sparkles")) {
    c.fillStyle = P.accent2 === "#FFFFFF" ? "#FFFFFF" : mix(P.accent2, "#FFFFFF", 0.6);
    for (let i = 0; i < 22; i++) {
      const x = r() * W, y = H * 0.1 + r() * H * 0.68, s = W * (0.006 + r() * 0.014), ph = r() * 6;
      star(c, x, y, s, 0.25 + 0.75 * Math.abs(Math.sin(tt * (1.2 + r()) + ph)));
    }
  }
  if (fx.includes("dust")) {
    for (let i = 0; i < 40; i++) {
      const x = r() * W, y0 = r() * H, sp = 6 + r() * 14, rd = 1 + r() * 2.4;
      const y = ((y0 - tt * sp) % H + H) % H;
      c.fillStyle = rgba("#FFFFFF", 0.12 + r() * 0.25);
      c.beginPath(); c.arc(x + Math.sin(tt + i) * 6, y, rd, 0, Math.PI * 2); c.fill();
    }
  }
  c.restore();
}
