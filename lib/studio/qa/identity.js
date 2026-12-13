import { downscale } from "./pixels.js";
import { issue, CRITICAL, ADVISORY } from "./severity.js";
import { CUTOUT_LIMITS } from "./cutout-checks.js";

/*
 * هوية المنتج: (1) المعرّف في الخطة = المنتج المختار حالياً، (2) ألوان القص موجودة فعلاً في الصورة الأصلية
 * (منتجان مختلفان لا يتشاركان بالألوان)، (3) بقايا لون الخلفية الأصلية داخل القص.
 * بدون الصورة الأصلية يُتخطى (2) و(3) ويُسجَّل "لم يُفحص" ولا يُعدّ نجاحاً.
 */
const bin = (r, g, b) => ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);

export function colourHist(img, pred) {
  const h = new Float64Array(4096); let n = 0;
  const { data, width, height } = img;
  for (let i = 0; i < width * height; i++) { const o = i * 4; if (!pred(i, o)) continue; h[bin(data[o], data[o + 1], data[o + 2])]++; n++; }
  return { h, n };
}

/*
 * حدود هذا الفحص (مهمة، لا يُعامل كدليل تطابق):
 *  - يقارن توزيع الألوان فقط (مدرّج لوني مكمّم 12-bit)، لا الشكل ولا النص ولا الشعار.
 *  - يكشف: قص من منتج مختلف تماماً الألوان (برجر مقابل حذاء). لا يكشف: منتجان متشابهان لوناً (زجاجتان بنفس اللون)، تبديلاً بين متغيرات المنتج (لون/مقاس)، أو صورة قديمة لنفس المنتج.
 *  - نجاحه = "لا تناقض لوني"، لا "المنتج مطابق". الضمان الفعلي للهوية هو مطابقة معرّف المنتج (identity_stale) واشتقاق القص والاسم من سجل واحد في الخادم.
 */
export const IDENTITY_METHOD = "colour-histogram";
export function checkIdentity({ planProductId = null, expectedProductId = null, cutout = null, original = null }) {
  const out = [], stats = { identity: "unchecked", bgResidue: "unchecked", method: IDENTITY_METHOD, proves_match: false };
  if (expectedProductId && planProductId && String(planProductId) !== String(expectedProductId)) out.push(issue("identity_stale", CRITICAL, "plan", `${planProductId}≠${expectedProductId}`));
  if (!cutout || !original) return { issues: out, stats };
  const c = downscale(cutout, 240), o = downscale(original, 240);
  const ch = colourHist(c, (i, off) => c.data[off + 3] >= 200), oh = colourHist(o, () => true);
  if (ch.n < 30 || oh.n < 30) return { issues: out, stats };
  // (2) تغطية: نسبة بكسلات القص التي لونها (مُكمَّم) ظاهر في الأصل بنسبة ≥ 0.05%
  let cover = 0; for (let b = 0; b < 4096; b++) if (ch.h[b] && oh.h[b] / oh.n >= 0.0005) cover += ch.h[b];
  stats.identity = +(cover / ch.n).toFixed(3);
  if (cover / ch.n < 0.55) out.push(issue("identity_mismatch", CRITICAL, "cutout", stats.identity));
  else if (cover / ch.n < 0.75) out.push(issue("identity_mismatch", ADVISORY, "cutout", stats.identity));
  // (3) بقايا لون الخلفية: كل لون يشغل ≥ 3% من إطار الصورة الأصلية (أعرض 7%)
  const ring = colourHist(o, (i) => { const x = i % o.width, y = (i / o.width) | 0, m = Math.max(2, Math.round(Math.min(o.width, o.height) * 0.07)); return x < m || y < m || x >= o.width - m || y >= o.height - m; });
  const order = [...Array(4096).keys()].filter((b) => ring.h[b]).sort((a, b) => ring.h[b] - ring.h[a]);
  const bg = new Set(); for (const b of order) if (ring.h[b] / ring.n >= 0.03) bg.add(b);
  let res = 0; for (const b of bg) res += ch.h[b];
  // نقارنها بنسبة هذه الألوان داخل وسط الصورة الأصلية: المنتج الذي يتشارك ألوان الخلفية طبيعياً لا يُنذَر
  const mid = colourHist(o, (i) => { const x = i % o.width, y = (i / o.width) | 0; return x > o.width * 0.25 && x < o.width * 0.75 && y > o.height * 0.25 && y < o.height * 0.75; });
  let midRes = 0; for (const b of bg) midRes += mid.h[b];
  const cutShare = res / ch.n, midShare = mid.n ? midRes / mid.n : 0;
  stats.bgResidue = +cutShare.toFixed(3); stats.bgResidueMid = +midShare.toFixed(3);
  if (cutShare >= CUTOUT_LIMITS.bgResidueWarn && cutShare > midShare * 1.4) out.push(issue("cutout_bg_residue", cutShare >= CUTOUT_LIMITS.bgResidueCritical ? CRITICAL : ADVISORY, "cutout", stats.bgResidue));
  return { issues: out, stats };
}
