"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "../../../lib/supabase/client";
import { useTx } from "../../../lib/admin/tx";
import Icon from "../../../components/Icon";
import { PageHeader, Tabs, StatCard, ErrorBox } from "../../../components/admin/ui";
import { loadRoles, loadDepartments, loadAssistants, loadStaff, loadInvitationCounts } from "../../../lib/admin/staff-data";
import { useAdminLang } from "../../../lib/admin/i18n";
import Staff from "../../../components/admin/staff/Staff";
import { Departments, Roles } from "../../../components/admin/staff/Org";
import Assistants from "../../../components/admin/staff/Assistants";
import AuditTab from "../../../components/admin/staff/AuditTab";
import Prep from "../../../components/admin/staff/Prep";

export default function StaffCenter({ initialDraft }) {
  const tx = useTx(); const { lang } = useAdminLang(); const supabase = useMemo(() => createClient(), []);
  const [tab, setTab] = useState("staff");
  const [roles, setRoles] = useState(null); const [inv, setInv] = useState(null); const [loadErr, setLoadErr] = useState("");
  const [draft, setDraft] = useState(initialDraft || { assign: {}, override: {}, status: {} });
  const [rows, setRows] = useState(null);
  const [depts, setDepts] = useState(null); const [ai, setAi] = useState(null); const [staffRows, setStaffRows] = useState(null);
  /* قراءة فعلية فقط (B5.3-2). لا بيانات تجريبية: عند الفشل يظهر الخطأ صراحةً */
  const reload = useCallback(async () => {
    setLoadErr("");
    const [d, a, r, i, s] = await Promise.all([loadDepartments(supabase), loadAssistants(supabase), loadRoles(supabase), loadInvitationCounts(supabase), loadStaff(supabase)]);
    const bad = [["departments", d], ["assistants", a], ["roles", r], ["invitations", i], ["staff", s]].filter(([, x]) => x.error).map(([k, x]) => `${k}: ${x.error.message}`);
    if (bad.length) setLoadErr(bad.join(" | "));
    setDepts(d.data || []); setAi(a.data || []); setRoles(r.data || []); setInv(i.data); setRows(s.data); setStaffRows(s.data || []);
  }, [supabase]);
  useEffect(() => { reload(); }, [reload]);
  const counts = useMemo(() => { const c = { staff: {}, ai: {}, role: {}, roleAi: {} }; (staffRows || []).forEach((s) => { c.staff[s.department_id] = (c.staff[s.department_id] || 0) + 1; }); (ai || []).forEach((a) => { c.ai[a.department_id] = (c.ai[a.department_id] || 0) + 1; }); const rid0 = (s) => (s.id in draft.assign ? draft.assign[s.id] : s.role_id); (staffRows || []).forEach((s) => { const id = rid0(s); if (id) c.role[id] = (c.role[id] || 0) + 1; }); (ai || []).forEach((a) => { const st = a.admin_id && (staffRows || []).find((x) => x.id === a.admin_id); const rid = st && rid0(st); if (rid) c.roleAi[rid] = (c.roleAi[rid] || 0) + 1; }); return c; }, [staffRows, ai, draft.assign]);
  const tabs = [["staff", tx("الموظفون", "Staff")], ["departments", tx("الأقسام", "Departments")], ["roles", tx("الأدوار", "Roles")], ["assistants", tx("المساعدون", "Assistants")], ["audit", tx("التدقيق", "Audit")], ["prep", tx("الدعوات والرسائل", "Invites & messaging")]].map(([key, label]) => ({ key, label }));
  return (
    <div className="zp zs-page">
      <PageHeader title={tx("مركز الموظفين والصلاحيات", "Staff & permissions center")} sub={tx("السوبر أدمن وحده يتحكم. البيانات حقيقية. الحفظ يتم بتأكيد وسبب إلزامي، والدعوات الحقيقية معطّلة.", "Only the Super Admin controls this. Data is real. Saving needs confirmation with a required reason; real invitations stay disabled.")} />
      {loadErr && <ErrorBox message={loadErr} onRetry={reload} />}
      <div className="zp-grid zp-stats zs-stats">
        <StatCard icon="users" label={tx("إجمالي الموظفين", "Total staff")} value={rows ? rows.length : null} loading={rows == null} />
        <StatCard icon="check" label={tx("النشطون", "Active")} value={rows ? rows.filter((x) => (draft.status[x.id] || x.status) === "active").length : null} loading={rows == null} />
        <StatCard icon="lock" label={tx("الموقوفون", "Suspended")} value={rows ? rows.filter((x) => (draft.status[x.id] || x.status) === "suspended").length : null} loading={rows == null} />
        <StatCard icon="bell" label={tx("الدعوات المعلقة", "Pending invitations")} value={inv ? (inv.pending || 0) + (inv.accepted || 0) : null} loading={inv == null && !loadErr} sub={inv ? tx("معلّقة أو مقبولة بانتظار التفعيل", "Pending or accepted, awaiting activation") : tx("تعذّرت القراءة", "Could not read")} />
        <StatCard icon="grid" label={tx("الأقسام", "Departments")} value={depts ? depts.length : null} loading={depts == null} />
        <StatCard icon="brain" label={tx("المساعدون", "Assistants")} value={ai ? ai.length : null} loading={ai == null} />
      </div>
      <div className="zs-pt"><Tabs tabs={tabs} value={tab} onChange={setTab} /></div>
      {tab === "staff" && <Staff supabase={supabase} rows={rows} depts={depts || []} roles={roles || []} draft={draft} setDraft={setDraft} onReload={reload} failed={rows == null && loadErr ? loadErr : ""} />}
      {tab === "departments" && <Departments supabase={supabase} depts={depts} counts={counts} onReload={reload} />}
      {tab === "roles" && <Roles supabase={supabase} roles={roles || []} counts={counts} onReload={reload} />}
      {tab === "assistants" && <Assistants supabase={supabase} ai={ai} staff={staffRows} depts={depts || []} onReload={reload} />}
      {tab === "audit" && <AuditTab supabase={supabase} />}
      {tab === "prep" && <Prep depts={depts || []} roles={roles || []} />}
      <p style={{ marginTop: 16 }}><Link href="/admin/team" className="z-more"><Icon name="lock" size={16} /> {tx("صفحة الفريق القديمة (كما هي)", "Legacy team page (unchanged)")}</Link></p>
    </div>
  );
}
