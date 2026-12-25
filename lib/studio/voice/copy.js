/*
 * كاتب التعليق: نص قصير يناسب المنتج والمدة واللهجة والأسلوب. المصدر الوحيد للمعلومات = اسم المنتج والسطر الذي أدخله التاجر.
 * لا ميزات ولا فوائد ولا أسعار ولا توفّر ولا مقارنات مخترعة: الجمل العامة دعوات للنظر/الطلب فقط.
 * اللهجات (ar-ae إماراتي، ar-gulf خليجي) قوالب أولية تحتاج مراجعة متحدث أصلي قبل الاعتماد.
 */
export const WPS = { en: 2.4, "ar-ae": 2.1, "ar-gulf": 2.1 }; // كلمات/ثانية لإيقاع إعلاني مريح
export const STYLES = ["luxury", "energetic", "calm", "natural"];
const T = {
  en: {
    name: { luxury: ["Introducing {name}.", "{name}."], energetic: ["Meet {name}!", "{name}!"], calm: ["{name}."], natural: ["This is {name}.", "{name}."] },
    sub: { all: ["{sub}."] },
    mid: { luxury: ["Look a little closer.", "Every angle, in view."], energetic: ["Check it out!", "Take a closer look!"], calm: ["Take a moment.", "Look closer."], natural: ["Have a closer look.", "Here, take a look."] },
    cta: { default: { luxury: ["Make it yours."], energetic: ["Shop now!"], calm: ["Discover it today."], natural: ["Shop now."] }, food: { luxury: ["Order yours."], energetic: ["Order now!"], calm: ["Order today."], natural: ["Order now."] }, home: { luxury: ["Discover it today."], energetic: ["Discover it now!"], calm: ["Discover it today."], natural: ["Discover it now."] } },
    closeName: ["{name}. {cta}"],
  },
  "ar-ae": {
    name: { luxury: ["{name}."], energetic: ["{name}!"], calm: ["{name}."], natural: ["تعرّف على {name}.", "{name}."] },
    sub: { all: ["{sub}."] },
    mid: { luxury: ["طالع التفاصيل."], energetic: ["شوف بنفسك!"], calm: ["خذ لك لحظة، وطالع."], natural: ["شوف التفاصيل."] },
    cta: { default: { luxury: ["اطلبه الحين."], energetic: ["يالله، اطلبه الحين!"], calm: ["اطلبه الحين."], natural: ["اطلبه الحين."] }, food: { luxury: ["اطلب الحين."], energetic: ["يالله، اطلب الحين!"], calm: ["اطلب الحين."], natural: ["اطلب الحين."] }, home: { luxury: ["اكتشفه الحين."], energetic: ["يالله، اكتشفه الحين!"], calm: ["اكتشفه الحين."], natural: ["اكتشفه الحين."] } },
    closeName: ["{name}. {cta}"],
  },
  "ar-gulf": {
    name: { luxury: ["{name}."], energetic: ["{name}!"], calm: ["{name}."], natural: ["تعرّف على {name}.", "{name}."] },
    sub: { all: ["{sub}."] },
    mid: { luxury: ["شوف التفاصيل عن قرب."], energetic: ["شوفه بنفسك!"], calm: ["تأمل التفاصيل."], natural: ["شوف التفاصيل."] },
    cta: { default: { luxury: ["اطلبه الحين."], energetic: ["اطلبه الحين!"], calm: ["اطلبه الحين."], natural: ["اطلبه الحين."] }, food: { luxury: ["اطلب الحين."], energetic: ["اطلب الحين!"], calm: ["اطلب الحين."], natural: ["اطلب الحين."] }, home: { luxury: ["اكتشفه الحين."], energetic: ["اكتشفه الحين!"], calm: ["اكتشفه الحين."], natural: ["اكتشفه الحين."] } },
    closeName: ["{name}. {cta}"],
  },
};
const wc = (s) => s.trim().split(/\s+/).filter(Boolean).length;
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");
const pick = (arr, i = 0) => arr[i % arr.length];
/**
 * slots: [{shot,start,dur}] من ad.voiceSlots. يُرجع lines:[{shot,start,maxDur,text}] تكفي كل لقطة صوتية.
 * قاعدة التوقيت: تأخير بداية 0.25ث، ونهاية قبل نهاية اللقطة بـ0.15ث، وعدد الكلمات ≤ (المدة المتاحة × WPS).
 */
export function writeScript({ name, sub = "", lang = "en", style = "natural", kind = "default", slots, variant = 0, total = 15 }) {
  const L = T[lang] || T.en, wps = WPS[lang] || 2.1, st = STYLES.includes(style) ? style : "natural", lines = [];
  const v = { name, sub }, budget = (s) => Math.max(0, Math.floor((s.dur - 0.4) * wps));
  const seen = new Set(); const roleOf = (shot) => (shot.startsWith("open") ? "open" : shot.startsWith("close") ? "close" : shot.startsWith("hero") ? "hero" : "mid");
  const ctaTxt = pick((L.cta[kind] || L.cta.default)[st], variant);
  let usedSub = false, midI = 0; const maxMid = total <= 10 ? 1 : total <= 15 ? 2 : 4;
  for (const s of slots) {
    const role = roleOf(s.shot), b = budget(s); let text = "";
    if (role === "open") text = pick(L.name[st].filter((t) => wc(fill(t, v)) <= Math.max(b, 2)), variant) || fill(L.name[st][L.name[st].length - 1], v);
    else if (role === "hero" && sub && !usedSub) { text = fill(L.sub.all[0], v); usedSub = true; if (wc(text) > b) text = ""; }
    else if (role === "close") { const full = fill(L.closeName[0], { name, cta: ctaTxt }); text = wc(full) <= b ? full : ctaTxt; }
    else if (role === "mid" || role === "hero") { const m = L.mid[st], t = fill(pick(m, midI), v); if (midI < maxMid && b >= wc(t) && !seen.has(t)) { text = t; midI++; seen.add(t); } }
    text = fill(text, v); if (!text || wc(text) > Math.max(b, 3)) { if (role !== "open" && role !== "close") continue; if (wc(text) > Math.max(b, 3)) text = role === "close" ? ctaTxt : fill("{name}.", v); }
    lines.push({ shot: s.shot, start: +(s.start + 0.25).toFixed(2), maxDur: +(s.dur - 0.4).toFixed(2), text });
  }
  return lines;
}
