/* B5.3 مرحلة 2: قراءة بيانات الموظفين الفعلية (قراءة فقط). كل الاستعلامات بجلسة Super Admin وتمرّ عبر سياسات RLS (staff_*_sa_select).
   لا كتابة هنا إطلاقاً. أي خطأ يُعاد صراحةً ولا تُستبدل البيانات الفعلية ببيانات تجريبية. */
const err = (e) => (e ? { message: e.message || String(e), code: e.code || null } : null);

/* staff_role_permissions → {perm_key: {action: mode}} (نفس شكل perms المستخدم في المصفوفة) */
export function permsMap(rows) {
  const o = {};
  (rows || []).forEach((p) => { (o[p.perm_key] ||= {})[p.action] = p.mode; });
  return o;
}

export async function loadRoles(supabase) {
  const [r, p] = await Promise.all([
    supabase.from("staff_roles").select("id,name,description,status,updated_at").order("name"),
    supabase.from("staff_role_permissions").select("role_id,perm_key,action,mode"),
  ]);
  const e = r.error || p.error; if (e) return { data: null, error: err(e) };
  const by = {}; (p.data || []).forEach((x) => { (by[x.role_id] ||= []).push(x); });
  return { data: (r.data || []).map((x) => ({ id: x.id, name: x.name, description: x.description, status: x.status, perms: permsMap(by[x.id]) })), error: null };
}

export async function loadDepartments(supabase) {
  const r = await supabase.from("departments").select("id,name,description,status").order("name");
  return r.error ? { data: null, error: err(r.error) } : { data: r.data || [], error: null };
}

export async function loadAssistants(supabase) {
  const r = await supabase.from("ai_employees").select("id,name,status,specialization,instructions,department_id,admin_id,assistant_scope").order("name");
  return r.error ? { data: null, error: err(r.error) } : { data: r.data || [], error: null };
}

/* التخصيصات الفردية الفعّالة فقط (revoked_at IS NULL) + عدد المسحوبة للإشعار */
export async function loadOverrides(supabase, adminIds) {
  if (!adminIds.length) return { data: {}, revoked: {}, error: null };
  const r = await supabase.from("staff_permission_overrides").select("admin_id,perm_key,action,mode,revoked_at").in("admin_id", adminIds);
  if (r.error) return { data: null, revoked: null, error: err(r.error) };
  const live = {}, revoked = {};
  (r.data || []).forEach((x) => {
    if (x.revoked_at) { revoked[x.admin_id] = (revoked[x.admin_id] || 0) + 1; return; }
    ((live[x.admin_id] ||= {})[x.perm_key] ||= {})[x.action] = x.mode;
  });
  return { data: live, revoked, error: null };
}

export async function loadInvitationCounts(supabase) {
  const r = await supabase.from("staff_invitations").select("status");
  if (r.error) return { data: null, error: err(r.error) };
  const c = {}; (r.data || []).forEach((x) => { c[x.status] = (c[x.status] || 0) + 1; });
  return { data: c, error: null };
}

/* الموظفون: admins + profiles + صلاحيات النقاط + التخصيصات. الحالة الأمنية للحساب تأتي من profiles.account_status */
export async function loadStaff(supabase) {
  const a = await supabase.from("admins").select("id,user_id,department_id,full_name,title,specialization,description,status,permissions,role_id,invited_at,activated_at,status_changed_at,created_at").order("created_at", { ascending: false });
  if (a.error) return { data: null, error: err(a.error) };
  const rows = a.data || []; const uids = rows.map((x) => x.user_id).filter(Boolean); const aids = rows.map((x) => x.id);
  const [pr, pp, ov] = await Promise.all([
    uids.length ? supabase.from("profiles").select("id,full_name,account_status,is_super_admin,last_login_at").in("id", uids) : { data: [] },
    uids.length ? supabase.from("admin_points_permissions").select("*").in("admin_user_id", uids) : { data: [] },
    loadOverrides(supabase, aids),
  ]);
  if (pr.error) return { data: null, error: err(pr.error) };
  if (ov.error) return { data: null, error: ov.error };
  const P = {}; (pr.data || []).forEach((x) => { P[x.id] = x; });
  const M = {}; (pp.data || []).forEach((x) => { M[x.admin_user_id] = x; });
  return { data: rows.map((x) => ({ ...x, prof: P[x.user_id] || null, points: M[x.user_id] || null, ovMap: ov.data[x.id] || {}, ovRevoked: ov.revoked[x.id] || 0 })), error: null };
}
