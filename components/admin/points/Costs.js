"use client";
import { useEffect, useMemo, useState } from "react";
import { useAdminLang } from "../../../lib/admin/i18n";
import { useTx } from "../../../lib/admin/tx";
import { fmtNum } from "../../../lib/admin/format";
import { PROVIDERS, opLabel, fetchAll, AED_RATE, OP_STATUS_OK, OP_STATUS_BAD } from "../../../lib/admin/points-ui";
import { knownCost } from "../../../lib/admin/format";
import { Card, StatCard, ErrorBox, Empty, Skeleton } from "../ui";

const CAT = (p) => { const s = String(p || "").toLowerCase(); if (/openai|gpt/.test(s)) return "OpenAI"; if (/runway/.test(s)) return "Runway"; if (/voice|tts|piper|eleven|speech|audio/.test(s)) return "voice"; if (/local|onnx|birefnet|ffmpeg|sharp|canvas/.test(s)) return "local"; return s || "unknown"; };
const costKind = (r) => { const c = knownCost(r); if (c == null) return "unknown"; return ["actual", "verified"].includes(r.metadata?.cost_status) ? "actual" : "estimated"; };

export default function Costs({ supabase }) {
  const { lang } = useAdminLang(); const tx = useTx();
  const [days, setDays] = useState(30); const [data, setData] = useState(null); const [err, setErr] = useState(""); const [names, setNames] = useState({});
  useEffect(() => {
    let live = true; setData(null);
    (async () => {
      const since = new Date(Date.now() - days * 864e5).toISOString();
      const r = await fetchAll(() => supabase.from("ai_usage").select("user_id,provider,operation,status,estimated_cost,metadata,created_at").gte("created_at", since).order("created_at", { ascending: false }));
      if (!live) return; if (r.error) { setErr(r.error.message); return; } setData(r);
      const ids = [...new Set(r.rows.map((x) => x.user_id).filter(Boolean))].slice(0, 200);
      if (ids.length) { const p = await supabase.from("profiles").select("id,full_name").in("id", ids); const m = {}; (p.data || []).forEach((x) => { m[x.id] = x.full_name; }); if (live) setNames(m); }
    })();
    return () => { live = false; };
  }, [supabase, days]);
  const agg = useMemo(() => {
    if (!data) return null;
    const mk = () => ({ actualN: 0, n: 0, ok: 0, bad: 0, cost: 0, known: 0, unknown: 0, actual: 0, est: 0 });
    const add = (o, r) => { o.n++; const s = String(r.status || "").toLowerCase(); if (OP_STATUS_OK.includes(s)) o.ok++; else if (OP_STATUS_BAD.includes(s)) o.bad++; const c = knownCost(r), k = costKind(r); if (c == null) o.unknown++; else { o.cost += c; o.known++; if (k === "actual") { o.actual += c; o.actualN++; } else o.est += c; } };
    const t = mk(), by = { cat: {}, svc: {}, usr: {} };
    data.rows.forEach((r) => { add(t, r); [["cat", CAT(r.provider)], ["svc", r.operation || "—"], ["usr", r.user_id || "—"]].forEach(([g, k]) => { by[g][k] = by[g][k] || mk(); add(by[g][k], r); }); });
    return { t, by };
  }, [data]);
  const CATL = { voice: tx("الصوت", "Voice"), local: tx("محركات محلية", "Local engines"), unknown: tx("غير محدد", "Unspecified") };
  const money = (o) => (o.known ? `$${o.cost.toFixed(4)} · ${(o.cost * AED_RATE).toFixed(4)} AED` : tx("غير معروفة", "Unknown"));
  const table = (g, label, nameOf) => {
    const ent = Object.entries(agg.by[g]).sort((a, b) => b[1].cost - a[1].cost || b[1].n - a[1].n).slice(0, 12);
    return (
      <Card title={label}><div className="zp-tw" style={{ border: 0 }}><table className="zp-t zp-rt"><thead><tr><th></th><th>{tx("عمليات", "Ops")}</th><th>{tx("ناجحة/فاشلة", "OK/Failed")}</th><th>{tx("التكلفة المعروفة", "Known cost")}</th><th>{tx("بلا تكلفة", "No cost")}</th></tr></thead>
        <tbody>{ent.map(([k, o]) => <tr key={k}><td dir="auto">{nameOf(k)}</td><td data-l={tx("عمليات", "Ops")}>{fmtNum(o.n, lang)}</td><td data-l={tx("ناجحة/فاشلة", "OK/Failed")}><bdi dir="ltr">{fmtNum(o.ok, lang)} / {fmtNum(o.bad, lang)}</bdi></td><td data-l={tx("التكلفة المعروفة", "Known cost")}><bdi dir="ltr">{money(o)}</bdi></td><td data-l={tx("بلا تكلفة", "No cost")}>{fmtNum(o.unknown, lang)}</td></tr>)}</tbody></table></div></Card>
    );
  };
  if (err) return <ErrorBox message={err} />;
  return (
    <>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 12, flexWrap: "wrap" }}><b>{tx("الفترة", "Period")}</b>
        <span className="zp-chips" role="group">{[7, 30, 90].map((d) => <button key={d} aria-pressed={days === d} onClick={() => setDays(d)}>{d} {tx("يوم", "d")}</button>)}</span></div>
      {!agg ? <Skeleton h={180} /> : agg.t.n === 0 ? <Empty>{tx("لا عمليات ذكاء اصطناعي في هذه الفترة.", "No AI operations in this period.")}</Empty> : (
        <>
          <div className="zp-grid zp-stats" style={{ gridTemplateColumns: "repeat(2,minmax(0,1fr))", marginBottom: 12 }}>
            <StatCard icon="pulse" label={tx("العمليات", "Operations")} value={agg.t.n} sub={`${fmtNum(agg.t.ok, lang)} ${tx("ناجحة", "ok")} · ${fmtNum(agg.t.bad, lang)} ${tx("فاشلة", "failed")}`} />
            <StatCard icon="coins" label={tx("التكلفة المعروفة (USD)", "Known cost (USD)")} value={agg.t.known ? Number(agg.t.cost.toFixed(4)) : null} gold sub={agg.t.known ? `≈ ${(agg.t.cost * AED_RATE).toFixed(2)} AED` : tx("غير معروفة", "Unknown")} />
            <StatCard icon="check" label={tx("فعلية", "Actual")} value={agg.t.actualN ? Number(agg.t.actual.toFixed(4)) : null} sub={agg.t.actualN ? "USD" : tx("لا تكلفة فعلية مؤكدة", "No confirmed actual cost")} />
            <StatCard icon="alert" label={tx("عمليات بلا تكلفة معروفة", "Ops with unknown cost")} value={agg.t.unknown} sub={tx("لا تُعدّ صفراً", "not counted as zero")} />
          </div>
          <p style={{ fontSize: 12.5, color: "#4A6554" }}>{tx(`التقديرية: ${agg.t.est ? "$" + agg.t.est.toFixed(4) : "—"}. الدرهم = الدولار × ${AED_RATE} (ربط ثابت، تقريبي). التكلفة غير المعروفة لا تدخل المجموع. هذه تكاليف المزوّدين المسجلة في ai_usage وليست إيراداً ولا رصيد نقاط.`, `Estimated: ${agg.t.est ? "$" + agg.t.est.toFixed(4) : "—"}. AED = USD × ${AED_RATE} (fixed peg, approximate). Unknown costs are excluded from totals. These are provider costs recorded in ai_usage — not revenue, not points balance.`)}</p>
          {data.partial && <p style={{ fontSize: 12.5, color: "#7A5200" }}>{tx("جزئي: أول 5000 عملية في الفترة.", "Partial: first 5000 operations in the period.")}</p>}
          <div className="zp-grid zp-2">
            {table("cat", tx("حسب المزوّد/المحرّك", "By provider/engine"), (k) => CATL[k] || PROVIDERS[k] || k)}
            {table("svc", tx("حسب الخدمة", "By service"), (k) => k)}
          </div>
          <div style={{ marginTop: 12 }}>{table("usr", tx("حسب التاجر (الأعلى 12)", "By merchant (top 12)"), (k) => names[k] || (k === "—" ? "—" : tx("تاجر", "Merchant")))}</div>
        </>
      )}
    </>
  );
}
