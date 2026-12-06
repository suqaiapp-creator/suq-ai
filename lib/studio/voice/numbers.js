/* تحويل الأرقام إلى كلمات لينطقها المحرك الصوتي (النماذج لا تقرأ الأرقام جيداً). عربي (فصحى مبسّطة) وإنجليزي. */
const AR_ONES = ["صفر", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة", "عشرة", "أحد عشر", "اثنا عشر", "ثلاثة عشر", "أربعة عشر", "خمسة عشر", "ستة عشر", "سبعة عشر", "ثمانية عشر", "تسعة عشر"];
const AR_TENS = ["", "", "عشرون", "ثلاثون", "أربعون", "خمسون", "ستون", "سبعون", "ثمانون", "تسعون"];
const AR_HUND = ["", "مئة", "مئتان", "ثلاثمئة", "أربعمئة", "خمسمئة", "ستمئة", "سبعمئة", "ثمانمئة", "تسعمئة"];
const toLatinDigits = (s) => String(s).replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));

function arUnder1000(n) {
  const parts = [];
  const h = Math.floor(n / 100), r = n % 100;
  if (h) parts.push(AR_HUND[h]);
  if (r) {
    if (r < 20) parts.push(AR_ONES[r]);
    else { const o = r % 10, t = Math.floor(r / 10); if (o) parts.push(AR_ONES[o]); parts.push(AR_TENS[t]); }
  }
  return parts.join(" و");
}
export function arNumber(n) {
  n = Math.round(n);
  if (n === 0) return AR_ONES[0];
  if (n < 0) return "سالب " + arNumber(-n);
  const th = Math.floor(n / 1000), rest = n % 1000, out = [];
  if (th) out.push(th === 1 ? "ألف" : th === 2 ? "ألفان" : th <= 10 ? `${arUnder1000(th)} آلاف` : `${arUnder1000(th)} ألف`);
  if (rest) out.push(arUnder1000(rest));
  return out.join(" و");
}

const EN_ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const EN_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
function enUnder1000(n) {
  const out = [], h = Math.floor(n / 100), r = n % 100;
  if (h) out.push(EN_ONES[h] + " hundred");
  if (r) out.push(r < 20 ? EN_ONES[r] : EN_TENS[Math.floor(r / 10)] + (r % 10 ? "-" + EN_ONES[r % 10] : ""));
  return out.join(" ");
}
export function enNumber(n) {
  n = Math.round(n);
  if (n === 0) return "zero";
  const th = Math.floor(n / 1000), rest = n % 1000, out = [];
  if (th) out.push(enUnder1000(th) + " thousand");
  if (rest) out.push(enUnder1000(rest));
  return out.join(" ");
}

const UNITS = {
  ar: { ml: "ملّي لتر", مل: "ملّي لتر", l: "لتر", ل: "لتر", لتر: "لتر", g: "غرام", غ: "غرام", جم: "غرام", kg: "كيلوغرام", كجم: "كيلوغرام", cm: "سنتيمتر", سم: "سنتيمتر", mm: "ملّيمتر", m: "متر", gb: "جيجابايت", tb: "تيرابايت", w: "واط", mah: "ملّي أمبير" },
  en: { ml: "milliliters", مل: "milliliters", l: "liters", ل: "liters", g: "grams", غ: "grams", kg: "kilograms", cm: "centimeters", سم: "centimeters", mm: "millimeters", m: "meters", gb: "gigabytes", tb: "terabytes", w: "watts", mah: "milliamp hours" },
};
const arDirham = (n) => (n === 1 ? "درهم واحد" : n === 2 ? "درهمان" : n >= 3 && n <= 10 ? `${arNumber(n)} دراهم` : n === 0 ? "صفر درهم" : (n % 100 === 0 ? `${arNumber(n)} درهم` : `${arNumber(n)} درهماً`));
const enMoney = (n, one, many) => `${enNumber(n)} ${n === 1 ? one : many}`;
const decWords = (f, ar) => [...f].map((d) => (ar ? arNumber(+d) : enNumber(+d))).join(" ");

/** يحوّل نصاً فيه أرقام (مثل "380 د.إ" أو "20%" أو "1,250 AED" أو "500ml") إلى نص منطوق */
export function spokenText(text, lang = "ar") {
  let s = toLatinDigits(text || "").trim();
  const ar = lang === "ar", nm = ar ? arNumber : enNumber;
  s = s.replace(/(?<=\d)[,،٬](?=\d{3}(?!\d))/g, ""); // فاصل الآلاف: 1,250 → 1250
  s = s.replace(/(\d+)\s*%/g, (_, d) => `${nm(+d)} ${ar ? "بالمئة" : "percent"}`);
  const CUR = "د\\.?\\s?إ\\.?|درهماً|درهم|دراهم|aed|dhs|dh";
  const money = (i, f) => {
    const n = +i, fils = f && +f ? +(f.length === 1 ? f + "0" : f) : 0;
    if (n === 0 && fils) return ar ? `${arNumber(fils)} فلساً` : `${enNumber(fils)} fils`;
    let out = ar ? arDirham(n) : enMoney(n, "dirham", "dirhams");
    if (fils) out += ar ? ` و${arNumber(fils)} فلساً` : ` and ${enNumber(fils)} fils`;
    return out;
  };
  s = s.replace(new RegExp(`(\\d+)(?:[.,](\\d{1,2}))?\\s*(?:${CUR})(?![\\p{L}])`, "giu"), (_, i, f) => money(i, f));
  s = s.replace(new RegExp(`(?<![\\p{L}])(?:${CUR})\\s*(\\d+)(?:[.,](\\d{1,2}))?`, "giu"), (_, i, f) => money(i, f)); // AED 249
  const U = UNITS[ar ? "ar" : "en"];
  s = s.replace(/(\d+(?:\.\d+)?)\s*(ml|mm|cm|kg|gb|tb|mah|مل|سم|كجم|جم|غ|ل|l|g|m|w)(?![\p{L}])/giu, (m, d, u) => { const w = U[u.toLowerCase()]; return w ? `${spokenNum(d, ar)} ${w}` : m; });
  s = s.replace(/\d+(?:\.\d+)?/g, (d) => spokenNum(d, ar));
  return s.replace(/\s+/g, " ").trim();
}
function spokenNum(d, ar) {
  const [i, f] = String(d).split(".");
  return f ? `${(ar ? arNumber : enNumber)(+i)} ${ar ? "فاصل" : "point"} ${decWords(f, ar)}` : (ar ? arNumber : enNumber)(+i);
}
