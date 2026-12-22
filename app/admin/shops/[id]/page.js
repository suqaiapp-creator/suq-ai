"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { createClient } from "../../../../lib/supabase/client";
import { useAdminLang } from "../../../../lib/admin/i18n";
import { actionLabel } from "../../../../lib/admin/activity-labels";
import { fmtDate, isUuid } from "../../../../lib/admin/format";
import Icon from "../../../../components/Icon";
import { Card, StatCard, ErrorBox, Empty, Skeleton, StatusBadge, InfoRow } from "../../../../components/admin/ui";

const run = (q) => q.then((r) => (r.error ? { error: r.error, data: null, count: null } : r));
const head = (q) => run(q).then((r) => (r.error ? null : r.count ?? 0));
export default function ShopPage() {
  const { t, lang } = useAdminLang();
  const { id } = useParams();
  const supabase = useMemo(() => createClient(), []);
  const [s, setS] = useState(undefined); const [owner, setOwner] = useState(null); const [c, setC] = useState(null); const [prods, setProds] = useState(null); const [act, setAct] = useState(null); const [err, setErr] = useState("");
  const d = (x) => fmtDate(x, lang);
  const load = useCallback(async () => {
    if (!isUuid(id)) { setS(null); return; }
    setErr("");
    const r = await run(supabase.from("shops").select("*").eq("id", id).maybeSingle());
    if (r.error) { setErr(r.error.message); return; }
    if (!r.data) { setS(null); return; }
    setS(r.data);
    const [o, products, review, locked, designs, videos, marketing, pl, al] = await Promise.all([
      run(supabase.from("profiles").select("id,full_name,account_status,phone").eq("id", r.data.owner_id).maybeSingle()),
      head(supabase.from("products").select("id", { count: "exact", head: true }).eq("shop_id", id)),
      head(supabase.from("products").select("id", { count: "exact", head: true }).eq("shop_id", id).or("verification_status.eq.review,safety_status.eq.review")),
      head(supabase.from("products").select("id", { count: "exact", head: true }).eq("shop_id", id).in("safety_status", ["locked", "violation"])),
      head(supabase.from("ad_images").select("id", { count: "exact", head: true }).eq("shop_id", id)),
      head(supabase.from("ad_videos").select("id", { count: "exact", head: true }).eq("shop_id", id)),
      head(supabase.from("marketing_contents").select("id", { count: "exact", head: true }).eq("shop_id", id)),
      run(supabase.from("products").select("id,name,brand,verification_status,safety_status,created_at").eq("shop_id", id).order("created_at", { ascending: false }).limit(8)),
      run(supabase.from("activity_logs").select("id,action,description,entity_type,created_at").eq("shop_id", id).order("created_at", { ascending: false }).limit(10)),
    ]);
    setOwner(o.error ? null : o.data); setC({ products, review, locked, designs, videos, marketing });
    setProds(pl.error ? null : pl.data); setAct(al.error ? null : al.data);
  }, [supabase, id]);
  useEffect(() => { load(); }, [load]);
  if (err) return <div className="zp"><ErrorBox message={err} onRetry={load} /></div>;
  if (s === undefined) return <div className="zp"><Skeleton h={60} /><Skeleton h={220} style={{ marginTop: 12 }} /></div>;
  if (s === null) return <div className="zp"><Link href="/admin/shops" className="z-more">{t("s.back")}</Link><Empty>{t("s.noShops")}</Empty></div>;
  const sl = (x) => (x && t("st." + x) !== "st." + x ? t("st." + x) : x || undefined);
  const link = (v) => (v ? <bdi>{v}</bdi> : "—");
  const cv = (k) => (c ? c[k] : null);
  const denied = <Empty>{t("p.denied")}</Empty>;
  return (
    <div className="zp">
      <Link href="/admin/shops" className="z-more"><Icon name={lang === "en" ? "arrowL" : "arrowR"} size={16} /> {t("s.back")}</Link>
      <div className="zp-prof" style={{ marginTop: 8 }}>
        <div className="zp-av" aria-hidden="true"><Icon name="store" size={26} /></div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <h1 style={{ margin: 0, fontSize: 22, color: "var(--z-primary-dark)" }} dir="auto">{s.name}</h1>
          <div style={{ marginTop: 4 }}>{s.status ? <StatusBadge status={s.status} label={sl(s.status)} /> : null}</div>
        </div>
      </div>
      <div className="zp-grid zp-stats" style={{ margin: "14px 0 12px" }}>
        <StatCard icon="box" label={t("p.products")} value={cv("products")} loading={!c} />
        <StatCard icon="clipboard" label={t("p.review")} value={cv("review")} loading={!c} gold />
        <StatCard icon="shield" label={t("p.lockedP")} value={cv("locked")} loading={!c} />
        <StatCard icon="image" label={t("p.designs")} value={cv("designs")} loading={!c} />
        <StatCard icon="video" label={t("p.videos")} value={cv("videos")} loading={!c} />
        <StatCard icon="spark" label={t("p.marketing")} value={cv("marketing")} loading={!c} />
      </div>
      <div className="zp-grid zp-2">
        <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <Card title={t("s.info")}>
            <InfoRow label={t("s.owner")}>{owner ? <Link href={`/admin/merchants/${owner.id}`} className="z-more" dir="auto">{owner.full_name || "—"}</Link> : "—"}</InfoRow>
            {owner && <InfoRow label={t("m.status")}><StatusBadge status={owner.account_status} /></InfoRow>}
            <InfoRow label={t("s.emirate")}>{s.emirate}</InfoRow><InfoRow label={t("s.country")}>{s.country}</InfoRow><InfoRow label={t("s.address")}>{s.address}</InfoRow>
            <InfoRow label={t("s.description")}>{s.description}</InfoRow>
            <InfoRow label={t("s.created")}><bdi>{d(s.created_at)}</bdi></InfoRow><InfoRow label={t("p.updated")}><bdi>{d(s.updated_at)}</bdi></InfoRow>
          </Card>
          <Card title={t("s.social")}>
            <InfoRow label={t("m.phone")}>{link(s.phone)}</InfoRow><InfoRow label="WhatsApp">{link(s.whatsapp)}</InfoRow><InfoRow label="Email">{link(s.email)}</InfoRow>
            <InfoRow label={t("s.website")}>{link(s.website)}</InfoRow><InfoRow label="Instagram">{link(s.instagram)}</InfoRow><InfoRow label="TikTok">{link(s.tiktok)}</InfoRow><InfoRow label="Snapchat">{link(s.snapchat)}</InfoRow>
          </Card>
          <Card title={t("p.msgBtn")}>
            <button className="zp-btn ghost zp-dis" disabled aria-disabled="true"><Icon name="bell" size={17} />{t("p.msgBtn")}</button>
            <p style={{ fontSize: 13, color: "#4A6554", margin: "8px 0 0" }}>{t("p.msgSoon")}</p>
            <p style={{ fontSize: 13, color: "#4A6554", margin: "8px 0 0" }}>{t("s.statusNote")}</p>
          </Card>
        </div>
        <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <Card title={t("p.recentProducts")}>
            {prods == null ? (c ? denied : <Skeleton h={80} />) : prods.length === 0 ? <Empty>{t("p.noItems")}</Empty> : prods.map((x) => (
              <Link key={x.id} href={`/admin/products/${x.id}`} className="zp-row"><span className="ic"><Icon name="box" size={18} /></span>
                <span style={{ flex: 1, minWidth: 0 }}><b dir="auto">{x.name}</b><small>{x.brand || ""} <bdi>{d(x.created_at)}</bdi></small></span>
                <StatusBadge status={x.safety_status === "locked" || x.safety_status === "violation" ? x.safety_status : x.verification_status} /></Link>))}
          </Card>
          <Card title={t("s.activity")}>
            {act == null ? (c ? denied : <Skeleton h={80} />) : act.length === 0 ? <Empty>{t("p.noAct")}</Empty> : act.map((x) => (
              <div key={x.id} className="zp-row"><span className="ic"><Icon name="pulse" size={18} /></span>
                <span style={{ flex: 1, minWidth: 0 }}><b>{actionLabel(x.action, lang)}</b><small dir="auto">{x.entity_type ? x.entity_type + " · " : ""}<bdi>{d(x.created_at)}</bdi></small></span></div>))}
          </Card>
        </div>
      </div>
    </div>
  );
}
