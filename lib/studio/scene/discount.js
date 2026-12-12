/* تصنيف نص الخصم إلى نوعه ليظهر بتصميم يوضّح نوعه بدل شارة حمراء واحدة للكل */
const AR_DIG = "٠١٢٣٤٥٦٧٨٩";
const norm = (s) => String(s || "").replace(/[٠-٩]/g, (d) => AR_DIG.indexOf(d)).trim();

export function classifyDiscount(raw, lang = "ar") {
  const s = norm(raw), l = s.toLowerCase(), ar = lang === "ar";
  const pct = s.match(/(\d{1,3})\s*%|%\s*(\d{1,3})/);
  if (/توصيل\s*مجان|شحن\s*مجان|free\s*(delivery|shipping)/i.test(s)) return { kind: "delivery", value: ar ? "مجاناً" : "FREE", label: ar ? "توصيل" : "Delivery", c1: "#22B07D", c2: "#0E7C5A" };
  if (/(1\s*\+\s*1)|(2\s*\+\s*1)|اشتر\s*\d.*(واحصل|و?احصل)|buy\s*\d.*get|bogo/i.test(s)) { const m = s.match(/(\d)\s*\+\s*(\d)/); return { kind: "bogo", value: m ? `${m[1]}+${m[2]}` : "1+1", label: ar ? "عرض" : "Offer", c1: "#8B5CF6", c2: "#5B2FD0" }; }
  if (pct) return { kind: "percent", value: `${pct[1] || pct[2]}%`, label: ar ? "خصم" : "OFF", c1: "#FF5A4E", c2: "#C62828" };
  if (/جديد|\bnew\b/i.test(s)) return { kind: "new", value: ar ? "جديد" : "NEW", label: "", c1: "#2D9CDB", c2: "#1B5FA8" };
  if (/محدود|ينتهي|آخر|last|limited|ends/i.test(s)) return { kind: "limited", value: ar ? "كمية محدودة" : "LIMITED", label: "", c1: "#F59E0B", c2: "#C26A00" };
  const amt = s.match(/(\d+(?:[.,]\d+)?)/);
  if (amt && /(د\.?\s?إ|درهم|aed|dh|off|وفر|خصم|save)/i.test(s)) return { kind: "amount", value: `${amt[1]}`, label: ar ? "وفّر د.إ" : "SAVE AED", c1: "#F2B01E", c2: "#C47F00", dark: true };
  return { kind: "other", value: s, label: "", c1: "#FF5A4E", c2: "#C62828" };
}

/* ---- حساب الخصم من السعرين (مصدر الحقيقة): لا نصدّق نسبة مكتوبة يدوياً تخالف السعرين، ولا نعرض سعراً قديماً أقل من الجديد ---- */
const toNum = (v) => { const n = parseFloat(norm(v).replace(/[^\d.,]/g, "").replace(/,/g, "")); return Number.isFinite(n) ? n : null; };
export function computeDiscount(oldPrice, price, typed = "") {
  const o = toNum(oldPrice), p = toNum(price);
  const out = { discount: String(typed || "").trim(), oldPrice: String(oldPrice || "").trim(), pct: null, note: null };
  const kind = out.discount ? classifyDiscount(out.discount).kind : null;
  const priceBased = kind === "percent" || kind === "amount" || kind === "other"; // خصم يُقاس بالسعرين؛ أما التوصيل المجاني و1+1 والجديد فعروض لا تحتاج سعراً قديماً
  const drop = (note) => { out.oldPrice = ""; out.pct = null; out.note = note; if (!out.discount || priceBased) out.discount = ""; return out; };
  // السعر القديم المكتوب غير صالح (غير رقم، أو غير أعلى من الحالي): لا شطب ولا نسبة
  if (o == null || p == null || p <= 0) return drop(o == null ? (out.oldPrice ? "old_price_invalid" : "no_old_price") : "price_invalid");
  if (o <= p) return drop("old_price_not_higher");
  const pct = Math.round(((o - p) / o) * 100);
  if (pct < 1) return drop("discount_below_1pct");
  if (pct > 90) return drop("discount_implausible"); // ‎100%‎ أو قريب منها غالباً خطأ إدخال: لا نعرضها
  out.pct = pct;
  const tp = kind === "percent" ? toNum(out.discount) : null;
  if (tp != null && Math.abs(tp - pct) <= 1.5) { out.discount = `${tp}%`; out.pct = tp; return out; } // النسبة المكتوبة تطابق السعرين بعد التقريب: نبقيها كما كتبها التاجر
  if (!out.discount || priceBased) { out.discount = `${pct}%`; if (typed && toNum(typed) !== pct) out.note = "typed_discount_replaced"; }
  return out;
}
