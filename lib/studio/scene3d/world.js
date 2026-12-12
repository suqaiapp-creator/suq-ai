import { hexToRgb, clamp, mix } from "../scene/util";

/*
 * ترجمة «خطة التصميم» (مواضع بالبكسل) إلى عالم ثلاثي الأبعاد: عدسة بورتريه حقيقية، ارتفاع كاميرا، جدار، أرضية، منصة، ضوء.
 * المنتج لوح ارتفاعه 1 وحدة عالم، قاعدته عند نقطة الأصل، وتُسقَط الكاميرا بحيث تقع القاعدة والقمة بالضبط حيث وضعهما المخرج الإبداعي.
 */
const lin = (hex) => hexToRgb(hex).map((v) => Math.pow(v / 255, 2.2));
const MAT = { paper: 0, marble: 1, wood: 2, concrete: 3, metal: 4, gloss: 5, terrazzo: 6, stone: 7 };
const WALLSTYLE = { plain: 0, flute: 1, arch: 2, glow: 3, blocks: 4, rays: 5, panels: 6 }, GOBO = { none: 0, diag: 1, leaf: 2, blinds: 3 }, PEDMAT = { solid: 0, glass: 1, stone: 2, gold: 3 };
const TEXSCALE = { paper: 1, marble: 1.7, wood: 1.0, concrete: 1.3, metal: 1.0, gloss: 1.5, terrazzo: 1.2, stone: 1.4 };

/* «نظرات» تصوير مختلفة تتغير مع كل عملية إنشاء: درجة لون الإضاءة وتباين التدرج */
const LOOKS = [
  { id: "neutral", tint: [1, 1, 1], con: 1.04, ls: 1 },
  { id: "golden", tint: [1.07, 1.0, 0.88], con: 1.06, ls: 1.12 },
  { id: "cool", tint: [0.93, 1.0, 1.1], con: 1.05, ls: 0.95 },
  { id: "cine", tint: [1.06, 0.99, 0.94], con: 1.12, ls: 1.2 },
  { id: "soft", tint: [1.0, 1.0, 1.0], con: 0.96, ls: 0.9 },
];
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function buildWorld(plan) {
  const { W, H } = plan, p = plan.product, set = plan.set;
  const kind = { sweep: 0, surface: 1, lowkey: 2 }[set.kind] ?? 0;
  const fov = [32, 30, 26][kind] * Math.PI / 180;
  const f = (H / 2) / Math.tan(fov / 2);
  const prodH = 1, prodW = (p.dw / p.dh) * prodH;
  const J = Math.max(0, p.baseY - (set.horizon || p.baseY - p.dh * 0.4));
  const baseTheta = [8, 14, 7][kind] * Math.PI / 180;
  const theta = clamp(Math.max(baseTheta, Math.atan(J / f) + 2 * Math.PI / 180), 0.05, 22 * Math.PI / 180);
  const ct = Math.cos(theta), st = Math.sin(theta);
  const d = prodH * st + (f * prodH * ct) / p.dh;
  const pxPerWorld = p.dh / prodH;

  let floorY = 0, ped = 0, pedSize = [0, 0, 0];
  if (plan.ped) {
    ped = plan.ped.kind === "cyl" ? 1 : 2;
    const pw = plan.ped.w / pxPerWorld, ph = plan.ped.h / (pxPerWorld * ct);
    floorY = -ph; pedSize = [pw / 2, ph, ped === 1 ? pw / 2 : pw * 0.36];
  }
  // مسافة الجدار بحيث يلتقي بالأرضية خلف المنتج عند الارتفاع الذي حدده المخرج
  let wallZ = -3.2;
  if (kind !== 0) {
    const Jn = Math.max(J, 4);
    const wd = (f * floorY * ct - Jn * (d - floorY * st)) / (Jn * ct - f * st);
    wallZ = -clamp(Number.isFinite(wd) ? wd : 1.8, 0.9, 5);
  }
  const rs = ((plan.seed >>> 0) % 997) / 997, side = (set.light?.x ?? 0.3) < 0.5 ? -1 : 1;
  const look = set.look ? { id: set.sceneId || "scene", tint: set.look.tint, con: set.look.con, ls: set.look.ls } : LOOKS[(plan.seed >>> 0) % LOOKS.length];
  const lp = [[side * 2.3, 3.1, 1.7], [side * 1.7, 2.3, 1.0], [side * 1.2, 2.8, 0.9]][kind];
  const lr = [1.5, 0.75, 0.42][kind];
  const key = set.sceneId ? lin(set.keyColor || "#fff3e4") : set.dark ? lin(mix(set.accent || "#8899ff", "#FFFFFF", 0.62)) : lin("#fff3e4");
  const tone = set.tone || (set.floor && set.floor[0]) || "#999999";
  return {
    W, H, f, theta, plan, d, kind, floorY, wallZ, ped, pedSize, prodSize: [prodW, prodH],
    pp: [p.cx, p.baseY],
    sink: clamp(plan.base?.gap ?? 0, 0, 0.12) * prodH, // الفراغ الشفاف أسفل صورة المنتج: يُغرَس تحت السطح ليلمس أول بكسل ظاهر الأرضية (لا يبدو معلقاً)
    mat: MAT[set.material] ?? 0, texScale: TEXSCALE[set.material] ?? 1,
    lightPos: lp.map((v, i) => (i === 0 ? v * (0.85 + rs * 0.5) : i === 1 ? v * (set.light?.h ?? 1) : v)), lightR: lr * look.ls,
    look: look.id, gradeTint: look.tint, gradeCon: look.con, spot: kind === 2 ? 1 : 0, spotDir: norm([-lp[0], -lp[1], -lp[2]]),
    keyCol: key.map((v) => v * (set.dark ? 1.0 : 1.0)),
    wallA: lin(set.wall[0]), wallB: lin(set.wall[1]), floorCol: lin((set.floor && set.floor[0]) || tone), tone: lin(tone), vein: lin(set.vein || "#777777"),
    pedCol: lin(plan.ped?.tone || "#888888"), accent: lin(set.accent || "#8899ff"),
    dark: set.dark ? 1 : 0, wallStyle: WALLSTYLE[set.wallStyle] ?? 0, goboType: GOBO[set.goboType] ?? (set.gobo ? 1 : 0), pedMat: PEDMAT[set.pedMat] ?? 0, sceneId: set.sceneId || null, reflect: clamp((plan.reflect || 0) * 2.2, 0, 1), gobo: set.gobo || 0,
    reflFadeY: (() => { const ys = [plan.footer?.top, plan.text?.priceBox?.top, plan.text?.ctaBox?.top, plan.text?.price?.box?.top, plan.text?.cta?.box?.top].filter((v) => Number.isFinite(v)); return ys.length ? Math.min(...ys) - 4 : 0; })(),
    base: [plan.base?.w ?? 0.6, plan.base?.cx ?? 0], seed: (plan.seed % 1000) / 37,
  };
}

/* كاميرا بحركة: dolly (zoom)، دوران حول المنتج (yaw)، ميل (roll)، إزاحة، مع بقاء نقطة التركيز ثابتة على الشاشة */
export function makeCamera(world, anim = {}) {
  const { z = 1, yaw = 0, roll = 0, shiftX = 0, shiftY = 0, focusY = 0.5 } = anim;
  const pose = (zoom, yw, rl) => {
    const dd = world.d / zoom, ct = Math.cos(world.theta), st = Math.sin(world.theta);
    const C = [Math.sin(yw) * dd * ct, dd * st, Math.cos(yw) * dd * ct];
    const len = Math.hypot(C[0], C[1], C[2]);
    const F = [-C[0] / len, -C[1] / len, -C[2] / len];
    let R = norm([-F[2], 0, F[0]]); let U = cross(R, F);
    if (rl) { const c = Math.cos(rl), s = Math.sin(rl); const R2 = R.map((v, i) => v * c + U[i] * s), U2 = U.map((v, i) => -R[i] * s + U[i] * c); R = R2; U = U2; }
    return { C, F, R, U };
  };
  const proj = (po, P, pp) => { const r = [P[0] - po.C[0], P[1] - po.C[1], P[2] - po.C[2]]; const zc = dot(r, po.F); return [pp[0] + world.f * dot(r, po.R) / zc, pp[1] - world.f * dot(r, po.U) / zc]; };
  const P0 = pose(1, 0, 0), P1 = pose(z, yaw, roll);
  const Pf = [0, focusY * world.prodSize[1], 0];
  const s0 = proj(P0, Pf, world.pp), s1 = proj(P1, Pf, world.pp);
  const pp = [world.pp[0] + (s0[0] - s1[0]) + shiftX, world.pp[1] + (s0[1] - s1[1]) + shiftY];
  const N = norm([P1.C[0], 0, P1.C[2]]);
  return { ...P1, pp, N };
}

/** مستطيل المنتج على الشاشة (بكسل الخطة) تحت كاميرا معيّنة — لمنع تداخل النصوص أثناء الحركة */
export function projectProductRect(world, cam) {
  const hw = (world.prodSize[0] / 2) * 0.92;
  const rp = norm(cross([0, 1, 0], cam.N));
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const sx of [-1, 1]) for (const y of [0, world.prodSize[1]]) {
    const P = [rp[0] * hw * sx, y, rp[2] * hw * sx];
    const r = [P[0] - cam.C[0], P[1] - cam.C[1], P[2] - cam.C[2]], zc = dot(r, cam.F);
    const X = cam.pp[0] + (world.f * dot(r, cam.R)) / zc, Y = cam.pp[1] - (world.f * dot(r, cam.U)) / zc;
    x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
  }
  return { x0, y0, x1, y1 };
}
