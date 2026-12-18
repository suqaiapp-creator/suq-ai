"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import Icon from "../../components/Icon";
import ProductForm, { EMPTY_FORM } from "../../components/ProductForm";
import useLang from "../../components/useLang";
import useCaps from "../../components/useCaps";
import { messageFor, isOnline, uploadErrorKind, ensureUploaded } from "../../lib/products/net";
import { runCreate } from "../../lib/products/flow";
import useCreateOp from "../../lib/products/use-create-op";
import PendingBanner from "../../components/PendingBanner";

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
  // عملية الإنشاء: request_id ثابت حتى النجاح المؤكد + استعادة بعد إعادة التحميل (sessionStorage) دون إرسال تلقائي
  const op = useCreateOp(ctx.user?.id, ctx.shop?.id, "add_form");
  const [form, setForm] = useState(EMPTY_FORM);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const upRef = useRef(null);   // الصورة المرفوعة (لإعادة استعمالها)
  const busy = useRef(false);
  const navigating = useRef(false);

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

  function onFile(f) { upRef.current = null; setFile(f); setPreview(URL.createObjectURL(f)); }

  async function submit() {
    if (busy.current) return;   // يمنع الضغط المتكرر قبل أن تُحدَّث الحالة
    setError(""); setMessage("");
    if (!ctx.shop) return setError(t.noShop);
    if (!form.name.trim()) return setError(t.nameReq);
    if (form.price !== "" && (Number.isNaN(Number(form.price)) || Number(form.price) < 0)) return setError(t.priceBad);
    if (!isOnline()) return setError(messageFor("offline", lang));
    if (op.isBlocked()) return setError(messageFor("choosePrev", lang));   // عملية مستعادة: يلزم قرار المستخدم أولاً
    busy.current = true; setSaving(true);
    try {
      let imageUrl = null;
      if (file) {
        op.restoreUpload(upRef, file);
        try {
          imageUrl = await ensureUploaded(upRef, file, {
            userId: ctx.user.id, timeoutMs: 60000,
            prepare: async (f) => ({ body: f, ext: f.name.split(".").pop()?.toLowerCase() || "jpg", type: f.type }),
            upload: (path, up) => supabase.storage.from("products").upload(path, up.body, { cacheControl: "3600", upsert: false, contentType: up.type }),
            publicUrl: (path) => supabase.storage.from("products").getPublicUrl(path).data.publicUrl,
          });
        } catch (e) { setError(messageFor(uploadErrorKind(e), lang)); return; }
        op.rememberUpload(file, imageUrl);
      }
      const clean = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, typeof v === "string" ? (v.trim() || null) : v]));
      const fields = { ...clean, name: form.name.trim(), price: num(form.price) };
      const cur = op.getOp();
      const r = await runCreate(cur, { fields, imageUrl, source: "add_form" }, { onState: (o) => op.persist(o) });
      op.settle(r);
      if (r.status !== "done") { setError(messageFor(r.phase === "update" ? "updateFail" : r.kind, lang)); return; }
      const p = r.product;
      upRef.current = null;
      setMessage(r.imageKept ? messageFor("imageKept", lang) : t.ok); navigating.current = true;
      // التحليل الذكي مدفوع: لا نحوّل إليه إلا إذا كان متاحاً، وإلا إلى صفحة المنتج
      const dest = caps.paid_ai ? `/product-intelligence/${p.id}` : `/products/${p.id}`;
      if (r.imageKept) setTimeout(() => router.push(dest), 2500); else router.push(dest);
      return;   // نبقى في حالة "جاري الحفظ" حتى اكتمال الانتقال
    } catch { setError(t.saveErr); }
    finally { if (!navigating.current) { busy.current = false; setSaving(false); } }
  }

  return (
    <main dir={dir} lang={lang} className="z-page">
      <Link href="/products" style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--z-muted)", textDecoration: "none", fontWeight: 600, minHeight: 40 }}><Icon name={lang === "en" ? "chevL" : "chevR"} size={18} />{t.back}</Link>
      <h1 className="z-title" style={{ marginBottom: 12 }}>{t.title}</h1>
      {ctx.loading ? <p className="z-sub">{t.loading}</p> : (
        <>
        {op.pend && <PendingBanner restored={op.pend.restored} onContinue={op.continuePrevious} onNew={() => { op.startNew(upRef); setError(""); }} />}
        <ProductForm mode="add" form={form} setForm={setForm} imageUrl={preview} onFile={onFile} onSubmit={submit} onCancel={() => router.push("/products")} saving={saving} error={error} message={message} />
        </>
      )}
    </main>
  );
}
