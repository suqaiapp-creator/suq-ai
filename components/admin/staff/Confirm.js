"use client";
import { useState } from "react";
import { useAdminLang } from "../../../lib/admin/i18n";
import { useTx } from "../../../lib/admin/tx";
import { Modal } from "../ui";
import { errMsg } from "../../../lib/admin/staff-api";

/* نافذة تأكيد موحّدة لكل عملية كتابة: ملخص التغييرات + سبب إلزامي (5 أحرف فأكثر) + تنفيذ + تقرير صادق عن الخطوات الناجحة/الفاشلة.
   run(reason) ← {ok, done, failed, error}. عند النجاح يُستدعى onDone (يعيد تحميل البيانات من الخادم ويغلق). */
export default function Confirm({ title, lines = [], danger, run, onDone, onClose }) {
  const { lang } = useAdminLang(); const tx = useTx();
  const [reason, setReason] = useState(""); const [busy, setBusy] = useState(false); const [res, setRes] = useState(null);
  const ok = reason.trim().length >= 5 && reason.trim().length <= 500;
  async function go() {
    setBusy(true); setRes(null);
    let r; try { r = await run(reason.trim()); } catch (e) { r = { ok: false, done: [], failed: null, error: { message: String(e?.message || e) } }; }
    setBusy(false);
    if (r.ok) onDone && onDone(r); else { setRes(r); onDone && r.done?.length && onDone(r, true); }
  }
  return (
    <Modal title={title} onClose={() => !busy && onClose()}>
      <ul className="zs-cl" style={{ margin: "0 0 10px", paddingInlineStart: 18, fontSize: 14 }}>{lines.map((l, i) => <li key={i} dir="auto">{l}</li>)}</ul>
      {danger && <div className="zp-err zs-warn" style={{ marginBottom: 8 }}>{danger}</div>}
      <label className="z-label" style={{ marginTop: 0 }} htmlFor="zs-reason">{tx("السبب (إلزامي، يُسجَّل في التدقيق)", "Reason (required, written to the audit log)")}</label>
      <textarea id="zs-reason" className="zp-ta" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} dir="auto" style={{ minHeight: 72 }} disabled={busy} />
      {res && <div className="zp-err" role="alert" style={{ marginTop: 8 }}>
        {res.done?.length > 0 && <div>{tx("نُفِّذ قبل الفشل: ", "Applied before the failure: ")}{res.done.join("، ")}</div>}
        <div>{res.failed ? <b>{res.failed}: </b> : null}{errMsg(res.error, lang)}</div>
        {res.done?.length > 0 && <div>{tx("ما نُفِّذ لا يُتراجع عنه تلقائياً؛ راجع الحالة المحدَّثة ثم أعد ما تبقى.", "Applied steps are not rolled back automatically; review the refreshed state and redo the rest.")}</div>}
      </div>}
      <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
        <button className="zp-btn" disabled={!ok || busy} onClick={go}>{busy ? tx("جارٍ التنفيذ…", "Working…") : tx("تأكيد وتنفيذ", "Confirm & apply")}</button>
        <button className="zp-btn ghost" disabled={busy} onClick={onClose}>{tx("إلغاء", "Cancel")}</button>
      </div>
    </Modal>
  );
}
