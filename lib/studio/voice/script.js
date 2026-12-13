import { spokenText } from "./numbers";
import { classifyDiscount } from "../scene/discount";
import { shotsFor } from "../scene/draw";

/*
 * كاتب النص الإعلاني (قواعد برمجية بالكامل — لا API ولا ذكاء اصطناعي مولّد).
 * يستخدم فقط ما أدخله صاحب المحل: اسم المنتج، المميزات، السعر، الخصم، الزر، اسم المتجر، الموقع.
 * لا يخترع مميزات ولا أرقاماً ولا مقارنات. الجمل العامة (دعوات شراء) ليست ادعاءات عن المنتج.
 */
export const WPS = { ar: 2.3, en: 2.7 }; // كلمات في الثانية (تقدير نطق إعلاني هادئ)

const STYLE = {
  fragrance: { name: "luxury", rate: 0.92 }, jewelry: { name: "luxury", rate: 0.92 }, beauty: { name: "luxury", rate: 0.95 },
  electronics: { name: "energetic", rate: 1.06 }, sports: { name: "energetic", rate: 1.08 },
  food: { name: "warm", rate: 1.0 }, home: { name: "warm", rate: 1.0 }, kids: { name: "playful", rate: 1.02 }, fashion: { name: "confident", rate: 1.0 }, general: { name: "warm", rate: 1.0 },
};
const hasLatin = (s) => /[A-Za-z]/.test(s || "");
const hasArabic = (s) => /[؀-ۿ]/.test(s || "");
const words = (s) => String(s || "").trim().split(/\s+/).filter(Boolean).length;
const pick = (arr, seed) => arr[Math.abs(seed | 0) % arr.length];

// عبارات إعلانية (قوالب). {n}=اسم المنتج {f}=ميزة {f2} {p}=السعر {s}=المتجر {d}=الخصم المنطوق
const T = {
  ar: {
    intro: {
      msa: { luxury: ["{n}. فخامة تليق بك.", "{n}. اختيار راقٍ.", "{n}."], energetic: ["تعرّف على {n}.", "{n}. جديد وبقوة.", "{n}."], warm: ["اكتشف {n}.", "{n} بين يديك.", "{n}."], playful: ["هل جرّبت {n}؟", "{n}. متعة لا تنتهي.", "{n}."], confident: ["{n}. أسلوبك يبدأ هنا.", "{n}.", "{n}."] },
      gulf: { luxury: ["{n}. ذوق راقي يليق فيك.", "{n}. اختيار الفخامة.", "{n}."], energetic: ["شوف {n}.", "{n}. شي غير.", "{n}."], warm: ["حياك الله. {dem} {n}.", "جرّب {n}.", "{n}."], playful: ["شرايك في {n}؟", "{n}. فرحة للكل.", "{n}."], confident: ["{n}. ستايلك يبدا من هني.", "{n}.", "{n}."] },
    },
    feat: { msa: ["من مميزات{pr}: {f}.", "{f}.", "{f}"], gulf: ["من مميزات{pr}: {f}.", "{f}.", "{f}"] },
    feat2: { msa: ["من مميزات{pr}: {f} و{f2}.", "{f} و{f2}.", "{f}."], gulf: ["من مميزات{pr}: {f} و{f2}.", "{f} و{f2}.", "{f}."] },
    feat3: { msa: ["وأيضاً: {f}.", "{f}.", "{f}"], gulf: ["وأيضاً: {f}.", "{f}.", "{f}"] },   // لا نكرر «من مميزات{pr}» في الجملة الثالثة
    price: { msa: ["بسعر {pg} فقط.", "السعر {p}.", "{p}."], gulf: ["بسعر {pg} بس.", "السعر {p}.", "{p}."] },
    priceDisc: { msa: ["بسعر {pg}، و{d}.", "{p}، و{d}.", "{p}.", "{d}."], gulf: ["بسعر {pg}، و{d}.", "{p}، و{d}.", "{p}.", "{d}."] },
    cta: { msa: ["{c} من {s}.", "{c} من عندنا.", "{c}."], gulf: ["{c} من {s}.", "{c} من عندنا.", "{c}."] },   // العبارة القصيرة جداً (كلمتان) تُنطق مبهمة في Piper الإماراتي (وضوح ≈0.33–0.48)؛ مع «من عندنا» ≈0.96 ومع اسم المتجر ≈0.85
    ctaDefault: { msa: "اطلب{pr} الآن", gulf: "اطلب{pr} الحين" },
    fallbackName: "منتجنا الجديد",
  },
  en: {
    intro: { luxury: ["{n}. Made for you.", "{n}.", "{n}."], energetic: ["Meet {n}.", "{n}. Bring it on.", "{n}."], warm: ["Discover {n}.", "{n}, for you.", "{n}."], playful: ["Ready for {n}?", "{n}. Pure fun.", "{n}."], confident: ["{n}. Your style starts here.", "{n}.", "{n}."] },
    feat: ["Highlights: {f}.", "{f}.", "{f}."], feat3: ["Plus, {f}.", "{f}.", "{f}."], feat2: ["Highlights: {f} and {f2}.", "{f} and {f2}.", "{f}."],
    price: ["Only {p}.", "Priced at {p}.", "{p}."], priceDisc: ["Only {p}, with {d}.", "{p}, with {d}.", "{p}.", "{d}."],
    cta: ["{c} at {s}.", "{c}.", "{c}."], ctaDefault: "Order now", fallbackName: "our new product",
  },
};

// تذكير/تأنيث/جمع في الضمائر العربية: «اطلبه / اطلبها»، «من مميزاته / مميزاتها»، «هذا / هذه».
// الجمع غير العاقل والمؤنث يأخذان الضمير المؤنث. يمكن تجاوز الاستنتاج عبر copy.gender = "m" | "f".
const FEM_WORDS = new Set(["شنطة", "عين", "يد", "ساعة", "سيارة", "كاس", "كأس", "نار", "دار", "أرض", "شمس", "قهوة"]);
export function arAgreement(name, override) {
  const w = String(name || "").trim().split(/\s+/)[0].replace(/^ال/, ""), plural = /(ات|ون|ين)$/.test(w) && w.length > 4, fem = FEM_WORDS.has(w) || /[ةى]$/.test(w) || plural;
  const f = override === "f" ? true : override === "m" ? false : fem;
  return { pr: f ? "ها" : "ه", dem: f ? "هذه" : "هذا", fem: f, plural };
}
// الأعداد بعد حرف جر/مضاف («بسعر»، «خصم»، «وفّر») تُنطق مجرورة/منصوبة: اثنين، مئتين، عشرين... بدل اثنان، مئتان، عشرون.
export const arGenitiveNum = (t) => String(t || "").split(" ").map((w) => w.replace(/^(و?)اثنا$/, "$1اثني").replace(/^(و?)(اثنان|مئتان|ألفان|مليونان)$/, (m, a, b) => a + b.replace(/ان$/, "ين")).replace(/^(و?)((?:عشر|ثلاث|أربع|خمس|ست|سبع|ثمان|تسع)ون)$/, (m, a, b) => a + b.replace(/ون$/, "ين"))).join(" ");
const fill = (tpl, v) => tpl.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "").replace(/\s+([.،,])/g, "$1").replace(/\s+/g, " ").trim();

function discountSpoken(raw, lang, dialect) {
  const d = classifyDiscount(raw, lang), ar = lang === "ar";
  const v = spokenText(d.kind === "percent" ? d.value : d.kind === "amount" ? `${d.value} AED` : "", lang);
  if (d.kind === "percent") return ar ? `خصم ${v}` : `${v} off`;
  if (d.kind === "amount") return ar ? `وفّر ${v}` : `save ${v}`;
  if (d.kind === "delivery") return ar ? "توصيل مجاني" : "free delivery";
  if (d.kind === "bogo") return ar ? "اشترِ واحداً واحصل على الثاني" : "buy one, get one";
  if (d.kind === "new") return ar ? "جديد" : "new";
  if (d.kind === "limited") return ar ? "الكمية محدودة" : "limited quantity";
  return spokenText(raw, lang);
}

/** نوافذ الكلام مرتبطة بلقطات الفيديو: المنتج، المميزات، السعر، الدعوة للشراء */
export function voiceWindows(D) {
  const shots = shotsFor(D), by = (id) => shots.find((s) => s.id === id);
  const reveal = shots[0], hero = by("hero") || shots[shots.length - 2], end = shots[shots.length - 1];
  const featShot = shots.find((s) => s.feats >= 1) || hero;
  const w = {};
  if (D <= 6) { // 5 ثوانٍ: ثلاث جمل قصيرة متتابعة مرتبطة باللقطات
    w.intro = [0.25, D * 0.35]; w.price = [D * 0.38, D * 0.72]; w.cta = [D * 0.74, D - 0.1];
  } else {
    w.intro = [reveal.start + 0.3, reveal.end + 0.2];
    w.feat = [shots[1].start + 0.15, featShot.end - 0.15];
    w.price = [hero.start + 0.1, hero.end + 0.4];
    w.cta = [end.start + 0.35, D - 0.05];
  }
  return { windows: w, shots };
}

// أسلوب النص (صياغة وإيقاع فقط — لا يغيّر خصائص الصوت نفسه). يتجاوز الأسلوب التلقائي حسب فئة المنتج عند اختياره.
export const TEXT_STYLES = { luxury: { name: "luxury", rate: 0.92 }, energetic: { name: "energetic", rate: 1.06 }, calm: { name: "warm", rate: 0.95 } };
const rotate = (arr, k) => (arr.length > 1 ? [...arr.slice(k % arr.length), ...arr.slice(0, k % arr.length)] : arr);

export function buildVoiceScript({ copy = {}, group = "general", lang = "ar", dialect = "gulf", D = 10, seed = 1, style: styleKey = "auto", variant = 0 }) {
  const ar = lang === "ar", dl = ar ? (dialect === "msa" ? "msa" : "gulf") : null, tp = ar ? T.ar : T.en;
  const style = TEXT_STYLES[styleKey] || STYLE[group] || STYLE.general, { windows } = voiceWindows(D);
  const clean = (s) => ((ar && hasLatin(s) && !hasArabic(s)) || (!ar && hasArabic(s) && !hasLatin(s)) ? "" : String(s || "").trim()); // الصوت لا يقرأ غير لغته: اسم عربي صرف داخل إعلان إنجليزي (والعكس) يُحذف من النص المنطوق
  const name = spokenText(clean(copy.title), lang) || tp.fallbackName;
  const feats = (copy.features || []).map((f) => spokenText(clean(f), lang)).filter(Boolean);
  const shop = clean(copy.shopName);
  const price = copy.price ? spokenText(copy.price, lang) : "";
  const disc0 = copy.discount ? discountSpoken(copy.discount, lang, dl) : "", disc = ar ? arGenitiveNum(disc0) : disc0;
  const ctaRaw = clean(copy.cta) || (ar ? tp.ctaDefault[dl] : tp.ctaDefault);
  const ctaText = ar ? ctaRaw.replace("{pr}", arAgreement(name, copy.gender).pr) : ctaRaw;
  const ag = ar ? arAgreement(name, copy.gender) : { pr: "", dem: "" };
  const base = { n: name, s: shop, c: ctaText, p: price, pg: ar ? arGenitiveNum(price) : price, d: disc, pr: ag.pr, dem: ag.dem };
  const wps = WPS[lang] * (1 / style.rate > 1 ? 1 : 1);
  const maxW = (win, slack = 0.45) => Math.max(1, Math.floor((win[1] - win[0] + slack) * WPS[lang] * 1.05)); // slack: renderVoiceover يستعير وقتاً فارغاً قبل/بعد النافذة، والتحقق النهائي بالمدة الفعلية للصوت
  // نسقط أي قالب يحتاج متغيراً فارغاً (مثل اسم المتجر غير المتوفر) بدل أن يبقى فيه "من" معلّقة
  const alts = (list, v) => rotate(list, variant | 0).filter((t) => [...t.matchAll(/\{(\w+)\}/g)].every((m) => v[m[1]])).map((t) => fill(t, v)).filter(Boolean);
  const segs = [];
  const introList = ar ? tp.intro[dl][style.name] : tp.intro[style.name];
  segs.push({ id: "intro", window: windows.intro, alts: alts(introList, base) });
  if (windows.feat && feats.length) {
    const fw = windows.feat, take = D >= 14 && feats.length >= 3 ? 3 : Math.min(feats.length, 2), span = (fw[1] - fw[0]) / (feats.length >= 2 && D >= 10 ? 2 : 1);
    if (feats.length >= 2 && D >= 10) {
      segs.push({ id: "feat", window: [fw[0], fw[0] + span * 1.0], alts: alts(ar ? tp.feat2[dl] : tp.feat2, { ...base, f: feats[0], f2: feats[1] }) });
      if (D >= 14 && feats[2]) segs.push({ id: "feat3", window: [fw[0] + span, fw[1]], alts: alts(ar ? tp.feat3[dl] : tp.feat3, { ...base, f: feats[2] }) });
    } else segs.push({ id: "feat", window: fw, alts: alts(ar ? tp.feat[dl] : tp.feat, { ...base, f: feats[0] }) });
  } else if (D < 9 && feats.length) {
    // فيديو 5 ثوانٍ: مساحة الكلام ضيقة، الميزة تدخل مع التعريف إن وسع الوقت
  }
  if (price) segs.push({ id: "price", window: windows.price, alts: alts(ar ? (disc ? tp.priceDisc[dl] : tp.price[dl]) : (disc ? tp.priceDisc : tp.price), base) });
  else if (disc) segs.push({ id: "price", window: windows.price, alts: [disc] });
  segs.push({ id: "cta", window: windows.cta, alts: alts(ar ? tp.cta[dl] : tp.cta, base) });
  // اختيار أطول صيغة تناسب النافذة؛ إن لم تتسع أي صيغة نُسقط المقطع (لا نضغط الكلام بسرعة غير طبيعية)
  const out = [];
  for (const s of segs) {
    const mw = maxW(s.window, s.id === "price" && disc ? 2.6 : s.id === "cta" || s.id === "price" ? 1.0 : 0.45), fit = s.alts.find((a) => words(a) <= mw);
    if (fit) out.push({ id: s.id, window: s.window, text: fit, alts: s.alts.filter((a) => words(a) <= mw) });
  }
  return { lang, dialect: dl, style: style.name, rate: style.rate, D, segments: out };
}
