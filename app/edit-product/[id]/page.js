"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import Icon from "../../../components/Icon";
import ProductForm, { EMPTY_FORM } from "../../../components/ProductForm";
import useLang from "../../../components/useLang";
import { productStatus } from "../../../lib/product-status";
import { postJson, messageFor, isOnline, takeRequestId, clearRequestId, fingerprint } from "../../../lib/products/net";

const T = {
  ar: { title: "تعديل المنتج", back: "المنتج", loading: "جاري التحميل...", nf: "المنتج غير موجود.", denied: "غير مصرح لك بتعديل هذا المنتج.", nameReq: "اسم المنتج مطلوب.", priceBad: "السعر غير صحيح.", saveErr: "حدث خطأ أثناء حفظ التعديلات.", ok: "تم حفظ التعديلات.", locked: "هذا المنتج مقفل", lockedD: "المنتج المقفل لا يمكن استخدامه في الإعلانات حتى تتم مراجعته من الإدارة.", reason: "السبب", unclear: "معلومات المنتج غير مكتملة", unclearD: "أكمل البيانات. عند استخدام المنتج في الإعلان سيُطلب منك تأكيد مسؤوليتك عنه.", safety: "توجد ملاحظة على سلامة المنتج" },
  en: { title: "Edit product", back: "Product", loading: "Loading...", nf: "Product not found.", denied: "You are not allowed to edit this product.", nameReq: "Product name is required.", priceBad: "Invalid price.", saveErr: "Could not save changes.", ok: "Changes saved.", locked: "This product is locked", lockedD: "A locked product cannot be used in ads until the admin reviews it.", reason: "Reason", unclear: "Product information is incomplete", unclearD: "Complete the details. When you use this product in an ad you will be asked to confirm responsibility for it.", safety: "There is a safety note on this product" },
};
const KEYS = Object.keys(EMPTY_FORM);
const num = (v) => (v === "" ? null : Number(v));

export default function EditProductPage() {
  const { id } = useParams();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { lang, dir } = useLang();
  const t = T[lang];
  const [st, setSt] = useState({ loading: true, product: null, shop: null, user: null });
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const busy = useRef(false);
  const reqRef = useRef(null);   // معرّف الطلب: ثابت عند إعادة المحاولة فيمنع الخادم التكرار

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return router.replace("/login");
      const { data: p } = await supabase.from("products").select("*").eq("id", id).maybeSingle();
      if (!p) { setSt({ loading: false, product: null }); setError(t.nf); return; }
      const { data: shop } = await supabase.from("shops").select("id").eq("id", p.shop_id).eq("owner_id", user.id).maybeSingle();
      if (!shop) { setSt({ loading: false, product: null }); setError(t.denied); return; }
      setForm(Object.fromEntries(KEYS.map((k) => [k, p[k] === null || p[k] === undefined ? EMPTY_FORM[k] : String(p[k])])));
      setSt({ loading: false, product: p, shop, user });
    })();
  }, [id]);

  async function submit() {
    if (busy.current) return;   // يمنع الضغط المتكرر قبل تحديث الحالة
    setError(""); setMessage("");
    if (!form.name.trim()) return setError(t.nameReq);
    if (form.price !== "" && (Number.isNaN(Number(form.price)) || Number(form.price) < 0)) return setError(t.priceBad);
    if (!isOnline()) return setError(messageFor("offline", lang));
    busy.current = true; setSaving(true);
    try {
      const clean = Object.fromEntries(KEYS.map((k) => [k, typeof form[k] === "string" ? (form[k].trim() || null) : form[k]]));
      // نفس الحقول السابقة فقط: لا تغيير لحالة التحقق أو السلامة أو الصورة من هنا. الحفظ والتسجيل من الخادم بجلسة التاجر.
      const fields = { ...clean, name: form.name.trim(), price: num(form.price), currency: form.currency || "AED", product_type: form.product_type || "local" };
      const rid = takeRequestId(reqRef, fingerprint({ id, fields }));   // نفس الطلب => نفس المعرّف
      const r = await postJson("/api/products/update", { request_id: rid, product_id: id, fields, source: "edit_form" });
      if (r.kind !== "ok") { setError(messageFor(r.kind === "http" ? "server" : r.kind, lang)); return; }
      clearRequestId(reqRef);
      setMessage(t.ok);
    } catch { setError(t.saveErr); }
    finally { busy.current = false; setSaving(false); }
  }

  const back = <Link href={`/products/${id}`} style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--z-muted)", textDecoration: "none", fontWeight: 600, minHeight: 40 }}><Icon name={lang === "en" ? "chevL" : "chevR"} size={18} />{t.back}</Link>;
  const p = st.product;
  const status = p ? productStatus(p, false) : "";
  const lockedNow = status === "locked";
  const safetyNote = p && p.safety_status === "violation" && !lockedNow;
  return (
    <main dir={dir} lang={lang} className="z-page">
      {back}
      <h1 className="z-title" style={{ marginBottom: 12 }}>{t.title}</h1>
      {st.loading && <p className="z-sub">{t.loading}</p>}
      {!st.loading && !p && error && <div className="z-notice" role="alert" style={{ background: "#fef2f2", color: "#991b1b" }}>{error}</div>}
      {p && (
        <>
          {lockedNow && <div className="z-notice" role="alert" style={{ background: "#fef2f2", color: "#991b1b", marginBottom: 12 }}><b>{t.locked}</b><div>{t.lockedD}</div>{p.safety_reason && <div style={{ marginTop: 6 }}><b>{t.reason}: </b>{p.safety_reason}</div>}</div>}
          {!lockedNow && status === "review" && <div className="z-notice" style={{ marginBottom: 12, background: "#FFF4D6", color: "#7A5200" }}><b>{t.unclear}</b><div>{t.unclearD}</div></div>}
          {safetyNote && <div className="z-notice" role="alert" style={{ marginBottom: 12, background: "#fef2f2", color: "#991b1b" }}><b>{t.safety}</b></div>}
          <ProductForm mode="edit" form={form} setForm={setForm} imageUrl={p.image_url} onSubmit={submit} onCancel={() => router.push(`/products/${id}`)} saving={saving} error={error} message={message} />
        </>
      )}
    </main>
  );
}
