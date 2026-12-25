import { hsl, mix, contrast, luminance } from "./util";
import { PALETTES } from "../themes";

/*
 * لوحات ألوان: منسّقة (للمنتجات المحايدة) أو مشتقة من لون المنتج نفسه (للمنتجات الملونة).
 * mood: dark | light — يحدد الخلفية. التباين مع المنتج مضمون: منتج داكن ← خلفية فاتحة والعكس.
 */
function finish(p) {
  const ink = p.ink;
  const dark = p.dark;
  return {
    wall: p.wall || p.bg,
    floor: p.floor || [mix(p.bg[1], dark ? "#000000" : "#FFFFFF", dark ? 0.18 : 0.25), mix(p.bg[1], dark ? "#000000" : "#000000", dark ? 0.5 : 0.12)],
    accent2: p.accent2 || mix(p.accent, dark ? "#FFFFFF" : "#000000", 0.35),
    ...p,
    ink,
  };
}

export function curatedPalette(id) {
  const base = PALETTES[id] || PALETTES.night;
  return finish({ ...base, id });
}

export function customPalette(base, id = "custom") { return finish({ ...base, id }); }

export function derivedPalette({ hue, mood = "dark", warm = false }) {
  const h = hue ?? 250;
  const acc = (mood === "dark" ? hsl(h, 0.78, 0.62) : hsl(h, 0.72, 0.46));
  if (mood === "dark") {
    const bg = [hsl(h, 0.5, 0.2), hsl(h, 0.6, 0.06)];
    return finish({
      id: `derived-${Math.round(h)}-dark`, dark: true, bg,
      ink: "#FFFFFF", sub: hsl(h, 0.35, 0.82), accent: acc, btnBg: "#FFFFFF", btnText: hsl(h, 0.6, 0.14),
    });
  }
  const bg = [hsl(h, warm ? 0.6 : 0.4, 0.97), hsl(h, warm ? 0.5 : 0.35, 0.83)];
  return finish({
    id: `derived-${Math.round(h)}-light`, dark: false, bg,
    ink: hsl(h, 0.55, 0.12), sub: hsl(h, 0.3, 0.32), accent: acc, btnBg: hsl(h, 0.55, 0.14), btnText: "#FFFFFF",
  });
}

/* تأكد أن لون النص يقرأ على الخلفية (WCAG تقريباً 4.5) وإلا بدّل إلى أبيض/أسود */
export function ensureReadable(p) {
  const bgMid = mix(p.bg[0], p.bg[1], 0.5);
  const out = { ...p };
  const worst = (c) => Math.min(contrast(c, p.bg[0]), contrast(c, p.bg[1]), contrast(c, bgMid)); // أسوأ نقطة على الخلفية، لا المتوسط فقط
  if (worst(out.ink) < 4.5) out.ink = luminance(bgMid) > 0.4 ? "#101018" : "#FFFFFF";
  if (worst(out.sub) < 4.5) { // العنوان الفرعي: نقرّبه من الحبر تدريجياً حتى يبلغ 4.5
    for (const t of [0.35, 0.6, 0.85, 1]) { const c2 = mix(out.sub, out.ink, t); if (worst(c2) >= 4.5 || t === 1) { out.sub = c2; break; } }
  }
  if (contrast(out.btnText, out.btnBg) < 4.5) out.btnText = luminance(out.btnBg) > 0.4 ? "#101018" : "#FFFFFF";
  return out;
}
