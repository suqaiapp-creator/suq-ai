"use client";
import { useCallback, useEffect, useState } from "react";
import { useAdminLang } from "../../../lib/admin/i18n";
import { useTx } from "../../../lib/admin/tx";
import { fmtDate } from "../../../lib/admin/format";
import { actionLabel } from "../../../lib/admin/activity-labels";
import { Empty, Skeleton, ErrorBox } from "../ui";
import Icon from "../../Icon";

/* مجموعات السجل: كل مجموعة = شروط action. الاستعلام على الخادم بترقيم (لا تحميل كامل) */
const GROUPS = {
  all: null,
  staff: ["staff_%"], roles: ["staff_role_%"], departments: ["department_%"], assistants: ["ai_assistant_%"],
  points: ["points_adjustment_%", "admin_points_%", "staff_points_%"], permissions: ["staff_override_%", "staff_permissions_%", "permission_%"], accounts: ["account_status_%"],
};
const PAGE = 15;
const short = (v) => { try { const t = typeof v === "string" ? v : JSON.stringify(v); return t.length > 300 ? t.slice(0, 300) + "…" : t; } catch { return ""; } };

/* صف تدقيق واحد: الفاعل والتاريخ + تفاصيل قابلة للفتح (السبب، قبل/بعد) من metadata */
export function AuditRow({ x, name }) {
  const { lang } = useAdminLang(); const tx = useTx();
  const m = x.metadata && typeof x.metadata === "object" ? x.metadata : {};
  const has = m.reason || m.old !== undefined || m.new !== undefined || m.cancelled_requests;
  return (
    <div className="zp-row" style={{ alignItems: "flex-start" }}><span className="ic"><Icon name="shield" size={18} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <b>{actionLabel(x.action, lang)}</b>
        <small dir="auto" style={{ display: "block" }}>{name !== undefined ? <>{name || "—"} · </> : null}<bdi>{fmtDate(x.created_at, lang) || "—"}</bdi></small>
        {x.description && <small dir="auto" style={{ display: "block" }}>{x.description}</small>}
        {has && <details style={{ marginTop: 4 }}><summary style={{ fontSize: 13 }}>{tx("التفاصيل", "Details")}</summary>
          {m.reason && <small dir="auto" style={{ display: "block" }}><b>{tx("السبب", "Reason")}:</b> {m.reason}</small>}
          {m.old !== undefined && <small dir="ltr" style={{ display: "block", wordBreak: "break-word" }}><b>{tx("قبل", "Before")}:</b> {short(m.old)}</small>}
          {m.new !== undefined && <small dir="ltr" style={{ display: "block", wordBreak: "break-word" }}><b>{tx("بعد", "After")}:</b> {short(m.new)}</small>}
          {Array.isArray(m.cancelled_requests) && m.cancelled_requests.length > 0 && <small style={{ display: "block" }}>{tx("طلبات ملغاة", "Cancelled requests")}: {m.cancelled_requests.length}</small>}
        </details>}
      </span></div>
  );
}

export default function AuditTab({ supabase }) {
  const { lang } = useAdminLang(); const tx = useTx();
  const [rows, setRows] = useState(undefined); const [more, setMore] = useState(true); const [names, setNames] = useState({}); const [err, setErr] = useState("");
  const [g, setG] = useState("all"); const [from, setFrom] = useState(""); const [to, setTo] = useState(""); const [busy, setBusy] = useState(false);
  const load = useCallback(async (start) => {
    setBusy(true); setErr("");
    const all = Object.values(GROUPS).flat().filter(Boolean);
    const pats = GROUPS[g] || [...new Set(all)];
    let q = supabase.from("activity_logs").select("id,user_id,action,description,created_at,metadata").or(pats.map((p) => `action.like.${p}`).join(","));
    if (from) q = q.gte("created_at", new Date(from + "T00:00:00").toISOString());
    if (to) q = q.lte("created_at", new Date(to + "T23:59:59").toISOString());
    const r = await q.order("created_at", { ascending: false }).range(start, start + PAGE - 1);
    setBusy(false);
    if (r.error) { setErr(r.error.message); setRows((s) => s ?? null); return; }
    setRows((s) => (start === 0 ? r.data : [...(s || []), ...r.data])); setMore(r.data.length === PAGE);
    const ids = [...new Set(r.data.map((x) => x.user_id).filter(Boolean))];
    if (ids.length) { const p = await supabase.from("profiles").select("id,full_name").in("id", ids); setNames((m) => { const n = { ...m }; (p.data || []).forEach((x) => { n[x.id] = x.full_name; }); return n; }); }
  }, [supabase, g, from, to]);
  useEffect(() => { setRows(undefined); load(0); }, [load]);
  const LBL = { all: ["الكل", "All"], staff: ["الموظفون", "Staff"], roles: ["الأدوار", "Roles"], departments: ["الأقسام", "Departments"], assistants: ["المساعدون", "Assistants"], points: ["النقاط", "Points"], permissions: ["الصلاحيات", "Permissions"], accounts: ["حالات الحسابات", "Account status"] };
  return (<>
    <div className="zp-filters">
      <select className="z-input" value={g} onChange={(e) => setG(e.target.value)} aria-label={tx("نوع السجل", "Log type")}>{Object.keys(GROUPS).map((k) => <option key={k} value={k}>{LBL[k][lang === "en" ? 1 : 0]}</option>)}</select>
      <input className="z-input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label={tx("من تاريخ", "From date")} />
      <input className="z-input" type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label={tx("إلى تاريخ", "To date")} />
    </div>
    <p className="zs-note">{tx("سجل حقيقي من الخادم: كل عملية في هذا المركز تُسجَّل بفاعلها وسببها وقيمتها قبل/بعد.", "Real server log: every operation in this center is recorded with its actor, reason and before/after values.")}</p>
    {err ? <ErrorBox message={err} onRetry={() => load(0)} /> : rows === undefined ? <Skeleton h={120} /> : rows === null ? <Empty>{tx("لا تملك صلاحية عرض سجل التدقيق.", "No permission to view the audit log.")}</Empty>
      : rows.length === 0 ? <Empty>{tx("لا سجلات.", "No entries.")}</Empty> : rows.map((x) => <AuditRow key={x.id} x={x} name={names[x.user_id]} />)}
    {more && rows && rows.length > 0 && <button className="zp-btn ghost" style={{ marginTop: 8 }} disabled={busy} onClick={() => load(rows.length)}>{tx("تحميل المزيد", "Load more")}</button>}
  </>);
}
