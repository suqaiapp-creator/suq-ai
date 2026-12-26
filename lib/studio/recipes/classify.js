/*
 * تصنيف فئة المنتج (محلي، بلا API): يجمع الأدلة من النص كاملاً لا من كلمة منفردة.
 *  - مطابقة كلمة كاملة (مع إزالة بوادئ العربية: ال/بال/لل/و/ب/ل/ك/ف ولواحق قصيرة) بدل البحث داخل الكلمات (toilet≠oil، التقنية≠tv).
 *  - وزن الحقول: نشاط التاجر المختار (×3) > الاسم (×2) > الوصف (×1).
 *  - كلمات «ضعيفة» ملتبسة (كريم/cream/زيت/oil/…) تُحتسب بوزن صغير ويغلبها أي دليل قوي لفئة أخرى (نسكافيه بالكريم = مشروب).
 *  - نشاط التاجر يقيّد الفئات: «مأكولات ومشروبات» لا ينتج «تجميل» ولو ظهرت كلمة كريم.
 */
import { activityOf } from "../../activities.js";

const norm = (s) => String(s || "").toLowerCase().replace(/[\u064B-\u065F\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه");
const PRE = ["وبال", "وال", "بال", "كال", "فال", "لل", "ال", "و", "ب", "ل", "ك", "ف"];
function variants(tok) { const out = new Set([tok]); for (const p of PRE) if (tok.startsWith(p) && tok.length - p.length >= 2) out.add(tok.slice(p.length)); return [...out]; }
export const tokenize = (text) => norm(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

// أنشطة التاجر → الفئات المتوافقة (نشاط غير مذكور = بلا قيد)
const ACT_CATS = {
  fragrance: ["perfume_incense"], food: ["food_restaurant", "beverages", "sweets_dates"], electronics: ["electronics"],
  fashion: ["fashion", "shoes_sport"], jewelry: ["jewelry", "watches"], beauty: ["beauty_care", "perfume_incense"], home: ["furniture_decor"], sports: ["shoes_sport"],
};
// مفردات إضافية (قوية) وضعيفة لكل فئة؛ تُضاف إلى LEX الحالية
const EXTRA = {
  beverages: { strong: "نسكافيه|نسكافي|نيسكافيه|nescafe|nescafé|كابتشينو|cappuccino|لاتيه|latte|اسبريسو|espresso|موكا|mocha|امريكانو|americano|كرك|karak|ماتشا|matcha|كاكاو|cocoa|سموذي|smoothie|ميلك شيك|milkshake|عصائر|مشروبات|بن|قهوه|كوفي|coffee|مياه|ماء|شاي|chai", weak: "حليب|milk|لبن|سكر|sugar|ثلج|ice|مثلج|ايس|iced|لوز|almond" },
  food_restaurant: { strong: "مأكولات|ماكولات|وجبه|وجبات|طعام|اكل|snack|سناك|شيبس|chips|نودلز|noodles|زبده|butter|جبن|cheese|لحم|meat|دجاج|chicken|سمك|fish", weak: "سكر|sugar|حليب|milk|لوز|almond|oil|زيت|fresh" },
  beauty_care: { strong: "", weak: "كريم|cream|زيت|oil" },
  sweets_dates: { strong: "", weak: "سكر|sugar" },
};
const WEAK_W = 0.35;
const FIELD_W = { cat: 3, name: 2, desc: 1 };

let TERMS = null; // {cat:{strong:Set,weak:Set,phrases:[...]}}
function build(LEX) {
  const T = {};
  for (const [k, re] of Object.entries(LEX)) {
    const strong = new Set(), weak = new Set(), phrases = [];
    const add = (src, set) => { for (const raw of String(src || "").split("|")) { const t = norm(raw).trim(); if (!t) continue; if (/\s/.test(t)) phrases.push(t); else set.add(t); } };
    add(re.source, strong); add(EXTRA[k]?.strong, strong); add(EXTRA[k]?.weak, weak);
    for (const w of weak) strong.delete(w); // كلمة ضعيفة تُلغي كونها قوية
    T[k] = { strong, weak, phrases };
  }
  return T;
}
// اللاحقة المسموحة بعد الجذر (جمع/تأنيث/نسبة): حتى 3 أحرف، والمصطلحات القصيرة (<3) تطابق تاماً
function hit(tokVariants, set) {
  for (const v of tokVariants) {
    if (set.has(v)) return true;
    if (v.length >= 4) for (let cut = 1; cut <= 3 && v.length - cut >= 3; cut++) if (set.has(v.slice(0, v.length - cut))) return true;
  }
  return false;
}
function evidence(text, T) {
  const toks = tokenize(text), norms = " " + toks.join(" ") + " ", res = {};
  for (const [k, t] of Object.entries(T)) {
    let s = 0, w = 0, seenS = new Set(), seenW = new Set();
    for (const tok of toks) { const vs = variants(tok); if (!seenS.has(tok) && hit(vs, t.strong)) { seenS.add(tok); s++; } else if (!seenW.has(tok) && hit(vs, t.weak)) { seenW.add(tok); w++; } }
    for (const p of t.phrases) if (norms.includes(" " + p + " ")) s++;
    if (s || w) res[k] = { strong: s, weak: w };
  }
  return res;
}

/** درجات الفئات من الحقول الثلاثة + نشاط التاجر. يرجع [{id,score,strong}] مرتبة تنازلياً */
export function scoreCategories({ name = "", category = "", description = "" }, LEX) {
  TERMS ||= build(LEX);
  const act = category ? activityOf({ category, name: "" }) : "general", allowed = ACT_CATS[act];
  // اسم النشاط نفسه («مأكولات ومشروبات») ليس دليلاً على فئة بعينها؛ يعمل كقيد وتفضيل فقط
  const fields = { cat: allowed ? "" : category, name, desc: description }, total = {};
  for (const [f, text] of Object.entries(fields)) {
    for (const [k, e] of Object.entries(evidence(text, TERMS))) { const o = (total[k] ||= { score: 0, strong: 0 }); o.score += (e.strong + e.weak * WEAK_W) * FIELD_W[f]; o.strong += e.strong; }
  }
  const arr = Object.entries(total).map(([id, o]) => {
    let score = o.score;
    if (allowed && !allowed.includes(id)) score *= 0.25;      // نشاط مختار لا يطابق هذه الفئة
    if (allowed && allowed.includes(id)) score += 1.5;        // وتفضيل فئات النشاط نفسه
    return { id, score, strong: o.strong };
  });
  // الكلمات الضعيفة وحدها لا تكفي إن وُجد دليل قوي في فئة أخرى
  const bestStrong = Math.max(0, ...arr.map((a) => a.strong));
  for (const a of arr) if (a.strong === 0 && bestStrong > 0) a.score *= 0.3;
  const out = arr.filter((a) => a.score > 0).sort((a, b) => b.score - a.score);
  if (allowed && !out.some((o) => allowed.includes(o.id))) return [{ id: allowed[0], score: 1.5, strong: 0 }, ...out]; // لا دليل ضمن نشاط التاجر: نشاطه هو المرجع
  if (!out.length && allowed?.length === 1) return [{ id: allowed[0], score: 1.5, strong: 0 }]; // نشاط يحدد فئة واحدة بلا دليل آخر
  return out;
}
