"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import Icon from "../../components/Icon";
import useLang from "../../components/useLang";

/* عرض فقط: لا كتابة ولا تعديل على نظام النقاط. المصدر: user_points / point_transactions / point_operations */
const OPS = {
  ar: { create_design: "إنشاء تصميم", edit_design: "تعديل تصميم", publish: "النشر", complete_ad: "إكمال إعلان", welcome_bonus: "رصيد البداية", points_purchase: "شراء نقاط" },
  en: { create_design: "Create design", edit_design: "Edit design", publish: "Publish", complete_ad: "Complete ad", welcome_bonus: "Welcome balance", points_purchase: "Points purchase" },
};
const T = {
  ar: { title: "نقاطي", back: "حسابي", bal: "الرصيد المتبقي", earned: "المكتسبة", used: "المستخدمة", left: "المتبقية", hist: "سجل العمليات", all: "الكل", add: "إضافة", ded: "خصم", reason: "السبب", after: "الرصيد بعدها", none: "ما فيه عمليات بعد", loading: "جاري التحميل...", err: "تعذر تحميل النقاط.", retry: "إعادة المحاولة", costs: "تكلفة العمليات", pts: "نقطة", op: "عملية نقاط", freeNote: "الإعلان المجاني من الاستوديو لا يخصم نقاط." },
  en: { title: "My points", back: "Account", bal: "Remaining balance", earned: "Earned", used: "Used", left: "Remaining", hist: "Transaction history", all: "All", add: "Credits", ded: "Debits", reason: "Reason", after: "Balance after", none: "No transactions yet", loading: "Loading...", err: "Could not load points.", retry: "Retry", costs: "Operation costs", pts: "pts", op: "Points operation", freeNote: "Free studio ads do not use points." },
};

export default function PointsPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { lang, dir } = useLang();
  const t = T[lang];
  const [st, setSt] = useState({ loading: true, error: false, pts: null, tx: [], ops: [] });
  const [f, setF] = useState("all");
  const nf = (v) => new Intl.NumberFormat(lang === "en" ? "en-US" : "ar-AE", { maximumFractionDigits: 2 }).format(Number(v || 0));
  const df = (v) => { try { return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "ar-AE", { dateStyle: "medium", timeStyle: "short" }).format(new Date(v)); } catch { return ""; } };

  async function load() {
    setSt((s) => ({ ...s, loading: true, error: false }));
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return router.replace("/login");
      const [p, tx, ops] = await Promise.all([
        supabase.from("user_points").select("*").eq("user_id", user.id).maybeSingle(),
        supabase.from("point_transactions").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
        supabase.from("point_operations").select("*").eq("status", "active").order("created_at", { ascending: true }),
      ]);
      if (p.error || tx.error || ops.error) throw new Error("load");
      setSt({ loading: false, error: false, pts: p.data, tx: tx.data || [], ops: ops.data || [] });
    } catch { setSt((s) => ({ ...s, loading: false, error: true })); }
  }
  useEffect(() => { load(); }, []);

  const shown = st.tx.filter((x) => f === "all" || x.type === f);
  const bal = Number(st.pts?.balance || 0);

  return (
    <main dir={dir} lang={lang} className="z-page">
      <Link href="/account" style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--z-muted)", textDecoration: "none", fontWeight: 600, minHeight: 40 }}><Icon name={lang === "en" ? "chevL" : "chevR"} size={18} />{t.back}</Link>
      <h1 className="z-title">{t.title}</h1>

      {st.loading && <p className="z-sub">{t.loading}</p>}
      {st.error && <div style={{ marginTop: 12 }}><div className="z-notice" role="alert" style={{ background: "#fef2f2", color: "#991b1b" }}>{t.err}</div><button className="z-btn" style={{ marginTop: 10 }} onClick={load}>{t.retry}</button></div>}

      {!st.loading && !st.error && <>
        <div style={{ marginTop: 12, borderRadius: 20, padding: "20px 18px", background: "linear-gradient(135deg,var(--z-primary),var(--z-primary-dark))", color: "#fff" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, opacity: .9, fontWeight: 600 }}><Icon name="bolt" size={20} />{t.bal}</div>
          <div style={{ fontSize: 44, fontWeight: 800, lineHeight: 1.15, marginTop: 6 }}>{nf(bal)}</div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginTop: 10 }}>
          {[[t.earned, st.pts?.total_earned], [t.used, st.pts?.total_spent], [t.left, bal]].map(([k, v]) => (
            <div key={k} className="z-card" style={{ textAlign: "center", padding: "10px 6px" }}><div style={{ fontSize: 20, fontWeight: 800 }}>{nf(v)}</div><div className="z-sub" style={{ margin: 0, fontSize: 12.5 }}>{k}</div></div>
          ))}
        </div>
        <div className="z-notice" style={{ marginTop: 10 }}>{t.freeNote}</div>

        <h2 style={{ fontSize: 17, fontWeight: 800, margin: "20px 0 8px" }}>{t.hist}</h2>
        <div className="z-scroll-x">
          {[["all", t.all], ["credit", t.add], ["debit", t.ded]].map(([id, l]) => <button key={id} type="button" className="z-chip" aria-pressed={f === id} onClick={() => setF(id)}>{l}</button>)}
        </div>
        {shown.length === 0 ? <p className="z-sub" style={{ marginTop: 12 }}>{t.none}</p> : (
          <div className="z-card" style={{ padding: 0, marginTop: 10, overflow: "hidden" }}>
            {shown.map((x, i) => {
              const credit = x.type === "credit";
              return (
                <div key={x.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 14px", borderTop: i ? "1px solid var(--z-line)" : 0 }}>
                  <span style={{ width: 36, height: 36, borderRadius: 12, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: credit ? "var(--z-soft)" : "#FDECEA", color: credit ? "var(--z-primary)" : "var(--z-danger)" }}><span style={{ fontWeight: 800, fontSize: 20, lineHeight: 1 }}>{credit ? "+" : "−"}</span></span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontWeight: 700, fontSize: 14.5 }}>{OPS[lang][x.operation] || x.operation || t.op}</span>
                    <span className="z-sub" style={{ display: "block", margin: 0, fontSize: 12.5 }}>{t.reason}: {x.description || (credit ? t.add : t.ded)}</span>
                    <span className="z-sub" style={{ display: "block", margin: 0, fontSize: 12 }}>{df(x.created_at)}{x.balance_after != null ? ` · ${t.after}: ${nf(x.balance_after)}` : ""}</span>
                  </span>
                  <b style={{ color: credit ? "var(--z-primary)" : "var(--z-danger)", direction: "ltr" }}>{credit ? "+" : "−"}{nf(Math.abs(Number(x.amount || 0)))}</b>
                </div>
              );
            })}
          </div>
        )}

        {st.ops.length > 0 && (
          <details className="z-card" style={{ marginTop: 14 }}>
            <summary style={{ fontWeight: 800, cursor: "pointer" }}>{t.costs}</summary>
            {st.ops.map((o) => <div key={o.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "8px 0", borderTop: "1px solid var(--z-line)", marginTop: 8, fontSize: 14 }}><span>{o.name}</span><b>{nf(o.points_cost)} {t.pts}</b></div>)}
          </details>
        )}
      </>}
    </main>
  );
}
