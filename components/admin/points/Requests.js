"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAdminLang } from "../../../lib/admin/i18n";
import { useTx } from "../../../lib/admin/tx";
import { fmtDate, fmtNum } from "../../../lib/admin/format";
import { callPoints, errText } from "../../../lib/admin/points-ui";
import { ErrorBox, Empty, Skeleton, Pager, StatusBadge, Modal } from "../ui";

const PAGE = 10;
const TONE = { pending: "pending", executed: "completed", rejected: "failed", expired: "blocked", cancelled: "info", failed: "failed" };
export default function Requests({ supabase, me, onChanged }) {
  const { lang } = useAdminLang(); const tx = useTx();
  const L = { pending: tx("معلق", "Pending"), executed: tx("مقبول/منفَّذ", "Accepted/executed"), rejected: tx("مرفوض", "Rejected"), expired: tx("منتهٍ", "Expired"), cancelled: tx("ملغى", "Cancelled"), failed: tx("فشل", "Failed") };
  const [f, setF] = useState("pending"); const [page, setPage] = useState(1);
  const [rows, setRows] = useState(null); const [total, setTotal] = useState(0); const [names, setNames] = useState({}); const [txm, setTxm] = useState({}); const [err, setErr] = useState("");
  const [dec, setDec] = useState(null); const seq = useRef(0);
  const load = useCallback(async () => {
    const my = ++seq.current; setErr(""); setRows(null);
    const nowIso = new Date().toISOString();
    let qb = supabase.from("points_adjustment_requests").select("*", { count: "exact" });
    // «منتهٍ» = status expired أو معلق تجاوز موعده؛ «معلق» = معلق لم ينتهِ
    if (f === "pending") qb = qb.eq("status", "pending").gt("expires_at", nowIso);
    else if (f === "expired") qb = qb.or(`status.eq.expired,and(status.eq.pending,expires_at.lte.${nowIso})`);
    else qb = qb.eq("status", f);
    const r = await qb.order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
    if (my !== seq.current) return;
    if (r.error) { setErr(r.error.message); return; }
    setRows(r.data || []); setTotal(r.count ?? 0);
    const ids = [...new Set((r.data || []).flatMap((x) => [x.requester_id, x.decided_by, x.target_user_id]).filter(Boolean))];
    if (ids.length) { const p = await supabase.from("profiles").select("id,full_name").in("id", ids); const m = {}; (p.data || []).forEach((x) => { m[x.id] = x.full_name; }); setNames(m); }
    const tids = (r.data || []).map((x) => x.transaction_id).filter(Boolean);
    if (tids.length) { const t = await supabase.from("point_transactions").select("id,balance_before,balance_after").in("id", tids); const m = {}; (t.data || []).forEach((x) => { m[x.id] = x; }); setTxm(m); }
  }, [supabase, f, page]);
  useEffect(() => { load(); }, [load]);
  const nm = (id) => (id ? names[id] || tx("مستخدم", "User") : "—");
  const shown = (x) => (x.status === "pending" && new Date(x.expires_at) <= new Date() ? "expired" : x.status);
  const FILTERS = ["pending", "executed", "rejected", "expired", "cancelled", "failed"];
  return (
    <>
      <div className="zp-chips" role="group" style={{ marginBottom: 12, flexWrap: "wrap" }}>{FILTERS.map((k) => <button key={k} aria-pressed={f === k} onClick={() => { setF(k); setPage(1); }}>{L[k]}</button>)}</div>
      {err ? <ErrorBox message={err} onRetry={load} /> : rows == null ? <Skeleton h={140} /> : rows.length === 0 ? <Empty>{tx("لا توجد طلبات في هذه الحالة.", "No requests in this status.")}</Empty> : (
        <>
          {rows.map((x) => {
            const st = shown(x); const t = txm[x.transaction_id];
            const canDecide = st === "pending" && x.mode_at_request === "approval" && x.requester_id !== me.id;
            const canCancel = st === "pending" && x.requester_id === me.id;
            return (
              <div key={x.id} className="zp-card" style={{ marginBottom: 10 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <b style={{ fontSize: 16, color: x.direction === "deduct" ? "#9A1F18" : "#166534" }}><bdi dir="ltr">{x.direction === "deduct" ? "−" : "+"}{fmtNum(x.amount, lang)}</bdi></b>
                  <span dir="auto">→ <b>{nm(x.target_user_id)}</b></span><span style={{ flex: 1 }} /><StatusBadge status={TONE[st]} label={L[st]} />
                </div>
                <div className="zp-info"><span>{tx("السبب", "Reason")}</span><b dir="auto">{x.reason}</b></div>
                <div className="zp-info"><span>{tx("طلبه", "Requested by")}</span><b dir="auto">{nm(x.requester_id)} · <bdi>{fmtDate(x.created_at, lang)}</bdi></b></div>
                {x.decided_by && <div className="zp-info"><span>{tx("قرّر/وافق", "Decided by")}</span><b dir="auto">{nm(x.decided_by)} · <bdi>{fmtDate(x.decided_at, lang)}</bdi></b></div>}
                {x.decision_note && <div className="zp-info"><span>{tx("ملاحظة القرار", "Decision note")}</span><b dir="auto">{x.decision_note}</b></div>}
                {t && <div className="zp-info"><span>{tx("الرصيد قبل/بعد", "Balance before/after")}</span><b><bdi dir="ltr">{fmtNum(t.balance_before, lang)} → {fmtNum(t.balance_after, lang)}</bdi></b></div>}
                {x.failure_code && <div className="zp-info"><span>{tx("سبب الفشل", "Failure")}</span><b>{errText(x.failure_code, lang, x.failure_code)}</b></div>}
                <div className="zp-info"><span>{tx("الوضع / الانتهاء", "Mode / expires")}</span><b>{({ approval: tx("بموافقة", "Approval"), direct: tx("مباشر", "Direct"), super_admin: tx("سوبر أدمن", "Super Admin") })[x.mode_at_request] || x.mode_at_request} · <bdi>{fmtDate(x.expires_at, lang)}</bdi></b></div>
                {(canDecide || canCancel) && <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                  {canDecide && <><button className="zp-btn" onClick={() => setDec({ x, d: "approve" })}>{tx("موافقة", "Approve")}</button><button className="zp-btn ghost" style={{ color: "#9A1F18" }} onClick={() => setDec({ x, d: "reject" })}>{tx("رفض", "Reject")}</button></>}
                  {canCancel && <button className="zp-btn ghost" onClick={() => setDec({ x, d: "cancel" })}>{tx("إلغاء الطلب", "Cancel request")}</button>}
                </div>}
              </div>
            );
          })}
          <Pager page={page} pages={Math.ceil(total / PAGE)} total={total} onPage={setPage} />
        </>
      )}
      {dec && <Decide dec={dec} onClose={() => setDec(null)} onDone={() => { setDec(null); load(); onChanged && onChanged(); }} />}
    </>
  );
}
function Decide({ dec, onClose, onDone }) {
  const { lang } = useAdminLang(); const tx = useTx();
  const [note, setNote] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(null);
  const title = { approve: tx("تأكيد الموافقة", "Confirm approval"), reject: tx("تأكيد الرفض", "Confirm rejection"), cancel: tx("تأكيد الإلغاء", "Confirm cancellation") }[dec.d];
  async function go() {
    setBusy(true); setMsg(null);
    const body = dec.d === "cancel" ? { request_id: dec.x.id } : { request_id: dec.x.id, decision: dec.d, note: note.trim() };
    const r = await callPoints(dec.d === "cancel" ? "cancel" : "decide", body); setBusy(false);
    if (r.network) { setMsg(tx("تعذر الاتصال. أعد المحاولة.", "Connection failed. Retry.")); return; }
    if (!r.httpOk || r.data?.ok !== true) { setMsg(errText(r.data?.code, lang, r.data?.error)); return; }
    onDone();
  }
  return (
    <Modal title={title} onClose={() => !busy && onClose()}>
      <p style={{ margin: "0 0 8px" }}><b><bdi dir="ltr">{dec.x.direction === "deduct" ? "−" : "+"}{fmtNum(dec.x.amount, lang)}</bdi></b> · <span dir="auto">{dec.x.reason}</span></p>
      {dec.d !== "cancel" && <><label className="z-label" htmlFor="dn" style={{ marginTop: 0 }}>{tx("السبب/الملاحظة (اختياري، حتى 500 حرف)", "Reason/note (optional, up to 500)")}</label>
        <textarea id="dn" className="zp-ta" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></>}
      {msg && <div className="zp-err" role="alert" style={{ margin: "8px 0" }}>{msg}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}><button className="zp-btn" disabled={busy} onClick={go}>{busy ? "…" : tx("تأكيد", "Confirm")}</button><button className="zp-btn ghost" disabled={busy} onClick={onClose}>{tx("رجوع", "Back")}</button></div>
    </Modal>
  );
}
