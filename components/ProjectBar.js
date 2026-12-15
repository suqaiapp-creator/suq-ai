"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "../lib/supabase/client";
import Icon from "./Icon";
import Sheet from "./Sheet";
import useLang from "./useLang";

const TX = {
  ar: { back: "مشاريعي", image: "صورة إعلانية", video: "فيديو إعلاني", marketing: "محتوى تسويقي", save: "حفظ", share: "مشاركة", reuse: "إعادة الاستخدام", del: "حذف", delT: "حذف هذا المشروع؟", delD: "سيُحذف نهائياً ولا يمكن التراجع.", cancel: "إلغاء", confirm: "نعم، احذف", delErr: "تعذر الحذف.", copied: "تم نسخ الرابط", edit: "المعاينة والتعديل بالأسفل" },
  en: { back: "Projects", image: "Ad image", video: "Ad video", marketing: "Marketing content", save: "Save", share: "Share", reuse: "Reuse", del: "Delete", delT: "Delete this project?", delD: "It will be deleted permanently.", cancel: "Cancel", confirm: "Yes, delete", delErr: "Could not delete.", copied: "Link copied", edit: "Preview and edit below" },
};
const TABLE = { image: "ad_images", video: "ad_videos" };

/* شريط موحد فوق صفحات تفاصيل الصور والفيديوهات والمحتوى التسويقي: رجوع، النوع، حفظ، مشاركة، إعادة استخدام، حذف.
   المعاينة والتعديل تبقى في الصفحة الأصلية تحته (بدون إعادة بناء الوظائف). */
export default function ProjectBar({ kind }) {
  const { id } = useParams();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { lang, dir } = useLang();
  const t = TX[lang];
  const [item, setItem] = useState(null);
  const [name, setName] = useState("");
  const [shopId, setShopId] = useState(null);
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const { data: shop } = await supabase.from("shops").select("id").eq("owner_id", user.id).order("created_at", { ascending: true }).limit(1).maybeSingle();
        if (!shop) return;
        setShopId(shop.id);
        let row = null;
        if (kind === "marketing") {
          const { data } = await supabase.from("marketing_contents").select("id, product_id, created_at").eq("product_id", id).eq("shop_id", shop.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
          row = data || { product_id: id };
        } else {
          const cols = kind === "image" ? "id, product_id, image_url, created_at" : "id, product_id, video_url, thumbnail_url, created_at";
          const { data } = await supabase.from(TABLE[kind]).select(cols).eq("id", id).eq("shop_id", shop.id).maybeSingle();
          row = data;
        }
        if (!row) return;
        setItem(row);
        if (row.product_id) { const { data: p } = await supabase.from("products").select("name").eq("id", row.product_id).maybeSingle(); setName(p?.name || ""); }
      } catch {}
    })();
  }, [id, kind]);

  const media = item?.image_url || item?.video_url || "";
  async function share() {
    try { if (navigator.share) await navigator.share({ title: name || "ZAHLA", url: media }); else { await navigator.clipboard.writeText(media); setNote(t.copied); } } catch {}
  }
  async function remove() {
    setBusy(true);
    const { error } = await supabase.from(TABLE[kind]).delete().eq("id", id).eq("shop_id", shopId);
    setBusy(false);
    if (error) { setNote(t.delErr); setSheet(false); return; }
    router.replace("/designs");
  }
  const btn = { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 3, padding: "8px 2px", border: 0, background: "none", color: "var(--z-primary)", font: "700 12px var(--z-font)", cursor: "pointer", textDecoration: "none" };
  return (
    <div dir={dir} lang={lang} style={{ background: "#fff", borderBottom: "1px solid var(--z-line)", padding: "calc(8px + env(safe-area-inset-top)) 12px 4px", position: "sticky", top: 0, zIndex: 30 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Link href="/designs" aria-label={t.back} style={{ display: "inline-flex", alignItems: "center", color: "var(--z-muted)", fontWeight: 700, textDecoration: "none", minHeight: 40, gap: 2 }}><Icon name={lang === "en" ? "chevL" : "chevR"} size={20} />{t.back}</Link>
        <div style={{ flex: 1, minWidth: 0, textAlign: "center", fontWeight: 800, fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t[kind]}{name ? ` · ${name}` : ""}</div>
        <span style={{ width: 60 }} />
      </div>
      {item && (
        <div style={{ display: "flex", justifyContent: "space-around" }}>
          {media && <a href={media} download target="_blank" rel="noopener noreferrer" style={btn}><Icon name="download" size={20} />{t.save}</a>}
          {media && <button type="button" style={btn} onClick={share}><Icon name="share" size={20} />{t.share}</button>}
          {item.product_id && <Link href={`/create?product=${item.product_id}`} style={btn}><Icon name="refresh" size={20} />{t.reuse}</Link>}
          {kind !== "marketing" && <button type="button" style={{ ...btn, color: "var(--z-danger)" }} onClick={() => setSheet(true)}><Icon name="trash" size={20} />{t.del}</button>}
        </div>
      )}
      {note && <div className="z-notice" role="status" style={{ margin: "4px 0 6px" }}>{note}</div>}
      <Sheet open={sheet} onClose={() => !busy && setSheet(false)} title={t.delT} dir={dir}>
        <p className="z-sub" style={{ marginTop: 0 }}>{t.delD}</p>
        <div style={{ display: "flex", gap: 10 }}>
          <button type="button" className="z-btn z-btn-ghost" disabled={busy} onClick={() => setSheet(false)}>{t.cancel}</button>
          <button type="button" className="z-btn" disabled={busy} style={{ background: "var(--z-danger)" }} onClick={remove}>{t.confirm}</button>
        </div>
      </Sheet>
    </div>
  );
}
