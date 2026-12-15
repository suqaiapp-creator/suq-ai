"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import Icon from "../../components/Icon";
import useLang from "../../components/useLang";
import useCaps from "../../components/useCaps";
import { productStatus, STATUS_UI } from "../../lib/product-status";

const T = {
  ar: { title: "منتجاتي", add: "إضافة", search: "ابحث باسم المنتج", all: "الكل", ready: "جاهزة", review: "تحتاج مراجعة", locked: "مقفلة", loading: "جاري التحميل...", err: "تعذر تحميل المنتجات.", retry: "إعادة المحاولة", empty: "ما عندك منتجات بعد", emptyD: "أضف أول منتج وصوّره، وسوِّ منه إعلان.", none: "ما فيه منتج يطابق بحثك", ad: "إنشاء إعلان", noprice: "بدون سعر", cur: "د.إ" },
  en: { title: "My products", add: "Add", search: "Search by product name", all: "All", ready: "Ready", review: "Needs review", locked: "Locked", loading: "Loading...", err: "Could not load products.", retry: "Retry", empty: "No products yet", emptyD: "Add your first product, shoot it and turn it into an ad.", none: "No product matches your search", ad: "Create ad", noprice: "No price", cur: "AED" },
};

export default function ProductsPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { lang, dir } = useLang();
  const caps = useCaps();
  const t = T[lang];
  const [st, setSt] = useState({ loading: true, error: false, products: [], shop: null });
  const [q, setQ] = useState("");
  const [f, setF] = useState("all");

  async function load() {
    setSt((s) => ({ ...s, loading: true, error: false }));
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return router.replace("/login");
      const { data: shop, error: se } = await supabase.from("shops").select("id, name, currency").eq("owner_id", user.id).order("created_at", { ascending: true }).limit(1).maybeSingle();
      if (se) throw se;
      if (!shop) return router.replace("/setup-shop");
      const { data, error } = await supabase.from("products").select("*").eq("shop_id", shop.id).order("created_at", { ascending: false });
      if (error) throw error;
      setSt({ loading: false, error: false, products: data || [], shop });
    } catch { setSt((s) => ({ ...s, loading: false, error: true })); }
  }
  useEffect(() => { load(); }, []);

  const rows = useMemo(() => st.products.map((p) => ({ p, s: productStatus(p, caps.paid_ai) })), [st.products, caps.paid_ai]);
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return rows.filter(({ p, s }) => {
      if (k && ![p.name, p.brand, p.category].filter(Boolean).some((v) => String(v).toLowerCase().includes(k))) return false;
      if (f === "ready") return s === "ready";
      if (f === "review") return s === "review" || s === "manual" || s === "processing";
      if (f === "locked") return s === "locked";
      return true;
    });
  }, [rows, q, f]);
  const count = (fn) => rows.filter(fn).length;
  const chips = [["all", t.all, rows.length], ["ready", t.ready, count((r) => r.s === "ready")], ["review", t.review, count((r) => ["review", "manual", "processing"].includes(r.s))], ["locked", t.locked, count((r) => r.s === "locked")]];

  return (
    <main dir={dir} lang={lang} className="z-page">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <h1 className="z-title">{t.title}</h1>
        <Link href="/create?new=1" className="z-btn" style={{ width: "auto", minHeight: 44, padding: "0 16px" }}><Icon name="plus" size={18} />{t.add}</Link>
      </div>
      <div style={{ position: "relative", marginTop: 12 }}>
        <Icon name="search" size={18} style={{ position: "absolute", top: 15, insetInlineStart: 14, color: "var(--z-muted)" }} />
        <input className="z-input" style={{ paddingInlineStart: 40 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.search} aria-label={t.search} />
      </div>
      <div className="z-scroll-x" style={{ marginTop: 10 }}>
        {chips.map(([id, label, n]) => <button key={id} type="button" className="z-chip" aria-pressed={f === id} onClick={() => setF(id)}>{label}<span style={{ opacity: .75 }}>{n}</span></button>)}
      </div>

      {st.loading && <p className="z-sub" style={{ marginTop: 16 }}>{t.loading}</p>}
      {st.error && <div style={{ marginTop: 14 }}><div className="z-notice" role="alert" style={{ background: "#fef2f2", color: "#991b1b" }}>{t.err}</div><button className="z-btn" style={{ marginTop: 10 }} onClick={load}>{t.retry}</button></div>}
      {!st.loading && !st.error && rows.length === 0 && (
        <div className="z-card" style={{ textAlign: "center", marginTop: 16, padding: 24 }}>
          <Icon name="box" size={36} style={{ color: "var(--z-primary)" }} />
          <div style={{ fontWeight: 800, marginTop: 8 }}>{t.empty}</div>
          <p className="z-sub">{t.emptyD}</p>
          <Link href="/create?new=1" className="z-btn" style={{ marginTop: 6 }}>{t.add}</Link>
        </div>
      )}
      {!st.loading && !st.error && rows.length > 0 && shown.length === 0 && <p className="z-sub" style={{ marginTop: 16 }}>{t.none}</p>}

      <div className="z-grid" style={{ marginTop: 12 }}>
        {shown.map(({ p, s }) => {
          const ui = STATUS_UI[s];
          const price = p.price ? `${p.price} ${(p.currency || st.shop?.currency || "AED") === "AED" ? t.cur : p.currency}` : t.noprice;
          return (
            <Link key={p.id} href={`/products/${p.id}`} className="z-card" style={{ padding: 8, textDecoration: "none", color: "inherit", display: "block" }}>
              <span className="z-thumb">{p.image_url ? <img src={p.image_url} alt={p.name || ""} loading="lazy" /> : <span style={{ display: "flex", height: "100%", alignItems: "center", justifyContent: "center", color: "var(--z-muted)" }}><Icon name="image" size={30} /></span>}</span>
              <div style={{ fontWeight: 800, fontSize: 14.5, marginTop: 8, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginTop: 4 }}>
                <span style={{ fontSize: 13, color: "var(--z-muted)" }}>{price}</span>
                <span className={`z-badge ${ui.cls}`}>{lang === "en" ? ui.en : ui.ar}</span>
              </div>
            </Link>
          );
        })}
      </div>
    </main>
  );
}
