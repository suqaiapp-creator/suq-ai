"use client";
import { useState } from "react";
import { useAdminLang } from "../../../lib/admin/i18n";
import { useTx } from "../../../lib/admin/tx";
import { Card, Empty, Modal, StatusBadge } from "../ui";
import Matrix from "./Matrix";
import Sheet from "./Sheet";
import Confirm from "./Confirm";
import { stLabel, stTone } from "../../../lib/admin/staff-ui";
import { staffApi, runSteps } from "../../../lib/admin/staff-api";

/* نموذج اسم + وصف (قسم أو دور). يمرّ على التأكيد بسبب إلزامي */
function NameForm({ title, init, onSubmit, onClose }) {
  const tx = useTx(); const [n, setN] = useState(init?.name || ""); const [d, setD] = useState(init?.description || "");
  return (
    <Modal title={title} onClose={onClose}>
      <label className="z-label" style={{ marginTop: 0 }}>{tx("الاسم", "Name")}</label><input className="z-input" value={n} maxLength={80} onChange={(e) => setN(e.target.value)} dir="auto" />
      <label className="z-label">{tx("الوصف (اختياري)", "Description (optional)")}</label><textarea className="zp-ta" value={d} maxLength={500} onChange={(e) => setD(e.target.value)} dir="auto" style={{ minHeight: 70 }} />
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}><button className="zp-btn" disabled={n.trim().length < 2} onClick={() => onSubmit(n.trim(), d.trim())}>{tx("متابعة للتأكيد", "Continue to confirm")}</button><button className="zp-btn ghost" onClick={onClose}>{tx("إلغاء", "Cancel")}</button></div>
    </Modal>
  );
}

export function Departments({ supabase, depts, counts, onReload }) {
  const tx = useTx(); const { lang } = useAdminLang();
  const [form, setForm] = useState(null); const [cf, setCf] = useState(null);
  const save = (d) => (name, desc) => { setForm(null); setCf({ title: d ? tx("تعديل قسم", "Edit department") : tx("قسم جديد", "New department"), lines: [`${name}${desc ? " — " + desc : ""}`], run: (r) => runSteps([{ label: tx("القسم", "Department"), run: () => staffApi.upsertDepartment(supabase, d?.id || null, name, desc, r) }]) }); };
  const toggle = (d) => { const to = d.status === "active" ? "archived" : "active"; setCf({ title: to === "archived" ? tx("أرشفة قسم", "Archive department") : tx("إعادة تفعيل قسم", "Reactivate department"), lines: [d.name], danger: to === "archived" ? tx("لا يُؤرشف قسم فيه موظفون نشطون أو مدعوون (انقلهم أولاً). لا حذف نهائي.", "A department with active or invited staff cannot be archived (move them first). No hard delete.") : null, run: (r) => runSteps([{ label: tx("حالة القسم", "Department status"), run: () => staffApi.setDepartmentStatus(supabase, d.id, to, r) }]) }); };
  return (
    <>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 10 }}><button className="zp-btn" onClick={() => setForm({})}>{tx("+ قسم جديد", "+ New department")}</button></div>
      {!depts ? null : depts.length === 0 ? <Empty>{tx("لا أقسام.", "No departments.")}</Empty> : depts.map((d) => (
        <Card key={d.id} title={<bdi>{d.name}</bdi>} action={<StatusBadge status={stTone(d.status)} label={stLabel(d.status, lang)} />}>
          {d.description && <p dir="auto" style={{ margin: "0 0 6px", fontSize: 14 }}>{d.description}</p>}
          <small>{tx("الموظفون", "Staff")}: {counts.staff[d.id] || 0} · {tx("المساعدون", "Assistants")}: {counts.ai[d.id] || 0}</small>
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <button className="zp-btn ghost" onClick={() => setForm(d)}>{tx("تعديل", "Edit")}</button>
            <button className="zp-btn ghost" onClick={() => toggle(d)}>{d.status === "active" ? tx("أرشفة", "Archive") : tx("إعادة تفعيل", "Reactivate")}</button>
          </div>
        </Card>))}
      <p className="zs-note">{tx("الأقسام تُؤرشف ولا تُحذف نهائياً حفاظاً على السجلات. كل عملية تتم عبر دالة آمنة مدقَّقة بسبب إلزامي.", "Departments are archived, never hard-deleted, to preserve records. Every operation runs through an audited secure function with a required reason.")}</p>
      {form && <NameForm title={form.id ? tx("تعديل قسم", "Edit department") : tx("قسم جديد", "New department")} init={form.id ? form : null} onSubmit={save(form.id ? form : null)} onClose={() => setForm(null)} />}
      {cf && <Confirm title={cf.title} lines={cf.lines} danger={cf.danger} run={cf.run} onClose={() => setCf(null)} onDone={(r, partial) => { onReload(); if (!partial) setCf(null); }} />}
    </>
  );
}

const flat = (o) => { const m = {}; Object.entries(o || {}).forEach(([k, a]) => Object.entries(a || {}).forEach(([x, v]) => { if (v && v !== "denied") m[k + "|" + x] = v; })); return m; };

export function Roles({ supabase, roles, counts, onReload }) {
  const { lang } = useAdminLang(); const tx = useTx();
  const [sel, setSel] = useState(null); const [form, setForm] = useState(null); const [work, setWork] = useState(null); const [cf, setCf] = useState(null);
  const cur = roles.find((r) => r.id === sel);
  const open = (r) => { setSel(r.id); setWork(JSON.parse(JSON.stringify(r.perms || {}))); };
  const grants = (p) => Object.keys(flat(p)).length;
  const setPerm = (key, a, v) => setWork((p) => { const c = { ...p }; const k = { ...(c[key] || {}) }; if (v) k[a] = v; else delete k[a]; c[key] = k; return c; });
  const bf = cur ? flat(cur.perms) : {}; const wf = flat(work);
  const changes = cur ? [...new Set([...Object.keys(bf), ...Object.keys(wf)])].filter((k) => (bf[k] || "") !== (wf[k] || "")).map((k) => { const [key, action] = k.split("|"); return { key, action, from: bf[k] || null, to: wf[k] || null }; }) : [];
  const affected = cur ? (counts.role[cur.id] || 0) : 0;
  const close = () => { setSel(null); setWork(null); };
  const saveRole = (r0) => (name, desc) => { setForm(null); setCf({ title: r0 ? tx("تعديل دور", "Edit role") : tx("دور جديد", "New role"), lines: [`${name}${desc ? " — " + desc : ""}`], run: (rs) => runSteps([{ label: tx("الدور", "Role"), run: () => staffApi.upsertRole(supabase, r0?.id || null, name, desc, rs) }]) }); };
  const savePerms = () => setCf({
    title: tx("تأكيد صلاحيات الدور", "Confirm role permissions"),
    lines: [...(affected ? [tx(`سيؤثر على ${affected} موظف فوراً.`, `Takes effect immediately for ${affected} staff member(s).`)] : []), ...changes.map((c) => `${c.key} · ${c.action}: ${c.from || tx("ممنوع", "denied")} ← ${c.to || tx("ممنوع", "denied")}`)],
    run: (rs) => runSteps(changes.map((c) => ({ label: `${c.key}.${c.action}`, run: () => staffApi.setRolePermission(supabase, cur.id, c.key, c.action, c.to, rs) }))),
  });
  const toggle = (r) => { const to = r.status === "archived" ? "active" : "archived"; setCf({ title: to === "archived" ? tx("أرشفة دور", "Archive role") : tx("إعادة تفعيل دور", "Reactivate role"), lines: [r.name, tx(`الموظفون الحاليون: ${counts.role[r.id] || 0}`, `Current staff: ${counts.role[r.id] || 0}`)], run: (rs) => runSteps([{ label: tx("حالة الدور", "Role status"), run: () => staffApi.setRoleStatus(supabase, r.id, to, rs) }]) }); };
  return (
    <>
      <div className="zp-err zs-warn">{tx("الأدوار وصلاحياتها حقيقية من قاعدة البيانات. أي تغيير يُنفَّذ بعد تأكيد وسبب إلزامي ويسري فوراً على موظفي الدور. لا تُمنح صلاحيات «سوبر أدمن فقط» أو «مستقبلية» أو مسار النقاط عبر الأدوار (الخادم يرفضها).", "Roles and permissions are real, from the database. Any change runs after confirmation with a required reason and applies immediately to the role's staff. Super Admin-only, future, and points-path permissions cannot be granted through roles (the server rejects them).")}</div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 10 }}><button className="zp-btn" onClick={() => setForm({})}>{tx("+ دور جديد", "+ New role")}</button></div>
      {roles.length === 0 && <Empty>{tx("لا أدوار بعد. أنشئ أول دور.", "No roles yet. Create the first role.")}</Empty>}
      <div className="zp-grid zp-2">
        {roles.map((r) => (
          <div key={r.id} className="zp-card zs-rc">
            <b dir="auto" className="zs-rn"><bdi>{r.name}</bdi></b>
            {r.description && <small dir="auto">{r.description}</small>}
            <div className="zs-chips">
              <StatusBadge status={stTone(r.status)} label={stLabel(r.status, lang)} />
              <span className="z-badge">{tx("موظفون", "Staff")}: {counts.role[r.id] || 0}</span>
              <span className="z-badge">{tx("صلاحيات", "Permissions")}: {grants(r.perms)}</span>
              <span className="z-badge">{tx("مساعدون", "Assistants")}: {counts.roleAi[r.id] || 0}</span>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="zp-btn ghost zs-open" onClick={() => open(r)}>{tx("فتح الدور", "Open role")}</button>
              <button className="zp-btn ghost zs-open" onClick={() => setForm(r)}>{tx("تعديل الاسم", "Rename")}</button>
              <button className="zp-btn ghost zs-open" onClick={() => toggle(r)}>{r.status === "archived" ? tx("إعادة تفعيل", "Reactivate") : tx("أرشفة", "Archive")}</button>
            </div>
          </div>))}
      </div>
      {cur && <Sheet title={<bdi>{cur.name}</bdi>} sub={tx("صلاحيات الدور المشترك", "Shared role permissions")} onClose={close} footer={<>
        <button className="zp-btn" disabled={!changes.length || cur.status === "archived"} onClick={savePerms}>{tx("حفظ الصلاحيات", "Save permissions")}</button>
        <button className="zp-btn ghost" onClick={() => (changes.length ? setWork(JSON.parse(JSON.stringify(cur.perms || {}))) : close())}>{changes.length ? tx("تراجع", "Discard") : tx("إغلاق", "Close")}</button>
        <small className="zs-ftn">{changes.length ? tx(`${changes.length} تغيير بانتظار التأكيد`, `${changes.length} change(s) awaiting confirmation`) : tx("لا تغييرات.", "No changes.")}</small></>}>
        <div className="zp-err zs-warn" style={{ background: affected ? "#FFF4D6" : undefined }}>{affected ? tx(`تعديل هذا الدور يؤثر فوراً على ${affected} موظف عند التأكيد.`, `Editing this role immediately affects ${affected} staff member(s) once confirmed.`) : tx("لا موظفين على هذا الدور حالياً.", "No staff on this role currently.")}</div>
        {cur.status === "archived" && <p className="zs-note">{tx("دور مؤرشف: لا تُعدَّل صلاحياته. أعد تفعيله أولاً.", "Archived role: permissions cannot be edited. Reactivate it first.")}</p>}
        <p className="zs-note">{tx("القيمة الفارغة = ممنوع افتراضياً. «بموافقة» متاحة فقط حيث يوجد مسار موافقة آمن.", "Empty = denied by default. “Needs approval” is available only where a safe approval path exists.")}</p>
        <Matrix mode="role" role={{ ...cur, perms: work }} ctx={{ staffStatus: "active", accountStatus: "active", role: { perms: work } }} onChange={setPerm} readOnly={cur.status === "archived"} />
      </Sheet>}
      {form && <NameForm title={form.id ? tx("تعديل دور", "Edit role") : tx("دور جديد", "New role")} init={form.id ? form : null} onSubmit={saveRole(form.id ? form : null)} onClose={() => setForm(null)} />}
      {cf && <Confirm title={cf.title} lines={cf.lines} run={cf.run} onClose={() => setCf(null)} onDone={(r, partial) => { onReload(); if (!partial) setCf(null); }} />}
    </>
  );
}
