/*
 * مكتبة الخلفيات الفوتوغرافية للقالب «cafe/photo». كل خلفية = سطح CC0 ممسوح حقيقي (نسيج Color map) ضمن مشهد بعمق ميدان وإضاءة نافذة
 * (tools/cafe-plates/gen.py). التراخيص والمصدر: public/templates/cafe/library/LICENSES.md — الاستخدام التجاري مشروط بتأكيد المصدر الأصلي.
 * لا توجد هنا صور مقاهٍ كاملة: خلفية البوكيه والرفوف مولّدة بالكود، لا صورة فوتوغرافية لمقهى حقيقي.
 */
export const BACKGROUNDS = [
  { id: "walnut", ar: "خشب جوز", en: "Walnut wood", url: "/templates/cafe/library/walnut.jpg", texture: "Wood060", license: "CC0 1.0", mood: "warm" },
  { id: "walnut-grain", ar: "خشب جوز (طولي)", en: "Walnut (long grain)", url: "/templates/cafe/library/walnut-grain.jpg", texture: "Wood060", license: "CC0 1.0", mood: "warm" },
  { id: "pine", ar: "خشب صنوبر فاتح", en: "Light pine", url: "/templates/cafe/library/pine.jpg", texture: "Planks009", license: "CC0 1.0", mood: "bright" },
  { id: "travertine", ar: "رخام ترافرتين", en: "Travertine", url: "/templates/cafe/library/travertine.jpg", texture: "Marble026", license: "CC0 1.0", mood: "bright" },
  { id: "concrete", ar: "خرسانة", en: "Concrete", url: "/templates/cafe/library/concrete.jpg", texture: "Concrete002", license: "CC0 1.0", mood: "cool" },
];
export const DESIGNS = [
  { id: "cafe", ar: "مشهد فوتوغرافي", en: "Photo scene", steamDefault: true },
];
export const FORMAT_LIST = [
  { id: "1:1", ar: "مربع 1:1", en: "Square 1:1", wh: [1080, 1080] },
  { id: "4:5", ar: "بوست 4:5", en: "Post 4:5", wh: [1080, 1350] },
  { id: "9:16", ar: "ستوري 9:16", en: "Story 9:16", wh: [1080, 1920] },
  { id: "16:9", ar: "عريض 16:9", en: "Wide 16:9", wh: [1920, 1080] },
];
/* فئات المنتج التي يناسبها البخار (مشروبات/مأكولات ساخنة) — غيرها بلا بخار */
export const steamFor = (group) => ["food", "drink", "beverage", "bakery"].includes(String(group || "").toLowerCase());
