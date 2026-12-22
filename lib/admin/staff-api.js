/* B5.3 مرحلة 1: طبقة نداء موحّدة لدوال الموظفين (staff_*). لا تُستدعى من الواجهة بعد (الكتابة تُربط في المرحلة 3 بموافقة).
   - كل نداء يعيد {ok, data, error:{message,code,retry}} ولا يرمي استثناءً.
   - أخطاء التزامن (40001/40P01) تُعاد مرة واحدة تلقائياً ثم تُعرض كـ«أعد المحاولة».
   - لا مفاتيح خدمة هنا: النداءات بجلسة المتصفح وتتحقق منها الدوال نفسها (zahla_require_sa). */
const RETRY = new Set(["40001", "40P01"]);
async function call(supabase, fn, args, tries = 2) {
  for (let i = 0; i < tries; i++) {
    const r = await supabase.rpc(fn, args);
    if (!r.error) return { ok: true, data: r.data, error: null };
    if (RETRY.has(r.error.code) && i < tries - 1) continue;
    return { ok: false, data: null, error: { message: r.error.message, code: r.error.code || null, retry: RETRY.has(r.error.code) } };
  }
}
const need = (reason) => (typeof reason === "string" && reason.trim().length >= 5 ? null : { ok: false, data: null, error: { message: "السبب مطلوب", code: "reason", retry: false } });
const w = (fn, build) => (supabase, ...a) => { const { args, reason } = build(...a); return need(reason) || call(supabase, fn, args); };

export const staffApi = {
  setStatus: w("staff_set_status", (adminId, status, reason) => ({ args: { p_admin_id: adminId, p_status: status, p_reason: reason }, reason })),
  activate: w("staff_activate", (adminId, reason) => ({ args: { p_admin_id: adminId, p_reason: reason }, reason })),
  updateProfile: w("staff_update_profile", (adminId, deptId, name, title, reason) => ({ args: { p_admin_id: adminId, p_department_id: deptId, p_full_name: name, p_title: title, p_reason: reason }, reason })),
  assignRole: w("staff_assign_role", (adminId, roleId, reason) => ({ args: { p_admin_id: adminId, p_role_id: roleId, p_reason: reason }, reason })),
  setOverride: w("staff_set_override", (adminId, key, action, mode, reason) => ({ args: { p_admin_id: adminId, p_key: key, p_action: action, p_mode: mode, p_reason: reason }, reason })),
  upsertRole: w("staff_upsert_role", (roleId, name, desc, reason) => ({ args: { p_role_id: roleId, p_name: name, p_description: desc, p_reason: reason }, reason })),
  setRoleStatus: w("staff_set_role_status", (roleId, status, reason) => ({ args: { p_role_id: roleId, p_status: status, p_reason: reason }, reason })),
  setRolePermission: w("staff_set_role_permission", (roleId, key, action, mode, reason) => ({ args: { p_role_id: roleId, p_key: key, p_action: action, p_mode: mode, p_reason: reason }, reason })),
  upsertDepartment: w("staff_upsert_department", (deptId, name, desc, reason) => ({ args: { p_dept_id: deptId, p_name: name, p_description: desc, p_reason: reason }, reason })),
  setDepartmentStatus: w("staff_set_department_status", (deptId, status, reason) => ({ args: { p_dept_id: deptId, p_status: status, p_reason: reason }, reason })),
  linkAssistant: w("staff_link_assistant", (aiId, adminId, reason) => ({ args: { p_ai_id: aiId, p_admin_id: adminId, p_reason: reason }, reason })),
  unlinkAssistant: w("staff_unlink_assistant", (aiId, reason) => ({ args: { p_ai_id: aiId, p_reason: reason }, reason })),
  setAssistant: w("staff_set_assistant", (aiId, name, spec, instr, status, deptId, reason) => ({ args: { p_ai_id: aiId, p_name: name, p_specialization: spec, p_instructions: instr, p_status: status, p_department_id: deptId, p_reason: reason }, reason })),
  // قراءات عبر دوال (للمقارنة مع الواجهة لاحقاً)
  effectivePermissions: (supabase, adminId) => call(supabase, "staff_effective_permissions", { p_admin_id: adminId }),
  orphanReport: (supabase) => call(supabase, "staff_orphan_report", {}),
};

/* رسالة خطأ للمستخدم: رسائل الدوال عربية أصلاً؛ نترجم الشائع فقط ولا نخفي أي رسالة */
export function errMsg(e, lang) {
  if (!e) return "";
  const en = lang === "en";
  if (e.code === "reason") return en ? "A reason of at least 5 characters is required" : "السبب مطلوب (5 أحرف على الأقل)";
  if (e.code === "40001" || e.code === "40P01") return en ? "State changed during the operation. Nothing was lost; try again." : "تغيّرت الحالة أثناء العملية. حاول مرة أخرى.";
  if (e.code === "42501") return (en ? "Not allowed: " : "غير مسموح: ") + (e.message || "");
  return e.message || (en ? "Operation failed" : "فشلت العملية");
}
/* تنفيذ خطوات متتابعة (كل خطوة معاملة مستقلة في الخادم). تتوقف عند أول فشل وتُرجع ما نجح للتقرير الصادق */
export async function runSteps(steps) {
  const done = [];
  for (const st of steps) {
    const r = await st.run();
    if (!r || !r.ok) return { ok: false, done, failed: st.label, error: r?.error || { message: "failed" } };
    done.push(st.label);
  }
  return { ok: true, done, failed: null, error: null };
}
