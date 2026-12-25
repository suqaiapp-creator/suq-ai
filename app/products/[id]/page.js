"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import Icon from "../../../components/Icon";
import Sheet from "../../../components/Sheet";
import useLang from "../../../components/useLang";
import useCaps from "../../../components/useCaps";
import { productStatus, STATUS_UI } from "../../../lib/product-status";

const T = {
  ar: { back: "منتجاتي", loading: "جاري التحميل...", err: "تعذر تحميل المنتج.", retry: "إعادة المحاولة", nf: "المنتج غير موجود", ad: "إنشاء إعلان", edit: "تعديل", more: "خيارات", info: "تفاصيل المنتج", brand: "الماركة", cat: "التصنيف", desc: "الوصف", price: "السعر", cur: "د.إ", designs: "التصاميم", videos: "الفيديوهات", mkt: "المحتوى التسويقي", none: "لا يوجد بعد", open: "فتح", analyze: "تحليل المنتج بالذكاء الاصطناعي", del: "حذف المنتج", delT: "حذف هذا المنتج؟", delD: "سيُحذف المنتج مع محتواه المرتبط به، ولا يمكن التراجع.", cancel: "إلغاء", confirm: "نعم، احذف", deleting: "جاري الحذف...", delErr: "تعذر حذف المنتج.", locked: "هذا المنتج مقفل ولا يمكن إنشاء إعلان له.", manual: "لم يُحلَّل بعد (التحليل الذكي غير متاح حالياً). يمكنك إنشاء إعلان مجاني، وقد يُطلب منك تأكيد صحة بيانات المنتج.", mktItem: "محتوى تسويقي" },
  en: { back: "Products", loading: "Loading...", err: "Could not load the product.", retry: "Retry", nf: "Product not found", ad: "Create ad", edit: "Edit", more: "Options", info: "Product details", brand: "Brand", cat: "Category", desc: "Description", price: "Price", cur: "AED", designs: "Designs", videos: "Videos", mkt: "Marketing content", none: "None yet", open: "Open", analyze: "Analyze product with AI", del: "Delete product", delT: "Delete this product?", delD: "The product and its related content will be deleted. This cannot be undone.", cancel: "Cancel", confirm: "Yes, delete", deleting: "Deleting...", delErr: "Could not delete the product.", locked: "This product is locked; ads cannot be created for it.", manual: "Not analyzed yet (AI analysis is currently unavailable). You can create a free ad; you may be asked to confirm the product data is accurate.", mktItem: "Marketing content" },
};

function Section({ title, count, children }) {
  return (
    <section style={{ marginTop: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}><h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>{title}</h2><span className="z-sub" style={{ margin: 0 }}>{count}</span></div>
      <div style={{ marginTop: 8 }}>{children}</div>
    </section>
  );
}

export default function ProductDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { lang, dir } = useLang();
  const caps = useCaps();
  const t = T[lang];
  const [st, setSt] = useState({ loading: true, error: false, p: null, shop: null, designs: [], videos: [], mkt: [] });
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dErr, setDErr] = useState("");

  async function load() {
    setSt((s) => ({ ...s, loading: true, error: false }));
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return router.replace("/login");
      const { data: shop } = await supabase.from("shops").select("id, currency").eq("owner_id", user.id).order("created_at", { ascending: true }).limit(1).maybeSingle();
      if (!shop) return router.replace("/setup-shop");
      const { data: p, error } = await supabase.from("products").select("*").eq("id", id).eq("shop_id", shop.id).maybeSingle();
      if (error) throw error;
      if (!p) return setSt({ loading: false, error: false, p: null, shop, designs: [], videos: [], mkt: [] });
      const [d, v, m] = await Promise.all([
        supabase.from("ad_images").select("id, image_url, status, created_at").eq("product_id", id).eq("shop_id", shop.id).order("created_at", { ascending: false }).limit(60),
        supabase.from("ad_videos").select("id, video_url, thumbnail_url, status, created_at, mode").eq("product_id", id).eq("shop_id", shop.id).order("created_at", { ascending: false }).limit(30),
        supabase.from("marketing_contents").select("id, created_at").eq("product_id", id).eq("shop_id", shop.id).order("created_at", { ascending: false }).limit(10),
      ]);
      setSt({ loading: false, error: false, p, shop, designs: (d.data || []).filter((x) => x.image_url), videos: (v.data || []).filter((x) => x.mode !== "studio_recipes"), mkt: m.data || [] });
    } catch { setSt((s) => ({ ...s, loading: false, error: true })); }
  }
  useEffect(() => { load(); }, [id]);

  async function remove() {
    setBusy(true); setDErr("");
    const { error } = await supabase.from("products").delete().eq("id", id).eq("shop_id", st.shop.id);
    if (error) { setDErr(t.delErr); setBusy(false); return; }
    router.replace("/products");
  }

  if (st.loading) return <main dir={dir} className="z-page"><p className="z-sub">{t.loading}</p></main>;
  if (st.error) return <main dir={dir} className="z-page"><div className="z-notice" role="alert" style={{ background: "#fef2f2", color: "#991b1b" }}>{t.err}</div><button className="z-btn" style={{ marginTop: 12 }} onClick={load}>{t.retry}</button></main>;
  const { p, designs, videos, mkt } = st;
  const back = <Link href="/products" style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--z-muted)", textDecoration: "none", fontWeight: 600, minHeight: 40 }}><Icon name={lang === "en" ? "chevL" : "chevR"} size={18} />{t.back}</Link>;
  if (!p) return <main dir={dir} className="z-page">{back}<p className="z-sub">{t.nf}</p></main>;

  const s = productStatus(p, caps.paid_ai), ui = STATUS_UI[s];
  const locked = s === "locked";
  const fmt = (d) => { try { return new Date(d).toLocaleDateString(lang === "en" ? "en-GB" : "ar-AE"); } catch { return ""; } };
  const price = p.price ? `${p.price} ${(p.currency || st.shop?.currency || "AED") === "AED" ? t.cur : p.currency}` : "";

  return (
    <main dir={dir} lang={lang} className="z-page">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        {back}
        <button type="button" className="z-chip" aria-label={t.more} onClick={() => setMenu(true)} style={{ width: 44, padding: 0, justifyContent: "center" }}><Icon name="more" size={22} stroke={3} /></button>
      </div>

      <div className="z-card" style={{ display: "flex", gap: 12, marginTop: 8 }}>
        <span className="z-thumb" style={{ width: 96, height: 96, flexShrink: 0 }}>{p.image_url ? <img src={p.image_url} alt={p.name || ""} /> : null}</span>
        <div style={{ minWidth: 0 }}>
          <h1 className="z-title" style={{ fontSize: 20, margin: 0 }}>{p.name}</h1>
          {price && <div style={{ marginTop: 4, fontWeight: 700 }}>{price}</div>}
          <span className={`z-badge ${ui.cls}`} style={{ marginTop: 8 }}>{lang === "en" ? ui.en : ui.ar}</span>
        </div>
      </div>

      {locked && <div className="z-notice" role="alert" style={{ marginTop: 12, background: "#fef2f2", color: "#991b1b" }}>{t.locked}</div>}
      {s === "manual" && <div className="z-notice" style={{ marginTop: 12 }}>{t.manual}</div>}

      <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
        {!locked && <Link href={`/create?product=${p.id}`} className="z-btn" style={{ flex: 2 }}><Icon name="spark" size={19} />{t.ad}</Link>}
        <Link href={`/edit-product/${p.id}`} className="z-btn z-btn-ghost" style={{ flex: 1 }}><Icon name="edit" size={18} />{t.edit}</Link>
      </div>

      <Section title={t.designs} count={designs.length || ""}>
        {designs.length === 0 ? <p className="z-sub">{t.none}</p> : (
          <div className="z-grid">{designs.map((d) => <Link key={d.id} href={`/designs/${d.id}`} className="z-thumb" aria-label={t.open}><img src={d.image_url} alt="" loading="lazy" /></Link>)}</div>
        )}
      </Section>
      <Section title={t.videos} count={videos.length || ""}>
        {videos.length === 0 ? <p className="z-sub">{t.none}</p> : (
          <div className="z-grid">{videos.map((v) => (
            <Link key={v.id} href={`/videos/${v.id}`} className="z-thumb" aria-label={t.open}>
              {v.thumbnail_url ? <img src={v.thumbnail_url} alt="" loading="lazy" /> : v.video_url ? <video src={v.video_url} muted playsInline preload="metadata" /> : null}
              <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff" }}><span style={{ background: "rgba(0,0,0,.45)", borderRadius: 999, padding: 8, display: "flex" }}><Icon name="play" size={20} /></span></span>
            </Link>
          ))}</div>
        )}
      </Section>
      <Section title={t.mkt} count={mkt.length || ""}>
        {mkt.length === 0 ? <p className="z-sub">{t.none}</p> : (
          <Link href={`/marketing/${p.id}`} className="z-card" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", color: "inherit" }}><Icon name="doc" size={22} style={{ color: "var(--z-primary)" }} /><span style={{ flex: 1, fontWeight: 700 }}>{t.mktItem} · {fmt(mkt[0].created_at)}</span><Icon name={lang === "en" ? "chevR" : "chevL"} size={18} /></Link>
        )}
      </Section>

      <Section title={t.info}>
        <div className="z-card" style={{ fontSize: 14, lineHeight: 1.8 }}>
          {[[t.brand, p.brand], [t.cat, p.category], [t.desc, p.description]].filter(([, v]) => v).map(([k, v]) => <div key={k}><b>{k}: </b>{v}</div>)}
          {!p.brand && !p.category && !p.description && <span className="z-sub">{t.none}</span>}
        </div>
      </Section>

      <Sheet open={menu} onClose={() => setMenu(false)} title={t.more} dir={dir}>
        <div style={{ display: "grid", gap: 8 }}>
          <Link href={`/edit-product/${p.id}`} className="z-btn z-btn-ghost" style={{ justifyContent: "flex-start" }}><Icon name="edit" size={19} />{t.edit}</Link>
          {caps.paid_ai && <Link href={`/product-intelligence/${p.id}`} className="z-btn z-btn-ghost" style={{ justifyContent: "flex-start" }}><Icon name="spark" size={19} />{t.analyze}</Link>}
          <button type="button" className="z-btn z-btn-ghost" style={{ justifyContent: "flex-start", color: "var(--z-danger)" }} onClick={() => { setMenu(false); setConfirm(true); }}><Icon name="trash" size={19} />{t.del}</button>
        </div>
      </Sheet>
      <Sheet open={confirm} onClose={() => !busy && setConfirm(false)} title={t.delT} dir={dir}>
        <p className="z-sub" style={{ marginTop: 0 }}>{t.delD}</p>
        {dErr && <div className="z-notice" role="alert" style={{ background: "#fef2f2", color: "#991b1b", marginBottom: 8 }}>{dErr}</div>}
        <div style={{ display: "flex", gap: 10 }}>
          <button type="button" className="z-btn z-btn-ghost" disabled={busy} onClick={() => setConfirm(false)}>{t.cancel}</button>
          <button type="button" className="z-btn" disabled={busy} style={{ background: "var(--z-danger)" }} onClick={remove}>{busy ? t.deleting : t.confirm}</button>
        </div>
      </Sheet>
    </main>
  );
}
