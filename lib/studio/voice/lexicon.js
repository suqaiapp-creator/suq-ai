/*
 * قاموس النطق: أسماء العلامات/المنتجات → صيغة منطوقة لكل لغة. يُطبَّق على النص المرسَل للمحرك فقط (الشاشة تبقى بالاسم الأصلي).
 * قابل للتوسعة من التاجر (extra). كل مدخل: re = تعبير مطابقة، en = تهجئة صوتية للمحرك الإنجليزي، ar = الصيغة العربية المنطوقة.
 */
export const LEXICON_VERSION = 3;
export const BASE_LEXICON = [
  { re: /chanel\s*n[°o.]?\s*5|شانيل\s*رقم\s*5/i, en: "Shanel number five", ar: "شانيل رقم خمسة" },
  { re: /chanel|شانيل/i, en: "Shanel", ar: "شانيل" },
  { re: /nike|نايك[يى]?/i, en: "Nyekey", ar: "نايكي" },
  { re: /adidas|اديداس|أديداس/i, en: "Ah-dee-das", ar: "أديداس" },
  { re: /vans|فانز/i, en: "Vanz", ar: "فانز" },
  { re: /marc\s*jacobs|مارك\s*جاكوبس/i, en: "Mark Jacobs", ar: "مارك جاكوبس" },
  { re: /daisy|ديزي/i, en: "Daisy", ar: "ديزي" },
  { re: /lumix|لوميكس/i, en: "Loomix", ar: "لوميكس" },
  { re: /rolex|رولكس/i, en: "Roleks", ar: "رولكس" },
  { re: /dior|ديور/i, en: "Dee-or", ar: "ديور" },
  { re: /\boud\b|عود/i, en: "oud", ar: "عود" },
];
const AR_DIGITS = ["صفر", "واحد", "اثنين", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة", "عشرة"];
const EN_DIGITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** يطبّق القاموس ثم تطبيع الأرقام والرموز. engineLang: "en" | "ar" */
export function spoken(text, engineLang, extra = []) {
  let t = String(text);
  for (const e of [...extra, ...BASE_LEXICON]) { const m = t.match(e.re); if (m) t = t.replace(new RegExp(e.re.source, e.re.flags.includes("g") ? e.re.flags : e.re.flags + "g"), engineLang === "en" ? e.en : e.ar); }
  t = t.replace(/[°№]/g, "").replace(/&/g, engineLang === "en" ? " and " : " و ").replace(/\b(\d{1,2})\b/g, (_, d) => (engineLang === "en" ? EN_DIGITS : AR_DIGITS)[+d] ?? d);
  return t.replace(/\s+/g, " ").trim();
}
