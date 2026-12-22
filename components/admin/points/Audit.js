"use client";
import { useCallback, useEffect, useState } from "react";
import { useAdminLang } from "../../../lib/admin/i18n";
import { useTx } from "../../../lib/admin/tx";
import { fmtDate, fmtNum } from "../../../lib/admin/format";
import { Card, Empty, Skeleton } from "../ui";
import Icon from "../../Icon";

const AL = { points_adjustment_executed: ["تعديل نقاط منفَّذ", "Points adjustment executed"], points_adjustment_requested: ["طلب تعديل نقاط", "Points adjustment requested"], points_adjustment_rejected: ["رفض طلب", "Request rejected"], points_adjustment_cancelled: ["إلغاء طلب", "Request cancelled"], points_adjustment_expired: ["انتهاء طلب", "Request expired"], points_adjustment_failed: ["فشل تنفيذ", "Execution failed"], points_adjustment_denied: ["محاولة مرفوضة", "Denied attempt"], admin_points_permissions_changed: ["تغيير صلاحيات نقاط", "Points permissions changed"] };
export default function Audit({ supabase }) {
  const { lang } = useAdminLang(); const tx = useTx();
  const [logs, setLogs] = useState(null); const [ledger, setLedger] = useState(null); const [names, setNames] = useState({}); const [more, setMore] = useState(true);
  const loadLedger = useCallback(async (from) => {
    const r = await supabase.from("point_transactions").select("id,user_id,type,amount,balance_before,balance_after,description,metadata,created_at").eq("operation", "admin_adjustment").order("created_at", { ascending: false }).range(from, from + 9);
    if (r.error) { setLedger((s) => s || null); return; }
    setLedger((s) => (from === 0 ? r.data : [...(s || []), ...r.data])); setMore(r.data.length === 10);
    const ids = [...new Set(r.data.flatMap((x) => [x.user_id, x.metadata?.admin_id, x.metadata?.approved_by]).filter(Boolean))];
    if (ids.length) { const p = await supabase.from("profiles").select("id,full_name").in("id", ids); setNames((m) => { const n = { ...m }; (p.data || []).forEach((x) => { n[x.id] = x.full_name; }); return n; }); }
  }, [supabase]);
  useEffect(() => {
    loadLedger(0);
    supabase.from("activity_logs").select("id,user_id,action,description,created_at").or("action.like.points_adjustment_%,action.eq.admin_points_permissions_changed").order("created_at", { ascending: false }).limit(15).then((r) => setLogs(r.error ? null : r.data));
  }, [loadLedger, supabase]);
  const nm = (id) => (id ? names[id] || tx("مستخدم", "User") : "—");
  return (
    <div className="zp-grid zp-2">
      <Card title={tx("السجل المالي لتعديلات الإدارة", "Ledger of admin adjustments")}>
        {ledger === undefined || (ledger === null && logs === undefined) ? <Skeleton h={100} /> : ledger === null ? <Empty>{tx("لا تملك صلاحية عرض السجل.", "No permission to view the ledger.")}</Empty> : ledger.length === 0 ? <Empty>{tx("لا تعديلات إدارية مسجلة.", "No admin adjustments recorded.")}</Empty> : (
          <>
            {ledger.map((x) => (
              <div key={x.id} className="zp-row" style={{ alignItems: "flex-start" }}><span className="ic"><Icon name="shield" size={18} /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ color: x.type === "debit" ? "#9A1F18" : "#166534" }}><bdi dir="ltr">{x.type === "debit" ? "−" : "+"}{fmtNum(x.amount, lang)}</bdi></b> <span dir="auto">→ {nm(x.user_id)}</span>
                  <small dir="auto" style={{ display: "block" }}>{x.description}</small>
                  <small style={{ display: "block" }}>{tx("نفّذ", "By")}: <bdi>{nm(x.metadata?.admin_id)}</bdi>{x.metadata?.approved_by ? <> · {tx("وافق", "Approved")}: <bdi>{nm(x.metadata.approved_by)}</bdi></> : null}</small>
                  <small style={{ display: "block" }}>{x.balance_before != null ? <><bdi dir="ltr">{fmtNum(x.balance_before, lang)} → {fmtNum(x.balance_after, lang)}</bdi> · </> : ""}<bdi>{fmtDate(x.created_at, lang)}</bdi></small>
                </span></div>
            ))}
            {more && <button className="zp-btn ghost" style={{ marginTop: 8 }} onClick={() => loadLedger(ledger.length)}>{tx("تحميل المزيد", "Load more")}</button>}
          </>
        )}
        <p style={{ fontSize: 12.5, color: "#4A6554", margin: "8px 0 0" }}>{tx("الدفتر إلحاقي فقط: التعديل والحذف مرفوضان في قاعدة البيانات.", "The ledger is append-only: updates and deletes are rejected by the database.")}</p>
      </Card>
      <Card title={tx("سجل التدقيق (طلبات وصلاحيات)", "Audit log (requests & permissions)")}>
        {logs === undefined ? <Skeleton h={100} /> : logs == null ? <Empty>{tx("لا تملك صلاحية عرض سجل التدقيق.", "No permission to view the audit log.")}</Empty> : logs.length === 0 ? <Empty>{tx("لا سجلات.", "No entries.")}</Empty> : logs.map((x) => (
          <div key={x.id} className="zp-row"><span className="ic"><Icon name="doc" size={18} /></span><span style={{ flex: 1, minWidth: 0 }}><b>{(AL[x.action] || [x.action, x.action])[lang === "en" ? 1 : 0]}</b><small dir="auto" style={{ display: "block" }}>{nm(x.user_id)} · <bdi>{fmtDate(x.created_at, lang)}</bdi></small></span></div>
        ))}
      </Card>
    </div>
  );
}
