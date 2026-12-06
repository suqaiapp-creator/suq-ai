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

/** يحوّل نصاً فيه أرقام (مثل "380 د.إ" أو "20%") إلى نص منطوق */
export function spokenText(text, lang = "ar") {
  let s = toLatinDigits(text || "").trim();
  const ar = lang === "ar";
  s = s.replace(/(\d+)\s*%/g, (_, d) => `${ar ? arNumber(+d) : enNumber(+d)} ${ar ? "بالمئة" : "percent"}`);
  s = s.replace(/(\d+)(?:[.,](\d{1,2}))?\s*(د\.?\s?إ\.?|درهم|aed|dh|dhs)/gi, (_, i, f) => {
    const nm = ar ? arNumber : enNumber; let out = `${nm(+i)} ${ar ? "درهم" : "dirhams"}`;
    if (f && +f) out += ar ? ` و${nm(+(f.length === 1 ? f + "0" : f))} فلساً` : ` and ${nm(+(f.length === 1 ? f + "0" : f))} fils`;
    return out;
  });
  s = s.replace(/\d+(?:\.\d+)?/g, (d) => (ar ? arNumber(parseFloat(d)) : enNumber(parseFloat(d))));
  return s.replace(/\s+/g, " ").trim();
}
