"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAdminLang } from "../../../lib/admin/i18n";
import { useTx } from "../../../lib/admin/tx";
import { fmtDate, safeSearch } from "../../../lib/admin/format";
import { ErrorBox, Empty, Skeleton, Pager, StatusBadge, InfoRow } from "../ui";
import Matrix, { EffectiveSummary, ModeChip } from "./Matrix";
import Sheet from "./Sheet";
import Confirm from "./Confirm";
import { AuditRow } from "./AuditTab";
import { PointsPermEdit } from "../points/Permissions";
import { staffApi, runSteps } from "../../../lib/admin/staff-api";
import { resolve, CATALOG } from "../../../lib/admin/staff-catalog";
import { stLabel, stTone, initials } from "../../../lib/admin/staff-ui";

const PAGE = 12;
/* حالة الدور الأمني: غير معيّن ≠ دور بلا صلاحيات */
export function roleState(role, tx) {
  if (!role) return { t: tx("غير معيّن — لا صلاحيات", "Not assigned — no permissions"), tone: "info" };
  const n = Object.values(role.perms || {}).reduce((c, o) => c + Object.values(o).filter((v) => v !== "denied").length, 0);
  return n === 0 ? { t: tx("دور بلا صلاحيات ممنوحة", "Role with no granted permissions"), tone: "blocked" } : { t: role.name, tone: "active" };
}
export default function Staff({ supabase, rows, depts, roles, onReload, failed }) {
  const { lang } = useAdminLang(); const tx = useTx();
  const [err, setErr] = useState(""); const [q, setQ] = useState(""); const [st, setSt] = useState(""); const [page, setPage] = useState(1); const [selId, setSelId] = useState(null); const sel = (rows || []).find((x) => x.id === selId) || null;
  const load = onReload;
  const dn = (id) => depts.find((x) => x.id === id)?.name || "—";
  const filt = useMemo(() => (rows || []).filter((r) => (!st || r.status === st) && (!q || `${r.full_name || ""} ${r.title || ""} ${r.prof?.full_name || ""}`.toLowerCase().includes(safeSearch(q).toLowerCase()))), [rows, q, st]);
  const shown = filt.slice((page - 1) * PAGE, page * PAGE);
  return (
    <>
      <div className="zp-filters">
        <input className="z-input" type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder={tx("ابحث بالاسم أو المسمى", "Search by name or title")} aria-label={tx("بحث", "Search")} />
        <select className="z-input" value={st} onChange={(e) => { setSt(e.target.value); setPage(1); }} aria-label={tx("الحالة", "Status")}><option value="">{tx("كل الحالات", "All statuses")}</option>{["active", "suspended", "archived"].map((s) => <option key={s} value={s}>{stLabel(s, lang)}</option>)}</select>
        <button className="zp-btn" disabled title={tx("الدعوات الحقيقية معطّلة حتى مرحلة مخصصة", "Real invitations are disabled until a dedicated phase")} style={{ flex: "0 0 auto" }}>{tx("+ دعوة موظف", "+ Invite staff")}</button>
      </div>
      <div className="zp-err zs-warn">{tx("القائمة والأدوار والتخصيصات حقيقية من قاعدة البيانات. كل تعديل يُنفَّذ بعد تأكيد وسبب إلزامي ويُسجَّل في التدقيق. الدعوات الحقيقية معطّلة.", "The list, roles and overrides are real, from the database. Every change runs after confirmation with a required reason and is audited. Real invitations are disabled.")}</div>
      {failed ? <ErrorBox message={failed} onRetry={load} /> : err ? <ErrorBox message={err} onRetry={load} /> : rows == null ? <Skeleton h={140} /> : filt.length === 0 ? <Empty>{rows.length === 0 ? tx("لا يوجد موظفون مسجلون بعد (جدول admins فارغ). الدعوات الحقيقية معطّلة حالياً.", "No staff yet (admins table is empty). Real invitations are enabled after B5.2.") : tx("لا نتائج مطابقة.", "No matching results.")}</Empty> : (
        <>
          <div className="zp-grid zp-2">{shown.map((r) => {
            const status = r.status; const role = roles.find((x) => x.id === r.role_id); const rs = roleState(role, tx); const name = r.full_name || r.prof?.full_name || "—";
            return (
              <div key={r.id} className="zp-card zs-sc">
                <div className="zs-av" aria-hidden="true">{initials(name)}</div>
                <div className="zs-sb">
                  <div className="zs-l1"><b dir="auto"><bdi>{name}</bdi></b><StatusBadge status={stTone(status)} label={stLabel(status, lang)} /></div>
                  <small className="zs-ln"><span className="zs-k">{tx("المسمى", "Title")}</span> <bdi>{r.title || "—"}</bdi></small>
                  <small className="zs-ln"><span className="zs-k">{tx("القسم", "Dept")}</span> <bdi>{dn(r.department_id)}</bdi></small>
                  <small className="zs-ln"><span className="zs-k">{tx("الدور", "Role")}</span> <StatusBadge status={rs.tone} label={rs.t} /></small>
                  <button className="zp-btn ghost zs-open" onClick={() => setSelId(r.id)}>{tx("فتح الملف", "Open profile")}</button>
                </div>
              </div>); })}</div>
          <Pager page={page} pages={Math.ceil(filt.length / PAGE)} total={filt.length} onPage={setPage} />
        </>
      )}
      {sel && <Detail r={sel} depts={depts} roles={roles} onClose={() => setSelId(null)} supabase={supabase} onReload={onReload} />}
    </>
  );
}


const flat = (o) => { const m = {}; Object.entries(o || {}).forEach(([k, a]) => Object.entries(a || {}).forEach(([x, v]) => { if (v) m[k + "|" + x] = v; })); return m; };

function Detail({ r, depts, roles, onClose, supabase, onReload }) {
  const { lang } = useAdminLang(); const tx = useTx();
  const [tab, setTab] = useState("info"); const [logs, setLogs] = useState(null); const [ai, setAi] = useState(null);
  const base = useMemo(() => ({ name: r.full_name || "", title: r.title || "", dept: r.department_id || "", role: r.role_id || "", ov: r.ovMap || {} }), [r]);
  const [w, setW] = useState(base); const [cf, setCf] = useState(null); const [pe, setPe] = useState(false);
  const active = r.status === "active"; const isSA = !!r.prof?.is_super_admin;
  const role = roles.find((x) => x.id === w.role) || null;
  const ctx = { staffStatus: r.status, accountStatus: r.prof?.account_status || "active", role, override: { perms: w.ov }, points: r.points };
  const name = r.full_name || r.prof?.full_name || "—";
  const bf = flat(base.ov), wf = flat(w.ov);
  const ovChanges = [...new Set([...Object.keys(bf), ...Object.keys(wf)])].filter((k) => (bf[k] || "") !== (wf[k] || "")).map((k) => { const [key, action] = k.split("|"); return { key, action, from: bf[k] || null, to: wf[k] || null }; });
  const profChanged = w.name.trim() !== base.name.trim() || w.title.trim() !== base.title.trim() || w.dept !== base.dept;
  const roleChanged = w.role !== base.role;
  const dirty = profChanged || roleChanged || ovChanges.length > 0;
  const nameOk = w.name.trim().length >= 2;
  useEffect(() => {
    if (tab === "audit" && logs == null) supabase.from("activity_logs").select("id,user_id,action,description,created_at,metadata").or(`entity_id.eq.${r.id},user_id.eq.${r.user_id}`).order("created_at", { ascending: false }).limit(20).then((x) => setLogs(x.error ? [] : x.data));
    if (tab === "ai" && ai == null) supabase.from("ai_employees").select("id,name,status,specialization,department_id,admin_id,assistant_scope").eq("admin_id", r.id).then((x) => setAi(x.error ? [] : x.data));
  }, [tab]); // eslint-disable-line
  const setOv = (key, a, v) => setW((s) => { const cur = { ...s.ov }; const k = { ...(cur[key] || {}) }; if (v) k[a] = v; else delete k[a]; cur[key] = k; return { ...s, ov: cur }; });
  const rn = (id) => roles.find((x) => x.id === id)?.name || tx("بلا دور", "No role");
  const dn = (id) => depts.find((x) => x.id === id)?.name || tx("بلا قسم", "No department");
  function askSave() {
    const lines = []; const steps = [];
    if (profChanged) { lines.push(tx(`تعديل الملف: ${w.name.trim()} · ${w.title.trim() || "—"} · ${dn(w.dept)}`, `Profile: ${w.name.trim()} · ${w.title.trim() || "—"} · ${dn(w.dept)}`)); steps.push({ label: tx("الملف", "Profile"), run: (rs) => staffApi.updateProfile(supabase, r.id, w.dept || null, w.name.trim(), w.title.trim(), rs) }); }
    if (roleChanged) { lines.push(tx(`الدور: ${rn(base.role)} ← ${rn(w.role)}`, `Role: ${rn(base.role)} → ${rn(w.role)}`)); steps.push({ label: tx("الدور", "Role"), run: (rs) => staffApi.assignRole(supabase, r.id, w.role || null, rs) }); }
    ovChanges.forEach((c) => { lines.push(`${c.key} · ${c.action}: ${c.from || tx("موروث", "inherit")} ← ${c.to || tx("موروث", "inherit")}`); steps.push({ label: `${c.key}.${c.action}`, run: (rs) => staffApi.setOverride(supabase, r.id, c.key, c.action, c.to, rs) }); });
    setCf({ title: tx("تأكيد حفظ التغييرات", "Confirm changes"), lines, run: async (reason) => runSteps(steps.map((st) => ({ label: st.label, run: () => st.run(reason) }))) });
  }
  const STATUS_ACTIONS = r.status === "active" ? ["suspended", "archived"] : r.status === "suspended" ? ["active", "archived"] : r.status === "invited" ? ["activate"] : [];
  const sLbl = (s) => (s === "activate" ? tx("تفعيل (دعوة مقبولة)", "Activate (accepted invite)") : s === "suspended" ? tx("إيقاف", "Suspend") : s === "archived" ? tx("أرشفة", "Archive") : tx("إعادة تفعيل", "Reactivate"));
  function askStatus(s) {
    const arch = s === "archived";
    setCf({
      title: sLbl(s), lines: [tx(`الموظف: ${name}`, `Staff: ${name}`), s === "activate" ? tx("التفعيل يتطلب دعوة مقبولة وإثبات قبول فعلي.", "Requires an accepted invitation with real proof of acceptance.") : s === "active" ? tx("لا تُستعاد الصلاحيات المسحوبة تلقائياً.", "Revoked permissions are not restored automatically.") : tx("تُسحب صلاحيات النقاط والتخصيصات ويُفصل الدور وتُلغى طلبات النقاط المعلقة.", "Points permissions and overrides are revoked, the role is detached and pending points requests are cancelled.")],
      danger: arch ? tx("الأرشفة نهائية: لا عودة من «مؤرشف».", "Archiving is final: there is no way back from “archived”.") : null,
      run: async (reason) => runSteps([{ label: sLbl(s), run: () => (s === "activate" ? staffApi.activate(supabase, r.id, reason) : staffApi.setStatus(supabase, r.id, s, reason)) }]),
    });
  }
  const tabs = [["info", tx("البيانات", "Profile")], ["perm", tx("الصلاحيات", "Permissions")], ["points", tx("النقاط", "Points")], ["ai", tx("المساعد الذكي", "AI assistant")], ["audit", tx("التدقيق", "Audit")]].map(([key, label]) => ({ key, label }));
  const rs = roleState(role, tx);
  const activeRoles = roles.filter((x) => x.status !== "archived" || x.id === w.role);
  const activeDepts = depts.filter((x) => x.status !== "archived" || x.id === w.dept);
  return (
    <Sheet title={<bdi>{name}</bdi>} sub={<><bdi>{r.title || "—"}</bdi> · <bdi>{depts.find((x) => x.id === r.department_id)?.name || "—"}</bdi></>} onClose={onClose} tabs={tabs} tab={tab} onTab={setTab} footer={<>
      <button className="zp-btn" disabled={!dirty || !nameOk || isSA} onClick={askSave}>{tx("حفظ التغييرات", "Save changes")}</button>
      <button className="zp-btn ghost" onClick={() => (dirty ? setW(base) : onClose())}>{dirty ? tx("تراجع عن التعديلات", "Discard edits") : tx("إغلاق", "Close")}</button>
      <small className="zs-ftn">{dirty ? tx(`${(profChanged ? 1 : 0) + (roleChanged ? 1 : 0) + ovChanges.length} تغيير بانتظار التأكيد`, `${(profChanged ? 1 : 0) + (roleChanged ? 1 : 0) + ovChanges.length} change(s) awaiting confirmation`) : tx("لا تغييرات.", "No changes.")}</small></>}>
      {cf && <Confirm title={cf.title} lines={cf.lines} danger={cf.danger} run={cf.run} onClose={() => setCf(null)} onDone={(res, partial) => { onReload(); if (!partial) setCf(null); }} />}
      {pe && <PointsPermEdit r={{ id: r.user_id, name, perm: r.points, adminStatus: r.status }} onClose={() => setPe(false)} onDone={() => { setPe(false); onReload(); }} />}
      {isSA && <div className="zp-err zs-warn">{tx("هذا حساب Super Admin: لا تُعدَّل بياناته ولا حالته من هنا.", "This is a Super Admin account: it cannot be edited or have its status changed from here.")}</div>}
      {tab === "info" && (<div className="zs-two">
        <div className="zp-card">
          <label className="z-label" style={{ marginTop: 0 }}>{tx("الاسم", "Name")}</label><input className="z-input" value={w.name} maxLength={120} dir="auto" disabled={isSA} onChange={(e) => setW((s) => ({ ...s, name: e.target.value }))} />
          <label className="z-label">{tx("المسمى الوظيفي (وصف فقط، لا يمنح صلاحية)", "Job title (descriptive only, grants nothing)")}</label><input className="z-input" value={w.title} maxLength={120} dir="auto" disabled={isSA} onChange={(e) => setW((s) => ({ ...s, title: e.target.value }))} />
          <label className="z-label">{tx("القسم", "Department")}</label><select className="z-input" value={w.dept} disabled={isSA} onChange={(e) => setW((s) => ({ ...s, dept: e.target.value }))}><option value="">{tx("بلا قسم", "No department")}</option>{activeDepts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          <InfoRow label={tx("التخصص", "Specialization")}><bdi>{r.specialization || "—"}</bdi></InfoRow>
          <InfoRow label={tx("آخر دخول", "Last login")}>{r.prof?.last_login_at ? <bdi>{fmtDate(r.prof.last_login_at, lang)}</bdi> : "—"}</InfoRow>
        </div>
        <div className="zp-card">
          <InfoRow label={tx("الحالة", "Status")}><StatusBadge status={stTone(r.status)} label={stLabel(r.status, lang)} /></InfoRow>
          <b>{tx("الدور الأمني", "Security role")}</b>
          <select className="z-input" style={{ marginTop: 8 }} value={w.role} disabled={isSA || (!active && !!base.role === false)} onChange={(e) => setW((s) => ({ ...s, role: e.target.value }))} aria-label={tx("الدور الأمني", "Security role")}><option value="">{tx("بلا دور", "No role")}</option>{activeRoles.map((x) => <option key={x.id} value={x.id}>{x.name}{x.status === "archived" ? tx(" (مؤرشف)", " (archived)") : ""}</option>)}</select>
          {!active && <p className="zs-note">{tx("تعيين الدور والتخصيصات لموظف نشط فقط (فصل الدور مسموح).", "Roles and overrides are for active staff only (detaching a role is allowed).")}</p>}
          <p style={{ margin: "8px 0 0" }}><StatusBadge status={rs.tone} label={rs.t} /></p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
            {!isSA && STATUS_ACTIONS.map((s) => <button key={s} className={"zp-btn" + (s === "archived" ? " ghost" : "")} onClick={() => askStatus(s)}>{sLbl(s)}</button>)}
          </div>
          {r.status === "archived" && <p className="zs-note">{tx("مؤرشف نهائياً. لا حذف ولا عودة.", "Permanently archived. No deletion and no return.")}</p>}
          <p className="zs-note">{tx("الإيقاف أو الأرشفة يسحب الصلاحيات ويمنع الوصول والمساعد على الخادم، ولا حذف نهائي. أزرار الحالة تُنفَّذ فوراً بعد التأكيد (منفصلة عن «حفظ التغييرات»).", "Suspending or archiving revokes permissions and blocks access and the assistant on the server; nothing is hard-deleted. Status buttons run right after confirmation (separate from “Save changes”).")}</p>
          {r.permissions && Object.keys(r.permissions).length > 0 && <p className="zs-note">{tx("صلاحيات قديمة (JSON) للقراءة فقط ولا تُفرض: ", "Legacy permissions (JSON), read-only and not enforced: ")}<bdi dir="ltr">{Object.entries(r.permissions).map(([k, v]) => `${k}=${v}`).join(", ")}</bdi></p>}
        </div>
      </div>)}
      {tab === "perm" && (<div>
        <EffectiveSummary ctx={ctx} />
        <p className="zs-note">{tx("الأولوية: تخصيص فردي ← الدور ← ممنوع. المفاتيح غير المعروفة ممنوعة. الخادم يرفض أي منح غير مسموح (سوبر أدمن فقط، مستقبلي، مسار النقاط).", "Priority: individual override → role → denied. Unknown keys are denied. The server rejects any disallowed grant (Super Admin-only, future, points path).")}</p>
        {r.ovRevoked > 0 && <p className="zs-note">{tx(`يوجد ${r.ovRevoked} تخصيص مسحوب (عند إيقاف/أرشفة سابقة) ولا أثر له؛ لا يعود إلا بقرار صريح.`, `${r.ovRevoked} revoked override(s) from a past suspension/archiving have no effect; they return only by explicit decision.`)}</p>}
        <Matrix mode="staff" role={role} override={{ perms: w.ov }} ctx={ctx} onChange={setOv} readOnly={!active || isSA} />
      </div>)}
      {tab === "points" && (<div className="zp-card">
        {!r.points ? <p style={{ fontSize: 14, margin: 0 }}>{tx("لا صلاحيات نقاط مسجلة (ممنوع افتراضياً).", "No points permissions recorded (denied by default).")}</p> : (<>
          <InfoRow label={tx("الإضافة", "Add")}><ModeChip mode={r.points.add_mode} lang={lang} /></InfoRow>
          <InfoRow label={tx("الخصم", "Deduct")}><ModeChip mode={r.points.deduct_mode} lang={lang} /></InfoRow>
          <InfoRow label={tx("الحدود (عملية / يوم)", "Caps (op / day)")}><bdi dir="ltr">{r.points.add_per_op_cap ?? "—"} / {r.points.add_daily_cap ?? "—"} · {r.points.deduct_per_op_cap ?? "—"} / {r.points.deduct_daily_cap ?? "—"}</bdi></InfoRow></>)}
        <p className="zs-note">{tx("التعديل يمرّ عبر دالة النقاط المعتمدة (set_admin_points_permissions) من مسار B4 نفسه، ولا يُكرَّر منطقه هنا. المنح لموظف نشط فقط (الخادم يرفض غير ذلك).", "Editing goes through the approved points function (set_admin_points_permissions) via the same B4 route; its logic is not duplicated here. Grants are for active staff only (the server rejects otherwise).")}</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="zp-btn" disabled={!active || isSA} onClick={() => setPe(true)}>{tx("تعديل صلاحيات النقاط", "Edit points permissions")}</button>
          <Link href="/admin/points" className="zp-btn ghost">{tx("فتح مركز النقاط", "Open Points center")}</Link>
        </div>
      </div>)}
      {tab === "ai" && <AiPanel ai={ai} />}
      {tab === "audit" && (logs == null ? <Skeleton h={60} /> : logs.length === 0 ? <Empty>{tx("لا سجلات.", "No entries.")}</Empty> : <div>{logs.map((x) => <AuditRow key={x.id} x={x} />)}</div>)}
    </Sheet>
  );
}

/* المساعد المرتبط: عرض فقط هنا. التعديل والربط وفكّه من تبويب «المساعدون» بدوالها المعتمدة (والم محمي) */
function AiPanel({ ai }) {
  const { lang } = useAdminLang(); const tx = useTx();
  if (ai == null) return <Skeleton h={80} />;
  if (ai.length === 0) return <div className="zp-card"><p style={{ margin: 0, fontSize: 14 }}>{tx("لا مساعد مرتبط بهذا الموظف. الربط من تبويب «المساعدون».", "No assistant linked to this staff member. Link from the “Assistants” tab.")}</p></div>;
  return <div>{ai.map((a) => (
    <div className="zp-card" key={a.id}>
      <InfoRow label={tx("الاسم", "Name")}><bdi>{a.name}</bdi></InfoRow>
      <InfoRow label={tx("التخصص", "Specialization")}><bdi>{a.specialization || "—"}</bdi></InfoRow>
      <InfoRow label={tx("الحالة", "Status")}><StatusBadge status={stTone(a.status)} label={stLabel(a.status, lang)} /></InfoRow>
      <p className="zs-note">{tx("يحدّه القسم وصلاحيات الموظف الفعلية، ويتوقف تلقائياً إن لم يكن الموظف نشطاً. لا يعتمد نيابةً عنه. التعديل وفك الربط من تبويب «المساعدون».", "Bounded by the department and the staff member's effective permissions, and stops automatically if the staff member is not active. It never approves on their behalf. Edit or unlink from the “Assistants” tab.")}</p>
    </div>))}</div>;
}
