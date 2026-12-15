"use client";
import { useRef, useState } from "react";
import Icon from "./Icon";
import BarcodeScan, { barcodeSupported } from "./BarcodeScan";
import useLang from "./useLang";

const TX = {
  ar: { photo: "صورة المنتج", shot: "تصوير", gallery: "من المعرض", basics: "البيانات الأساسية", name: "اسم المنتج", price: "السعر", currency: "العملة", category: "التصنيف", barcode: "الباركود", scan: "مسح", scanNo: "مسح الباركود غير مدعوم في هذا المتصفح، اكتب الرقم يدوياً.", more: "تفاصيل إضافية (اختياري)", save: "حفظ", saving: "جاري الحفظ...", cancel: "إلغاء", hint: "وجّه الكاميرا إلى الباركود", close: "إغلاق", denied: "تعذر فتح الكاميرا. اكتب الرقم يدوياً.", imgNote: "لا يمكن تغيير صورة المنتج بعد إضافته حفاظاً على التحقق والسلامة.", type: "نوع المنتج", local: "محلي", imported: "مستورد", imgErr: "الملف يجب أن يكون صورة لا تتجاوز 10MB.", req: "مطلوب",
    f: { brand: "العلامة التجارية", model_number: "رقم الموديل", manufacturer: "الشركة المصنعة", country_of_origin: "بلد المنشأ", size_or_volume: "الحجم أو السعة", description: "الوصف", features: "المميزات", specifications: "المواصفات", ingredients: "المكونات", uses: "الاستخدامات", target_audience: "الفئة المستهدفة", warnings: "التحذيرات", storage: "التخزين", warranty: "الضمان" } },
  en: { photo: "Product photo", shot: "Take photo", gallery: "From gallery", basics: "Basic details", name: "Product name", price: "Price", currency: "Currency", category: "Category", barcode: "Barcode", scan: "Scan", scanNo: "Barcode scanning is not supported in this browser; type the number.", more: "More details (optional)", save: "Save", saving: "Saving...", cancel: "Cancel", hint: "Point the camera at the barcode", close: "Close", denied: "Could not open the camera. Type the number instead.", imgNote: "The product photo cannot be changed after it is added, to keep verification and safety intact.", type: "Product type", local: "Local", imported: "Imported", imgErr: "The file must be an image up to 10MB.", req: "Required",
    f: { brand: "Brand", model_number: "Model number", manufacturer: "Manufacturer", country_of_origin: "Country of origin", size_or_volume: "Size or volume", description: "Description", features: "Features", specifications: "Specifications", ingredients: "Ingredients", uses: "Uses", target_audience: "Target audience", warnings: "Warnings", storage: "Storage", warranty: "Warranty" } },
};
export const EMPTY_FORM = { name: "", brand: "", category: "", price: "", currency: "AED", description: "", specifications: "", features: "", barcode: "", model_number: "", product_type: "local", manufacturer: "", country_of_origin: "", size_or_volume: "", ingredients: "", warnings: "", storage: "", warranty: "", uses: "", target_audience: "" };
const AREA = ["description", "features", "specifications", "ingredients", "uses", "warnings"];
const LINE = ["brand", "model_number", "manufacturer", "country_of_origin", "size_or_volume", "target_audience", "storage", "warranty"];

/* نموذج موحد للإضافة والتعديل. الصورة تُرفع عند الإضافة فقط (التعديل لا يبدّل الصورة حفاظاً على التحقق). */
export default function ProductForm({ mode, form, setForm, imageUrl, onFile, onSubmit, onCancel, saving, error, message, children }) {
  const { lang, dir } = useLang();
  const t = TX[lang];
  const cam = useRef(null), gal = useRef(null);
  const [scan, setScan] = useState(false);
  const [note, setNote] = useState("");
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  function pick(e) {
    const file = e.target.files?.[0]; e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024) { setNote(t.imgErr); return; }
    setNote(""); onFile(file);
  }
  return (
    <div dir={dir} lang={lang}>
      {error && <div className="z-notice" role="alert" style={{ background: "#fef2f2", color: "#991b1b", marginBottom: 12 }}>{error}</div>}
      {message && <div className="z-notice" role="status" style={{ marginBottom: 12 }}>{message}</div>}

      <div className="z-card">
        <div style={{ fontWeight: 800, marginBottom: 8 }}>{t.photo}</div>
        <div style={{ aspectRatio: "4/3", borderRadius: 14, background: "var(--z-soft)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          {imageUrl ? <img src={imageUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} /> : <Icon name="camera" size={44} style={{ color: "var(--z-muted)" }} />}
        </div>
        {mode === "add" ? (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 10 }}>
              <button type="button" className="z-btn z-btn-soft" onClick={() => cam.current?.click()}><Icon name="camera" size={20} />{t.shot}</button>
              <button type="button" className="z-btn z-btn-soft" onClick={() => gal.current?.click()}><Icon name="image" size={20} />{t.gallery}</button>
            </div>
            <input ref={cam} type="file" accept="image/*" capture="environment" onChange={pick} hidden />
            <input ref={gal} type="file" accept="image/*" onChange={pick} hidden />
            {note && <div className="z-notice" role="alert" style={{ marginTop: 8, background: "#fef2f2", color: "#991b1b" }}>{note}</div>}
          </>
        ) : <p className="z-sub" style={{ marginBottom: 0 }}>{t.imgNote}</p>}
      </div>

      <div className="z-card" style={{ marginTop: 12 }}>
        <div style={{ fontWeight: 800 }}>{t.basics}</div>
        <label className="z-label" htmlFor="pf-name">{t.name} *</label>
        <input id="pf-name" className="z-input" value={form.name} maxLength={120} onChange={(e) => set("name", e.target.value)} />
        <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8 }}>
          <div><label className="z-label" htmlFor="pf-price">{t.price}</label><input id="pf-price" className="z-input" inputMode="decimal" value={form.price} maxLength={12} onChange={(e) => set("price", e.target.value)} /></div>
          <div><label className="z-label" htmlFor="pf-cur">{t.currency}</label><input id="pf-cur" className="z-input" value={form.currency} maxLength={4} onChange={(e) => set("currency", e.target.value.toUpperCase())} /></div>
        </div>
        <label className="z-label" htmlFor="pf-cat">{t.category}</label>
        <input id="pf-cat" className="z-input" value={form.category} maxLength={80} onChange={(e) => set("category", e.target.value)} />
        <label className="z-label" htmlFor="pf-bar">{t.barcode}</label>
        <div style={{ display: "flex", gap: 8 }}>
          <input id="pf-bar" className="z-input" inputMode="numeric" value={form.barcode} maxLength={40} onChange={(e) => set("barcode", e.target.value)} style={{ direction: "ltr", textAlign: dir === "rtl" ? "right" : "left" }} />
          <button type="button" className="z-chip" style={{ minHeight: 48, flexShrink: 0 }} onClick={() => (barcodeSupported() ? setScan(true) : setNote(t.scanNo))}><Icon name="search" size={18} />{t.scan}</button>
        </div>
        {note && mode === "edit" && <p className="z-sub">{note}</p>}
        <label className="z-label" htmlFor="pf-type">{t.type}</label>
        <select id="pf-type" className="z-input" value={form.product_type} onChange={(e) => set("product_type", e.target.value)}><option value="local">{t.local}</option><option value="imported">{t.imported}</option></select>
      </div>

      <details className="z-card" style={{ marginTop: 12 }}>
        <summary style={{ fontWeight: 800, cursor: "pointer", minHeight: 28 }}>{t.more}</summary>
        {LINE.map((k) => <div key={k}><label className="z-label" htmlFor={`pf-${k}`}>{t.f[k]}</label><input id={`pf-${k}`} className="z-input" value={form[k]} maxLength={120} onChange={(e) => set(k, e.target.value)} /></div>)}
        {AREA.map((k) => <div key={k}><label className="z-label" htmlFor={`pf-${k}`}>{t.f[k]}</label><textarea id={`pf-${k}`} className="z-input" rows={3} value={form[k]} maxLength={2000} onChange={(e) => set(k, e.target.value)} /></div>)}
      </details>

      {children}
      <button type="button" className="z-btn" style={{ marginTop: 14 }} disabled={saving} onClick={onSubmit}>{saving ? t.saving : t.save}</button>
      <button type="button" className="z-btn z-btn-ghost" style={{ marginTop: 8 }} disabled={saving} onClick={onCancel}>{t.cancel}</button>
      {scan && <BarcodeScan tx={t} onClose={() => setScan(false)} onResult={(v) => { set("barcode", v); setScan(false); }} />}
    </div>
  );
}
