"use client";
import { useAdminLang } from "./i18n";
/* ترجمة مضمّنة: tx("عربي","English") */
export function useTx() { const { lang } = useAdminLang(); return (ar, en) => (lang === "en" ? en : ar); }
