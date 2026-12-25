// هويات الحركة للفيديو (M4): لكل هوية قالب مزاجها الخاص في الكاميرا والانتقالات والإضاءة، لا تحريك صورة الإعلان فقط.
// amp = شدة حركة الكاميرا، trans = الانتقالات المسموحة، look = لون/تعريض الإضاءة، glintDetail = لمعة تمر على المنتج في لقطات التفاصيل.
export const MOTION = {
  cinematic: { id: "cinematic", amp: 0.85, trans: ["wipe", "zoom", "wipe"], look: { exp: 0.97, tint: [1.04, 1.0, 0.93] } },
  elegant:   { id: "elegant",   amp: 0.6,  trans: ["wipe", "zoom"], look: { exp: 1.03, tint: [1.0, 1.0, 0.98] } },
  tech:      { id: "tech",      amp: 1.15, trans: ["whip", "flash", "whip"], look: { exp: 0.98, tint: [0.94, 1.0, 1.08] } },
  energetic: { id: "energetic", amp: 1.25, trans: ["whip", "zoom", "flash"], look: { exp: 1.05, tint: [1.04, 1.0, 0.95] } },
  soft:      { id: "soft",      amp: 0.7,  trans: ["zoom", "wipe"], look: { exp: 1.05, tint: [1.03, 1.0, 0.96] } },
};
const BY_ID = {
  "frag-noir-cinema": "cinematic", "frag-ivory-editorial": "elegant", "frag-blush-card": "soft",
  "jew-gold-card": "cinematic", "jew-ivory-minimal": "elegant", "jew-teal-hero": "cinematic",
  "tech-neon-hero": "tech", "tech-graphite-editorial": "tech", "tech-minimal": "elegant",
  "food-citrus-offer": "energetic", "food-natural-editorial": "soft", "food-cream-card": "soft",
  "fash-magazine-editorial": "elegant", "fash-youth-poster": "energetic", "fash-minimal": "elegant",
  "beauty-linen-card": "soft", "beauty-ivory-hero": "elegant", "beauty-teal-cinema": "cinematic",
  "home-natural-editorial": "soft", "home-modern-split": "elegant", "home-linen-minimal": "soft",
  "sport-offer-burst": "energetic", "sport-youth-hero": "energetic", "sport-graphite-cinema": "cinematic",
  "kids-sky-card": "energetic", "kids-citrus-offer": "energetic", "kids-pastel-minimal": "soft",
};
export function motionFor(tpl) {
  if (!tpl) return null;
  const base = MOTION[BY_ID[tpl.id] || "elegant"];
  const m = { ...base };
  if (tpl.group === "jewelry") m.glintDetail = true; // المجوهرات: لمعة على التفاصيل
  if (tpl.group === "food") m.look = { exp: 1.06, tint: [1.06, 1.0, 0.92] }; // الأكل: دفء
  if (tpl.group === "electronics" && base.id !== "tech") m.look = { exp: 1.0, tint: [0.97, 1.0, 1.05] };
  return m;
}
const num = (v, k) => (typeof v === "number" ? 1 + (v - 1) * k : v);
// يحوّل لقطات الأساس إلى لقطات الهوية: يُرجع نسخاً جديدة ولا يعدّل الأصل
export function applyMotion(shots, motion) {
  if (!motion) return shots;
  const k = motion.amp ?? 1, sc = (a, f = (v) => v * k) => (Array.isArray(a) ? a.map(f) : a);
  return shots.map((s, i) => {
    const c = s.cam;
    const z = c.z.map((v) => (v === "max" ? (k < 0.9 ? 1 + 0.3 * k : "max") : num(v, k)));
    const o = { ...s, cam: { ...c, z, x: sc(c.x), y: sc(c.y), r: sc(c.r), yaw: c.yaw ? sc(c.yaw) : c.yaw }, light: s.light ? sc(s.light) : s.light };
    if (i && motion.trans?.length) o.trans = motion.trans[(i - 1) % motion.trans.length];
    if (!o.look && motion.look && !o.lights) o.look = motion.look;
    if (motion.glintDetail && /^(detail|macro)/.test(s.id)) o.glint = true;
    return o;
  });
}
