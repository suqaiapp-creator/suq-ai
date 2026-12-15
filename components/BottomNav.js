"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "./Icon";
import useLang from "./useLang";

/* شريط التنقل السفلي للتاجر: الرئيسية، منتجاتي، إنشاء، مشاريعي، حسابي */
const SHOW = ["/dashboard", "/products", "/create", "/studio", "/designs", "/videos", "/marketing", "/points", "/account", "/activity", "/add-product", "/edit-product", "/product-intelligence"];
const TABS = [
  { href: "/dashboard", icon: "home", ar: "الرئيسية", en: "Home", match: ["/dashboard"] },
  { href: "/products", icon: "box", ar: "منتجاتي", en: "Products", match: ["/products", "/add-product", "/edit-product", "/product-intelligence"] },
  { href: "/create", icon: "plus", ar: "إنشاء", en: "Create", match: ["/create", "/studio"], primary: true },
  { href: "/designs", icon: "grid", ar: "مشاريعي", en: "Projects", match: ["/designs", "/videos", "/marketing"] },
  { href: "/account", icon: "user", ar: "حسابي", en: "Account", match: ["/account", "/points", "/activity"] },
];

export function navVisible(pathname) {
  return SHOW.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

export default function BottomNav() {
  const pathname = usePathname() || "/";
  const { lang, dir } = useLang();
  if (!navVisible(pathname)) return null;
  const active = (t) => t.match.some((m) => pathname === m || pathname.startsWith(m + "/"));
  return (
    <>
      <div aria-hidden="true" style={{ height: "calc(88px + env(safe-area-inset-bottom))" }} />
      <nav dir={dir} aria-label={lang === "en" ? "Main navigation" : "التنقل الرئيسي"} className="z-nav">
        {TABS.map((t) => {
          const on = active(t);
          const label = lang === "en" ? t.en : t.ar;
          if (t.primary) {
            return (
              <Link key={t.href} href={t.href} aria-label={label} aria-current={on ? "page" : undefined} className="z-nav-item">
                <span className="z-nav-fab"><Icon name="plus" size={28} stroke={2.4} /></span>
                <span className="z-nav-label" style={{ color: on ? "var(--z-primary)" : "var(--z-muted)", fontWeight: on ? 800 : 600 }}>{label}</span>
              </Link>
            );
          }
          return (
            <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} className="z-nav-item" style={{ color: on ? "var(--z-primary)" : "var(--z-muted)" }}>
              <Icon name={t.icon} size={24} stroke={on ? 2.3 : 1.8} />
              <span className="z-nav-label" style={{ fontWeight: on ? 800 : 600 }}>{label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
