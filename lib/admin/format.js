/* مساعدات عرض مشتركة (تواريخ/أرقام/حالات) */
export const loc = (lang) => (lang === "en" ? "en-US" : "ar-AE");
export function fmtDate(v, lang, withTime = true) {
  if (!v) return null;
  const d = new Date(v); if (!Number.isFinite(d.getTime())) return null;
  return d.toLocaleString(loc(lang), withTime ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" });
}
export const fmtNum = (n, lang) => (n == null || Number.isNaN(Number(n)) ? "—" : Number(n).toLocaleString(loc(lang)));
export function statusTone(s) {
  if (["active", "completed", "clear", "approved", "ready", "published"].includes(s)) return "ok";
  if (["processing", "pending", "review", "suspended"].includes(s)) return "warn";
  if (["failed", "blocked", "locked", "violation", "rejected"].includes(s)) return "bad";
  return "info";
}
/* ينظّف نص البحث قبل وضعه في فلتر PostgREST (يمنع الفواصل والأقواس والرموز الخاصة) */
export const safeSearch = (q) => String(q || "").replace(/[,()%*\\"'`:;]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
export const isUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ""));
/* تكلفة معروفة فقط (نفس منطق صفحة الاستخدام): غير المعروف لا يُعدّ صفراً */
export function knownCost(row) {
  const raw = row.estimated_cost;
  if (raw == null || raw === "" || typeof raw === "boolean") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || row.metadata?.cost_status === "unknown") return null;
  if (n === 0 && !["estimated", "actual", "verified"].includes(row.metadata?.cost_status)) return null;
  return n;
}
