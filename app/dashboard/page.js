"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import Icon from "../../components/Icon";
import useLang from "../../components/useLang";
import useCaps from "../../components/useCaps";
import Logo from "../../components/Logo";
import { productStatus, STATUS_UI } from "../../lib/product-status";
import { loadCounts, buildFeed, OP_LABEL } from "../../lib/merchant-data";

const T = {
  ar: { image: "صورة", video: "فيديو", points: "رصيد النقاط", pointsHist: "سجل النقاط", create: "إنشاء إعلان", createD: "اختر منتجاً أو صوّره", products: "منتجات", designs: "تصاميم", videos: "فيديوهات", mkt: "محتوى تسويقي", services: "الخدمات السريعة", sProducts: "منتجاتي", sProjects: "مشاريعي", sActivity: "النشاط", sPoints: "النقاط", sMkt: "محتوى تسويقي", sVideo: "فيديو", sPublish: "النشر", sVoice: "الصوت", soon: "قريباً", lastProducts: "آخر المنتجات", lastMedia: "آخر التصاميم والفيديوهات", lastMkt: "آخر المحتوى التسويقي", lastAct: "آخر النشاطات", all: "عرض الكل", noMedia: "ما أنشأت إعلانات بعد. ابدأ بأول إعلان.", noProducts: "ما أضفت منتجات بعد.", mktOf: "نص تسويقي", ok: "نجح", bad: "فشل", run: "قيد التنفيذ", loading: "جاري التحميل...", err: "تعذر تحميل البيانات.", retry: "إعادة المحاولة", account: "حسابي", unnamed: "منتج" },
  en: { image: "Image", video: "Video", points: "Points balance", pointsHist: "Points history", create: "Create an ad", createD: "Choose a product or take a photo", products: "Products", designs: "Designs", videos: "Videos", mkt: "Marketing", services: "Quick services", sProducts: "Products", sProjects: "Projects", sActivity: "Activity", sPoints: "Points", sMkt: "Marketing", sVideo: "Video", sPublish: "Publish", sVoice: "Voice", soon: "Soon", lastProducts: "Latest products", lastMedia: "Latest designs & videos", lastMkt: "Latest marketing", lastAct: "Latest activity", all: "View all", noMedia: "No ads yet. Start with your first one.", noProducts: "No products yet.", mktOf: "Marketing copy", ok: "Done", bad: "Failed", run: "Running", loading: "Loading...", err: "Could not load data.", retry: "Retry", account: "Account", unnamed: "Product" },
};

export default function HomePage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { lang, dir } = useLang();
  const caps = useCaps();
  const t = T[lang];
  const [state, setState] = useState({ loading: true, error: false });
  const [logo, setLogo] = useState(null);

  async function load() {
    setState({ loading: true, error: false });
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return router.replace("/login");
      const { data: shop, error: shopErr } = await supabase.from("shops").select("id, name").eq("owner_id", user.id).order("created_at", { ascending: true }).limit(1).maybeSingle();
      if (shopErr) throw new Error("shop");
      if (!shop) return router.replace("/setup-shop");
      const [pts, prods, ims, vids, mks, counts] = await Promise.all([
        supabase.from("user_points").select("balance").eq("user_id", user.id).maybeSingle(),
        supabase.from("products").select("*").eq("shop_id", shop.id).order("created_at", { ascending: false }).limit(60),
        supabase.from("ad_images").select("*").eq("shop_id", shop.id).order("created_at", { ascending: false }).limit(12),
        supabase.from("ad_videos").select("*").eq("shop_id", shop.id).order("created_at", { ascending: false }).limit(12),
        supabase.from("marketing_contents").select("id, product_id, created_at").eq("shop_id", shop.id).order("created_at", { ascending: false }).limit(6),
        loadCounts(supabase, shop.id),
      ]);
      if (prods.error || ims.error || vids.error || mks.error) throw new Error("load");
      const products = prods.data || [];
      const names = Object.fromEntries(products.map((p) => [p.id, p.name]));
      const thumbs = Object.fromEntries(products.map((p) => [p.id, p.image_url]));
      const feed = buildFeed({ images: ims.data || [], videos: vids.data || [], marketing: mks.data || [], names, thumbs });
      setState({ loading: false, error: false, shop, balance: pts.data ? Number(pts.data.balance || 0) : null, counts, products: products.slice(0, 6), feed });
    } catch { setState({ loading: false, error: true }); }
  }
  useEffect(() => { load(); fetch("/api/shop/logo", { cache: "no-store" }).then((r) => r.json()).then((d) => setLogo(d?.logo_url || null)).catch(() => {}); }, []);

  const { loading, error, shop, balance, counts, products, feed } = state;
  if (loading) return <main dir={dir} style={{ padding: 20 }}>{t.loading}</main>;
  if (error) return <main dir={dir} style={{ padding: 20 }}><div className="z-notice" role="alert" style={{ background: "#fef2f2", color: "#991b1b" }}>{t.err}</div><button className="z-btn" style={{ marginTop: 12 }} onClick={load}>{t.retry}</button></main>;

  const chev = <Icon name={lang === "en" ? "chevR" : "chevL"} size={15} />;
  const media = feed.filter((f) => f.kind !== "marketing").slice(0, 6);
  const mkt = feed.filter((f) => f.kind === "marketing").slice(0, 3);
  const acts = feed.slice(0, 5);
  const df = (v) => { try { return new Date(v).toLocaleString(lang === "en" ? "en-GB" : "ar-AE", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); } catch { return ""; } };
  const stBadge = { ok: "", bad: "z-badge-bad", run: "z-badge-mute" };
  const services = [
    { icon: "box", l: t.sProducts, h: "/products" }, { icon: "grid", l: t.sProjects, h: "/designs" },
    { icon: "file", l: t.sActivity, h: "/activity" }, { icon: "bolt", l: t.sPoints, h: "/points" },
    { icon: "spark", l: t.sMkt, h: "/designs?f=marketing" }, { icon: "video", l: t.sVideo, h: "/videos/new" },
    { icon: "share", l: t.sPublish, soon: true }, { icon: "globe", l: t.sVoice, soon: true },
  ];

  return (
    <main dir={dir} lang={lang} style={{ minHeight: "100dvh", padding: "calc(18px + env(safe-area-inset-top)) 16px 8px", maxWidth: 560, margin: "0 auto" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 11 }}>
        {logo ? <img src={logo} alt={shop?.name || ""} width={48} height={48} style={{ width: 48, height: 48, borderRadius: 14, objectFit: "contain", background: "#fff", outline: "2px solid var(--z-accent)", flexShrink: 0 }} /> : <Logo size={48} />}
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ color: "var(--z-primary)", fontSize: 12.5, fontWeight: 800, letterSpacing: 0.5 }}>{lang === "en" ? "ZAHLA AI" : "زهلة | ZAHLA AI"}</div>
          <h1 className="z-title" style={{ fontSize: 20, lineHeight: 1.35, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{shop?.name}</h1>
        </div>
        <Link href="/account" aria-label={t.account} style={{ width: 44, height: 44, borderRadius: 14, background: "var(--z-soft)", border: "1px solid var(--z-line)", color: "var(--z-primary)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Icon name="user" size={21} /></Link>
      </header>

      <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
        <Link href="/points" className="z-hero" style={{ flex: 1.1, padding: 16, textDecoration: "none", display: "block" }} aria-label={`${t.points}: ${balance ?? "—"}`}>
          <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, opacity: 0.92 }}><Icon name="bolt" size={16} style={{ color: "var(--z-accent)" }} />{t.points}</span>
          <span style={{ display: "block", fontSize: 40, fontWeight: 800, lineHeight: 1.2 }}>{balance !== null ? balance : "—"}</span>
          <span style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 13, color: "#F2DDA0", fontWeight: 700 }}>{t.pointsHist}{chev}</span>
        </Link>
        <Link href="/create" className="z-gold" style={{ flex: 1, padding: 16, textDecoration: "none", display: "flex", flexDirection: "column", justifyContent: "space-between", minHeight: 118 }}>
          <span style={{ width: 42, height: 42, borderRadius: 13, background: "rgba(255,255,255,.5)", display: "flex", alignItems: "center", justifyContent: "center" }}><Icon name="spark" size={24} /></span>
          <span><span style={{ display: "block", fontSize: 18, fontWeight: 800, lineHeight: 1.3 }}>{t.create}</span><span style={{ display: "block", fontSize: 13, lineHeight: 1.4 }}>{t.createD}</span></span>
        </Link>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8, marginTop: 12 }}>
        {[[counts.products, t.products, "/products"], [counts.designs, t.designs, "/designs?f=images"], [counts.videos, t.videos, "/designs?f=videos"], [counts.marketing, t.mkt, "/designs?f=marketing"]].map(([n, l, h]) => (
          <Link key={l} href={h} className="z-card" aria-label={`${l}: ${n}`} style={{ textDecoration: "none", color: "inherit", textAlign: "center", padding: "10px 2px", minHeight: 64 }}><div style={{ fontSize: 21, fontWeight: 800, color: "var(--z-primary)", lineHeight: 1.3 }}>{n}</div><div className="z-sub" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.3 }}>{l}</div></Link>
        ))}
      </div>

      <h2 className="z-h2" style={{ margin: "22px 0 10px" }}>{t.services}</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: "14px 6px" }}>
        {services.map((s) => {
          const inner = (
            <>
              <span style={{ width: 56, height: 56, borderRadius: 18, background: "#fff", border: "1px solid var(--z-line)", display: "flex", alignItems: "center", justifyContent: "center", color: s.soon ? "var(--z-muted)" : "var(--z-primary)", boxShadow: "0 8px 20px rgba(12,42,30,.06)" }}><Icon name={s.icon} size={25} /></span>
              <span style={{ fontSize: 13, fontWeight: 700, textAlign: "center", lineHeight: 1.35 }}>{s.l}</span>
              {s.soon && <span className="z-badge z-badge-mute">{t.soon}</span>}
            </>
          );
          const st = { display: "flex", flexDirection: "column", alignItems: "center", gap: 6, textDecoration: "none", color: "var(--z-ink)" };
          return s.soon ? <div key={s.l} aria-disabled="true" style={{ ...st, opacity: 0.6 }}>{inner}</div> : <Link key={s.l} href={s.h} style={st}>{inner}</Link>;
        })}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "22px 0 10px" }}>
        <h2 className="z-h2">{t.lastProducts}</h2>
        {products.length > 0 && <Link href="/products" className="z-more">{t.all}{chev}</Link>}
      </div>
      {products.length === 0 ? <div className="z-card z-sub" style={{ textAlign: "center" }}>{t.noProducts}</div> : (
        <div className="z-scroll-x">
          {products.map((p) => {
            const st = STATUS_UI[productStatus(p, caps.paid_ai)];
            return (
              <Link key={p.id} href={`/products/${p.id}`} className="z-card" style={{ width: 138, flexShrink: 0, padding: 7, textDecoration: "none", color: "inherit" }}>
                <span className="z-thumb" style={{ borderRadius: 12 }}>{p.image_url ? <img src={p.image_url} alt="" loading="lazy" /> : <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--z-muted)" }}><Icon name="box" size={28} /></span>}</span>
                <span style={{ display: "block", fontWeight: 800, fontSize: 14.5, margin: "8px 0 5px", lineHeight: 1.35, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name || t.unnamed}</span>
                <span className={`z-badge ${st.cls}`}>{st[lang]}</span>
              </Link>
            );
          })}
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "22px 0 10px" }}>
        <h2 className="z-h2">{t.lastMedia}</h2>
        {media.length > 0 && <Link href="/designs" className="z-more">{t.all}{chev}</Link>}
      </div>
      {media.length === 0 ? (
        <div className="z-card" style={{ textAlign: "center", color: "var(--z-muted)", padding: 24 }}><Icon name="image" size={34} /><p style={{ margin: "8px 0 0", lineHeight: 1.7 }}>{t.noMedia}</p></div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8 }}>
          {media.map((d) => (
            <Link key={d.key} href={d.href} aria-label={d.kind === "video" ? t.video : t.image} className="z-thumb" style={{ display: "flex", alignItems: "center", justifyContent: "center", color: "var(--z-muted)" }}>
              {d.media ? <img src={d.media} alt="" loading="lazy" /> : <Icon name={d.kind === "video" ? "video" : "image"} size={26} />}
              <span style={{ position: "absolute", top: 5, insetInlineEnd: 5, background: "rgba(12,42,30,.82)", color: "#fff", borderRadius: 999, padding: "3px 8px", display: "flex", alignItems: "center", gap: 3, fontSize: 12, fontWeight: 700 }}><Icon name={d.kind === "video" ? "play" : "image"} size={11} />{d.kind === "video" ? t.video : t.image}</span>
              {d.status !== "ok" && <span className={`z-badge ${stBadge[d.status]}`} style={{ position: "absolute", bottom: 5, insetInlineStart: 5 }}>{d.status === "bad" ? t.bad : t.run}</span>}
            </Link>
          ))}
        </div>
      )}

      {mkt.length > 0 && (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "22px 0 10px" }}>
            <h2 className="z-h2">{t.lastMkt}</h2>
            <Link href="/designs?f=marketing" className="z-more">{t.all}{chev}</Link>
          </div>
          <div className="z-card" style={{ padding: "0 14px" }}>
            {mkt.map((m, i) => (
              <Link key={m.key} href={m.href} style={{ display: "flex", alignItems: "center", gap: 11, padding: "11px 0", borderTop: i ? "1px solid var(--z-line)" : 0, textDecoration: "none", color: "inherit" }}>
                <span style={{ width: 40, height: 40, borderRadius: 12, background: "var(--z-soft)", color: "var(--z-primary)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Icon name="spark" size={20} /></span>
                <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontWeight: 700, fontSize: 14.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.mktOf}{m.name ? ` · ${m.name}` : ""}</span><span className="z-sub" style={{ display: "block", margin: 0, fontSize: 12.5 }}>{df(m.at)}</span></span>
              </Link>
            ))}
          </div>
        </>
      )}

      {acts.length > 0 && (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "22px 0 10px" }}>
            <h2 className="z-h2">{t.lastAct}</h2>
            <Link href="/activity" className="z-more">{t.all}{chev}</Link>
          </div>
          <div className="z-card" style={{ padding: "0 14px" }}>
            {acts.map((a, i) => (
              <Link key={a.key} href={a.href} style={{ display: "flex", alignItems: "center", gap: 11, padding: "11px 0", borderTop: i ? "1px solid var(--z-line)" : 0, textDecoration: "none", color: "inherit" }}>
                <span style={{ width: 44, height: 44, borderRadius: 11, background: "var(--z-soft)", overflow: "hidden", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--z-primary)" }}>{a.media ? <img src={a.media} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Icon name={a.kind === "video" ? "video" : a.kind === "marketing" ? "spark" : "image"} size={20} />}</span>
                <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontWeight: 700, fontSize: 14.5 }}>{OP_LABEL[a.kind][lang]}</span><span className="z-sub" style={{ display: "block", margin: 0, fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.name ? `${a.name} · ` : ""}{df(a.at)}</span></span>
                <span className={`z-badge ${stBadge[a.status]}`}>{a.status === "ok" ? t.ok : a.status === "bad" ? t.bad : t.run}</span>
              </Link>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
