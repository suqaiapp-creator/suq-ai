"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import { useAdminLang } from "../../../lib/admin/i18n";
import { fmtDate, safeSearch } from "../../../lib/admin/format";
import Icon from "../../../components/Icon";
import { PageHeader, ErrorBox, Empty, Skeleton, StatusBadge, Pager } from "../../../components/admin/ui";

const PAGE = 20;
export default function ShopsPage() {
  const { t, lang } = useAdminLang();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [q, setQ] = useState(""); const [dq, setDq] = useState(""); const [emirate, setEmirate] = useState("all"); const [emirates, setEmirates] = useState([]);
  const [sort, setSort] = useState("newest"); const [page, setPage] = useState(1);
  const [rows, setRows] = useState(null); const [total, setTotal] = useState(0); const [owners, setOwners] = useState({}); const [err, setErr] = useState("");
  const seq = useRef(0);
  useEffect(() => { const h = setTimeout(() => { setDq(safeSearch(q)); setPage(1); }, 350); return () => clearTimeout(h); }, [q]);
  useEffect(() => { supabase.from("shops").select("emirate").not("emirate", "is", null).limit(1000).then((r) => setEmirates([...new Set((r.data || []).map((x) => x.emirate))].sort())); }, [supabase]);

  const load = useCallback(async () => {
    const my = ++seq.current; setErr(""); setRows(null);
    try {
      let qb = supabase.from("shops").select("id,owner_id,name,status,emirate,country,created_at", { count: "exact" });
      if (dq) qb = qb.ilike("name", `%${dq}%`);
      if (emirate !== "all") qb = qb.eq("emirate", emirate);
      qb = sort === "name" ? qb.order("name", { ascending: true }) : qb.order("created_at", { ascending: sort === "oldest" });
      const r = await qb.range((page - 1) * PAGE, page * PAGE - 1); if (r.error) throw r.error;
      if (my !== seq.current) return;
      setRows(r.data || []); setTotal(r.count ?? 0);
      const ids = [...new Set((r.data || []).map((x) => x.owner_id).filter(Boolean))];
      if (ids.length) { const o = await supabase.from("profiles").select("id,full_name,account_status").in("id", ids); const m = {}; (o.data || []).forEach((x) => { m[x.id] = x; }); if (my === seq.current) setOwners(o.error ? {} : m); }
    } catch (e) { if (my === seq.current) setErr(e?.message || String(e)); }
  }, [supabase, dq, emirate, sort, page]);
  useEffect(() => { load(); }, [load]);
  const pages = Math.ceil(total / PAGE);
  const sl = (s) => (s && t("st." + s) !== "st." + s ? t("st." + s) : s || undefined);
  return (
    <div className="zp">
      <PageHeader title={t("s.title")} sub={t("s.sub")} />
      <div className="zp-filters">
        <input className="z-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("s.search")} aria-label={t("s.search")} type="search" />
        <select value={emirate} onChange={(e) => { setEmirate(e.target.value); setPage(1); }} aria-label={t("s.emirate")}>
          <option value="all">{t("s.emirate")}: {t("m.all")}</option>{emirates.map((x) => <option key={x} value={x}>{x}</option>)}</select>
        <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} aria-label={t("m.sort")}>
          <option value="newest">{t("m.sort")}: {t("m.newest")}</option><option value="oldest">{t("m.sort")}: {t("m.oldest")}</option><option value="name">{t("m.sort")}: {t("m.name")}</option></select>
      </div>
      {err ? <ErrorBox message={err} onRetry={load} /> : rows == null ? <div className="zp-cards" style={{ display: "grid" }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={72} style={{ borderRadius: 14 }} />)}</div> : rows.length === 0 ? <Empty>{t("m.noMatch")}</Empty> : (
        <>
          <div className="zp-cards">
            {rows.map((s) => (
              <Link key={s.id} href={`/admin/shops/${s.id}`} className="zp-mc">
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}><b style={{ flex: 1, minWidth: 0 }} dir="auto">{s.name}</b>{s.status ? <StatusBadge status={s.status} label={sl(s.status)} /> : null}</div>
                <div style={{ fontSize: 13, color: "#4A6554", marginTop: 4 }} dir="auto">{owners[s.owner_id]?.full_name || "—"} · {s.emirate || "—"}</div>
              </Link>
            ))}
          </div>
          <div className="zp-dtable zp-tw"><table className="zp-t">
            <thead><tr><th>{t("s.name")}</th><th>{t("s.owner")}</th><th>{t("s.emirate")}</th><th>{t("s.status")}</th><th>{t("s.created")}</th></tr></thead>
            <tbody>{rows.map((s) => (
              <tr key={s.id} className="lk" onClick={() => router.push(`/admin/shops/${s.id}`)}>
                <td><Link href={`/admin/shops/${s.id}`} dir="auto">{s.name}</Link></td>
                <td dir="auto">{owners[s.owner_id]?.full_name || "—"}</td><td>{s.emirate || "—"}</td>
                <td>{s.status ? <StatusBadge status={s.status} label={sl(s.status)} /> : "—"}</td><td><bdi>{fmtDate(s.created_at, lang, false) || "—"}</bdi></td>
              </tr>))}</tbody></table></div>
          <Pager page={page} pages={pages} total={total} onPage={setPage} />
        </>
      )}
      <p style={{ marginTop: 16 }}><Link href="/admin/shops/classic" className="z-more"><Icon name="grid" size={16} /> {t("s.classic")}</Link></p>
    </div>
  );
}
