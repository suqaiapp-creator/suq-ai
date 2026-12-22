"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAdminLang } from "../../../lib/admin/i18n";
import { useTx } from "../../../lib/admin/tx";
import { fmtDate, fmtNum, isUuid, safeSearch } from "../../../lib/admin/format";
import Icon from "../../Icon";
import { ErrorBox, Empty, Skeleton, Pager, StatCard, Card, Modal } from "../ui";
import { opLabel } from "../../../lib/admin/points-ui";
import AdjustModal from "./AdjustModal";

const PAGE = 15;
export default function Merchants({ supabase, me, perm, focusUser }) {
  const { lang } = useAdminLang(); const tx = useTx();
  const [q, setQ] = useState(""); const [dq, setDq] = useState(""); const [page, setPage] = useState(1);
  const [rows, setRows] = useState(null); const [total, setTotal] = useState(0); const [err, setErr] = useState("");
  const [sel, setSel] = useState(null); const [adj, setAdj] = useState(null); const seq = useRef(0);
  useEffect(() => { const h = setTimeout(() => { setDq(safeSearch(q)); setPage(1); }, 350); return () => clearTimeout(h); }, [q]);

  const load = useCallback(async () => {
    const my = ++seq.current; setErr(""); setRows(null);
    try {
      let ids = null;
      if (dq) { const p = await supabase.from("profiles").select("id").or(`full_name.ilike.%${dq}%,phone.ilike.%${dq}%`).limit(50); ids = (p.data || []).map((x) => x.id); }
      let qb = supabase.from("user_points").select("user_id,balance,total_earned,total_spent,updated_at", { count: "exact" });
      if (ids) { if (!ids.length) { if (my === seq.current) { setRows([]); setTotal(0); } return; } qb = qb.in("user_id", ids); }
      const r = await qb.order("balance", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1); if (r.error) throw r.error;
      const uids = (r.data || []).map((x) => x.user_id); const names = {};
      if (uids.length) { const pr = await supabase.from("profiles").select("id,full_name,phone,account_status").in("id", uids); (pr.data || []).forEach((x) => { names[x.id] = x; }); }
      if (my === seq.current) { setRows((r.data || []).map((x) => ({ ...x, p: names[x.user_id] }))); setTotal(r.count ?? 0); }
    } catch (e) { if (my === seq.current) setErr(e?.message || String(e)); }
  }, [supabase, dq, page]);
  useEffect(() => { load(); }, [load]);

  // رابط مباشر من ملف التاجر
  useEffect(() => {
    if (!focusUser || !isUuid(focusUser)) return;
    (async () => {
      const [p, u] = await Promise.all([supabase.from("profiles").select("id,full_name,phone,account_status").eq("id", focusUser).maybeSingle(), supabase.from("user_points").select("user_id,balance,total_earned,total_spent,updated_at").eq("user_id", focusUser).maybeSingle()]);
      if (p.data) setSel({ ...(u.data || { user_id: focusUser, balance: null, total_earned: null, total_spent: null }), p: p.data });
    })();
  }, [focusUser, supabase]);

  const pages = Math.ceil(total / PAGE);
  return (
    <>
      <div className="zp-filters"><input className="z-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx("ابحث عن تاجر بالاسم أو الجوال", "Search a merchant by name or phone")} aria-label="search" /></div>
      {err ? <ErrorBox message={err} onRetry={load} /> : rows == null ? <Skeleton h={160} /> : rows.length === 0 ? <Empty>{tx("لا توجد حسابات نقاط مطابقة. (التاجر بلا رصيد مسجّل لا يظهر هنا)", "No matching points accounts. (A merchant with no recorded balance does not appear here)")}</Empty> : (
        <>
          <div className="zp-cards">
            {rows.map((u) => (
              <button key={u.user_id} className="zp-mc" style={{ width: "100%", textAlign: "start", font: "inherit", cursor: "pointer" }} onClick={() => setSel(u)}>
                <div style={{ display: "flex", gap: 8 }}><b style={{ flex: 1 }} dir="auto">{u.p?.full_name || "—"}</b><b style={{ color: "var(--z-primary)" }}>{fmtNum(u.balance, lang)}</b></div>
                <div style={{ fontSize: 13, color: "#4A6554", marginTop: 4 }}>{tx("مكتسب", "Earned")} {fmtNum(u.total_earned, lang)} · {tx("مستهلك", "Spent")} {fmtNum(u.total_spent, lang)}</div>
              </button>
            ))}
          </div>
          <div className="zp-dtable zp-tw"><table className="zp-t">
            <thead><tr><th>{tx("التاجر", "Merchant")}</th><th>{tx("الرصيد", "Balance")}</th><th>{tx("المكتسب", "Earned")}</th><th>{tx("المستهلك", "Spent")}</th><th>{tx("آخر تحديث", "Updated")}</th></tr></thead>
            <tbody>{rows.map((u) => (<tr key={u.user_id} className="lk" onClick={() => setSel(u)}><td dir="auto"><b>{u.p?.full_name || "—"}</b></td><td><b>{fmtNum(u.balance, lang)}</b></td><td>{fmtNum(u.total_earned, lang)}</td><td>{fmtNum(u.total_spent, lang)}</td><td><bdi>{fmtDate(u.updated_at, lang) || "—"}</bdi></td></tr>))}</tbody></table></div>
          <Pager page={page} pages={pages} total={total} onPage={setPage} />
        </>
      )}
      {sel && <Detail supabase={supabase} u={sel} onClose={() => setSel(null)} onAdjust={(d) => setAdj({ d, u: sel })} />}
      {adj && <AdjustModal target={{ id: adj.u.user_id, name: adj.u.p?.full_name, balance: adj.u.balance }} direction={adj.d} me={me} perm={perm} onClose={() => setAdj(null)} onDone={() => { load(); setSel((s) => s && { ...s, _r: (s._r || 0) + 1 }); }} />}
    </>
  );
}

function Detail({ supabase, u, onClose, onAdjust }) {
  const { lang } = useAdminLang(); const tx = useTx();
  const [txs, setTxs] = useState(null); const [more, setMore] = useState(true); const [bal, setBal] = useState(u);
  const load = useCallback(async (from) => {
    const r = await supabase.from("point_transactions").select("id,type,amount,balance_before,balance_after,operation,description,created_at").eq("user_id", u.user_id).order("created_at", { ascending: false }).range(from, from + 9);
    if (r.error) { setTxs((s) => s || null); return; }
    setTxs((s) => (from === 0 ? r.data : [...(s || []), ...r.data])); setMore((r.data || []).length === 10);
  }, [supabase, u.user_id]);
  useEffect(() => { setTxs(undefined); load(0); supabase.from("user_points").select("balance,total_earned,total_spent").eq("user_id", u.user_id).maybeSingle().then((r) => r.data && setBal((b) => ({ ...b, ...r.data }))); }, [load, supabase, u.user_id, u._r]);
  return (
    <Modal title={u.p?.full_name || "—"} onClose={onClose}>
      <div className="zp-grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(125px,1fr))", marginBottom: 10 }}>
        <StatCard icon="coins" label={tx("الرصيد", "Balance")} value={bal.balance} gold /><StatCard icon="plus" label={tx("المكتسب", "Earned")} value={bal.total_earned} /><StatCard icon="chart" label={tx("المستهلك", "Spent")} value={bal.total_spent} />
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <button className="zp-btn" onClick={() => onAdjust("add")}><Icon name="plus" size={17} />{tx("إضافة نقاط", "Add points")}</button>
        <button className="zp-btn ghost" onClick={() => onAdjust("deduct")}>{tx("خصم نقاط", "Deduct points")}</button>
        <Link href={`/admin/merchants/${u.user_id}`} className="zp-btn ghost">{tx("ملف التاجر", "Merchant profile")}</Link>
      </div>
      <b style={{ fontSize: 15 }}>{tx("سجل المعاملات", "Transaction history")}</b>
      {txs === undefined ? <Skeleton h={80} style={{ marginTop: 8 }} /> : txs === null ? <Empty>{tx("لا تملك صلاحية عرض الحركات.", "No permission to view transactions.")}</Empty> : txs.length === 0 ? <Empty>{tx("لا توجد معاملات.", "No transactions.")}</Empty> : (
        <>
          {txs.map((x) => (
            <div key={x.id} className="zp-row"><span className="ic"><Icon name="coins" size={18} /></span>
              <span style={{ flex: 1, minWidth: 0 }}><b dir="auto">{opLabel(x.operation, lang) === "—" ? (x.type === "debit" ? tx("خصم", "Debit") : tx("إضافة", "Credit")) : opLabel(x.operation, lang)}</b><small dir="auto">{x.description || ""} <bdi>{fmtDate(x.created_at, lang)}</bdi></small></span>
              <span style={{ textAlign: "end" }}><b style={{ color: x.type === "debit" ? "#9A1F18" : "#166534" }}><bdi dir="ltr">{x.type === "debit" ? "−" : "+"}{fmtNum(x.amount, lang)}</bdi></b>
                <small style={{ display: "block" }}>{x.balance_before != null ? <bdi dir="ltr">{fmtNum(x.balance_before, lang)} → {fmtNum(x.balance_after, lang)}</bdi> : ""}</small></span></div>
          ))}
          {more && <button className="zp-btn ghost" style={{ marginTop: 8 }} onClick={() => load(txs.length)}>{tx("تحميل المزيد", "Load more")}</button>}
        </>
      )}
    </Modal>
  );
}
