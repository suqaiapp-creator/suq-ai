"use client";
import { useState } from "react";
import useLang from "./useLang";

const TX = {
  ar: {
    restored: "لديك محاولة حفظ غير محسومة لمنتج سابق (قد يكون حُفظ). أعد إدخال بيانات المنتج نفسه ثم اضغط «متابعة المحاولة السابقة» للتحقق منها دون تكرار، أو ابدأ منتجاً جديداً.",
    unknown: "هناك محاولة حفظ سابقة لم تُحسم نتيجتها (قد يكون المنتج حُفظ). الحفظ مرة أخرى سيتحقق منها دون تكرار. إن كان هذا منتجاً مختلفاً فابدأ منتجاً جديداً.",
    cont: "متابعة المحاولة السابقة", fresh: "بدء منتج جديد", warn: "تنبيه: المنتج السابق قد يكون محفوظاً بالفعل. تحقق من «منتجاتي» قبل المتابعة، لأن بدء منتج جديد ينسى المحاولة السابقة ولن نتحقق منها بعد الآن.", sure: "نعم، ابدأ منتجاً جديداً", back: "رجوع",
  },
  en: {
    restored: "You have an unresolved save attempt for a previous product (it may have been saved). Re-enter the same product details, then tap “Continue previous attempt” to check it without duplicating, or start a new product.",
    unknown: "A previous save attempt has an unknown result (the product may have been saved). Saving again will check it without duplicating. If this is a different product, start a new one.",
    cont: "Continue previous attempt", fresh: "Start a new product", warn: "Warning: the previous product may already be saved. Check “Products” first, because starting a new product forgets the previous attempt and it will no longer be checked.", sure: "Yes, start a new product", back: "Back",
  },
};
export default function PendingBanner({ restored, onContinue, onNew }) {
  const { lang } = useLang(); const t = TX[lang === "en" ? "en" : "ar"];
  const [ask, setAsk] = useState(false);   // تأكيد صريح قبل نسيان محاولة غير محسومة
  return (
    <div className="z-notice" role="status" style={{ background: "#fffbeb", color: "#92400e", marginBottom: 12 }}>
      <div>{restored ? t.restored : t.unknown}</div>
      {ask && <div role="alert" style={{ marginTop: 10, fontWeight: 700 }}>{t.warn}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
        {!ask && restored && <button type="button" className="z-chip" onClick={onContinue}>{t.cont}</button>}
        {!ask && <button type="button" className="z-chip" onClick={() => setAsk(true)}>{t.fresh}</button>}
        {ask && <button type="button" className="z-chip" onClick={() => { setAsk(false); onNew(); }}>{t.sure}</button>}
        {ask && <button type="button" className="z-chip" onClick={() => setAsk(false)}>{t.back}</button>}
      </div>
    </div>
  );
}
