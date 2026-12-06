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
