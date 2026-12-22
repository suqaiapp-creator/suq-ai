"use client";
import { useRef, useState } from "react";
import { useAdminLang } from "../../../lib/admin/i18n";
import { useTx } from "../../../lib/admin/tx";
import { callPoints, errText } from "../../../lib/admin/points-ui";
import { fmtNum } from "../../../lib/admin/format";
import { Modal } from "../ui";

/* إضافة/خصم نقاط عبر المسار الآمن (request_points_adjustment). المفتاح الثابت يُبقى عند فشل الشبكة فقط. */
export default function AdjustModal({ target, direction: dir0, me, perm, onClose, onDone }) {
  const { lang } = useAdminLang(); const tx = useTx();
  const [direction, setDirection] = useState(dir0); const [amount, setAmount] = useState(""); const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false); const [res, setRes] = useState(null);
  const key = useRef(null);
  const n = Number(amount); const valid = Number.isFinite(n) && n > 0 && n <= 1e9 && reason.trim().length >= 10;
  const mode = me.isSuper ? tx("مباشر دون سقف إلزامي (مع التدقيق)", "Direct, no mandatory cap (audited)") : ({ denied: tx("ممنوع", "Denied"), approval: tx("يحتاج موافقة", "Needs approval"), direct: tx("مباشر", "Direct") })[direction === "add" ? perm?.add_mode || "denied" : perm?.deduct_mode || "denied"];
  const self = target.id === me.id;
  async function submit() {
    setBusy(true); setRes(null);
    if (!key.current) key.current = crypto.randomUUID();
    const r = await callPoints("adjust", { target_user_id: target.id, direction, amount: n, reason: reason.trim(), idempotency_key: key.current, metadata: { ui_action: "admin_points_center" } });
    setBusy(false);
    if (r.network) { setRes({ bad: true, text: tx("تعذر الاتصال. أعد المحاولة: لن تتكرر العملية.", "Connection failed. Retry: the operation will not be duplicated.") }); return; }
    const d = r.data;
    if (!r.httpOk) { setRes({ bad: true, text: errText(d.code, lang, d.error) }); return; } // المفتاح يبقى: إعادة المحاولة آمنة
    key.current = null;
    if (d.ok !== true) { setRes({ bad: true, text: errText(d.code, lang, d.error) }); return; }
    setRes({ ok: true, text: d.status === "pending" ? tx("أُرسل الطلب للموافقة (صالح 7 أيام).", "Sent for approval (valid 7 days).") : tx(`تم التنفيذ. الرصيد: ${fmtNum(d.balance_before, lang)} ← ${fmtNum(d.balance_after, lang)}`, `Done. Balance: ${fmtNum(d.balance_before, lang)} → ${fmtNum(d.balance_after, lang)}`) });
    onDone && onDone();
  }
  return (
    <Modal title={tx("تعديل نقاط التاجر", "Adjust merchant points")} onClose={() => !busy && onClose()}>
      <p style={{ margin: "0 0 8px", fontSize: 15 }}><b dir="auto">{target.name || "—"}</b> · {tx("الرصيد", "Balance")}: <b>{fmtNum(target.balance, lang)}</b></p>
      {self && <div className="zp-err" style={{ marginBottom: 8 }}>{tx("هذا رصيدك الشخصي: يُنفَّذ وفق النظام المعتمد مع التدقيق.", "This is your own balance: handled per the approved system, audited.")}</div>}
      <div className="zp-chips" role="group" style={{ marginBottom: 8 }}>
        {[["add", tx("إضافة", "Add")], ["deduct", tx("خصم", "Deduct")]].map(([k, l]) => <button key={k} aria-pressed={direction === k} onClick={() => !res?.ok && setDirection(k)}>{l}</button>)}
      </div>
      <p style={{ fontSize: 13, margin: "0 0 8px", color: "#4A6554" }}>{tx("وضعك:", "Your mode:")} <b>{mode}</b></p>
      <label className="z-label" htmlFor="pa-amt" style={{ marginTop: 0 }}>{tx("عدد النقاط", "Points")}</label>
      <input id="pa-amt" className="z-input" type="number" inputMode="decimal" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} disabled={busy || res?.ok} />
      <label className="z-label" htmlFor="pa-reason">{tx("السبب (10 إلى 500 حرف)", "Reason (10 to 500 characters)")}</label>
      <textarea id="pa-reason" className="zp-ta" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} disabled={busy || res?.ok} />
      <p style={{ fontSize: 12.5, color: "#4A6554", margin: "4px 0 10px" }}>{tx("يُسجَّل السبب ومن نفّذ في سجل التدقيق. كل محاولة لها مفتاح ثابت يمنع التكرار.", "The reason and actor are audited. Each attempt has a fixed key that prevents duplicates.")}</p>
      {res && <div className="zp-err" role="status" style={res.ok ? { background: "#DCFCE7", color: "#166534", marginBottom: 10 } : { marginBottom: 10 }}>{res.text}</div>}
      <div style={{ display: "flex", gap: 8 }}>
        {!res?.ok && <button className="zp-btn" disabled={busy || !valid} onClick={submit}>{busy ? tx("جارٍ التنفيذ…", "Working…") : tx("تأكيد", "Confirm")}</button>}
        <button className="zp-btn ghost" disabled={busy} onClick={onClose}>{res?.ok ? tx("إغلاق", "Close") : tx("إلغاء", "Cancel")}</button>
      </div>
    </Modal>
  );
}
