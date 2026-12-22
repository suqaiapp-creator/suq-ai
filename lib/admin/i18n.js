"use client";
import { MERCH_DICT } from "./dict-merchants";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

/* لغة لوحة الإدارة: عربي RTL / English LTR. تشارك مفتاح التخزين مع بقية التطبيق (suq-lang) وتُحفظ في كوكي ليقرأها الخادم. */
const DICT = {
  ar: {
    "nav.comms": "الرسائل والإشعارات", "nav.messages": "مركز الرسائل والعروض", "nav.soon": "قريباً", "nav.search": "ابحث عن قسم…", "nav.noResults": "لا توجد أقسام مطابقة", "nav.expand": "توسيع", "nav.collapse": "طيّ",
    "dash.pendingReview": "بانتظار المراجعة", "dash.period": "الفترة", "dash.days": "يوم", "dash.productsOn": "منتجات", "dash.peak": "الأعلى",
    "dash.pointsPending": "طلبات نقاط معلقة", "dash.lockedProducts": "منتجات مقفلة/مخالفة", "dash.attentionHint": "اضغط للانتقال للصفحة المختصة",
    "dash.by": "المنفّذ", "dash.status": "الحالة", "dash.details": "التفاصيل", "dash.system": "النظام", "dash.unknownUser": "مستخدم",
    "tone.ok": "ناجحة", "tone.warn": "تحتاج متابعة", "tone.bad": "مشكلة", "tone.info": "معلومة",
    "comms.title": "مركز الرسائل والإشعارات", "comms.body": "قيد التجهيز: رسائل وعروض للتجار (للجميع أو مجموعة أو تاجر محدد) مع موافقات وجدولة وإحصاءات. لا يوجد إرسال حالياً.", "comms.badge": "قريباً",
    "preview.banner": "بيانات تجريبية للمعاينة فقط",
    brand: "زهلة", brandSub: "لوحة الإدارة", skip: "تخطّي إلى المحتوى",
    "nav.overview": "نظرة عامة", "nav.home": "الرئيسية",
    "nav.merchants": "التجار والمحتوى", "nav.users": "المستخدمون", "nav.shops": "المتاجر", "nav.products": "المنتجات", "nav.moderation": "الإشراف", "nav.review": "المراجعة",
    "nav.money": "النقاط والتكاليف", "nav.points": "النقاط", "nav.usage": "استهلاك الذكاء الاصطناعي",
    "nav.insights": "التقارير والسجل", "nav.reports": "التقارير", "nav.activity": "سجل النشاط",
    "nav.walm": "والم والذكاء الاصطناعي", "nav.walmChat": "محادثة والم", "nav.walmCmd": "أوامر والم", "nav.employees": "الموظفون الأذكياء", "nav.tasks": "المهام", "nav.performance": "الأداء", "nav.vision": "مختبر الرؤية",
    "nav.tools": "أدوات المحتوى", "nav.templates": "القوالب", "nav.voices": "الأصوات",
    "nav.system": "النظام", "nav.team": "الفريق (القديم)", "nav.staff": "الموظفون والصلاحيات", "nav.policies": "السياسات", "nav.classic": "العرض الكلاسيكي",
    "nav.more": "المزيد", "nav.close": "إغلاق", "nav.menu": "القائمة",
    "top.notifications": "الإشعارات", "top.notificationsSoon": "مركز الإشعارات قيد التجهيز", "top.language": "اللغة", "top.account": "الحساب",
    "top.myApp": "تطبيق التاجر", "top.myAccount": "حسابي", "top.logout": "تسجيل الخروج", "top.admin": "مدير عام",
    "dash.title": "نظرة عامة", "dash.sub": "ملخص حقيقي من بيانات زهلة الآن.", "dash.refresh": "تحديث", "dash.updated": "آخر تحديث",
    "dash.merchants": "التجار", "dash.shops": "المتاجر", "dash.products": "المنتجات", "dash.designs": "التصاميم", "dash.videos": "الفيديوهات",
    "dash.pending": "بانتظار المراجعة", "dash.blocked": "محظور/مقفل", "dash.failed": "فشلت", "dash.processing": "قيد المعالجة", "dash.active": "نشط", "dash.ready": "جاهز",
    "dash.attention": "يحتاج انتباهك", "dash.attentionEmpty": "لا شيء يحتاج انتباهاً الآن.",
    "dash.reviewProducts": "منتجات بانتظار المراجعة", "dash.failedVideos": "فيديوهات فاشلة", "dash.suspended": "حسابات موقوفة",
    "dash.productsTrend": "المنتجات المضافة آخر 14 يوماً", "dash.noTrend": "لا توجد منتجات مضافة في هذه الفترة.",
    "dash.recent": "آخر النشاط", "dash.recentEmpty": "لا يوجد نشاط مسجل بعد.", "dash.viewAll": "عرض الكل",
    "dash.sections": "الأقسام", "dash.sectionsSub": "اختصارات لأقسام الإدارة.", "dash.open": "فتح",
    "dash.walmNote": "الواجهة تعرض بيانات حقيقية فقط. الإحصائيات الغير متاحة تظهر كـ —.",
    "ui.loading": "جارٍ التحميل…", "ui.error": "تعذّر تحميل البيانات", "ui.retry": "إعادة المحاولة", "ui.empty": "لا توجد بيانات", "ui.na": "—",
    "ui.search": "بحث", "ui.cancel": "إلغاء", "ui.confirm": "تأكيد", "ui.save": "حفظ", "ui.close": "إغلاق", "ui.back": "رجوع",
    "ui.rows": "صفوف", "ui.noAccess": "ليس لديك صلاحية الوصول.",
    "legacy.note": "هذه الصفحة تعمل كما كانت وتظهر بالعربية حالياً، وسيُوحَّد تصميمها ولغتها ضمن مراحل B3–B5.",
    "legacy.dismiss": "فهمت",
  },
  en: {
    "nav.comms": "Messages & notifications", "nav.messages": "Messages & offers center", "nav.soon": "Soon", "nav.search": "Find a section…", "nav.noResults": "No matching sections", "nav.expand": "Expand", "nav.collapse": "Collapse",
    "dash.pendingReview": "Awaiting review", "dash.period": "Period", "dash.days": "days", "dash.productsOn": "products", "dash.peak": "Peak",
    "dash.pointsPending": "Pending points requests", "dash.lockedProducts": "Locked/violating products", "dash.attentionHint": "Tap to open the relevant page",
    "dash.by": "By", "dash.status": "Status", "dash.details": "Details", "dash.system": "System", "dash.unknownUser": "User",
    "tone.ok": "Success", "tone.warn": "Needs follow-up", "tone.bad": "Problem", "tone.info": "Info",
    "comms.title": "Messages & notifications center", "comms.body": "In preparation: messages and offers to merchants (all, a group, or one merchant) with approvals, scheduling and stats. Nothing is sent today.", "comms.badge": "Soon",
    "preview.banner": "Sample data — preview only",
    brand: "Zahla", brandSub: "Admin", skip: "Skip to content",
    "nav.overview": "Overview", "nav.home": "Home",
    "nav.merchants": "Merchants & content", "nav.users": "Users", "nav.shops": "Shops", "nav.products": "Products", "nav.moderation": "Moderation", "nav.review": "Review",
    "nav.money": "Points & costs", "nav.points": "Points", "nav.usage": "AI usage",
    "nav.insights": "Reports & logs", "nav.reports": "Reports", "nav.activity": "Activity log",
    "nav.walm": "Walm & AI", "nav.walmChat": "Walm chat", "nav.walmCmd": "Walm commands", "nav.employees": "AI employees", "nav.tasks": "Tasks", "nav.performance": "Performance", "nav.vision": "Vision lab",
    "nav.tools": "Content tools", "nav.templates": "Templates", "nav.voices": "Voices",
    "nav.system": "System", "nav.team": "Team (legacy)", "nav.staff": "Staff & permissions", "nav.policies": "Policies", "nav.classic": "Classic view",
    "nav.more": "More", "nav.close": "Close", "nav.menu": "Menu",
    "top.notifications": "Notifications", "top.notificationsSoon": "Notification center is coming soon", "top.language": "Language", "top.account": "Account",
    "top.myApp": "Merchant app", "top.myAccount": "My account", "top.logout": "Sign out", "top.admin": "Super admin",
    "dash.title": "Overview", "dash.sub": "A live summary from Zahla's real data.", "dash.refresh": "Refresh", "dash.updated": "Last updated",
    "dash.merchants": "Merchants", "dash.shops": "Shops", "dash.products": "Products", "dash.designs": "Designs", "dash.videos": "Videos",
    "dash.pending": "Awaiting review", "dash.blocked": "Blocked/locked", "dash.failed": "Failed", "dash.processing": "Processing", "dash.active": "Active", "dash.ready": "Ready",
    "dash.attention": "Needs your attention", "dash.attentionEmpty": "Nothing needs attention right now.",
    "dash.reviewProducts": "Products awaiting review", "dash.failedVideos": "Failed videos", "dash.suspended": "Suspended accounts",
    "dash.productsTrend": "Products added, last 14 days", "dash.noTrend": "No products were added in this period.",
    "dash.recent": "Recent activity", "dash.recentEmpty": "No activity recorded yet.", "dash.viewAll": "View all",
    "dash.sections": "Sections", "dash.sectionsSub": "Shortcuts to admin sections.", "dash.open": "Open",
    "dash.walmNote": "Only real data is shown. Unavailable statistics appear as —.",
    "ui.loading": "Loading…", "ui.error": "Could not load data", "ui.retry": "Try again", "ui.empty": "No data", "ui.na": "—",
    "ui.search": "Search", "ui.cancel": "Cancel", "ui.confirm": "Confirm", "ui.save": "Save", "ui.close": "Close", "ui.back": "Back",
    "ui.rows": "rows", "ui.noAccess": "You do not have access.",
    "legacy.note": "This page works as before and is currently shown in Arabic; its design and language will be unified in phases B3–B5.",
    "legacy.dismiss": "Got it",
  },
};

Object.assign(DICT.ar, MERCH_DICT.ar);
Object.assign(DICT.en, MERCH_DICT.en);

const Ctx = createContext({ lang: "ar", dir: "rtl", isEn: false, t: (k) => k, setLang: () => {} });
export const useAdminLang = () => useContext(Ctx);

export function AdminLangProvider({ initialLang = "ar", children }) {
  const [lang, setLangState] = useState(initialLang === "en" ? "en" : "ar");
  useEffect(() => {
    const read = () => { try { const s = localStorage.getItem("suq-lang"); if (s === "en" || s === "ar") setLangState(s); } catch {} };
    read();
    window.addEventListener("zahla-lang", read);
    return () => window.removeEventListener("zahla-lang", read);
  }, []);
  useEffect(() => { try { document.documentElement.lang = lang; } catch {} }, [lang]);
  const setLang = useCallback((next) => {
    const v = next === "en" ? "en" : "ar";
    setLangState(v);
    try { localStorage.setItem("suq-lang", v); document.cookie = "suq-lang=" + v + "; path=/; max-age=31536000; samesite=lax"; window.dispatchEvent(new Event("zahla-lang")); } catch {}
  }, []);
  const value = useMemo(() => {
    const d = DICT[lang];
    return { lang, dir: lang === "en" ? "ltr" : "rtl", isEn: lang === "en", setLang, t: (k) => d[k] ?? DICT.ar[k] ?? k };
  }, [lang, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
