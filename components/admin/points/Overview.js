"use client";
import { useEffect, useMemo, useState } from "react";
import { useAdminLang } from "../../../lib/admin/i18n";
import { useTx } from "../../../lib/admin/tx";
import { fmtNum } from "../../../lib/admin/format";
import { bucketKey, buckets, classifyTx, CLASS_LABEL, fetchAll } from "../../../lib/admin/points-ui";
import { Card, StatCard, ErrorBox, Empty, Skeleton, InteractiveBars } from "../ui";

export default function Overview({ supabase }) {
  const { lang } = useAdminLang(); const tx = useTx(); const locale = lang === "en" ? "en-US" : "ar-AE";
  const [bucket, setBucket] = useState("day");
  const [bal, setBal] = useState(null); const [txs, setTxs] = useState(null); const [err, setErr] = useState(""); const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    (async () => {
      const since = new Date(Date.now() - 365 * 864e5).toISOString();
      const [b, t, c] = await Promise.all([
        fetchAll(() => supabase.from("user_points").select("balance,total_earned,total_spent").order("user_id")),
        fetchAll(() => supabase.from("point_transactions").select("type,amount,operation,reference_type,provider,metadata,created_at").gte("created_at", since).order("created_at", { ascending: false })),
        supabase.from("user_points").select("user_id", { count: "exact", head: true }),
      ]);
      if (!live) return;
      if (b.error) { setErr(b.error.message); return; }
      setBal(b); setTxs(t.error ? { rows: null } : t); setN(c.count ?? b.rows.length);
    })();
    return () => { live = false; };
  }, [supabase]);

  const sums = useMemo(() => {
    if (!bal) return null;
    const s = { balance: 0, earned: 0, spent: 0 };
    bal.rows.forEach((r) => { s.balance += Number(r.balance) || 0; s.earned += Number(r.total_earned) || 0; s.spent += Number(r.total_spent) || 0; });
    return s;
  }, [bal]);
  const series = useMemo(() => {
    if (!txs?.rows) return null;
    const grant = buckets(bucket, lang), used = buckets(bucket, lang), ref = buckets(bucket, lang);
    const cls = {}; let refunded = 0;
    txs.rows.forEach((r) => {
      const k = bucketKey(r.created_at, bucket); const a = Number(r.amount) || 0; const c = classifyTx(r);
      if (r.type === "credit" && c !== "refund") { const x = grant.find((o) => o.key === k); if (x) x.value += a; }
      if (r.type === "debit") { const x = used.find((o) => o.key === k); if (x) x.value += a; }
      if (c === "refund") { const x = ref.find((o) => o.key === k); if (x) x.value += a; refunded += a; }
      cls[c] = cls[c] || { n: 0, amt: 0 }; cls[c].n++; cls[c].amt += a;
    });
    return { grant, used, ref, cls, refunded };
  }, [txs, bucket, lang]);

  if (err) return <ErrorBox message={err} />;
  const total = (a) => a.reduce((x, y) => x + y.value, 0);
  const loading = !bal;
  return (
    <>
      <div className="zp-grid zp-stats" style={{ gridTemplateColumns: "repeat(2,minmax(0,1fr))" }}>
        <StatCard icon="coins" label={tx("إجمالي أرصدة التجار", "Total merchant balances")} value={sums?.balance} loading={loading} gold sub={bal ? tx(`من ${fmtNum(n, lang)} حساب نقاط`, `across ${fmtNum(n, lang)} points accounts`) : null} />
        <StatCard icon="plus" label={tx("الممنوح تراكمياً", "Granted (all time)")} value={sums?.earned} loading={loading} />
        <StatCard icon="chart" label={tx("المستهلك تراكمياً", "Consumed (all time)")} value={sums?.spent} loading={loading} />
        <StatCard icon="refresh" label={tx("المستردّ (آخر 12 شهراً)", "Refunded (last 12 months)")} value={series?.refunded} loading={!txs} sub={txs && !txs.rows ? tx("غير متاح", "Unavailable") : null} />
      </div>
      {bal?.partial && <p style={{ fontSize: 12.5, color: "#7A5200" }}>{tx("الأرقام جزئية: عُرض أول 5000 حساب فقط.", "Figures are partial: only the first 5000 accounts were read.")}</p>}
      <div style={{ margin: "14px 0 8px", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <b>{tx("الفترة", "Period")}</b>
        <span className="zp-chips" role="group">{[["day", tx("يومي (30 يوماً)", "Daily (30 d)")], ["week", tx("أسبوعي (12 أسبوعاً)", "Weekly (12 w)")], ["month", tx("شهري (12 شهراً)", "Monthly (12 m)")]].map(([k, l]) => <button key={k} aria-pressed={bucket === k} onClick={() => setBucket(k)}>{l}</button>)}</span>
      </div>
      <div className="zp-grid zp-2">
        <Card title={tx("النقاط المستهلكة", "Points consumed")}>
          {!txs ? <Skeleton h={170} /> : !txs.rows ? <Empty>{tx("لا تملك صلاحية عرض الحركات.", "No permission to view transactions.")}</Empty> : total(series.used) === 0 ? <Empty>{tx("لا حركات استهلاك في هذه الفترة.", "No consumption in this period.")}</Empty> :
            <InteractiveBars key={"u" + bucket} data={series.used} label="consumed" unit={tx("نقطة", "pts")} locale={locale} />}
        </Card>
        <Card title={tx("النقاط الممنوحة", "Points granted")}>
          {!txs ? <Skeleton h={170} /> : !txs.rows ? <Empty>{tx("غير متاح", "Unavailable")}</Empty> : total(series.grant) === 0 ? <Empty>{tx("لا منح في هذه الفترة.", "No grants in this period.")}</Empty> :
            <InteractiveBars key={"g" + bucket} data={series.grant} label="granted" unit={tx("نقطة", "pts")} locale={locale} />}
        </Card>
      </div>
      <div style={{ marginTop: 12 }}>
        <Card title={tx("تصنيف الحركات (آخر 12 شهراً)", "Transaction classes (last 12 months)")}>
          {!txs ? <Skeleton h={90} /> : !txs.rows ? <Empty>{tx("غير متاح", "Unavailable")}</Empty> : Object.keys(series.cls).length === 0 ? <Empty>{tx("لا حركات.", "No transactions.")}</Empty> : (
            Object.entries(series.cls).map(([k, v]) => <div key={k} className="zp-info"><span>{CLASS_LABEL[k][lang === "en" ? 1 : 0]}</span><b>{fmtNum(v.n, lang)} {tx("حركة", "tx")} · {fmtNum(v.amt, lang)} {tx("نقطة", "pts")}</b></div>)
          )}
          <p style={{ fontSize: 12.5, color: "#4A6554", margin: "8px 0 0" }}>{tx("التصنيف مبني على حقول السجل (العملية والمرجع والمزوّد). ما لا يمكن تحديده يظهر «غير مصنّفة» ولا يُخمَّن. النقاط المجانية ليست مبيعات.", "Classes are derived from ledger fields (operation, reference, provider). Anything undeterminable shows as Unclassified and is not guessed. Free points are not sales.")}</p>
          {txs?.partial && <p style={{ fontSize: 12.5, color: "#7A5200", margin: "4px 0 0" }}>{tx("جزئي: أول 5000 حركة.", "Partial: first 5000 transactions.")}</p>}
        </Card>
      </div>
    </>
  );
}
