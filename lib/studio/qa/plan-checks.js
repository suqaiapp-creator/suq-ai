import { computeDiscount } from "../scene/discount.js";
import { issue, CRITICAL, ADVISORY } from "./severity.js";

/*
 * فحوص الخطة (قبل أي رسم): تحويل ملاحظات المخرج الهندسية إلى حرج/جمالي، وفحص الأسعار والخصم.
 * هذا فحص هندسي فقط؛ لا يغني عن فحص البكسل.
 */
export function checkPlan(plan, copy = {}) {
  const out = [], stats = { score: plan.qa?.score ?? null };
  for (const note of plan.qa?.notes || []) {
    const [kind, who, v] = note.split(":");
    if (kind === "bounds") out.push(issue("bounds", CRITICAL, who, note));
    else if (kind === "textclash") out.push(issue("text_overlap", CRITICAL, who, note));
    else if (kind === "overlap") out.push(issue("text_overlap", Number(v) > 0.45 ? CRITICAL : ADVISORY, who, note));
    else if (kind === "hidden") out.push(issue("text_overlap", CRITICAL, who, note));
    else if (kind === "product_small") out.push(issue("product_small", ADVISORY, "product", note));
    else if (kind === "product_large") out.push(issue("product_large", ADVISORY, "product", note));
    else if (kind === "gap") out.push(issue("plan_gap", ADVISORY, "layout", note));
    else if (kind === "title_small") out.push(issue("plan_title_small", ADVISORY, "title", note));
  }
  const t = plan.text || {};
  if (copy.price && !t.price) out.push(issue("price_missing", CRITICAL, "price"));
  const W = plan.W || 1080;
  for (const k of ["title", "sub", "price", "cta"]) if (t[k]?.box && t[k].size && k !== "cta" && t[k].size < W * 0.026 && k !== "sub") out.push(issue("text_small", ADVISORY, k, t[k].size));
  // الخصم: يجب أن يكون مطابقاً للحساب من السعرين، أو عرضاً نصياً (غير نسبة)، وألا يظهر بلا سعر قديم صالح
  if (t.discount?.text) {
    const shown = String(t.discount.text), pct = /(\d+(?:[.,]\d+)?)\s*%|٪/.exec(shown.replace(/[٠-٩]/g, (c) => "٠١٢٣٤٥٦٧٨٩".indexOf(c)));
    if (pct) {
      const r = computeDiscount(copy.oldPrice, copy.priceNumber ?? copy.price, "");
      if (r.pct == null) out.push(issue("discount_without_old", CRITICAL, "discount", shown));
      else if (Math.abs(r.pct - Number(String(pct[1]).replace(",", "."))) > 1.5) out.push(issue("discount_mismatch", CRITICAL, "discount", `${shown} vs ${r.pct}%`));
    }
  }
  return { issues: out, stats };
}
