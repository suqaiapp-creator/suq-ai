/*
 * ZAHLA Copy Engine (محلي، بلا API، بلا اختراع).
 * مدخلات "brief": اسم المنتج، الفئة (kind)، وصف التاجر (للاقتراح فقط)، المميزات المؤكدة claims، الهدف goal،
 * الجمهور audience، المدة total، اللغة/اللهجة lang، الأسلوب style، عرض offer (نص التاجر حرفياً)، اسم المتجر store.
 *
 * القواعد الصارمة:
 *  - لا تُنطق ميزة إلا إذا كتبها/أكدها التاجر في claims بنفس لغة التعليق (لا ترجمة تلقائية).
 *  - الوصف الحر description لا يُنطق أبداً؛ يُستخرج منه مرشحات candidateClaims ليؤكدها التاجر.
 *  - الأرقام/الأسعار/الخصومات/المقارنات/التفضيل/الضمان/الادعاءات الصحية: تُرفض من claims (تُقبل الأرقام فقط داخل offer المكتوب من التاجر).
 *  - الجمل العامة = دعوات فعل (شوف/اطلب/جرّب) لا صفات للمنتج.
 *  - الجمهور يؤثر على صيغة المخاطبة في العربية (مذكر/مؤنث) فقط، لا على الحقائق.
 *  - اللهجات قوالب أولية تحتاج مراجعة متحدث أصلي قبل الاعتماد.
 */
export const WPS = { en: 2.4, "ar-ae": 2.1, "ar-gulf": 2.1 };
export const STYLES = ["luxury", "energetic", "calm", "natural"];
export const GOALS = ["sale", "launch", "offer", "visit", "awareness"];
export const AUDIENCES = ["general", "men", "women", "youth", "families", "business"];

const isAr = (l) => l.startsWith("ar");
const wc = (s) => s.trim().split(/\s+/).filter(Boolean).length;
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");
const hash = (s) => { let h = 2166136261; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

/* ---------- حواجز الادعاءات ---------- */
const BLOCK = [
  /[0-9٠-٩]/, /%|٪/, /\b(aed|usd|dhs?|dirhams?|price|cheap(est)?|free|discount|sale|off)\b/i, /(درهم|سعر|مجان|خصم|تخفيض|أرخص|ارخص|رخيص)/,
  /\b(best|#?1|number one|top|leading|finest|greatest|better than|cheaper|fastest|only|guarantee[ds]?|certified|clinically|cure[sd]?|heals?|treats?|100)\b/i,
  /(الأفضل|الافضل|الأول|الاول|الأقوى|الاقوى|أفضل|افضل|الوحيد|ضمان|مضمون|معتمد|يعالج|يشفي|علاج|أسرع|اسرع|أقوى|اقوى)/,
  /\b(organic|halal|vegan|natural|original|authentic|genuine|handmade|imported|in stock|available|delivery|shipping)\b/i,
  /(عضوي|حلال|نباتي|طبيعي|أصلي|اصلي|يدوي|مستورد|متوفر|توصيل|شحن)/,
];
/** يُرجع سبب الرفض أو null. الكلمات الحساسة (طبيعي/أصلي/توفر/توصيل…) تحتاج إثباتاً من التاجر، لذلك تُرفض هنا ويمكن قبولها عبر verified:true. */
export function claimProblem(c, { verified = false } = {}) {
  const t = String(c || "").trim();
  if (!t) return "فارغ";
  if (wc(t) > 8) return "طويل (أكثر من 8 كلمات)";
  for (const r of BLOCK) if (r.test(t)) {
    const hard = BLOCK.indexOf(r) <= 5; // الأرقام/الأسعار/التفضيل/الضمان/الصحة: لا تُقبل أبداً
    if (hard || !verified) return /[0-9٠-٩%٪]/.test(t) && hard ? "أرقام/أسعار/نسب تُقبل فقط في نص العرض" : `ادعاء يحتاج إثباتاً من التاجر: "${(t.match(r) || [""])[0]}"`;
  }
  return null;
}
/** مرشحات من وصف التاجر: جمل/عبارات قصيرة تُعرض للتاجر ليؤكدها. لا تُنطق قبل التأكيد. */
export function candidateClaims(description = "", max = 6) {
  const parts = String(description).split(/[.\n،,;؛!؟?]+|\s[-–—]\s| و(?=\S{3,}\s)/).map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (const p of parts) { if (wc(p) < 2 || wc(p) > 8) continue; out.push({ text: p, problem: claimProblem(p) }); if (out.length >= max) break; }
  return out;
}

/* ---------- القوالب ---------- */
const FEM = [[/اطلبه/g, "اطلبيه"], [/اطلب(?=\s|$|[.!])/g, "اطلبي"], [/اكتشفه/g, "اكتشفيه"], [/شوفه/g, "شوفيه"], [/شوف(?=\s|$|[.!])/g, "شوفي"], [/خذ(?=\s)/g, "خذي"], [/وطالع/g, "وطالعي"], [/طالع(?=\s|$|[.!])/g, "طالعي"], [/تعرّف/g, "تعرّفي"], [/تأمل/g, "تأملي"], [/زرنا/g, "زورينا"], [/جرّبه/g, "جرّبيه"]];
const gender = (s, aud) => (aud === "women" ? FEM.reduce((x, [a, b]) => x.replace(a, b), s) : s);

const T = {
  en: {
    open: { sale: { luxury: ["Introducing {name}.", "{name}."], energetic: ["Meet {name}!", "{name}!"], calm: ["{name}."], natural: ["This is {name}.", "{name}."] },
      launch: { luxury: ["Now introducing {name}."], energetic: ["Say hello to {name}!"], calm: ["Introducing {name}."], natural: ["Say hello to {name}."] },
      offer: { luxury: ["{name}."], energetic: ["{name}!"], calm: ["{name}."], natural: ["{name}."] },
      visit: { luxury: ["{name}."], energetic: ["{name}!"], calm: ["{name}."], natural: ["{name}."] },
      awareness: { luxury: ["{name}."], energetic: ["Meet {name}!"], calm: ["{name}."], natural: ["Meet {name}."] } },
    // دعوات حسب الفئة: أفعال تجربة فقط، لا صفات
    invite: { default: ["Take a closer look.", "Look a little closer.", "See it up close."], perfume: ["Take it in.", "Find out for yourself."], food: ["Take a look.", "See it up close."], fashion: ["See it up close.", "Take a closer look."], shoes: ["See it up close.", "Take a closer look."], home: ["Take a closer look.", "See it for yourself."] },
    cta: { sale: { default: { luxury: "Make it yours.", energetic: "Shop now!", calm: "Discover it today.", natural: "Shop now." }, food: { luxury: "Order yours.", energetic: "Order now!", calm: "Order today.", natural: "Order now." }, home: { luxury: "Discover it today.", energetic: "Discover it now!", calm: "Discover it today.", natural: "Discover it now." } },
      launch: { default: { luxury: "Discover it today.", energetic: "Discover it now!", calm: "Discover it today.", natural: "Check it out." } },
      offer: { default: { luxury: "Order yours today.", energetic: "Order now!", calm: "Order today.", natural: "Order now." } },
      visit: { default: { luxury: "Visit us today.", energetic: "Come visit us!", calm: "Visit us today.", natural: "Come visit us." } },
      awareness: { default: { luxury: "Discover more.", energetic: "Discover more!", calm: "Discover more.", natural: "Find out more." } } },
    visitStore: "Visit {store}.", offerLine: "{offer}.", closeName: "{name}. {cta}",
  },
  "ar-ae": {
    open: { sale: { luxury: ["{name}."], energetic: ["{name}!"], calm: ["{name}."], natural: ["تعرّف على {name}.", "{name}."] },
      launch: { luxury: ["جديدنا، {name}."], energetic: ["جديدنا، {name}!"], calm: ["جديدنا، {name}."], natural: ["جديدنا، {name}."] },
      offer: { luxury: ["{name}."], energetic: ["{name}!"], calm: ["{name}."], natural: ["{name}."] },
      visit: { luxury: ["{name}."], energetic: ["{name}!"], calm: ["{name}."], natural: ["{name}."] },
      awareness: { luxury: ["{name}."], energetic: ["تعرّف على {name}!"], calm: ["{name}."], natural: ["تعرّف على {name}."] } },
    invite: { default: ["طالع التفاصيل.", "شوف بنفسك.", "قرّب وطالع."], perfume: ["جرّبه بنفسك.", "شوف بنفسك."], food: ["شوف بنفسك.", "طالع التفاصيل."], fashion: ["طالع التفاصيل.", "قرّب وطالع."], shoes: ["قرّب وطالع.", "شوف بنفسك."], home: ["طالع التفاصيل.", "شوف بنفسك."] },
    cta: { sale: { default: { luxury: "اطلبه الحين.", energetic: "يالله، اطلبه الحين!", calm: "اطلبه الحين.", natural: "اطلبه الحين." }, food: { luxury: "اطلب الحين.", energetic: "يالله، اطلب الحين!", calm: "اطلب الحين.", natural: "اطلب الحين." }, home: { luxury: "اكتشفه الحين.", energetic: "يالله، اكتشفه الحين!", calm: "اكتشفه الحين.", natural: "اكتشفه الحين." } },
      launch: { default: { luxury: "اكتشفه الحين.", energetic: "يالله، اكتشفه الحين!", calm: "اكتشفه الحين.", natural: "شوفه الحين." } },
      offer: { default: { luxury: "اطلبه الحين.", energetic: "يالله، اطلبه الحين!", calm: "اطلبه الحين.", natural: "اطلبه الحين." } },
      visit: { default: { luxury: "زرنا اليوم.", energetic: "يالله، زرنا!", calm: "زرنا اليوم.", natural: "زرنا اليوم." } },
      awareness: { default: { luxury: "اكتشف أكثر.", energetic: "اكتشف أكثر!", calm: "اكتشف أكثر.", natural: "اعرف أكثر." } } },
    visitStore: "زرنا في {store}.", offerLine: "{offer}.", closeName: "{name}. {cta}",
  },
};
T["ar-gulf"] = {
  ...T["ar-ae"],
  open: { ...T["ar-ae"].open, launch: { luxury: ["جديدنا، {name}."], energetic: ["جديدنا، {name}!"], calm: ["جديدنا، {name}."], natural: ["جديدنا، {name}."] } },
  invite: { default: ["شوف التفاصيل عن قرب.", "شوفه بنفسك.", "تأمل التفاصيل."], perfume: ["جرّبه بنفسك.", "شوفه بنفسك."], food: ["شوفه بنفسك.", "شوف التفاصيل."], fashion: ["شوف التفاصيل عن قرب.", "تأمل التفاصيل."], shoes: ["شوف التفاصيل عن قرب.", "شوفه بنفسك."], home: ["شوف التفاصيل.", "شوفه بنفسك."] },
  cta: { ...T["ar-ae"].cta, sale: { default: { luxury: "اطلبه الحين.", energetic: "اطلبه الحين!", calm: "اطلبه الحين.", natural: "اطلبه الحين." }, food: { luxury: "اطلب الحين.", energetic: "اطلب الحين!", calm: "اطلب الحين.", natural: "اطلب الحين." }, home: { luxury: "اكتشفه الحين.", energetic: "اكتشفه الحين!", calm: "اكتشفه الحين.", natural: "اكتشفه الحين." } } },
};

/**
 * @param brief {name, sub?, description?, claims?: string[] | {en:[],ar:[]}, goal?, audience?, offer?, store?, kind?, category?, lang, style, total, slots, variant?}
 * @returns {lines:[{shot,start,maxDur,text,source}], report:{usedClaims,rejectedClaims,candidates,warnings,goal}}
 */
export function writeScriptV2(brief) {
  const { name, sub = "", description = "", lang = "en", style = "natural", kind = "default", slots, total = 15, store = "", offer = "" } = brief;
  const goalIn = GOALS.includes(brief.goal) ? brief.goal : "sale", audience = AUDIENCES.includes(brief.audience) ? brief.audience : "general";
  const L = T[lang] || T.en, wps = WPS[lang] || 2.1, st = STYLES.includes(style) ? style : "natural", warnings = [];
  let goal = goalIn;
  if (goal === "offer" && !String(offer).trim()) { warnings.push("الهدف 'عرض' بدون نص عرض من التاجر: رُجع إلى 'بيع'."); goal = "sale"; }
  if (goal === "visit" && !String(store).trim()) warnings.push("هدف زيارة بدون اسم متجر: دعوة عامة للزيارة.");
  const pool = Array.isArray(brief.claims) ? brief.claims : brief.claims?.[isAr(lang) ? "ar" : "en"] || [];
  const usedClaims = [], rejectedClaims = [];
  for (const c of pool) { const item = typeof c === "string" ? { text: c, verified: false } : c, why = claimProblem(item.text, { verified: !!item.verified }); (why ? rejectedClaims.push({ text: item.text, why }) : usedClaims.push(item.text.trim())); }
  if (brief.claims && !Array.isArray(brief.claims) && !pool.length) warnings.push("لا مميزات مؤكدة بهذه اللغة: لا ترجمة تلقائية.");
  const candidates = candidateClaims(description);
  const seed = hash(`${name}|${usedClaims.join("|")}|${goal}|${style}|${brief.variant || 0}`);
  const pick = (arr, k = 0) => arr[(seed + k) % arr.length];
  const budget = (s) => Math.max(0, Math.floor((s.dur - 0.4) * wps));
  const v = { name, sub, store, offer: String(offer).trim() };
  const ctaSet = (L.cta[goal] || L.cta.sale), ctaRaw = (ctaSet[kind] || ctaSet.default)[st];
  const inviteList = L.invite[kind] || L.invite.default;
  const roleOf = (shot) => (shot.startsWith("open") ? "open" : shot.startsWith("close") ? "close" : shot.startsWith("hero") ? "hero" : "mid");
  const maxMid = total <= 10 ? 1 : total <= 15 ? 2 : 4;
  const queue = [...(goal === "offer" ? [{ t: String(offer).trim().replace(/[.!؟?]+$/, ""), src: "offer" }] : []), ...(sub ? [{ t: sub.replace(/[.!؟?]+$/, ""), src: "merchant_sub" }] : []), ...usedClaims.map((t) => ({ t, src: "claim" }))];
  const lines = []; let midI = 0, invI = 0; const seen = new Set();
  const push = (s, text, source) => lines.push({ shot: s.shot, start: +(s.start + 0.25).toFixed(2), maxDur: +(s.dur - 0.4).toFixed(2), text: gender(text, audience), source });
  for (const s of slots) {
    const role = roleOf(s.shot), b = budget(s);
    if (role === "open") {
      const opts = (L.open[goal] || L.open.sale)[st].map((t) => fill(t, v)).filter((t) => wc(t) <= Math.max(b, 2));
      push(s, opts.length ? pick(opts) : fill("{name}.", v), "name");
    } else if (role === "close") {
      const ctaLine = goal === "visit" && store ? `${fill(L.visitStore, v)}` : ctaRaw;
      const full = fill(L.closeName, { name, cta: ctaLine });
      push(s, wc(full) <= b ? full : wc(ctaLine) <= Math.max(b, 3) ? ctaLine : ctaRaw, "cta");
    } else if (midI < maxMid || (role === "hero" && queue.length)) {
      // أولوية: ميزة/سطر التاجر المؤكد، ثم دعوة عامة بحسب الفئة
      let placed = false;
      while (queue.length) { const q = queue[0]; const t = q.t + "."; if (wc(t) <= b || (q.src === "offer" && role !== "open" && wc(t) <= Math.floor((s.dur - 0.2) * wps))) { queue.shift(); push(s, t, q.src); placed = true; midI++; break; } else if (wc(t) > 8) queue.shift(); else break; }
      if (!placed && midI < maxMid) { const t = inviteList[(seed + invI) % inviteList.length]; invI++; if (wc(t) <= b && !seen.has(t)) { seen.add(t); push(s, t, "invite"); midI++; } }
    }
  }
  if (queue.length) warnings.push(`${queue.length} ميزة مؤكدة لم تتسع في ${total}ث (ضيق وقت اللقطات).`);
  return { lines, report: { goal, audience, usedClaims, rejectedClaims, candidates, warnings } };
}

/** توافق مع الاستدعاءات القديمة: يرجع lines فقط */
export function writeScript(args) { return writeScriptV2(args).lines; }
