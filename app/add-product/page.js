"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import Icon from "../../components/Icon";
import ProductForm, { EMPTY_FORM } from "../../components/ProductForm";
import useLang from "../../components/useLang";
import useCaps from "../../components/useCaps";

const T = {
  ar: { title: "إضافة منتج", back: "منتجاتي", loading: "جاري التحميل...", noShop: "لا يوجد محل مرتبط بحسابك. أنشئ بيانات المحل أولاً.", nameReq: "اسم المنتج مطلوب.", priceBad: "السعر غير صحيح.", saveErr: "حدث خطأ أثناء إضافة المنتج.", ok: "تمت إضافة المنتج." },
  en: { title: "Add product", back: "Products", loading: "Loading...", noShop: "No shop is linked to your account. Set up your shop first.", nameReq: "Product name is required.", priceBad: "Invalid price.", saveErr: "Could not add the product.", ok: "Product added." },
};
const num = (v) => (v === "" ? null : Number(v));

export default function AddProductPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { lang, dir } = useLang();
  const caps = useCaps();
  const t = T[lang];
  const [ctx, setCtx] = useState({ loading: true, user: null, shop: null });
  const [form, setForm] = useState(EMPTY_FORM);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return router.replace("/login");
      const { data: shop } = await supabase.from("shops").select("id, name, currency").eq("owner_id", user.id).order("created_at", { ascending: true }).limit(1).maybeSingle();
      if (!shop) { setCtx({ loading: false, user, shop: null }); setError(t.noShop); return; }
      if (shop.currency) setForm((f) => ({ ...f, currency: shop.currency }));
      setCtx({ loading: false, user, shop });
    })();
  }, []);

  function onFile(f) { setFile(f); setPreview(URL.createObjectURL(f)); }

  async function submit() {
    setError(""); setMessage("");
    if (!ctx.shop) return setError(t.noShop);
    if (!form.name.trim()) return setError(t.nameReq);
    if (form.price !== "" && (Number.isNaN(Number(form.price)) || Number(form.price) < 0)) return setError(t.priceBad);
    setSaving(true);
    try {
      let imageUrl = null;
      if (file) {
        const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
        const path = `${ctx.user.id}/${crypto.randomUUID()}.${ext}`;
        const { error: ue } = await supabase.storage.from("products").upload(path, file, { cacheControl: "3600", upsert: false, contentType: file.type });
        if (ue) throw ue;
        imageUrl = supabase.storage.from("products").getPublicUrl(path).data.publicUrl;
      }
      const clean = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, typeof v === "string" ? (v.trim() || null) : v]));
      const row = { ...clean, shop_id: ctx.shop.id, name: form.name.trim(), price: num(form.price), currency: form.currency || "AED", product_type: form.product_type || "local", image_url: imageUrl,
        // ضوابط التحقق والسلامة كما كانت: منتج جديد غير موثّق
        verification_status: "unverified", ai_status: "pending", safety_status: "clear", safety_level: "low" };
      const { data: p, error: pe } = await supabase.from("products").insert(row).select("*").single();
      if (pe) throw pe;
      try { await supabase.from("activity_logs").insert({ user_id: ctx.user.id, shop_id: ctx.shop.id, action: "create_product", entity_type: "product", entity_id: p.id, description: `تمت إضافة المنتج: ${p.name}`, metadata: { product_id: p.id, product_name: p.name, product_type: p.product_type } }); } catch {}
      setMessage(t.ok);
      // التحليل الذكي مدفوع: لا نحوّل إليه إلا إذا كان متاحاً، وإلا إلى صفحة المنتج
      router.push(caps.paid_ai ? `/product-intelligence/${p.id}` : `/products/${p.id}`);
    } catch (e) { setError(e?.message || t.saveErr); setSaving(false); }
  }

  return (
    <main dir={dir} lang={lang} className="z-page">
      <Link href="/products" style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--z-muted)", textDecoration: "none", fontWeight: 600, minHeight: 40 }}><Icon name={lang === "en" ? "chevL" : "chevR"} size={18} />{t.back}</Link>
      <h1 className="z-title" style={{ marginBottom: 12 }}>{t.title}</h1>
      {ctx.loading ? <p className="z-sub">{t.loading}</p> : (
        <ProductForm mode="add" form={form} setForm={setForm} imageUrl={preview} onFile={onFile} onSubmit={submit} onCancel={() => router.push("/products")} saving={saving} error={error} message={message} />
      )}
    </main>
  );
}
