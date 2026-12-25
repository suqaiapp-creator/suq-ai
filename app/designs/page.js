"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { createClient } from "../../lib/supabase/client";
import Icon from "../../components/Icon";
import Sheet from "../../components/Sheet";
import useLang from "../../components/useLang";
import StudioProjectsList from "../../components/StudioProjectsList";

const T = {
  ar: { title: "مشاريعي", loading: "جاري التحميل...", err: "تعذر تحميل المشاريع.", retry: "إعادة المحاولة", all: "الكل", img: "صور", vid: "فيديوهات", mkt: "تسويق", search: "ابحث باسم المنتج", date: "التاريخ", clear: "مسح", empty: "ما عندك مشاريع بعد", emptyD: "سوِّ أول إعلان وراح يطلع هنا.", create: "إنشاء إعلان", none: "لا نتائج مطابقة", open: "فتح", share: "مشاركة", save: "حفظ", del: "حذف", cancel: "إلغاء", confirm: "نعم، احذف", delT: "حذف هذا المشروع؟", delD: "سيُحذف نهائياً ولا يمكن التراجع.", delErr: "تعذر الحذف.", mktItem: "محتوى تسويقي", imgItem: "صورة", vidItem: "فيديو", filterP: "منتج محدد", showAll: "عرض كل المشاريع", wip: "قيد التجهيز", failed: "فشل", adv: "مركز التصاميم المتقدم", more: "خيارات", noMedia: "لا توجد وسائط", copied: "تم نسخ الرابط" },
  en: { title: "Projects", loading: "Loading...", err: "Could not load projects.", retry: "Retry", all: "All", img: "Images", vid: "Videos", mkt: "Marketing", search: "Search by product name", date: "Date", clear: "Clear", empty: "No projects yet", emptyD: "Create your first ad and it will show up here.", create: "Create ad", none: "No matching results", open: "Open", share: "Share", save: "Save", del: "Delete", cancel: "Cancel", confirm: "Yes, delete", delT: "Delete this project?", delD: "It will be deleted permanently.", delErr: "Could not delete.", mktItem: "Marketing content", imgItem: "Image", vidItem: "Video", filterP: "Selected product", showAll: "Show all projects", wip: "In progress", failed: "Failed", adv: "Advanced design center", more: "Options", noMedia: "No media", copied: "Link copied" },
};

function Library() {
  const router = useRouter();
  const sp = useSearchParams();
  const productParam = sp.get("product");
  const supabase = useMemo(() => createClient(), []);
  const { lang, dir } = useLang();
  const t = T[lang];
  const [st, setSt] = useState({ loading: true, error: false, items: [], shop: null });
  const [f, setF] = useState(["images", "videos", "marketing"].includes(sp.get("f")) ? sp.get("f") : "all");
  const [q, setQ] = useState("");
  const [day, setDay] = useState("");
  const [sel, setSel] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  async function load() {
    setSt((s) => ({ ...s, loading: true, error: false }));
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return router.replace("/login");
      const { data: shop } = await supabase.from("shops").select("id").eq("owner_id", user.id).order("created_at", { ascending: true }).limit(1).maybeSingle();
      if (!shop) return router.replace("/setup-shop");
      const [pr, im, vi, mk] = await Promise.all([
        supabase.from("products").select("id, name").eq("shop_id", shop.id),
        supabase.from("ad_images").select("id, product_id, image_url, status, created_at").eq("shop_id", shop.id).order("created_at", { ascending: false }).limit(300),
        supabase.from("ad_videos").select("id, product_id, video_url, thumbnail_url, status, created_at, mode").eq("shop_id", shop.id).order("created_at", { ascending: false }).limit(150),
        supabase.from("marketing_contents").select("id, product_id, created_at").eq("shop_id", shop.id).order("created_at", { ascending: false }).limit(150),
      ]);
      if (im.error || vi.error || mk.error || pr.error) throw new Error("load");
      const names = Object.fromEntries((pr.data || []).map((p) => [p.id, p.name]));
      const items = [
        ...(im.data || []).map((x) => ({ kind: "image", id: x.id, pid: x.product_id, name: names[x.product_id] || "", media: x.image_url, status: x.status, at: x.created_at, href: `/designs/${x.id}` })),
        ...(vi.data || []).filter((x) => x.mode !== "studio_recipes").map((x) => ({ kind: "video", id: x.id, pid: x.product_id, name: names[x.product_id] || "", media: x.video_url, thumb: x.thumbnail_url, status: x.status, at: x.created_at, href: `/videos/${x.id}` })),
        ...(mk.data || []).map((x) => ({ kind: "marketing", id: x.id, pid: x.product_id, name: names[x.product_id] || "", at: x.created_at, href: `/marketing/${x.product_id}` })),
      ].sort((a, b) => String(b.at).localeCompare(String(a.at)));
      setSt({ loading: false, error: false, items, shop });
    } catch { setSt((s) => ({ ...s, loading: false, error: true })); }
  }
  useEffect(() => { load(); }, []);

  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return st.items.filter((i) => {
      if (productParam && i.pid !== productParam) return false;
      if (f === "images" && i.kind !== "image") return false;
      if (f === "videos" && i.kind !== "video") return false;
      if (f === "marketing" && i.kind !== "marketing") return false;
      if (k && !i.name.toLowerCase().includes(k)) return false;
      if (day && String(i.at || "").slice(0, 10) !== day) return false;
      return true;
    });
  }, [st.items, f, q, day, productParam]);

  const fmt = (d) => { try { return new Date(d).toLocaleDateString(lang === "en" ? "en-GB" : "ar-AE", { day: "numeric", month: "short" }); } catch { return ""; } };
  const counts = { all: st.items.length, images: st.items.filter((i) => i.kind === "image").length, videos: st.items.filter((i) => i.kind === "video").length, marketing: st.items.filter((i) => i.kind === "marketing").length };

  async function share(i) {
    try {
      if (navigator.share) { await navigator.share({ title: i.name || "ZAHLA", url: i.media }); }
      else { await navigator.clipboard.writeText(i.media); setNote(t.copied); }
    } catch {}
    setSel(null);
  }
  async function remove() {
    setBusy(true); setNote("");
    const table = sel.kind === "image" ? "ad_images" : "ad_videos";
    const { error } = await supabase.from(table).delete().eq("id", sel.id).eq("shop_id", st.shop.id);
    setBusy(false);
    if (error) { setNote(t.delErr); return; }
    setSt((s) => ({ ...s, items: s.items.filter((x) => !(x.kind === sel.kind && x.id === sel.id)) }));
    setConfirm(false); setSel(null);
  }
  const canManage = sel && sel.kind !== "marketing";
  const label = (i) => (i.kind === "image" ? t.imgItem : i.kind === "video" ? t.vidItem : t.mktItem);

  return (
    <main dir={dir} lang={lang} className="z-page">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <h1 className="z-title">{t.title}</h1>
        <Link href="/create" className="z-btn" style={{ width: "auto", minHeight: 44, padding: "0 16px" }}><Icon name="plus" size={18} />{t.create}</Link>
      </div>

      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <div style={{ position: "relative", flex: 1 }}>
          <Icon name="search" size={18} style={{ position: "absolute", top: 15, insetInlineStart: 14, color: "var(--z-muted)" }} />
          <input className="z-input" style={{ paddingInlineStart: 40 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.search} aria-label={t.search} />
        </div>
        <label className="z-input" style={{ width: 150, flexShrink: 0, position: "relative", display: "flex", alignItems: "center", gap: 8, cursor: "pointer", color: day ? "var(--z-ink)" : "var(--z-muted)", overflow: "hidden" }}>
          <Icon name="calendar" size={18} style={{ color: "var(--z-muted)" }} />
          <span style={{ fontSize: 14, fontWeight: 600, whiteSpace: "nowrap" }}>{day ? new Date(day + "T00:00:00").toLocaleDateString(lang === "en" ? "en-GB" : "ar-AE", { day: "numeric", month: "short" }) : t.date}</span>
          <input type="date" aria-label={t.date} value={day} onChange={(e) => setDay(e.target.value)} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer", fontSize: 16 }} />
        </label>
      </div>
      <div className="z-scroll-x" style={{ marginTop: 10 }}>
        {[["all", t.all], ["images", t.img], ["videos", t.vid], ["marketing", t.mkt]].map(([id, l]) => <button key={id} type="button" className="z-chip" aria-pressed={f === id} onClick={() => setF(id)}>{l}<span style={{ opacity: .75 }}>{counts[id]}</span></button>)}
        {(q || day) && <button type="button" className="z-chip" onClick={() => { setQ(""); setDay(""); }}><Icon name="x" size={14} />{t.clear}</button>}
      </div>
      {productParam && <div className="z-notice" style={{ marginTop: 10, display: "flex", justifyContent: "space-between", alignItems: "center" }}><span>{t.filterP}</span><Link href="/designs" style={{ color: "var(--z-primary)", fontWeight: 700 }}>{t.showAll}</Link></div>}
      {note && <div className="z-notice" role="status" style={{ marginTop: 10 }}>{note}</div>}
      <StudioProjectsList lang={lang} />

      {st.loading && <p className="z-sub" style={{ marginTop: 16 }}>{t.loading}</p>}
      {st.error && <div style={{ marginTop: 14 }}><div className="z-notice" role="alert" style={{ background: "#fef2f2", color: "#991b1b" }}>{t.err}</div><button className="z-btn" style={{ marginTop: 10 }} onClick={load}>{t.retry}</button></div>}
      {!st.loading && !st.error && st.items.length === 0 && (
        <div className="z-card" style={{ textAlign: "center", marginTop: 16, padding: 24 }}>
          <Icon name="grid" size={36} style={{ color: "var(--z-primary)" }} />
          <div style={{ fontWeight: 800, marginTop: 8 }}>{t.empty}</div>
          <p className="z-sub">{t.emptyD}</p>
          <Link href="/create" className="z-btn">{t.create}</Link>
        </div>
      )}
      {!st.loading && !st.error && st.items.length > 0 && shown.length === 0 && <p className="z-sub" style={{ marginTop: 16 }}>{t.none}</p>}

      <div className="z-grid" style={{ marginTop: 12 }}>
        {shown.map((i) => {
          const wip = ["pending", "processing", "generating"].includes(i.status);
          return (
            <div key={`${i.kind}-${i.id}`} style={{ position: "relative" }}>
              <Link href={i.href} className="z-thumb" aria-label={`${t.open}: ${label(i)} ${i.name}`}>
                {i.kind === "image" && i.media ? <img src={i.media} alt="" loading="lazy" />
                  : i.kind === "video" ? (i.thumb ? <img src={i.thumb} alt="" loading="lazy" /> : i.media ? <video src={i.media} muted playsInline preload="metadata" /> : null)
                  : null}
                {i.kind === "marketing" && <span style={{ display: "flex", height: "100%", alignItems: "center", justifyContent: "center", color: "var(--z-primary)" }}><span style={{ textAlign: "center" }}><Icon name="doc" size={38} /><span style={{ display: "block", fontWeight: 700, fontSize: 13, marginTop: 4 }}>{t.mktItem}</span></span></span>}
                {i.kind === "video" && <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff" }}><span style={{ background: "rgba(0,0,0,.45)", borderRadius: 999, padding: 8, display: "flex" }}><Icon name="play" size={20} /></span></span>}
                {(wip || i.status === "failed") && <span className={`z-badge ${i.status === "failed" ? "z-badge-bad" : "z-badge-mute"}`} style={{ position: "absolute", top: 8, insetInlineStart: 8 }}>{i.status === "failed" ? t.failed : t.wip}</span>}
              </Link>
              {i.kind !== "marketing" && <button type="button" aria-label={t.more} onClick={() => setSel(i)} style={{ position: "absolute", top: 6, insetInlineEnd: 6, width: 36, height: 36, borderRadius: 999, border: 0, background: "rgba(255,255,255,.92)", color: "var(--z-ink)", display: "flex", alignItems: "center", justifyContent: "center" }}><Icon name="more" size={20} stroke={3} /></button>}
              <div style={{ display: "flex", justifyContent: "space-between", gap: 6, marginTop: 5, fontSize: 12.5 }}>
                <span style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i.name || label(i)}</span>
                <span style={{ color: "var(--z-muted)", flexShrink: 0 }}>{fmt(i.at)}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ textAlign: "center", margin: "22px 0 6px" }}><Link href="/designs/center" style={{ color: "var(--z-muted)", fontSize: 13, fontWeight: 600 }}>{t.adv}</Link></div>

      <Sheet open={!!sel && !confirm} onClose={() => setSel(null)} title={sel ? `${label(sel)} ${sel.name}` : ""} dir={dir}>
        {sel && <div style={{ display: "grid", gap: 8 }}>
          <Link href={sel.href} className="z-btn"><Icon name="edit" size={19} />{t.open}</Link>
          {sel.media && <a href={sel.media} download target="_blank" rel="noopener noreferrer" className="z-btn z-btn-ghost"><Icon name="download" size={19} />{t.save}</a>}
          {sel.media && <button type="button" className="z-btn z-btn-ghost" onClick={() => share(sel)}><Icon name="share" size={19} />{t.share}</button>}
          <button type="button" className="z-btn z-btn-ghost" style={{ color: "var(--z-danger)" }} onClick={() => setConfirm(true)}><Icon name="trash" size={19} />{t.del}</button>
        </div>}
      </Sheet>
      <Sheet open={confirm && !!sel} onClose={() => !busy && setConfirm(false)} title={t.delT} dir={dir}>
        <p className="z-sub" style={{ marginTop: 0 }}>{t.delD}</p>
        <div style={{ display: "flex", gap: 10 }}>
          <button type="button" className="z-btn z-btn-ghost" disabled={busy} onClick={() => setConfirm(false)}>{t.cancel}</button>
          <button type="button" className="z-btn" disabled={busy} style={{ background: "var(--z-danger)" }} onClick={remove}>{t.confirm}</button>
        </div>
      </Sheet>
    </main>
  );
}

export default function ProjectsPage() { return <Suspense fallback={null}><Library /></Suspense>; }
