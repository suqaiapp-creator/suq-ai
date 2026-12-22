/* كتالوج صلاحيات الموظفين (B5.1) — تصميم محلي. الافتراضي ممنوع، وأي مفتاح غير معروف ممنوع.
   لا يُخزَّن شيء في قاعدة البيانات هنا: الحفظ والفرض في الخادم يأتيان في B5.2 بموافقة منفصلة. */
export const ACTIONS = ["view", "create", "edit", "delete", "approve", "execute"];
export const MODES = ["denied", "approval", "direct"];
export const ACTION_LABEL = { view: ["عرض", "View"], create: ["إنشاء", "Create"], edit: ["تعديل", "Edit"], delete: ["حذف", "Delete"], approve: ["اعتماد", "Approve"], execute: ["تنفيذ", "Execute"] };
export const MODE_LABEL = { denied: ["ممنوع", "Denied"], approval: ["بموافقة", "Needs approval"], direct: ["مباشر", "Direct"] };

/* status: active = مربوطة بحاجز خادم فعلي؛ planned = لا تُمنح ولا تُنفَّذ حتى تُرقّى بترحيل مستقل بعد ربط حاجزها (v2 من B5.2).
   resource: actions المدعومة؛ approvalPath: أفعال لها مسار موافقة آمن فعلي؛ saOnly: لا تُفوَّض أبداً؛ status: active | planned (مخطط، غير مفعّل)؛ external: المصدر الحقيقي جدول آخر */
export const CATALOG = [
  { group: ["التجار والمحتوى", "Merchants & content"], items: [
    { key: "merchants", label: ["التجار", "Merchants"], actions: ["view"], status: "planned" },
    { key: "merchants.status", label: ["حالة حساب التاجر", "Merchant account status"], actions: ["edit"], saOnly: true },
    { key: "shops", label: ["المتاجر", "Shops"], actions: ["view"], status: "planned" },
    { key: "products", label: ["المنتجات", "Products"], actions: ["view", "edit"], status: "planned" },
    { key: "moderation", label: ["الإشراف والمخالفات", "Moderation"], actions: ["view", "edit", "approve"], status: "planned" },
    { key: "review", label: ["مراجعة المحتوى", "Content review"], actions: ["view", "approve"], status: "planned" },
  ] },
  { group: ["النقاط والمالية", "Points & finance"], items: [
    { key: "points.balances", label: ["أرصدة التجار وسجلها", "Merchant balances & history"], actions: ["view"], status: "planned" },
    { key: "points.add", label: ["إضافة نقاط (من صلاحيات B4)", "Add points (B4 permissions)"], actions: ["execute"], approvalPath: ["execute"], external: "points" },
    { key: "points.deduct", label: ["خصم نقاط (من صلاحيات B4)", "Deduct points (B4 permissions)"], actions: ["execute"], approvalPath: ["execute"], external: "points" },
    { key: "points.requests", label: ["عرض طلبات تعديل النقاط", "View points adjustment requests"], actions: ["view"], external: "points" },
    { key: "points.decide", label: ["الموافقة على طلبات النقاط (السوبر أدمن فقط حالياً)", "Decide points requests (Super Admin only for now)"], actions: ["approve"], saOnly: true },
    { key: "points.prices", label: ["أسعار الخدمات", "Service prices"], actions: ["view", "edit"], saOnly: true, status: "planned" },
    { key: "costs", label: ["التكاليف والتقارير المالية", "Costs & finance reports"], actions: ["view"], status: "planned" },
  ] },
  { group: ["التقارير والتدقيق", "Reports & audit"], items: [
    { key: "reports", label: ["التقارير", "Reports"], actions: ["view"], status: "planned" },
    { key: "activity", label: ["سجل النشاط", "Activity log"], actions: ["view"], status: "planned" },
  ] },
  { group: ["الموظفون والنظام", "Staff & system"], items: [
    { key: "staff", label: ["إدارة الموظفين", "Staff management"], actions: ["view", "create", "edit", "delete"], saOnly: true },
    { key: "roles", label: ["الأدوار والأقسام", "Roles & departments"], actions: ["view", "create", "edit", "delete"], saOnly: true },
    { key: "permissions", label: ["تعديل الصلاحيات", "Edit permissions"], actions: ["edit"], saOnly: true },
    { key: "policies", label: ["السياسات", "Policies"], actions: ["view", "edit"], status: "planned" },
    { key: "templates", label: ["القوالب والأصوات", "Templates & voices"], actions: ["view", "edit"], status: "planned" },
  ] },
  { group: ["المساعد الذكي", "AI assistant"], items: [
    { key: "ai.assistant", label: ["استخدام مساعد الموظف", "Use own assistant"], actions: ["view", "execute"], status: "planned" },
    { key: "ai.commands", label: ["اعتماد أوامر المساعد", "Approve assistant commands"], actions: ["approve"], saOnly: true },
  ] },
  { group: ["الرسائل والعروض (مستقبلاً — الإرسال معطّل)", "Messages & offers (future — sending disabled)"], items: [
    { key: "messages.drafts", label: ["مسودات الرسائل والعروض", "Message & offer drafts"], actions: ["view", "create", "edit"], status: "planned" },
    { key: "messages.approve", label: ["اعتماد الرسائل والعروض", "Approve messages & offers"], actions: ["approve"], status: "planned" },
    { key: "messages.send", label: ["إرسال الرسائل والعروض", "Send messages & offers"], actions: ["execute"], approvalPath: ["execute"], status: "planned" },
    { key: "messages.audiences", label: ["الشرائح المستهدفة", "Audiences"], actions: ["view", "create", "edit"], status: "planned" },
  ] },
];
export const ITEMS = CATALOG.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group })));
const BY_KEY = Object.fromEntries(ITEMS.map((i) => [i.key, i]));
export const itemOf = (k) => BY_KEY[k] || null;

/* الحالة الفعلية لصلاحية واحدة. القيمة تُقرأ: تخصيص فردي (إن وُجد) ← الدور ← ممنوع.
   ctx = { staffStatus, accountStatus, role: {perms}|null, override: {perms}|null } */
export function resolve(ctx, key, action) {
  const it = BY_KEY[key];
  if (!it || !ACTIONS.includes(action) || !it.actions.includes(action)) return { mode: "denied", reason: "unknown", source: "default" };
  if (ctx.staffStatus !== "active" || ctx.accountStatus !== "active") return { mode: "denied", reason: "inactive", source: "status" };
  if (it.saOnly) return { mode: "denied", reason: "sa_only", source: "system" };
  if (it.status === "planned") return { mode: "denied", reason: "not_active", source: "system" };
  if (it.external === "points") { // المصدر الحقيقي admin_points_permissions (B4) — لا نظام موازٍ
    const pp = ctx.points; const m = key === "points.add" ? pp?.add_mode : key === "points.deduct" ? pp?.deduct_mode : (pp && (pp.add_mode !== "denied" || pp.deduct_mode !== "denied") ? "direct" : "denied");
    const mode = MODES.includes(m) ? m : "denied";
    return { mode, reason: mode === "denied" ? "default_deny" : "granted", source: "points" };
  }
  const ov = ctx.override?.perms?.[key]?.[action];
  const rv = ctx.role?.perms?.[key]?.[action];
  const source = MODES.includes(ov) ? "override" : MODES.includes(rv) ? "role" : "default";
  let mode = source === "override" ? ov : source === "role" ? rv : "denied";
  if (action !== "view" && mode !== "denied" && it.actions.includes("view") && resolve(ctx, key, "view").mode === "denied") return { mode: "denied", reason: "needs_view", source };
  if (mode === "approval" && !(it.approvalPath || []).includes(action)) return { mode: "denied", reason: "no_approval_path", source };
  if (mode === "approval" && action === "approve") return { mode: "denied", reason: "approve_is_direct_only", source };
  return { mode, reason: mode === "denied" && source === "default" ? "default_deny" : mode === "denied" ? "explicit_deny" : "granted", source };
}
export const REASON_LABEL = {
  unknown: ["غير معروفة: ممنوعة", "Unknown: denied"], inactive: ["الموظف أو حسابه غير نشط", "Staff or account not active"], sa_only: ["للسوبر أدمن فقط، لا تُفوَّض", "Super Admin only, never delegated"],
  not_active: ["غير مفعّلة: لم تُربط بحاجز الخادم بعد", "Not active: server guard not linked yet"], needs_view: ["تتطلب صلاحية العرض أولاً", "Requires View first"],
  no_approval_path: ["لا يوجد مسار موافقة آمن لهذه العملية", "No safe approval path for this operation"], approve_is_direct_only: ["الاعتماد مباشر أو ممنوع فقط", "Approve is direct or denied only"],
  default_deny: ["لم تُمنح (الافتراضي ممنوع)", "Not granted (default deny)"], explicit_deny: ["ممنوعة صراحةً", "Explicitly denied"], granted: ["ممنوحة", "Granted"],
};
export const SOURCE_LABEL = { override: ["تخصيص فردي", "Individual override"], role: ["الدور", "Role"], default: ["الافتراضي", "Default"], status: ["حالة الحساب", "Account status"], system: ["النظام", "System"], points: ["صلاحيات النقاط (B4)", "Points permissions (B4)"] };

/* قوالب أدوار مقترحة (غير محفوظة) */
const g = (o) => o;
export const ROLE_TEMPLATES = [
  { id: "tpl-content", name: ["مشرف محتوى", "Content moderator"], perms: g({ merchants: { view: "direct" }, shops: { view: "direct" }, products: { view: "direct", edit: "direct" }, moderation: { view: "direct", edit: "direct", approve: "direct" }, review: { view: "direct", approve: "direct" } }) },
  { id: "tpl-points", name: ["محاسب نقاط", "Points accountant"], perms: g({ merchants: { view: "direct" }, "points.balances": { view: "direct" }, "points.requests": { view: "direct" }, costs: { view: "direct" }, reports: { view: "direct" } }) },
  { id: "tpl-support", name: ["دعم التجار", "Merchant support"], perms: g({ merchants: { view: "direct" }, shops: { view: "direct" }, products: { view: "direct" }, activity: { view: "direct" }, "ai.assistant": { view: "direct", execute: "direct" } }) },
];
