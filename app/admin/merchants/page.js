"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import { useAdminLang } from "../../../lib/admin/i18n";
import { fmtDate, fmtNum, safeSearch } from "../../../lib/admin/format";
import Icon from "../../../components/Icon";
import { PageHeader, ErrorBox, Empty, Skeleton, StatusBadge, Pager } from "../../../components/admin/ui";

const PAGE = 20;
const SORTS = { newest: ["created_at", false], oldest: ["created_at", true], lastLogin: ["last_login_at", false], name: ["full_name", true] };

export default function MerchantsPage() {
  const { t, lang } = useAdminLang();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [q, setQ] = useState(""); const [dq, setDq] = useState("");
  const [status, setStatus] = useState("all"); const [sort, setSort] = useState("newest"); const [page, setPage] = useState(1);
  const [rows, setRows] = useState(null); const [total, setTotal] = useState(0); const [extra, setExtra] = useState({}); const [err, setErr] = useState("");
  const seq = useRef(0);
  useEffect(() => { const h = setTimeout(() => { setDq(safeSearch(q)); setPage(1); }, 350); return () => clearTimeout(h); }, [q]);

  const load = useCallback(async () => {
    const my = ++seq.current; setErr(""); setRows(null);
    try {
      let ids = null;
      if (dq) { // البحث باسم المتجر يضيف أصحاب المتاجر المطابقة
        const sr = await supabase.from("shops").select("owner_id").ilike("name", `%${dq}%`).limit(50);
        ids = [...new Set((sr.data || []).map((x) => x.owner_id).filter(Boolean))];
      }
      let qb = supabase.from("profiles").select("id,full_name,phone,role,account_status,is_super_admin,last_login_at,created_at", { count: "exact" });
      if (status !== "all") qb = qb.eq("account_status", status);
      if (dq) qb = qb.or([`full_name.ilike.%${dq}%`, `phone.ilike.%${dq}%`, ...(ids && ids.length ? [`id.in.(${ids.join(",")})`] : [])].join(","));
      const [col, asc] = SORTS[sort];
      qb = qb.order(col, { ascending: asc, nullsFirst: false }).range((page - 1) * PAGE, page * PAGE - 1);
      const r = await qb; if (r.error) throw r.error;
      if (my !== seq.current) return;
      const list = r.data || []; setTotal(r.count ?? 0); setRows(list);
      const uids = list.map((x) => x.id);
      if (uids.length) { // استعلامان مجمّعان لهذه الصفحة فقط
        const [sh, pt] = await Promise.all([
          supabase.from("shops").select("owner_id").in("owner_id", uids),
          supabase.from("user_points").select("user_id,balance").in("user_id", uids),
        ]);
        if (my !== seq.current) return;
        const shopsN = {}; (sh.data || []).forEach((x) => { shopsN[x.owner_id] = (shopsN[x.owner_id] || 0) + 1; });
        const bal = {}; (pt.data || []).forEach((x) => { bal[x.user_id] = x.balance; });
        setExtra({ shopsN: sh.error ? null : shopsN, bal: pt.error ? null : bal });
      }
    } catch (e) { if (my === seq.current) setErr(e?.message || String(e)); }
  }, [supabase, dq, status, sort, page]);
  useEffect(() => { load(); }, [load]);

  const pages = Math.ceil(total / PAGE);
  const shopsOf = (id) => (extra.shopsN ? extra.shopsN[id] || 0 : null);
  const balOf = (id) => (extra.bal ? (extra.bal[id] ?? null) : null);
  const never = t("m.never");
  return (
    <div className="zp">
      <PageHeader title={t("m.title")} sub={t("m.sub")} />
      <div className="zp-filters">
        <input className="z-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("m.search")} aria-label={t("m.search")} type="search" />
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label={t("m.status")}>
          <option value="all">{t("m.status")}: {t("m.all")}</option>
          {["active", "suspended", "blocked"].map((s) => <option key={s} value={s}>{t("st." + s)}</option>)}
        </select>
        <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} aria-label={t("m.sort")}>
          {Object.keys(SORTS).map((k) => <option key={k} value={k}>{t("m.sort")}: {t(k === "lastLogin" ? "m.lastLogin" : "m." + k)}</option>)}
        </select>
      </div>
      {err ? <ErrorBox message={err} onRetry={load} /> : rows == null ? (
        <div className="zp-cards" style={{ display: "grid" }}>{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} h={72} style={{ borderRadius: 14 }} />)}</div>
      ) : rows.length === 0 ? <Empty>{t("m.noMatch")}</Empty> : (
        <>
          <div className="zp-cards">
            {rows.map((u) => (
              <Link key={u.id} href={`/admin/merchants/${u.id}`} className="zp-mc">
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <b style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }} dir="auto">{u.full_name || "—"}</b>
                  <StatusBadge status={u.account_status} />
                </div>
                <div style={{ fontSize: 13, color: "#4A6554", marginTop: 4 }} dir="auto"><bdi>{u.phone || t("p.noPhone")}</bdi></div>
                <div style={{ display: "flex", gap: 14, fontSize: 13, color: "#3C5A48", marginTop: 6, flexWrap: "wrap" }}>
                  <span>{t("m.shops")}: <b>{fmtNum(shopsOf(u.id), lang)}</b></span>
                  <span>{t("m.balance")}: <b>{fmtNum(balOf(u.id), lang)}</b></span>
                  <span>{t("m.lastSeen")}: <b><bdi>{fmtDate(u.last_login_at, lang, false) || never}</bdi></b></span>
                </div>
              </Link>
            ))}
          </div>
          <div className="zp-dtable zp-tw">
            <table className="zp-t">
              <thead><tr><th>{t("m.merchant")}</th><th>{t("m.phone")}</th><th>{t("m.status")}</th><th>{t("m.shops")}</th><th>{t("m.balance")}</th><th>{t("m.registered")}</th><th>{t("m.lastSeen")}</th></tr></thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id} className="lk" onClick={() => router.push(`/admin/merchants/${u.id}`)}>
                    <td><Link href={`/admin/merchants/${u.id}`} dir="auto">{u.full_name || "—"}</Link>{u.is_super_admin ? <span className="z-badge z-badge-warn" style={{ marginInlineStart: 6 }}>{t("m.admin")}</span> : null}</td>
                    <td><bdi>{u.phone || "—"}</bdi></td>
                    <td><StatusBadge status={u.account_status} /></td>
                    <td>{fmtNum(shopsOf(u.id), lang)}</td>
                    <td>{fmtNum(balOf(u.id), lang)}</td>
                    <td><bdi>{fmtDate(u.created_at, lang, false) || "—"}</bdi></td>
                    <td><bdi>{fmtDate(u.last_login_at, lang) || never}</bdi></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} pages={pages} total={total} onPage={setPage} />
        </>
      )}
      <p style={{ marginTop: 16 }}><Link href="/admin/users" className="z-more"><Icon name="grid" size={16} /> {t("m.classic")}</Link></p>
    </div>
  );
}
