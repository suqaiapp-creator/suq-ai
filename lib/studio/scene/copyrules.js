// قواعد النص (M3): المحرك لا يؤلف أي ادعاء؛ هذه الدوال تنظّف نص التاجر وتنبّهه فقط، ولا تغيّر معنى كلامه.
const CLAIM_WORDS = {
  ar: ["الأفضل", "أفضل", "رقم 1", "رقم ١", "الأول", "أصلي 100", "100% أصلي", "ضمان", "مضمون", "معتمد", "شفاء", "يعالج", "يضمن", "حصري", "الأرخص", "أرخص", "بدون منافس"],
  en: ["best", "#1", "number one", "100% original", "100% authentic", "guarantee", "guaranteed", "certified", "cures", "heals", "clinically", "exclusive", "cheapest", "lowest price", "no.1"],
};
// يُرجع تنبيهات استشارية للتاجر: ما كتبه يحتاج أن يكون صحيحاً وقابلاً للإثبات؛ لا نحذف ولا نعدّل
export function claimAdvisories(copy) {
  const out = [];
  const fields = { title: copy?.title, subtitle: copy?.subtitle, feature: null };
  const texts = [["title", fields.title], ["subtitle", fields.subtitle], ...((copy?.features || []).map((f, i) => ["feature" + i, f]))];
  for (const [field, t] of texts) {
    if (!t) continue;
    const low = String(t).toLowerCase();
    for (const w of [...CLAIM_WORDS.ar, ...CLAIM_WORDS.en]) if (low.includes(w.toLowerCase())) { out.push({ code: "claim_unverified", field, word: w }); break; }
  }
  return out;
}
// تنظيف شكلي فقط: مسافات مكررة، علامات ترقيم مكررة، مسافة قبل علامات الترقيم
export function tidyText(t) {
  return String(t ?? "").replace(/\u0640/g, "") /* تطويل */.replace(/[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\s+/g, " ").replace(/([!?.،؟])\1{1,}/g, "$1").replace(/\s+([،؟!:.,;])/g, "$1").trim();
}
// الإيموجي لا تتوفر في خطوط الرسم فتظهر مربعات فارغة في الصورة والفيديو: نزيلها ونُبلغ التاجر ولا نغيّر بقية الكلمات
const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{20E3}\u{1F1E6}-\u{1F1FF}]/gu;
export function stripEmoji(t) { const s = String(t ?? ""); const o = s.replace(EMOJI, "").replace(/\s{2,}/g, " ").trim(); return { text: o, removed: o.length !== s.trim().length }; }
// تنظيف شكلي موحّد لكل نصوص الإعلان؛ يرجع النص المنظَّف وتحذيرات (emoji_removed) للتاجر
export function tidyCopy(copy) {
  const out = { ...copy }, warnings = [];
  const one = (v, field) => { if (v == null || v === "") return v; const e = stripEmoji(tidyText(v)); if (e.removed) warnings.push({ code: "emoji_removed", field }); return e.text; };
  for (const k of ["title", "subtitle", "cta", "shopName", "location"]) if (k in out) out[k] = one(out[k], k);
  if (Array.isArray(out.features)) out.features = out.features.map((f, i) => one(f, "feature" + i)).filter(Boolean);
  return { copy: out, warnings };
}
