"use client";
import { useCallback, useEffect, useState } from "react";

/* لغة الواجهة: عربي RTL أو English LTR. نفس مفتاح التخزين المستخدم في الاستوديو. */
export default function useLang() {
  const [lang, setLangState] = useState("ar");
  useEffect(() => {
    try {
      const saved = localStorage.getItem("suq-lang");
      if (saved === "en" || saved === "ar") setLangState(saved);
      else if ((navigator.language || "").toLowerCase().startsWith("en")) setLangState("en");
    } catch {}
    const onChange = () => { try { const s = localStorage.getItem("suq-lang"); if (s === "en" || s === "ar") setLangState(s); } catch {} };
    window.addEventListener("zahla-lang", onChange);
    return () => window.removeEventListener("zahla-lang", onChange);
  }, []);
  const setLang = useCallback((next) => {
    setLangState(next);
    try { localStorage.setItem("suq-lang", next); window.dispatchEvent(new Event("zahla-lang")); } catch {}
  }, []);
  return { lang, setLang, dir: lang === "en" ? "ltr" : "rtl", isEn: lang === "en" };
}
