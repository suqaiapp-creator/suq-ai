"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import Icon from "../../components/Icon";
import useLang from "../../components/useLang";

const T = {
  ar: { hi: "أهلاً", create: "إنشاء إعلان", createD: "صوّر منتجك أو اختره، ونجهز لك الإعلان", recent: "آخر مشاريعك", all: "عرض الكل", products: "منتجاتي", addProduct: "إضافة منتج", points: "نقاطك", noRecent: "ما أنشأت إعلانات بعد. ابدأ بأول إعلان.", loading: "جاري التحميل...", err: "تعذر تحميل البيانات. اسحب للتحديث أو أعد المحاولة.", retry: "إعادة المحاولة", pending: "قيد المعالجة", failed: "لم يكتمل" },
  en: { hi: "Hello", create: "Create an ad", createD: "Shoot or pick a product and we'll prepare the ad", recent: "Recent projects", all: "View all", products: "My products", addProduct: "Add product", points: "Your points", noRecent: "No ads yet. Start with your first one.", loading: "Loading...", err: "Could not load data. Please retry.", retry: "Retry", pending: "Processing", failed: "Incomplete" },
};

export default function HomePage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { lang, dir } = useLang();
  const t = T[lang];
  const [state, setState] = useState({ loading: true, error: false, shop: null, balance: null, designs: [], productCount: 0 });

  async function load() {
    setState((s) => ({ ...s, loading: true, error: false }));
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return router.replace("/login");
      const { data: shop } = await supabase.from("shops").select("id, name").eq("owner_id", user.id).order("created_at", { ascending: true }).limit(1).maybeSingle();
      if (!shop) return router.replace("/setup-shop");
      const [pts, des, cnt] = await Promise.all([
        supabase.from("user_points").select("balance").eq("user_id", user.id).maybeSingle(),
        supabase.from("ad_images").select("id, image_url, status, created_at, product_id").eq("shop_id", shop.id).order("created_at", { ascending: false }).limit(6),
        supabase.from("products").select("id", { count: "exact", head: true }).eq("shop_id", shop.id),
      ]);
      setState({ loading: false, error: false, shop, balance: pts.data ? Number(pts.data.balance || 0) : null, designs: des.data || [], productCount: cnt.count || 0 });
    } catch { setState((s) => ({ ...s, loading: false, error: true })); }
  }
  useEffect(() => { load(); }, []);

  const { loading, error, shop, balance, designs, productCount } = state;
  if (loading) return <main dir={dir} style={{ padding: 20 }}>{t.loading}</main>;
  if (error) return <main dir={dir} style={{ padding: 20 }}><div className="z-notice" role="alert" style={{ background: "#fef2f2", color: "#991b1b" }}>{t.err}</div><button className="z-btn" style={{ marginTop: 12 }} onClick={load}>{t.retry}</button></main>;

  return (
    <main dir={dir} lang={lang} style={{ minHeight: "100dvh", padding: "calc(18px + env(safe-area-inset-top)) 16px 8px", maxWidth: 560, margin: "0 auto" }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ color: "var(--z-muted)", fontSize: 14 }}>{t.hi}</div>
          <h1 className="z-title" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{shop?.name}</h1>
        </div>
        {balance !== null && (
          <Link href="/points" aria-label={t.points} className="z-chip" style={{ textDecoration: "none", color: "var(--z-primary)", borderColor: "var(--z-line)", fontWeight: 800 }}>
            <Icon name="bolt" size={17} />{balance}
          </Link>
        )}
      </header>

      <Link href="/create" style={{ display: "block", marginTop: 18, padding: 20, borderRadius: 22, background: "linear-gradient(135deg, var(--z-primary), var(--z-primary-dark))", color: "#fff", textDecoration: "none", boxShadow: "0 10px 24px rgba(14,90,63,.28)" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span style={{ width: 54, height: 54, borderRadius: 16, background: "rgba(255,255,255,.16)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--z-accent)" }}><Icon name="spark" size={30} /></span>
          <span style={{ flex: 1 }}><span style={{ display: "block", fontSize: 20, fontWeight: 800 }}>{t.create}</span><span style={{ display: "block", fontSize: 13.5, opacity: 0.85, marginTop: 2, lineHeight: 1.6 }}>{t.createD}</span></span>
          <Icon name={lang === "en" ? "arrowR" : "arrowL"} size={22} />
        </span>
      </Link>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 12 }}>
        <Link href="/create?new=1" className="z-card" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", color: "var(--z-ink)", fontWeight: 700, fontSize: 14.5 }}><Icon name="camera" size={22} style={{ color: "var(--z-primary)" }} />{t.addProduct}</Link>
        <Link href="/products" className="z-card" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", color: "var(--z-ink)", fontWeight: 700, fontSize: 14.5 }}><Icon name="box" size={22} style={{ color: "var(--z-primary)" }} />{t.products}<span style={{ marginInlineStart: "auto", color: "var(--z-muted)", fontWeight: 600 }}>{productCount}</span></Link>
      </div>

      <section style={{ marginTop: 22 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <h2 style={{ fontSize: 17, margin: 0, fontWeight: 800 }}>{t.recent}</h2>
          {designs.length > 0 && <Link href="/designs" style={{ color: "var(--z-primary)", fontWeight: 700, fontSize: 14, textDecoration: "none" }}>{t.all}</Link>}
        </div>
        {designs.length === 0 ? (
          <div className="z-card" style={{ textAlign: "center", color: "var(--z-muted)", padding: 24 }}><Icon name="image" size={34} /><p style={{ margin: "8px 0 0", lineHeight: 1.7 }}>{t.noRecent}</p></div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            {designs.map((d) => (
              <Link key={d.id} href="/designs" style={{ position: "relative", aspectRatio: "1/1", borderRadius: 14, overflow: "hidden", background: "var(--z-soft)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--z-muted)" }}>
                {d.image_url ? <img src={d.image_url} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Icon name="image" size={26} />}
                {d.status && d.status !== "completed" && <span style={{ position: "absolute", bottom: 4, insetInlineStart: 4, background: "rgba(0,0,0,.6)", color: "#fff", fontSize: 10.5, padding: "2px 7px", borderRadius: 999 }}>{d.status === "failed" ? t.failed : t.pending}</span>}
              </Link>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
