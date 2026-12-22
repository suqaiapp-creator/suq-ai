"use client";
import { useEffect, useState } from "react";
import { useAdminLang } from "../../../lib/admin/i18n";
import { useTx } from "../../../lib/admin/tx";
import { fmtNum } from "../../../lib/admin/format";
import { ErrorBox, Empty, Skeleton, StatusBadge } from "../ui";

export default function Prices({ supabase }) {
  const { lang } = useAdminLang(); const tx = useTx();
  const [rows, setRows] = useState(null); const [err, setErr] = useState("");
  useEffect(() => { supabase.from("point_operations").select("*").order("created_at", { ascending: true }).then((r) => (r.error ? setErr(r.error.message) : setRows(r.data || []))); }, [supabase]);
  if (err) return <ErrorBox message={err} />;
  if (!rows) return <Skeleton h={140} />;
  const hasProv = rows.some((r) => r.provider);
  return (
    <>
      <div className="zp-err" style={{ background: "#FFF9E8", color: "#5C4500", marginBottom: 12 }}>{tx("عرض فقط: لا تعديل للأسعار من هنا. صلاحيات الكتابة المباشرة على الأسعار مغلقة أمنياً، وأي تعديل مستقبلي يحتاج دالة آمنة معتمدة بموافقة منفصلة.", "Read-only: prices cannot be edited here. Direct write access to prices is closed for security; any future edit needs an approved secure function with separate approval.")}</div>
      {rows.length === 0 ? <Empty>{tx("لا توجد عمليات.", "No operations.")}</Empty> : (
        <div className="zp-tw"><table className="zp-t zp-rt">
          <thead><tr><th>{tx("العملية", "Operation")}</th><th>{tx("المفتاح", "Key")}</th><th>{tx("التكلفة (نقاط)", "Cost (pts)")}</th><th>{tx("النوع", "Type")}</th><th>{tx("الحالة", "Status")}</th>{hasProv && <th>{tx("المزوّد", "Provider")}</th>}</tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}><td dir="auto"><b>{r.name}</b>{r.description ? <div style={{ fontSize: 12.5, color: "#4A6554" }} dir="auto">{r.description}</div> : null}</td>
              <td data-l={tx("المفتاح", "Key")}><bdi style={{ fontSize: 12.5 }}>{r.operation_key}</bdi></td><td data-l={tx("التكلفة (نقاط)", "Cost (pts)")}><b>{fmtNum(r.points_cost, lang)}</b></td>
              <td data-l={tx("النوع", "Type")}>{Number(r.points_cost) === 0 ? <span className="z-badge">{tx("مجانية", "Free")}</span> : <span className="z-badge z-badge-warn">{tx("بنقاط", "Paid in points")}</span>}</td>
              <td data-l={tx("الحالة", "Status")}><StatusBadge status={r.status === "active" ? "active" : "info"} label={r.status === "active" ? tx("نشطة", "Active") : r.status === "inactive" ? tx("متوقفة", "Inactive") : r.status || "—"} /></td>{hasProv && <td>{r.provider || "—"}</td>}</tr>))}</tbody></table></div>
      )}
      {!hasProv && <p style={{ fontSize: 12.5, color: "#4A6554" }}>{tx("المزوّد غير مسجّل في جدول العمليات حالياً، لذلك لا يُعرض.", "The provider is not recorded in the operations table, so it is not shown.")}</p>}
    </>
  );
}
