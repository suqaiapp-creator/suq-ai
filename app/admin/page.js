"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";
import { useAdminLang } from "../../lib/admin/i18n";
import { NAV_GROUPS } from "../../lib/admin/nav";
import { actionLabel, actionTone } from "../../lib/admin/activity-labels";
import Icon from "../../components/Icon";
import { PageHeader, Card, StatCard, ErrorBox, Empty, Skeleton, InteractiveBars } from "../../components/admin/ui";

const MAX_DAYS = 30;
const TONE = { ok: ["#DCFCE7", "#166534"], warn: ["#FEF3C7", "#92400E"], bad: ["#FEE2E2", "#991B1B"], info: ["#EEF1EE", "#374151"] };

export default function AdminHome() {
  const { t, lang } = useAdminLang();
  const supabase = useMemo(() => createClient(), []);
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [at, setAt] = useState(null);
  const [period, setPeriod] = useState(14);
  const [open, setOpen] = useState(null);
  useEffect(() => { try { const p = Number(localStorage.getItem("za-period")); if ([7, 14, 30].includes(p)) setPeriod(p); } catch {} }, []);
  const choose = (p) => { setPeriod(p); try { localStorage.setItem("za-period", String(p)); } catch {} };

  const load = useCallback(async () => {
    setErr(""); setD(null);
    const must = (q) => q.then((r) => { if (r.error) throw r.error; return r; });
    const cnt = (q) => must(q).then((r) => r.count ?? 0);
    const since = new Date(Date.now() - MAX_DAYS * 864e5).toISOString();
    try {
      const [users, suspended, blocked, shops, products, review, locked, designs, videos, failedVideos, procVideos, recent, trend] = await Promise.all([
        cnt(supabase.from("profiles").select("id", { count: "exact", head: true })),
        cnt(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("account_status", "suspended")),
        cnt(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("account_status", "blocked")),
        cnt(supabase.from("shops").select("id", { count: "exact", head: true })),
        cnt(supabase.from("products").select("id", { count: "exact", head: true })),
        cnt(supabase.from("products").select("id", { count: "exact", head: true }).or("verification_status.eq.review,safety_status.eq.review")),
        cnt(supabase.from("products").select("id", { count: "exact", head: true }).in("safety_status", ["locked", "violation"])),
        cnt(supabase.from("ad_images").select("id", { count: "exact", head: true })),
        cnt(supabase.from("ad_videos").select("id", { count: "exact", head: true })),
        cnt(supabase.from("ad_videos").select("id", { count: "exact", head: true }).eq("status", "failed")),
        cnt(supabase.from("ad_videos").select("id", { count: "exact", head: true }).in("status", ["pending", "processing"])),
        must(supabase.from("activity_logs").select("id,user_id,action,description,entity_type,created_at").order("created_at", { ascending: false }).limit(8)).then((r) => r.data || []),
        must(supabase.from("products").select("created_at").gte("created_at", since).limit(5000)).then((r) => r.data || []),
      ]);
      // اختياريان: يتجاهلان بصمت إن لم تتوفر البيانات أو الصلاحية (لا رقم وهمي)
      const pointsPending = await supabase.from("points_adjustment_requests").select("id", { count: "exact", head: true }).eq("status", "pending").gt("expires_at", new Date().toISOString()).then((r) => (r.error ? null : r.count ?? 0), () => null);
      const ids = [...new Set(recent.map((r) => r.user_id).filter(Boolean))];
      let names = {};
      if (ids.length) { const pr = await supabase.from("profiles").select("id,full_name").in("id", ids); (pr.data || []).forEach((p) => { names[p.id] = p.full_name; }); }
      setD({ users, suspended, blocked, shops, products, review, locked, designs, videos, failedVideos, procVideos, recent, trend, pointsPending, names });
      setAt(new Date());
    } catch (e) { setErr(e?.message || String(e)); }
  }, [supabase]);
  useEffect(() => { load(); }, [load]);

  const loading = d == null && !err;
  const locale = lang === "en" ? "en-US" : "ar-AE";
  const days = useMemo(() => {
    if (!d) return [];
    const out = [];
    for (let i = period - 1; i >= 0; i--) {
      const day = new Date(Date.now() - i * 864e5);
      out.push({ key: day.toISOString().slice(0, 10), label: day.toLocaleDateString(locale, { month: "short", day: "numeric" }), full: day.toLocaleDateString(locale, { weekday: "long", month: "long", day: "numeric" }), value: 0 });
    }
    d.trend.forEach((r) => { const x = out.find((o) => o.key === String(r.created_at).slice(0, 10)); if (x) x.value++; });
    return out;
  }, [d, period, locale]);
  const total = days.reduce((a, b) => a + b.value, 0);
  const peak = days.reduce((a, b) => (b.value > a.value ? b : a), { value: 0, label: "" });
  const attention = d ? [
    { n: d.review, label: t("dash.reviewProducts"), href: "/admin/review", icon: "clipboard" },
    { n: d.pointsPending, label: t("dash.pointsPending"), href: "/admin/points", icon: "coins" },
    { n: d.locked, label: t("dash.lockedProducts"), href: "/admin/moderation", icon: "shield" },
    { n: d.failedVideos, label: t("dash.failedVideos"), href: "/admin/reports", icon: "video" },
    { n: d.suspended + d.blocked, label: t("dash.suspended"), href: "/admin/merchants", icon: "lock" },
  ].filter((x) => x.n > 0) : [];
  const v = (k) => (d ? d[k] : null);
  const fmt = (x) => new Date(x).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="zp">
      <PageHeader title={t("dash.title")} sub={t("dash.sub")} actions={
        <button className="zp-btn ghost" onClick={load} disabled={loading}><Icon name="refresh" size={17} />{t("dash.refresh")}</button>} />
      {err ? <ErrorBox message={err} onRetry={load} /> : (
        <>
          <div className="zp-grid zp-stats">
            <StatCard icon="users" label={t("dash.merchants")} value={v("users")} loading={loading} href="/admin/merchants" sub={d && d.suspended + d.blocked > 0 ? `${d.suspended + d.blocked} ${t("dash.blocked")}` : null} />
            <StatCard icon="store" label={t("dash.shops")} value={v("shops")} loading={loading} href="/admin/shops" />
            <StatCard icon="box" label={t("dash.products")} value={v("products")} loading={loading} href="/admin/products" />
            <StatCard icon="clipboard" label={t("dash.pendingReview")} value={v("review")} loading={loading} href="/admin/review" gold />
            <StatCard icon="image" label={t("dash.designs")} value={v("designs")} loading={loading} href="/admin/reports" />
            <StatCard icon="video" label={t("dash.videos")} value={v("videos")} loading={loading} href="/admin/reports" sub={d && d.procVideos > 0 ? `${d.procVideos} ${t("dash.processing")}` : null} />
          </div>

          <div className="zp-grid zp-2" style={{ marginTop: 12 }}>
            <Card title={t("dash.productsTrend").replace("14", String(period))} action={
              <span className="zp-chips" role="group" aria-label={t("dash.period")}>
                {[7, 14, 30].map((p) => <button key={p} aria-pressed={period === p} onClick={() => choose(p)}>{p}</button>)}</span>}>
              {loading ? <Skeleton h={170} /> : total === 0 ? <Empty>{t("dash.noTrend")}</Empty> : (
                <>
                  <InteractiveBars key={period} data={days} label={t("dash.productsTrend")} unit={t("dash.productsOn")} locale={locale} />
                  <div style={{ fontSize: 12.5, color: "var(--z-muted)", marginTop: 6 }}>
                    {t("dash.peak")}: <b>{peak.value}</b> ({peak.label}) · {period} {t("dash.days")}: <b>{total.toLocaleString(locale)}</b>
                  </div>
                </>
              )}
            </Card>
            <Card title={t("dash.attention")}>
              {loading ? <><Skeleton h={40} /><Skeleton h={40} style={{ marginTop: 10 }} /></> : attention.length === 0 ? <Empty>{t("dash.attentionEmpty")}</Empty> : (
                <>
                  {attention.map((a) => (
                    <Link key={a.href + a.label} href={a.href} className="zp-row"><span className="ic"><Icon name={a.icon} size={19} /></span>
                      <span style={{ flex: 1 }}><b>{a.label}</b></span><b style={{ color: "#7A5200" }}>{a.n.toLocaleString(locale)}</b>
                      <Icon name={lang === "en" ? "chevR" : "chevL"} size={16} /></Link>
                  ))}
                  <div style={{ fontSize: 12, color: "var(--z-muted)", marginTop: 8 }}>{t("dash.attentionHint")}</div>
                </>
              )}
            </Card>
          </div>

          <div style={{ marginTop: 12 }}>
            <Card title={t("dash.recent")} action={<Link href="/admin/activity" className="z-more">{t("dash.viewAll")}</Link>}>
              {loading ? <><Skeleton h={36} /><Skeleton h={36} style={{ marginTop: 10 }} /><Skeleton h={36} style={{ marginTop: 10 }} /></> : d.recent.length === 0 ? <Empty>{t("dash.recentEmpty")}</Empty> :
                d.recent.map((r) => {
                  const tone = actionTone(r.action); const [bg, fg] = TONE[tone]; const isOpen = open === r.id;
                  return (
                    <div key={r.id} style={{ borderTop: "1px solid #EEF3EF" }}>
                      <button className="zp-row" style={{ width: "100%", border: 0, background: "none", textAlign: "start", cursor: "pointer", borderTop: 0, font: "inherit" }} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.id)}>
                        <span className="ic"><Icon name="pulse" size={18} /></span>
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <b>{actionLabel(r.action, lang)}</b>
                          <small dir="auto" style={{ display: "block" }}><bdi>{r.user_id ? (d.names[r.user_id] || t("dash.unknownUser")) : t("dash.system")}</bdi> · <bdi>{fmt(r.created_at)}</bdi></small>
                        </span>
                        <span style={{ background: bg, color: fg, borderRadius: 999, padding: "2px 10px", fontSize: 12, fontWeight: 800, whiteSpace: "nowrap" }}>{t("tone." + tone)}</span>
                      </button>
                      {isOpen && (
                        <div style={{ padding: "0 46px 12px", fontSize: 13.5, lineHeight: 1.8, color: "#3C5A48" }}>
                          <div><b>{t("dash.by")}:</b> {r.user_id ? (d.names[r.user_id] || t("dash.unknownUser")) : t("dash.system")}</div>
                          <div><b>{t("dash.status")}:</b> {t("tone." + tone)}</div>
                          <div dir="auto" style={{ overflowWrap: "anywhere" }}><b>{t("dash.details")}:</b> {r.description || "—"}{r.entity_type ? ` (${r.entity_type})` : ""}</div>
                        </div>
                      )}
                    </div>
                  );
                })}
            </Card>
          </div>

          <div style={{ marginTop: 12 }}>
            <Card title={<><Icon name="bell" size={18} /> {t("comms.title")}</>} action={<span className="z-badge z-badge-warn">{t("comms.badge")}</span>}>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.8, color: "#3C5A48" }}>{t("comms.body")}</p>
            </Card>
          </div>

          <div style={{ marginTop: 20 }}>
            <PageHeader title={t("dash.sections")} sub={t("dash.sectionsSub")} />
            <div className="zp-sec">
              {NAV_GROUPS.filter((g) => g.key !== "nav.overview").flatMap((g) => g.items).filter((i) => !i.soon && i.href !== "/admin/classic").map((i) => (
                <Link key={i.href} href={i.href} className="zp-card zp-row" style={{ borderTop: "1px solid #E3ECE5", padding: 14, minHeight: 60 }}>
                  <span className="ic"><Icon name={i.icon} size={19} /></span><b style={{ flex: 1 }}>{t(i.label)}</b>
                  <Icon name={lang === "en" ? "chevR" : "chevL"} size={18} />
                </Link>
              ))}
            </div>
          </div>
          <p style={{ fontSize: 12.5, color: "var(--z-muted)", marginTop: 14 }}>
            {t("dash.walmNote")}{at ? ` · ${t("dash.updated")}: ${at.toLocaleTimeString(locale, { timeStyle: "short" })}` : ""}
          </p>
        </>
      )}
    </div>
  );
}
