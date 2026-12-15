/* حالة المنتج للعرض فقط — نفس قواعد التحقق والسلامة الموجودة، بدون أي تجاوز.
   عند تعطيل الذكاء المدفوع لا يمكن أن يكتمل التحليل أبداً، فلا نعرض "قيد المعالجة" للأبد:
   نعرضه "غير محلَّل" ويبقى إقرار المسؤولية مطلوباً في الاستوديو كما هو. */
export function productStatus(p, paidAi) {
  if (!p) return "review";
  const lc = (v) => String(v || "").toLowerCase();
  const safety = lc(p.safety_status), ver = lc(p.verification_status), lvl = lc(p.safety_level);
  if (["locked", "violation"].includes(safety) || ["locked", "violation"].includes(ver) || lvl === "critical") return "locked";
  if (["pending", "processing", "analyzing"].includes(p.ai_status)) return paidAi ? "processing" : "manual";
  if (["verified", "approved", "clear"].includes(ver)) return "ready";
  const conf = lc(p.confidence);
  if (["review", "unverified", "pending"].includes(ver) || ["low", "medium", "منخفض", "متوسط"].includes(conf)) return "review";
  if (p.name && (!p.brand || !p.category || !p.description)) return "review";
  return "ready";
}
export const STATUS_UI = {
  ready: { ar: "جاهز", en: "Ready", cls: "" },
  review: { ar: "يحتاج مراجعة", en: "Needs review", cls: "z-badge-warn" },
  manual: { ar: "غير محلَّل", en: "Not analyzed", cls: "z-badge-mute" },
  processing: { ar: "قيد التحليل", en: "Analyzing", cls: "z-badge-mute" },
  locked: { ar: "مقفل", en: "Locked", cls: "z-badge-bad" },
};
