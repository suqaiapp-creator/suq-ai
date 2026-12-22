/* مساعدات واجهة الموظفين: ترجمة الحالات (لا تُترجم أسماء الأشخاص أو الأقسام) + الحرف الرمزي */
const ST = { active: ["نشط", "Active"], inactive: ["غير نشط", "Inactive"], suspended: ["موقوف", "Suspended"], archived: ["مؤرشف", "Archived"], invited: ["مدعو", "Invited"], pending: ["معلّق", "Pending"], draft: ["مسودة", "Draft"], expired: ["منتهٍ", "Expired"], cancelled: ["ملغى", "Cancelled"] };
export const stLabel = (s, lang) => (ST[s] ? ST[s][lang === "en" ? 1 : 0] : s || "—");
export const stTone = (s) => (s === "active" ? "active" : s === "archived" || s === "draft" || s === "inactive" ? "info" : s === "invited" || s === "pending" ? "pending" : "blocked");
export const initials = (n) => { const w = String(n || "").trim().split(/\s+/).filter(Boolean); return ((w[0] || "?")[0] + (w.length > 1 ? w[w.length - 1][0] : "")).toUpperCase(); };
