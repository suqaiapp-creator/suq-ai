"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Icon from "./Icon";
import useLang from "./useLang";

/* صفحات الخدمات المدفوعة (ذكاء اصطناعي بنقاط): تظهر فقط عند السماح بها من الخادم، وإلا شاشة واضحة بدل أزرار لا تعمل. */
export default function PaidGate({ children }) {
  const { lang, dir } = useLang();
  const [paid, setPaid] = useState(null);
  useEffect(() => { fetch("/api/capabilities", { cache: "no-store" }).then((r) => r.json()).then((c) => setPaid(!!c.paid_ai)).catch(() => setPaid(false)); }, []);
  if (paid === null) return <main dir={dir} style={{ padding: 20 }}>{lang === "en" ? "Loading..." : "جاري التحميل..."}</main>;
  if (paid) return children;
  return (
    <main dir={dir} lang={lang} style={{ minHeight: "100dvh", padding: "calc(40px + env(safe-area-inset-top)) 20px 20px", maxWidth: 480, margin: "0 auto", textAlign: "center" }}>
      <div style={{ width: 64, height: 64, borderRadius: 20, background: "var(--z-soft)", color: "var(--z-primary)", margin: "0 auto 14px", display: "flex", alignItems: "center", justifyContent: "center" }}><Icon name="lock" size={30} /></div>
      <h1 className="z-title">{lang === "en" ? "Not available right now" : "غير متاح حالياً"}</h1>
      <p className="z-sub" style={{ margin: "10px 0 20px" }}>{lang === "en" ? "This AI service is not enabled on your account yet. You can still create ad images and videos for free." : "خدمة الذكاء الاصطناعي هذه غير مفعّلة في حسابك حالياً. تقدر تنشئ صور وفيديوهات إعلانية مجاناً."}</p>
      <Link href="/create" className="z-btn">{lang === "en" ? "Create a free ad" : "إنشاء إعلان مجاني"}</Link>
    </main>
  );
}
