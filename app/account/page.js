"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import Icon from "../../components/Icon";
import useLang from "../../components/useLang";

const T = {
  ar: { title: "حسابي", shop: "بيانات المتجر", shopD: "الاسم والشعار والتواصل", points: "نقاطي", pointsD: "الرصيد وسجل العمليات", lang: "اللغة", policies: "السياسات والخصوصية", details: "النشاط والإحصائيات", admin: "لوحة الإدارة", logout: "تسجيل الخروج", loading: "جاري التحميل...", err: "تعذر تحميل الحساب.", retry: "إعادة المحاولة" },
  en: { title: "Account", shop: "Shop details", shopD: "Name, logo and contact", points: "My points", pointsD: "Balance and history", lang: "Language", policies: "Policies & privacy", details: "Activity & stats", admin: "Admin panel", logout: "Log out", loading: "Loading...", err: "Could not load your account.", retry: "Retry" },
};

function Row({ href, icon, title, sub, end, onClick, danger }) {
  const body = (
    <>
      <span style={{ width: 40, height: 40, borderRadius: 12, background: danger ? "#fef2f2" : "var(--z-soft)", color: danger ? "var(--z-danger)" : "var(--z-primary)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Icon name={icon} size={21} /></span>
      <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontWeight: 700, fontSize: 15, color: danger ? "var(--z-danger)" : "var(--z-ink)" }}>{title}</span>{sub && <span className="z-sub" style={{ display: "block", margin: 0, fontSize: 12.5 }}>{sub}</span>}</span>
      {end}
    </>
  );
  const style = { display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", textDecoration: "none", color: "inherit", background: "none", border: 0, width: "100%", cursor: "pointer", textAlign: "start", font: "inherit", minHeight: 56 };
  return href ? <Link href={href} style={style}>{body}</Link> : <button type="button" onClick={onClick} style={style}>{body}</button>;
}

export default function AccountPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { lang, setLang, dir } = useLang();
  const t = T[lang];
  const [s, setS] = useState({ loading: true, error: false, user: null, shop: null, balance: null, admin: false });

  async function load() {
    setS((x) => ({ ...x, loading: true, error: false }));
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return router.replace("/login");
      const [shop, pts, prof] = await Promise.all([
        supabase.from("shops").select("id, name").eq("owner_id", user.id).order("created_at", { ascending: true }).limit(1).maybeSingle(),
        supabase.from("user_points").select("balance").eq("user_id", user.id).maybeSingle(),
        supabase.from("profiles").select("is_super_admin, account_status").eq("id", user.id).maybeSingle(),
      ]);
      setS({ loading: false, error: false, user, shop: shop.data, balance: pts.data ? Number(pts.data.balance || 0) : null, admin: prof.data?.is_super_admin === true && prof.data.account_status === "active" });
    } catch { setS((x) => ({ ...x, loading: false, error: true })); }
  }
  useEffect(() => { load(); }, []);

  async function logout() { await supabase.auth.signOut(); router.replace("/login"); }

  if (s.loading) return <main dir={dir} style={{ padding: 20 }}>{t.loading}</main>;
  if (s.error) return <main dir={dir} style={{ padding: 20 }}><div className="z-notice" role="alert" style={{ background: "#fef2f2", color: "#991b1b" }}>{t.err}</div><button className="z-btn" style={{ marginTop: 12 }} onClick={load}>{t.retry}</button></main>;
  const chev = <Icon name={lang === "en" ? "chevR" : "chevL"} size={18} style={{ color: "var(--z-muted)" }} />;

  return (
    <main dir={dir} lang={lang} style={{ minHeight: "100dvh", padding: "calc(18px + env(safe-area-inset-top)) 16px 8px", maxWidth: 560, margin: "0 auto" }}>
      <h1 className="z-title">{t.title}</h1>
      <div className="z-card" style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 14 }}>
        <span style={{ width: 52, height: 52, borderRadius: 16, background: "var(--z-primary)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}><Icon name="store" size={26} /></span>
        <div style={{ minWidth: 0 }}><div style={{ fontWeight: 800, fontSize: 17, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.shop?.name}</div><div className="z-sub" style={{ margin: 0, direction: "ltr", textAlign: dir === "rtl" ? "right" : "left", overflow: "hidden", textOverflow: "ellipsis" }}>{s.user?.email}</div></div>
      </div>

      <div className="z-card" style={{ padding: 0, marginTop: 14, overflow: "hidden" }}>
        <Row href="/setup-shop?full=1" icon="store" title={t.shop} sub={t.shopD} end={chev} />
        <div style={{ height: 1, background: "var(--z-line)" }} />
        <Row href="/points" icon="bolt" title={t.points} sub={t.pointsD} end={s.balance !== null ? <b style={{ color: "var(--z-primary)" }}>{s.balance}</b> : chev} />
        <div style={{ height: 1, background: "var(--z-line)" }} />
        <Row href="/dashboard/details" icon="file" title={t.details} end={chev} />
        <div style={{ height: 1, background: "var(--z-line)" }} />
        <Row href="/policies" icon="shield" title={t.policies} end={chev} />
        {s.admin && <><div style={{ height: 1, background: "var(--z-line)" }} /><Row href="/admin" icon="sliders" title={t.admin} end={chev} /></>}
      </div>

      <div className="z-card" style={{ marginTop: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, marginBottom: 10 }}><Icon name="globe" size={20} style={{ color: "var(--z-primary)" }} />{t.lang}</div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="z-chip" aria-pressed={lang === "ar"} onClick={() => setLang("ar")} style={{ flex: 1, justifyContent: "center" }}>العربية</button>
          <button type="button" className="z-chip" aria-pressed={lang === "en"} onClick={() => setLang("en")} style={{ flex: 1, justifyContent: "center" }}>English</button>
        </div>
      </div>

      <div className="z-card" style={{ padding: 0, marginTop: 14, overflow: "hidden" }}>
        <Row onClick={logout} icon="logout" title={t.logout} danger />
      </div>
    </main>
  );
}
