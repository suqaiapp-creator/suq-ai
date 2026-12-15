"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import Icon from "../../components/Icon";
import useLang from "../../components/useLang";
import useCaps from "../../components/useCaps";

/* عرض فقط: لا كتابة ولا تعديل على نظام النقاط. المصدر: user_points / point_transactions / point_operations */
const OPS = {
  ar: { create_design: "إنشاء تصميم", edit_design: "تعديل تصميم", publish: "النشر", complete_ad: "إكمال إعلان", welcome_bonus: "رصيد البداية", points_purchase: "شراء نقاط" },
  en: { create_design: "Create design", edit_design: "Edit design", publish: "Publish", complete_ad: "Complete ad", welcome_bonus: "Welcome balance", points_purchase: "Points purchase" },
};
const T = {
  ar: { title: "نقاطي", back: "حسابي", bal: "الرصيد المتبقي", earned: "المكتسبة", used: "المستخدمة", left: "المتبقية", hist: "سجل العمليات", all: "الكل", add: "إضافة", ded: "خصم", reason: "السبب", after: "الرصيد بعدها", none: "ما فيه عمليات بعد", loading: "جاري التحميل...", err: "تعذر تحميل النقاط.", retry: "إعادة المحاولة", costs: "تكلفة العمليات", costsErr: "الأسعار غير متاحة حالياً.", costsEmpty: "لا توجد أسعار عمليات منشورة حالياً.", pts: "نقطة", op: "عملية نقاط", freeNote: "الاستوديو المحلي (صور وفيديو من المتصفّح) مجاني ولا يخصم نقاطاً.", paidOn: "تُخصم النقاط فقط عند استخدام مزوّد ذكاء اصطناعي مدفوع.", paidOff: "المزوّدات المدفوعة متوقفة حالياً، لذلك لا تُخصم نقاط الآن.", freeVsPaid: "مجاني أم مدفوع؟", free: "مجاني", paid: "مدفوع", costNote: "تنطبق هذه التكاليف على العمليات المدفوعة فقط؛ الاستوديو المحلي مجاني. الأسعار كما هي في النظام ولا تتغيّر من هذه الصفحة." },
  en: { title: "My points", back: "Account", bal: "Remaining balance", earned: "Earned", used: "Used", left: "Remaining", hist: "Transaction history", all: "All", add: "Credits", ded: "Debits", reason: "Reason", after: "Balance after", none: "No transactions yet", loading: "Loading...", err: "Could not load points.", retry: "Retry", costs: "Operation costs", costsErr: "Prices are not available right now.", costsEmpty: "No operation prices are published right now.", pts: "pts", op: "Points operation", freeNote: "The local studio (images & video in your browser) is free and uses no points.", paidOn: "Points are deducted only when a paid AI provider is used.", paidOff: "Paid providers are currently off, so no points are deducted now.", freeVsPaid: "Free or paid?", free: "Free", paid: "Paid", costNote: "These costs apply to paid operations only; the local studio is free. Prices are shown as in the system and cannot be changed here." },
};

export default function PointsPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { lang, dir } = useLang();
  const t = T[lang];
  const caps = useCaps();
  const [st, setSt] = useState({ loading: true, error: false, pts: null, tx: [], ops: [], opsState: "loading" });
  const [f, setF] = useState("all");
  const nf = (v) => new Intl.NumberFormat(lang === "en" ? "en-US" : "ar-AE", { maximumFractionDigits: 2 }).format(Number(v || 0));
  const df = (v) => { try { return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "ar-AE", { dateStyle: "medium", timeStyle: "short" }).format(new Date(v)); } catch { return ""; } };

  // الأسعار من مسار خادم للقراءة فقط. فشلها لا يكسر الصفحة ولا يُخفى بصمت ولا تُعرض أسعار افتراضية.
  async function fetchCosts() {
    try {
      const r = await fetch("/api/points/costs", { cache: "no-store" });
      const j = r.ok ? await r.json() : null;
      return j?.ok ? { state: "ok", ops: j.ops || [] } : { state: "error", ops: [] };
    } catch { return { state: "error", ops: [] }; }
  }
  async function retryCosts() {
    setSt((x) => ({ ...x, opsState: "loading" }));
    const c = await fetchCosts();
    setSt((x) => ({ ...x, ops: c.ops, opsState: c.state }));
  }

  async function load() {
    setSt((s) => ({ ...s, loading: true, error: false }));
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return router.replace("/login");
      const [p, tx, costs] = await Promise.all([
        supabase.from("user_points").select("*").eq("user_id", user.id).maybeSingle(),
        supabase.from("point_transactions").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
        fetchCosts(),
      ]);
      if (p.error || tx.error) throw new Error("load");
      setSt({ loading: false, error: false, pts: p.data, tx: tx.data || [], ops: costs.ops, opsState: costs.state });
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
        <div className="z-hero" style={{ marginTop: 12, padding: "20px 18px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, opacity: .9, fontWeight: 600 }}><Icon name="bolt" size={20} style={{ color: "var(--z-accent)" }} />{t.bal}</div>
          <div style={{ fontSize: 44, fontWeight: 800, lineHeight: 1.15, marginTop: 6 }}>{nf(bal)}</div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginTop: 10 }}>
          {[[t.earned, st.pts?.total_earned], [t.used, st.pts?.total_spent], [t.left, bal]].map(([k, v]) => (
            <div key={k} className="z-card" style={{ textAlign: "center", padding: "10px 6px" }}><div style={{ fontSize: 20, fontWeight: 800 }}>{nf(v)}</div><div className="z-sub" style={{ margin: 0, fontSize: 12.5 }}>{k}</div></div>
          ))}
        </div>
        <div className="z-card" style={{ marginTop: 12 }}><b style={{ fontSize: 15.5 }}>{t.freeVsPaid}</b><div className="z-sub" style={{ lineHeight: 1.85 }}>{t.freeNote} {caps.paid_ai ? t.paidOn : t.paidOff}</div></div>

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

        <div className="z-card" style={{ marginTop: 14 }}>
          <b style={{ fontSize: 15.5 }}>{t.costs}</b>
          {st.opsState === "loading" && <div className="z-sub" style={{ marginTop: 8 }}>{t.loading}</div>}
          {st.opsState === "error" && (
            <div className="z-notice" role="alert" style={{ marginTop: 8, background: "#fef2f2", color: "#991b1b", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span>{t.costsErr}</span>
              <button type="button" className="z-btn z-btn-ghost" onClick={retryCosts} style={{ minHeight: 40 }}>{t.retry}</button>
            </div>
          )}
          {st.opsState === "ok" && st.ops.length === 0 && <div className="z-sub" style={{ marginTop: 8 }}>{t.costsEmpty}</div>}
          {st.opsState === "ok" && st.ops.map((o, i) => { const c = Number(o.points_cost || 0); return <div key={`${o.name}-${i}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "10px 0", borderTop: "1px solid var(--z-line)", marginTop: 8, fontSize: 14.5 }}><span style={{ flex: 1 }}>{o.name}</span><span className={c > 0 ? "z-badge z-badge-warn" : "z-badge"}>{c > 0 ? t.paid : t.free}</span><b>{c} {t.pts}</b></div>; })}
          {st.opsState === "ok" && st.ops.length > 0 && <div className="z-sub" style={{ fontSize: 12.5, marginTop: 8 }}>{t.costNote}</div>}
        </div>
      </>}
    </main>
  );
}
