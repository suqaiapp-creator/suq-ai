"use client";
import { useState } from "react";
import { useAdminLang } from "../../../lib/admin/i18n";
import { useTx } from "../../../lib/admin/tx";
import { Card, Empty, Modal, Skeleton, StatusBadge } from "../ui";
import Confirm from "./Confirm";
import { stLabel } from "../../../lib/admin/staff-ui";
import { staffApi, runSteps } from "../../../lib/admin/staff-api";

/* والم محمي بالمعرّف الثابت وبنطاق senior: لا تعديل ولا ربط من هنا إطلاقاً (الخادم يرفض أيضاً) */
export const WALM_ID = "0c8860cb-e186-45e9-b843-a408b51a9275";
const isWalm = (a) => a.id === WALM_ID || a.assistant_scope === "senior";

export default function Assistants({ supabase, ai, staff, depts, onReload }) {
  const tx = useTx(); const { lang } = useAdminLang();
  const [edit, setEdit] = useState(null); const [link, setLink] = useState(null); const [cf, setCf] = useState(null);
  if (!ai) return <Skeleton h={120} />;
  const S = (id) => (staff || []).find((x) => x.id === id);
  const D = (id) => depts.find((x) => x.id === id)?.name || "—";
  const kind = (a) => { if (isWalm(a)) return { k: "senior", t: tx("إدارة عليا (محمي)", "Senior management (protected)"), tone: "active" }; if (!a.admin_id) return { k: "unlinked", t: tx("غير مرتبط بموظف", "Not linked to staff"), tone: "info" }; const s = S(a.admin_id); if (!s || s.status !== "active") return { k: "stopped", t: tx("متوقف (الموظف غير نشط أو غير موجود)", "Stopped (staff not active or missing)"), tone: "blocked" }; return { k: "linked", t: tx("نشط ضمن حدود موظفه", "Active within its staff member's limits"), tone: "active" }; };
  const saveEdit = (a, f) => { setEdit(null); setCf({ title: tx("تعديل مساعد", "Edit assistant"), lines: [`${f.name} · ${f.specialization || "—"} · ${stLabel(f.status, lang)} · ${f.dept ? D(f.dept) : "—"}`], run: (r) => runSteps([{ label: tx("المساعد", "Assistant"), run: () => staffApi.setAssistant(supabase, a.id, f.name.trim(), f.specialization.trim(), f.instructions, f.status, f.dept || null, r) }]) }); };
  const doLink = (a, adminId) => { setLink(null); setCf({ title: tx("ربط مساعد بموظف", "Link assistant to staff"), lines: [`${a.name} ← ${S(adminId)?.full_name || "—"}`, tx("يعمل ضمن حدود صلاحيات الموظف الفعلية فقط.", "Works only within the staff member's effective permissions.")], run: (r) => runSteps([{ label: tx("الربط", "Link"), run: () => staffApi.linkAssistant(supabase, a.id, adminId, r) }]) }); };
  const doUnlink = (a) => setCf({ title: tx("فك ربط مساعد", "Unlink assistant"), lines: [a.name, tx("فك الربط لا يحوّله إلى مساعد إدارة عليا.", "Unlinking never turns it into a senior-management assistant.")], run: (r) => runSteps([{ label: tx("فك الربط", "Unlink"), run: () => staffApi.unlinkAssistant(supabase, a.id, r) }]) });
  return (
    <>
      <div className="zp-grid zp-2" style={{ marginBottom: 12 }}>
        <Card title={tx("مساعد الإدارة العليا", "Senior-management assistant")}><p className="zs-note" style={{ margin: 0 }}>{tx("خاص بالسوبر أدمن بجميع ضوابطه الحالية. محمي: لا تعديل ولا ربط ولا تغيير نطاق من هذه الصفحة، ولا يُمنح لمساعد آخر تلقائياً.", "Reserved for the Super Admin with all current controls. Protected: no editing, linking or scope change from this page, and never granted to another assistant automatically.")}</p></Card>
        <Card title={tx("مساعد مرتبط بموظف", "Staff-linked assistant")}><p className="zs-note" style={{ margin: 0 }}>{tx("يحدّه القسم وصلاحيات الموظف. لا يعتمد نيابةً عنه، ولا ينفّذ ما يحتاج موافقة قبل اعتمادها، ويتوقف عند إيقاف موظفه.", "Bounded by the department and the staff member's permissions. It never approves on their behalf, never executes what needs approval before it is approved, and stops when its staff member is suspended.")}</p></Card>
      </div>
      {ai.length === 0 ? <Empty>{tx("لا مساعدين.", "No assistants.")}</Empty> : ai.map((a) => { const k = kind(a); return (
        <Card key={a.id} title={<bdi>{a.name}</bdi>} action={<StatusBadge status={k.tone} label={k.t} />}>
          <small>{tx("القسم", "Department")}: <bdi>{D(a.department_id)}</bdi> · {tx("الحالة", "Status")}: {stLabel(a.status, lang)} · {tx("التخصص", "Specialization")}: <bdi>{a.specialization || "—"}</bdi></small>
          {a.admin_id && !isWalm(a) && <small style={{ display: "block" }}>{tx("الموظف", "Staff")}: <bdi>{S(a.admin_id)?.full_name || "—"}</bdi></small>}
          {k.k === "unlinked" && <p className="zs-note" style={{ margin: "6px 0 0" }}>{tx("بلا صلاحيات تلقائية قبل الربط.", "No automatic powers before linking.")}</p>}
          {!isWalm(a) && <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <button className="zp-btn ghost" onClick={() => setEdit(a)}>{tx("تعديل", "Edit")}</button>
            <button className="zp-btn ghost" onClick={() => setLink(a)}>{a.admin_id ? tx("تغيير الموظف", "Change staff") : tx("ربط بموظف", "Link to staff")}</button>
            {a.admin_id && <button className="zp-btn ghost" onClick={() => doUnlink(a)}>{tx("فك الربط", "Unlink")}</button>}
          </div>}
        </Card>); })}
      {edit && <EditAi a={edit} depts={depts} onSubmit={(f) => saveEdit(edit, f)} onClose={() => setEdit(null)} />}
      {link && <LinkAi a={link} staff={(staff || []).filter((s) => s.status === "active")} onSubmit={(id) => doLink(link, id)} onClose={() => setLink(null)} />}
      {cf && <Confirm title={cf.title} lines={cf.lines} run={cf.run} onClose={() => setCf(null)} onDone={(r, partial) => { onReload(); if (!partial) setCf(null); }} />}
    </>
  );
}

function EditAi({ a, depts, onSubmit, onClose }) {
  const { lang } = useAdminLang(); const tx = useTx();
  const [f, setF] = useState({ name: a.name || "", specialization: a.specialization || "", instructions: a.instructions ?? "", status: a.status || "active", dept: a.department_id || "" });
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  return (
    <Modal title={tx("تعديل مساعد", "Edit assistant")} onClose={onClose}>
      <label className="z-label" style={{ marginTop: 0 }}>{tx("الاسم", "Name")}</label><input className="z-input" value={f.name} maxLength={80} onChange={set("name")} dir="auto" />
      <label className="z-label">{tx("التخصص", "Specialization")}</label><input className="z-input" value={f.specialization} maxLength={200} onChange={set("specialization")} dir="auto" />
      <label className="z-label">{tx("التعليمات", "Instructions")}</label><textarea className="zp-ta" value={f.instructions} maxLength={4000} onChange={set("instructions")} dir="auto" style={{ minHeight: 100 }} />
      <label className="z-label">{tx("الحالة", "Status")}</label><select className="z-input" value={f.status} onChange={set("status")}>{["active", "inactive", "suspended"].map((s) => <option key={s} value={s}>{stLabel(s, lang)}</option>)}</select>
      <label className="z-label">{tx("القسم", "Department")}</label><select className="z-input" value={f.dept} onChange={set("dept")}><option value="">{tx("بلا قسم", "No department")}</option>{depts.filter((d) => d.status !== "archived" || d.id === f.dept).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}><button className="zp-btn" disabled={f.name.trim().length < 2} onClick={() => onSubmit(f)}>{tx("متابعة للتأكيد", "Continue to confirm")}</button><button className="zp-btn ghost" onClick={onClose}>{tx("إلغاء", "Cancel")}</button></div>
    </Modal>
  );
}
function LinkAi({ a, staff, onSubmit, onClose }) {
  const tx = useTx(); const [id, setId] = useState(a.admin_id || "");
  return (
    <Modal title={tx("ربط مساعد بموظف", "Link assistant to staff")} onClose={onClose}>
      <p dir="auto" style={{ margin: "0 0 8px" }}><b>{a.name}</b></p>
      <select className="z-input" value={id} onChange={(e) => setId(e.target.value)} aria-label={tx("الموظف", "Staff")}><option value="">{tx("اختر موظفاً نشطاً", "Choose an active staff member")}</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.full_name || s.prof?.full_name || s.id.slice(0, 8)}</option>)}</select>
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}><button className="zp-btn" disabled={!id || id === a.admin_id} onClick={() => onSubmit(id)}>{tx("متابعة للتأكيد", "Continue to confirm")}</button><button className="zp-btn ghost" onClick={onClose}>{tx("إلغاء", "Cancel")}</button></div>
    </Modal>
  );
}
