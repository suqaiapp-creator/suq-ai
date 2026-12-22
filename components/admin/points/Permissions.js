"use client";
import { useCallback, useEffect, useState } from "react";
import { useAdminLang } from "../../../lib/admin/i18n";
import { useTx } from "../../../lib/admin/tx";
import { fmtDate, fmtNum } from "../../../lib/admin/format";
import { callPoints, errText } from "../../../lib/admin/points-ui";
import { ErrorBox, Empty, Skeleton, Card, Modal } from "../ui";

export default function Permissions({ supabase }) {
  const { lang } = useAdminLang(); const tx = useTx();
  const MODE = { denied: tx("ممنوع", "Denied"), approval: tx("يحتاج موافقة", "Needs approval"), direct: tx("مباشر", "Direct") };
  const [rows, setRows] = useState(null); const [err, setErr] = useState(""); const [edit, setEdit] = useState(null); const [note, setNote] = useState("");
  const load = useCallback(async () => {
    setErr("");
    const [a, p] = await Promise.all([supabase.from("admins").select("user_id,status"), supabase.from("admin_points_permissions").select("*")]);
    if (p.error) { setErr(p.error.message); return; }
    const ids = [...new Set([...(a.data || []).map((x) => x.user_id), ...(p.data || []).map((x) => x.admin_user_id)])];
    const names = {}; if (ids.length) { const n = await supabase.from("profiles").select("id,full_name,account_status,is_super_admin").in("id", ids); (n.data || []).forEach((x) => { names[x.id] = x; }); }
    const pm = {}; (p.data || []).forEach((x) => { pm[x.admin_user_id] = x; });
    const am = {}; (a.data || []).forEach((x) => { am[x.user_id] = x; });
    setRows(ids.filter((id) => !names[id]?.is_super_admin).map((id) => ({ id, name: names[id]?.full_name, acct: names[id]?.account_status, adminStatus: am[id]?.status, perm: pm[id] || null })));
    setNote(a.error ? tx("تعذر قراءة قائمة الموظفين (admins): تظهر فقط الحسابات التي لها صلاحية نقاط مسجلة.", "Could not read the staff list (admins): only accounts with a recorded points permission are shown.") : "");
  }, [supabase]);
  useEffect(() => { load(); }, [load]);
  return (
    <>
      <div className="zp-err" style={{ background: "#FFF9E8", color: "#5C4500", marginBottom: 12 }}>{tx("السوبر أدمن لا سقف إدارياً إلزامياً عليه (مع التدقيق). هنا صلاحيات الموظفين فقط. لا يتغير دخول الموظفين للوحة الإدارة قبل B5.", "Super Admin has no mandatory cap (audited). This tab manages staff only. Staff access to the admin panel does not change before B5.")}</div>
      {note && <p style={{ fontSize: 13, color: "#7A5200" }}>{note}</p>}
      {err ? <ErrorBox message={err} onRetry={load} /> : rows == null ? <Skeleton h={120} /> : rows.length === 0 ? <Empty>{tx("لا يوجد موظفون أو صلاحيات نقاط مسجلة.", "No staff or recorded points permissions.")}</Empty> : rows.map((r) => (
        <Card key={r.id} title={<span dir="auto">{r.name || "—"}</span>} action={<button className="zp-btn ghost" style={{ minHeight: 40 }} onClick={() => setEdit(r)}>{tx("تعديل الصلاحيات", "Edit permissions")}</button>}>
          {!r.perm ? <p style={{ margin: 0, fontSize: 14 }}>{tx("لا صلاحيات نقاط (ممنوع افتراضياً).", "No points permissions (denied by default).")}</p> : (
            <>
              <div className="zp-info"><span>{tx("الإضافة", "Add")}</span><b>{MODE[r.perm.add_mode]} · {tx("للعملية", "per op")}: {r.perm.add_per_op_cap == null ? "—" : fmtNum(r.perm.add_per_op_cap, lang)} · {tx("يومياً", "daily")}: {r.perm.add_daily_cap == null ? "—" : fmtNum(r.perm.add_daily_cap, lang)}</b></div>
              <div className="zp-info"><span>{tx("الخصم", "Deduct")}</span><b>{MODE[r.perm.deduct_mode]} · {tx("للعملية", "per op")}: {r.perm.deduct_per_op_cap == null ? "—" : fmtNum(r.perm.deduct_per_op_cap, lang)} · {tx("يومياً", "daily")}: {r.perm.deduct_daily_cap == null ? "—" : fmtNum(r.perm.deduct_daily_cap, lang)}</b></div>
              <div className="zp-info"><span>{tx("آخر تحديث", "Updated")}</span><b><bdi>{fmtDate(r.perm.updated_at, lang)}</bdi></b></div>
              {r.perm.note && <div className="zp-info"><span>{tx("ملاحظة", "Note")}</span><b dir="auto">{r.perm.note}</b></div>}
            </>
          )}
          {r.adminStatus && r.adminStatus !== "active" && <p style={{ fontSize: 12.5, color: "#9A1F18", margin: "6px 0 0" }}>{tx("حساب الموظف غير نشط في جدول المشرفين.", "Staff account is not active in the admins table.")}</p>}
        </Card>
      ))}
      {edit && <PointsPermEdit r={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); load(); }} />}
    </>
  );
}
export function PointsPermEdit({ r, onClose, onDone }) {
  const { lang } = useAdminLang(); const tx = useTx();
  const p = r.perm || {};
  const [v, setV] = useState({ add_mode: p.add_mode || "denied", deduct_mode: p.deduct_mode || "denied", add_per_op_cap: p.add_per_op_cap ?? "", add_daily_cap: p.add_daily_cap ?? "", deduct_per_op_cap: p.deduct_per_op_cap ?? "", deduct_daily_cap: p.deduct_daily_cap ?? "", note: p.note || "" });
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const cap = (x) => (x === "" || x == null ? null : Number(x));
  const caps = ["add_per_op_cap", "add_daily_cap", "deduct_per_op_cap", "deduct_daily_cap"].map((k) => cap(v[k]));
  const badCap = caps.some((c) => c !== null && !(Number.isFinite(c) && c > 0 && c <= 1e9));
  async function save(revoke) {
    setBusy(true); setMsg(null);
    const body = revoke ? { admin_user_id: r.id, add_mode: "denied", deduct_mode: "denied", add_per_op_cap: null, add_daily_cap: null, deduct_per_op_cap: null, deduct_daily_cap: null, can_self_adjust: false, note: "revoked" }
      : { admin_user_id: r.id, add_mode: v.add_mode, deduct_mode: v.deduct_mode, add_per_op_cap: caps[0], add_daily_cap: caps[1], deduct_per_op_cap: caps[2], deduct_daily_cap: caps[3], can_self_adjust: false, note: v.note.trim() };
    const res = await callPoints("permissions", body); setBusy(false);
    if (res.network) { setMsg(tx("تعذر الاتصال.", "Connection failed.")); return; }
    if (!res.httpOk || res.data?.ok !== true) { setMsg(errText(res.data?.code, lang, res.data?.error)); return; }
    onDone();
  }
  const Sel = ({ k }) => <select className="z-input" value={v[k]} onChange={set(k)}><option value="denied">{tx("ممنوع", "Denied")}</option><option value="approval">{tx("يحتاج موافقة", "Needs approval")}</option><option value="direct">{tx("مباشر", "Direct")}</option></select>;
  const Num = ({ k, l }) => <label style={{ display: "block", fontSize: 13 }}>{l}<input className="z-input" type="number" min="0" inputMode="decimal" value={v[k]} onChange={set(k)} placeholder={tx("بلا حد", "No limit")} /></label>;
  return (
    <Modal title={tx("صلاحيات النقاط", "Points permissions")} onClose={() => !busy && onClose()}>
      <p style={{ margin: "0 0 8px" }} dir="auto"><b>{r.name}</b></p>
      <div className="zp-grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <div><b>{tx("الإضافة", "Add")}</b><Sel k="add_mode" /><Num k="add_per_op_cap" l={tx("سقف العملية", "Per-op cap")} /><Num k="add_daily_cap" l={tx("السقف اليومي", "Daily cap")} /></div>
        <div><b>{tx("الخصم", "Deduct")}</b><Sel k="deduct_mode" /><Num k="deduct_per_op_cap" l={tx("سقف العملية", "Per-op cap")} /><Num k="deduct_daily_cap" l={tx("السقف اليومي", "Daily cap")} /></div>
      </div>
      <label className="z-label">{tx("ملاحظة (اختياري)", "Note (optional)")}</label><textarea className="zp-ta" style={{ minHeight: 60 }} maxLength={500} value={v.note} onChange={set("note")} />
      <p style={{ fontSize: 12.5, color: "#4A6554" }}>{tx("الحدود اليومية بتوقيت دبي. تعديل الموظف لرصيده الشخصي ممنوع. الأوضاع والحدود تُفرض في قاعدة البيانات.", "Daily caps use Dubai time. Staff cannot adjust their own balance. Modes and caps are enforced in the database.")}</p>
      {msg && <div className="zp-err" role="alert" style={{ marginBottom: 8 }}>{msg}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="zp-btn" disabled={busy || badCap} onClick={() => save(false)}>{busy ? "…" : tx("حفظ", "Save")}</button>
        <button className="zp-btn ghost" style={{ color: "#9A1F18" }} disabled={busy} onClick={() => save(true)}>{tx("إلغاء كل الصلاحيات", "Revoke all")}</button>
        <button className="zp-btn ghost" disabled={busy} onClick={onClose}>{tx("رجوع", "Back")}</button>
      </div>
    </Modal>
  );
}
