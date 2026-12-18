"use client";
import { useState } from "react";
import Icon from "./Icon";
import useLang from "./useLang";
import BarcodeScan, { barcodeSupported } from "./BarcodeScan";

/* خانة باركود اختيارية موحّدة: إدخال يدوي دائماً + مسح بالكاميرا حيث يدعمه المتصفح (BarcodeDetector).
   تُستعمل في نموذج المنتج المشترك وفي مسار "إنشاء إعلان ← منتج جديد". بدون أي مكتبة خارجية. */
const TX = {
  ar: { barcode: "الباركود (اختياري)", scan: "مسح", scanNo: "مسح الباركود غير مدعوم في هذا المتصفح، اكتب الرقم يدوياً.", hint: "وجّه الكاميرا إلى الباركود", close: "إغلاق", denied: "تعذر فتح الكاميرا. اكتب الرقم يدوياً." },
  en: { barcode: "Barcode (optional)", scan: "Scan", scanNo: "Barcode scanning is not supported in this browser; type the number.", hint: "Point the camera at the barcode", close: "Close", denied: "Could not open the camera. Type the number instead." },
};

export default function BarcodeField({ id = "bf-bar", value, onChange, labelClass = "z-label" }) {
  const { lang, dir } = useLang();
  const t = TX[lang === "en" ? "en" : "ar"];
  const [scan, setScan] = useState(false);
  const [note, setNote] = useState("");
  return (
    <>
      <label className={labelClass} htmlFor={id}>{t.barcode}</label>
      <div style={{ display: "flex", gap: 8 }}>
        <input id={id} className="z-input" inputMode="numeric" value={value} maxLength={40} onChange={(e) => onChange(e.target.value)} style={{ direction: "ltr", textAlign: dir === "rtl" ? "right" : "left" }} />
        <button type="button" className="z-chip" style={{ minHeight: 48, flexShrink: 0 }} onClick={() => (barcodeSupported() ? (setNote(""), setScan(true)) : setNote(t.scanNo))}><Icon name="search" size={18} />{t.scan}</button>
      </div>
      {note && <p className="z-sub" role="status">{note}</p>}
      {scan && <BarcodeScan tx={t} onClose={() => setScan(false)} onResult={(v) => { onChange(v); setScan(false); }} />}
    </>
  );
}
