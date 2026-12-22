"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { createClient } from "../../../../lib/supabase/client";
import { useAdminLang } from "../../../../lib/admin/i18n";
import { actionLabel, actionTone } from "../../../../lib/admin/activity-labels";
import { fmtDate, fmtNum, isUuid, knownCost } from "../../../../lib/admin/format";
import Icon from "../../../../components/Icon";
import { PageHeader, Card, StatCard, ErrorBox, Empty, Skeleton, StatusBadge, Tabs, InfoRow, Modal } from "../../../../components/admin/ui";

const run = (q) => q.then((r) => (r.error ? { error: r.error, data: null, count: null } : r));
const head = (q) => run(q).then((r) => (r.error ? null : r.count ?? 0));

export default function MerchantProfile() {
  const { t, lang } = useAdminLang();
  const { id } = useParams();
  const supabase = useMemo(() => createClient(), []);
  const [p, setP] = useState(undefined); // undefined=تحميل، null=غير موجود
  const [shops, setShops] = useState(null);
  const [counts, setCounts] = useState(null);
  const [bal, setBal] = useState(undefined);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState("overview");
  const [tabData, setTabData] = useState({});
  const [modal, setModal] = useState(null); // {to}
  const [reason, setReason] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(null);
  const d = (x) => fmtDate(x, lang);

  const load = useCallback(async () => {
    if (!isUuid(id)) { setP(null); return; }
    setErr(""); setTabData({});
    const r = await run(supabase.from("profiles").select("*").eq("id", id).maybeSingle());
    if (r.error) { setErr(r.error.message); return; }
    if (!r.data) { setP(null); return; }
    setP(r.data);
    run(supabase.from("user_points").select("balance").eq("user_id", id).maybeSingle()).then((u) => setBal(u.error ? null : (u.data ? u.data.balance : null)));
    const sh = await run(supabase.from("shops").select("id,name,status,emirate,created_at").eq("owner_id", id).order("created_at", { ascending: false }));
    setShops(sh.error ? [] : sh.data || []);
    const sid = (sh.data || []).map((x) => x.id);
    if (sh.error) { setCounts({}); return; }
    if (!sid.length) { setCounts({ products: 0, review: 0, locked: 0, designs: 0, videos: 0, marketing: 0 }); return; }
    const [products, review, locked, designs, videos, marketing] = await Promise.all([
      head(supabase.from("products").select("id", { count: "exact", head: true }).in("shop_id", sid)),
      head(supabase.from("products").select("id", { count: "exact", head: true }).in("shop_id", sid).or("verification_status.eq.review,safety_status.eq.review")),
      head(supabase.from("products").select("id", { count: "exact", head: true }).in("shop_id", sid).in("safety_status", ["locked", "violation"])),
      head(supabase.from("ad_images").select("id", { count: "exact", head: true }).in("shop_id", sid)),
      head(supabase.from("ad_videos").select("id", { count: "exact", head: true }).in("shop_id", sid)),
      head(supabase.from("marketing_contents").select("id", { count: "exact", head: true }).in("shop_id", sid)),
    ]);
    setCounts({ products, review, locked, designs, videos, marketing });
  }, [supabase, id]);
  useEffect(() => { load(); }, [load]);

  // تحميل كسول لكل تبويب عند فتحه فقط
  useEffect(() => {
    if (!p || tabData[tab] || tab === "overview" || tab === "shops") return;
    const sid = (shops || []).map((x) => x.id);
    (async () => {
      let out = {};
      if (tab === "content") {
        const [pr, vd] = sid.length ? await Promise.all([
          run(supabase.from("products").select("id,name,brand,verification_status,safety_status,created_at").in("shop_id", sid).order("created_at", { ascending: false }).limit(8)),
          run(supabase.from("ad_videos").select("id,title,status,created_at").in("shop_id", sid).order("created_at", { ascending: false }).limit(6)),
        ]) : [{ data: [] }, { data: [] }];
        out = { products: pr.error ? null : pr.data, videos: vd.error ? null : vd.data };
      } else if (tab === "points") {
        const [up, tx] = await Promise.all([
          run(supabase.from("user_points").select("balance,total_earned,total_spent,updated_at").eq("user_id", id).maybeSingle()),
          run(supabase.from("point_transactions").select("id,type,amount,balance_after,operation,description,created_at").eq("user_id", id).order("created_at", { ascending: false }).limit(20)),
        ]);
        out = { up: up.error ? "denied" : up.data, tx: tx.error ? null : tx.data };
      } else if (tab === "usage") {
        const u = await run(supabase.from("ai_usage").select("id,provider,model,operation,status,total_tokens,estimated_cost,metadata,created_at").eq("user_id", id).order("created_at", { ascending: false }).limit(500));
        if (u.error) out = { rows: null };
        else {
          const by = {}; let cost = 0, known = 0, unknown = 0, tokens = 0;
          for (const r of u.data) { const c = knownCost(r); if (c == null) unknown++; else { cost += c; known++; } tokens += Number(r.total_tokens) || 0;
            const k = r.provider || "—"; by[k] = by[k] || { n: 0, cost: 0, known: 0 }; by[k].n++; if (c != null) { by[k].cost += c; by[k].known++; } }
          out = { rows: u.data, cost: known ? cost : null, unknown, tokens, by };
        }
      } else if (tab === "activity") {
        const [act, adm] = await Promise.all([
          run(supabase.from("activity_logs").select("id,action,description,entity_type,created_at").eq("user_id", id).order("created_at", { ascending: false }).limit(20)),
          run(supabase.from("activity_logs").select("id,user_id,action,description,metadata,created_at").eq("entity_type", "profile").eq("entity_id", id).order("created_at", { ascending: false }).limit(20)),
        ]);
        let viol = [];
        if (sid.length) {
          const pr = await run(supabase.from("products").select("id,name").in("shop_id", sid).limit(500));
          const pids = (pr.data || []).map((x) => x.id);
          if (pids.length) { const m = await run(supabase.from("product_moderation").select("id,product_id,action,status,reason,created_at").in("product_id", pids).order("created_at", { ascending: false }).limit(20)); viol = m.error ? null : m.data; }
        }
        const aids = [...new Set((adm.data || []).map((x) => x.user_id).filter(Boolean))]; const names = {};
        if (aids.length) { const n = await run(supabase.from("profiles").select("id,full_name").in("id", aids)); (n.data || []).forEach((x) => { names[x.id] = x.full_name; }); }
        out = { act: act.error ? null : act.data, adm: adm.error ? null : adm.data, viol, names };
      }
      setTabData((s) => ({ ...s, [tab]: out }));
    })();
  }, [tab, p, shops, id, supabase, tabData]);

  async function submitStatus() {
    setBusy(true); setMsg(null);
    const { data, error } = await supabase.rpc("set_account_status_v2", { p_user_id: id, p_status: modal.to, p_reason: reason.trim() });
    setBusy(false);
    if (error) { setMsg({ bad: true, text: error.message }); return; }
    setModal(null); setReason(""); setMsg({ text: data?.changed === false ? t("p.noChange") : t("p.done") });
    load();
  }

  if (err) return <div className="zp"><ErrorBox message={err} onRetry={load} /></div>;
  if (p === undefined) return <div className="zp"><Skeleton h={60} /><Skeleton h={200} style={{ marginTop: 12 }} /></div>;
  if (p === null) return <div className="zp"><Link href="/admin/merchants" className="z-more">{t("p.back")}</Link><Empty>{t("p.notFound")}</Empty></div>;

  const td = tabData[tab];
  const loadingTab = !td && tab !== "overview" && tab !== "shops";
  const denied = <Empty>{t("p.denied")}</Empty>;
  const isAdmin = p.is_super_admin === true;
  const tabs = [["overview", "p.tabOverview"], ["shops", "p.tabShops"], ["content", "p.tabContent"], ["points", "p.tabPoints"], ["usage", "p.tabUsage"], ["activity", "p.tabActivity"]].map(([key, l]) => ({ key, label: t(l) }));
  const cc = (k) => (counts ? counts[k] : null);

  return (
    <div className="zp">
      <Link href="/admin/merchants" className="z-more"><Icon name={lang === "en" ? "arrowL" : "arrowR"} size={16} /> {t("p.back")}</Link>
      <div className="zp-prof" style={{ marginTop: 8 }}>
        <div className="zp-av" aria-hidden="true">{(p.full_name || "?").trim().charAt(0).toUpperCase()}</div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <h1 style={{ margin: 0, fontSize: 22, color: "var(--z-primary-dark)" }} dir="auto">{p.full_name || "—"}</h1>
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 4, flexWrap: "wrap" }}><StatusBadge status={p.account_status} />{isAdmin ? <span className="z-badge z-badge-warn">Super Admin</span> : null}</div>
        </div>
      </div>
      {msg && <div className="zp-err" role="status" style={msg.bad ? undefined : { background: "#DCFCE7", color: "#166534" }}>{msg.text}</div>}
      <Tabs tabs={tabs} value={tab} onChange={setTab} />

      {tab === "overview" && (
        <>
          <div className="zp-grid zp-stats" style={{ marginBottom: 12 }}>
            <StatCard icon="coins" label={t("p.balance")} value={bal} loading={bal === undefined} gold href={`/admin/points?user=${p.id}`} />
            <StatCard icon="store" label={t("p.tabShops")} value={shops ? shops.length : null} loading={!shops} />
            <StatCard icon="box" label={t("p.products")} value={cc("products")} loading={!counts} />
            <StatCard icon="clipboard" label={t("p.review")} value={cc("review")} loading={!counts} />
            <StatCard icon="image" label={t("p.designs")} value={cc("designs")} loading={!counts} />
            <StatCard icon="video" label={t("p.videos")} value={cc("videos")} loading={!counts} />
            <StatCard icon="spark" label={t("p.marketing")} value={cc("marketing")} loading={!counts} />
          </div>
          <div className="zp-grid zp-2">
            <Card title={t("p.account")}>
              <InfoRow label={t("m.status")}><StatusBadge status={p.account_status} /></InfoRow>
              <InfoRow label={t("p.contact")}>{p.phone ? <bdi>{p.phone}</bdi> : t("p.noPhone")}</InfoRow>
              <InfoRow label={t("m.role")}>{p.role || "owner"}</InfoRow>
              <InfoRow label={t("p.created")}><bdi>{d(p.created_at)}</bdi></InfoRow>
              <InfoRow label={t("m.lastSeen")}><bdi>{d(p.last_login_at) || t("m.never")}</bdi></InfoRow>
              <InfoRow label={t("p.updated")}><bdi>{d(p.updated_at)}</bdi></InfoRow>
              {p.account_status !== "active" && <InfoRow label={t("p.suspReason")}>{p.suspension_reason}</InfoRow>}
              {p.account_status !== "active" && <InfoRow label={t("p.suspAt")}><bdi>{d(p.suspended_at)}</bdi></InfoRow>}
              <InfoRow label={t("p.id")}><bdi style={{ fontSize: 12 }}>{p.id}</bdi></InfoRow>
              <p style={{ fontSize: 12.5, color: "#4A6554", margin: "8px 0 0" }}>{t("p.emailNote")}</p>
            </Card>
            <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
              <Card title={t("p.manage")}>
                {isAdmin ? <p style={{ margin: 0, fontSize: 14 }}>{t("p.protected")}</p> : (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {p.account_status !== "active" && <button className="zp-btn" onClick={() => { setMsg(null); setModal({ to: "active" }); }}>{t("p.activate")}</button>}
                    {p.account_status !== "suspended" && <button className="zp-btn gold" onClick={() => { setMsg(null); setModal({ to: "suspended" }); }}>{t("p.suspend")}</button>}
                    {p.account_status !== "blocked" && <button className="zp-btn ghost" style={{ color: "#9A1F18", borderColor: "#E7B4AF" }} onClick={() => { setMsg(null); setModal({ to: "blocked" }); }}>{t("p.block")}</button>}
                  </div>
                )}
              </Card>
              <Card title={t("p.msgBtn")}>
                <button className="zp-btn ghost zp-dis" disabled aria-disabled="true"><Icon name="bell" size={17} />{t("p.msgBtn")}</button>
                <p style={{ fontSize: 13, color: "#4A6554", margin: "8px 0 0" }}>{t("p.msgSoon")}</p>
              </Card>
              <Card title={t("p.pointsBtn")}>
                <Link href={`/admin/points?user=${p.id}`} className="zp-btn ghost"><Icon name="coins" size={17} />{t("p.pointsBtn")}</Link>
                <p style={{ fontSize: 13, color: "#4A6554", margin: "8px 0 0" }}>{t("p.pointsNote")}</p>
              </Card>
            </div>
          </div>
        </>
      )}

      {tab === "shops" && (!shops ? <Skeleton h={80} /> : shops.length === 0 ? <Empty>{t("p.shopsEmpty")}</Empty> : (
        <div className="zp-cards" style={{ display: "grid" }}>
          {shops.map((s) => (
            <Link key={s.id} href={`/admin/shops/${s.id}`} className="zp-mc">
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}><b style={{ flex: 1 }} dir="auto">{s.name}</b>{s.status ? <StatusBadge status={s.status} label={t("st." + s.status) === "st." + s.status ? s.status : undefined} /> : null}</div>
              <div style={{ fontSize: 13, color: "#4A6554", marginTop: 4 }}>{s.emirate || "—"} · <bdi>{d(s.created_at)}</bdi></div>
            </Link>
          ))}
        </div>
      ))}

      {loadingTab && <Skeleton h={160} />}

      {tab === "content" && td && (
        <div className="zp-grid zp-2">
          <Card title={t("p.recentProducts")}>
            {td.products == null ? denied : td.products.length === 0 ? <Empty>{t("p.noItems")}</Empty> : td.products.map((x) => (
              <Link key={x.id} href={`/admin/products/${x.id}`} className="zp-row"><span className="ic"><Icon name="box" size={18} /></span>
                <span style={{ flex: 1, minWidth: 0 }}><b dir="auto">{x.name}</b><small>{x.brand || ""} <bdi>{d(x.created_at)}</bdi></small></span>
                <StatusBadge status={x.safety_status === "locked" || x.safety_status === "violation" ? x.safety_status : x.verification_status} /></Link>
            ))}
            {counts && counts.review > 0 && <p style={{ margin: "8px 0 0" }}><Link href="/admin/review" className="z-more">{t("p.review")}: {fmtNum(counts.review, lang)}</Link></p>}
          </Card>
          <Card title={t("p.recentVideos")}>
            {td.videos == null ? denied : td.videos.length === 0 ? <Empty>{t("p.noItems")}</Empty> : td.videos.map((x) => (
              <Link key={x.id} href={`/videos/${x.id}`} className="zp-row"><span className="ic"><Icon name="video" size={18} /></span>
                <span style={{ flex: 1, minWidth: 0 }}><b dir="auto">{x.title || "—"}</b><small><bdi>{d(x.created_at)}</bdi></small></span><StatusBadge status={x.status} /></Link>
            ))}
          </Card>
        </div>
      )}

      {tab === "points" && td && (td.up === "denied" ? denied : (
        <>
          <div className="zp-grid zp-stats" style={{ gridTemplateColumns: "repeat(3,minmax(0,1fr))", marginBottom: 12 }}>
            <StatCard icon="coins" label={t("p.balance")} value={td.up?.balance} gold />
            <StatCard icon="plus" label={t("p.earned")} value={td.up?.total_earned} />
            <StatCard icon="chart" label={t("p.spent")} value={td.up?.total_spent} />
          </div>
          {!td.up && <Empty>{t("p.noPoints")}</Empty>}
          <Card title={t("p.txs")} action={<Link href={`/admin/points?user=${p.id}`} className="z-more">{t("p.pointsBtn")}</Link>}>
            {td.tx == null ? denied : td.tx.length === 0 ? <Empty>{t("p.noItems")}</Empty> : td.tx.map((x) => (
              <div key={x.id} className="zp-row"><span className="ic"><Icon name="coins" size={18} /></span>
                <span style={{ flex: 1, minWidth: 0 }}><b dir="auto">{x.operation || x.type}</b><small dir="auto">{x.description || ""} <bdi>{d(x.created_at)}</bdi></small></span>
                <span style={{ textAlign: "end" }}><b style={{ color: x.type === "debit" ? "#9A1F18" : "#166534" }}>{x.type === "debit" ? "−" : "+"}{fmtNum(x.amount, lang)}</b><small style={{ display: "block" }}>{t("p.after")}: {fmtNum(x.balance_after, lang)}</small></span></div>
            ))}
          </Card>
        </>
      ))}

      {tab === "usage" && td && (td.rows == null ? denied : td.rows.length === 0 ? <Empty>{t("p.noUsage")}</Empty> : (
        <>
          <div className="zp-grid zp-stats" style={{ gridTemplateColumns: "repeat(2,minmax(0,1fr))", marginBottom: 12 }}>
            <StatCard icon="pulse" label={t("p.usageCalls")} value={td.rows.length} />
            <StatCard icon="coins" label={t("p.usageCost")} value={td.cost == null ? null : Number(td.cost.toFixed(4))} sub={td.cost == null ? t("p.unknownCost") : "USD"} gold />
            <StatCard icon="alert" label={t("p.usageUnknown")} value={td.unknown} />
            <StatCard icon="brain" label={t("p.tokens")} value={td.tokens} />
          </div>
          <Card title={t("p.byProvider")}>
            {Object.entries(td.by).map(([k, v]) => (
              <div key={k} className="zp-info"><span dir="auto">{k}</span><b>{fmtNum(v.n, lang)} · {v.known ? `$${v.cost.toFixed(4)}` : t("p.unknownCost")}</b></div>
            ))}
            <p style={{ fontSize: 12.5, color: "#4A6554", margin: "8px 0 0" }}>{t("p.usageNote")}</p>
          </Card>
        </>
      ))}

      {tab === "activity" && td && (
        <div className="zp-grid zp-2">
          <Card title={t("p.activityTitle")}>
            {td.act == null ? denied : td.act.length === 0 ? <Empty>{t("p.noAct")}</Empty> : td.act.map((x) => (
              <div key={x.id} className="zp-row"><span className="ic"><Icon name="pulse" size={18} /></span>
                <span style={{ flex: 1, minWidth: 0 }}><b>{actionLabel(x.action, lang)}</b><small dir="auto">{x.entity_type ? x.entity_type + " · " : ""}<bdi>{d(x.created_at)}</bdi></small></span><StatusBadge status={{ ok: "active", warn: "pending", bad: "failed", info: "" }[actionTone(x.action)]} label={t("tone." + actionTone(x.action))} /></div>
            ))}
          </Card>
          <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
            <Card title={t("p.adminActions")}>
              {td.adm == null ? denied : td.adm.length === 0 ? <Empty>{t("p.noActions")}</Empty> : td.adm.map((x) => (
                <div key={x.id} className="zp-row"><span className="ic"><Icon name="shield" size={18} /></span>
                  <span style={{ flex: 1, minWidth: 0 }}><b>{actionLabel(x.action, lang)}</b>
                    <small dir="auto">{x.metadata?.from ? `${x.metadata.from} → ${x.metadata.to}` : ""} {x.metadata?.reason ? `· ${x.metadata.reason}` : ""}</small>
                    <small dir="auto"><bdi>{td.names[x.user_id] || ""}</bdi> <bdi>{d(x.created_at)}</bdi></small></span></div>
              ))}
            </Card>
            <Card title={t("p.violations")}>
              {td.viol == null ? denied : td.viol.length === 0 ? <Empty>{t("p.noViol")}</Empty> : td.viol.map((x) => (
                <Link key={x.id} href={`/admin/products/${x.product_id}`} className="zp-row"><span className="ic"><Icon name="alert" size={18} /></span>
                  <span style={{ flex: 1, minWidth: 0 }}><b dir="auto">{x.action}</b><small dir="auto">{x.reason || ""} <bdi>{d(x.created_at)}</bdi></small></span><StatusBadge status={x.status} /></Link>
              ))}
            </Card>
          </div>
        </div>
      )}

      {modal && (
        <Modal title={t("p.confirmTitle")} onClose={() => !busy && setModal(null)}>
          <p style={{ margin: "0 0 10px", fontSize: 15 }}>{t("p.confirmBody")}: <StatusBadge status={modal.to} /></p>
          <label className="z-label" htmlFor="za-reason" style={{ marginTop: 0 }}>{t("p.reason")}</label>
          <textarea id="za-reason" className="zp-ta" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
          <p style={{ fontSize: 12.5, color: "#4A6554", margin: "4px 0 10px" }}>{t("p.reasonHint")}</p>
          {msg?.bad && <div className="zp-err" role="alert" style={{ marginBottom: 10 }}>{msg.text}</div>}
          <div style={{ display: "flex", gap: 8 }}>
            <button className="zp-btn" disabled={busy || reason.trim().length < 5} onClick={submitStatus}>{busy ? t("ui.loading") : t("ui.confirm")}</button>
            <button className="zp-btn ghost" disabled={busy} onClick={() => setModal(null)}>{t("ui.cancel")}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
