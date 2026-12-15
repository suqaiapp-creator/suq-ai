"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Sheet from "../../components/Sheet";
import { createClient } from "../../lib/supabase/client";
import Icon from "../../components/Icon";
import useLang from "../../components/useLang";
import { buildFeed, OP_LABEL } from "../../lib/merchant-data";

/* النشاط والإحصائيات: قراءة فقط. كل رقم من جدول فعلي. لا نعرض معرّفات تقنية. المفاهيم منفصلة:
   مشاريع مكتملة ≠ عمليات إنشاء ≠ نجاح/فشل ≠ محلي/مدفوع ≠ نقاط مخصومة ≠ فيديو محفوظ سحابياً */
const T = {
  ar: { title: "النشاط والإحصائيات", back: "حسابي", today: "اليوم", d7: "7 أيام", d30: "30 يوماً", custom: "فترة مخصصة", from: "من", to: "إلى", type: "النوع", status: "الحالة", engine: "المحرك", all: "الكل", design: "تصميم", video: "فيديو", mkt: "محتوى تسويقي", ok: "نجح", bad: "فشل", run: "قيد التنفيذ", local: "محلي مجاني", paid: "مزوّد مدفوع", unknown: "غير محدد",
    secProjects: "المشاريع المحفوظة", savedDesigns: "تصاميم", savedVideos: "فيديوهات (سحابياً)", savedMkt: "محتوى تسويقي", secOps: "عمليات الإنشاء", ops: "إجمالي العمليات", runOps: "قيد التنفيذ", okOps: "ناجحة", badOps: "فاشلة", filters: "فلاتر متقدمة", apply: "تطبيق", reset: "إعادة ضبط", results: "نتائج", pointsPeriod: "نقاط مخصومة (الفترة كاملة)", localNote: "الفيديو المصدَّر محلياً على الجهاز غير متتبَّع حالياً ولا يدخل في الأرقام.", secEngine: "المحرك المستخدم", secVideo: "الفيديو", cloudVideo: "فيديوهات محفوظة سحابياً", localVideo: "مصدَّرة محلياً", notTracked: "غير متتبَّعة حالياً", secPoints: "النقاط", pointsUsed: "نقاط مخصومة", publish: "عمليات النشر", notActive: "غير مفعّل",
    chart: "العمليات لكل يوم", chartNote: "من الجداول الفعلية", log: "سجل العمليات", search: "ابحث باسم المنتج", none: "لا توجد عمليات في هذه الفترة.", noneF: "لا نتائج للفلاتر الحالية.", more: "عرض المزيد", engineNote: "المحرك «غير محدد» للسجلات التي لا تحمل هذه المعلومة.", points: "نقاط", noPts: "بلا نقاط", loading: "جاري التحميل...", err: "تعذر تحميل البيانات.", retry: "إعادة المحاولة", old: "التقارير القديمة المفصّلة", pickDate: "اختر", ptsUnavailable: "غير متاح" },
  en: { title: "Activity & stats", back: "Account", today: "Today", d7: "7 days", d30: "30 days", custom: "Custom", from: "From", to: "To", type: "Type", status: "Status", engine: "Engine", all: "All", design: "Design", video: "Video", mkt: "Marketing", ok: "Done", bad: "Failed", run: "Running", local: "Local free", paid: "Paid provider", unknown: "Unspecified",
    secProjects: "Saved projects", savedDesigns: "Designs", savedVideos: "Videos (cloud)", savedMkt: "Marketing", secOps: "Creation operations", ops: "Total operations", runOps: "In progress", okOps: "Successful", badOps: "Failed", filters: "Advanced filters", apply: "Apply", reset: "Reset", results: "results", pointsPeriod: "Points deducted (whole period)", localNote: "Videos exported locally on the device are not tracked yet and are not counted.", secEngine: "Engine used", secVideo: "Video", cloudVideo: "Videos saved to cloud", localVideo: "Exported locally", notTracked: "Not tracked yet", secPoints: "Points", pointsUsed: "Points deducted", publish: "Publish operations", notActive: "Not active",
    chart: "Operations per day", chartNote: "From live tables", log: "Operation log", search: "Search by product", none: "No operations in this period.", noneF: "No results for these filters.", more: "Show more", engineNote: "Engine is “Unspecified” for records that do not carry it.", points: "pts", noPts: "No points", loading: "Loading...", err: "Could not load data.", retry: "Retry", old: "Detailed legacy reports", pickDate: "Pick", ptsUnavailable: "n/a" },
};
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };

function Chips({ label, items, value, onChange }) {
  return (
    <div style={{ marginTop: 10 }}>
      <div className="z-sub" style={{ margin: "0 0 6px", fontSize: 13, fontWeight: 700 }}>{label}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>{items.map(([id, l]) => <button key={id} type="button" className="z-chip" aria-pressed={value === id} onClick={() => onChange(id)}>{l}</button>)}</div>
    </div>
  );
}
function Kpi({ n, l, sub, tone }) {
  return <div className="z-card" style={{ padding: "11px 13px" }}><div style={{ fontSize: sub ? 17 : 24, fontWeight: 800, color: tone || "var(--z-primary)", lineHeight: 1.4 }}>{n}</div><div className="z-sub" style={{ margin: 0, fontSize: 13 }}>{l}</div></div>;
}

export default function ActivityPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { lang, dir } = useLang();
  const t = T[lang];
  const [period, setPeriod] = useState("d7");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [fType, setFType] = useState("all");
  const [fStatus, setFStatus] = useState("all");
  const [fEngine, setFEngine] = useState("all");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(15);
  const [fOpen, setFOpen] = useState(false);
  const [st, setSt] = useState({ loading: true, error: false });
  const nf = (v) => new Intl.NumberFormat(lang === "en" ? "en-US" : "ar-AE").format(Number(v || 0));
  const df = (v) => { try { return new Date(v).toLocaleString(lang === "en" ? "en-GB" : "ar-AE", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); } catch { return ""; } };

  const range = useMemo(() => {
    const now = new Date();
    if (period === "today") return { s: startOfDay(now), e: null };
    if (period === "d7") { const s = startOfDay(now); s.setDate(s.getDate() - 6); return { s, e: null }; }
    if (period === "d30") { const s = startOfDay(now); s.setDate(s.getDate() - 29); return { s, e: null }; }
    const s = from ? startOfDay(from + "T00:00:00") : startOfDay(now);
    const e = to ? new Date(to + "T23:59:59") : null;
    return { s, e };
  }, [period, from, to]);

  async function load() {
    setSt((x) => ({ ...x, loading: true, error: false }));
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return router.replace("/login");
      const { data: shop, error: shopErr } = await supabase.from("shops").select("id").eq("owner_id", user.id).order("created_at", { ascending: true }).limit(1).maybeSingle();
      if (shopErr) throw new Error("shop");
      if (!shop) return router.replace("/setup-shop");
      const win = (q0) => { let q1 = q0.gte("created_at", range.s.toISOString()); if (range.e) q1 = q1.lte("created_at", range.e.toISOString()); return q1.order("created_at", { ascending: false }).limit(500); };
      const [pr, im, vi, mk, tx, lg] = await Promise.all([
        supabase.from("products").select("id, name, image_url").eq("shop_id", shop.id),
        win(supabase.from("ad_images").select("*").eq("shop_id", shop.id)),
        win(supabase.from("ad_videos").select("*").eq("shop_id", shop.id)),
        win(supabase.from("marketing_contents").select("id, product_id, created_at").eq("shop_id", shop.id)),
        win(supabase.from("point_transactions").select("amount, type, created_at").eq("user_id", user.id).eq("type", "debit")),
        win(supabase.from("activity_logs").select("entity_id, metadata, created_at").eq("shop_id", shop.id)),
      ]);
      if (pr.error || im.error || vi.error || mk.error) throw new Error("load");
      const names = Object.fromEntries((pr.data || []).map((p) => [p.id, p.name]));
      const thumbs = Object.fromEntries((pr.data || []).map((p) => [p.id, p.image_url]));
      const feed = buildFeed({ images: im.data || [], videos: vi.data || [], marketing: mk.data || [], names, thumbs, logs: lg.error ? [] : lg.data || [] });
      const pointsUsed = tx.error ? null : (tx.data || []).reduce((a, x) => a + Math.abs(Number(x.amount || 0)), 0);
      setSt({ loading: false, error: false, feed, pointsUsed, truncated: [im, vi, mk].some((r) => (r.data || []).length >= 500) });
    } catch { setSt((x) => ({ ...x, loading: false, error: true })); }
  }
  useEffect(() => { load(); setLimit(15); }, [range.s.getTime(), range.e?.getTime()]);

  const feed = st.feed || [];
  const base = useMemo(() => feed.filter((f) => (fType === "all" || f.kind === fType) && (fStatus === "all" || f.status === fStatus) && (fEngine === "all" || f.engine === fEngine)), [feed, fType, fStatus, fEngine]);
  const k = useMemo(() => {
    const done = base.filter((f) => f.status === "ok");
    return {
      designs: done.filter((f) => f.kind === "image").length, videos: done.filter((f) => f.kind === "video").length, mkt: done.filter((f) => f.kind === "marketing").length,
      ops: base.length, ok: done.length, bad: base.filter((f) => f.status === "bad").length, run: base.filter((f) => f.status === "run").length,
      local: base.filter((f) => f.engine === "local").length, paid: base.filter((f) => f.engine === "paid").length, unknown: base.filter((f) => f.engine === "unknown").length,
    };
  }, [base]);
  const days = useMemo(() => {
    const m = new Map();
    const s = new Date(range.s); const e = range.e || new Date();
    for (let d = startOfDay(s); d <= e && m.size < 62; d.setDate(d.getDate() + 1)) m.set(d.toDateString(), { d: new Date(d), n: 0 });
    for (const f of base) { const key = startOfDay(f.at).toDateString(); if (m.has(key)) m.get(key).n += 1; }
    return [...m.values()];
  }, [base, range]);
  const maxN = Math.max(1, ...days.map((d) => d.n));
  const shown = base.filter((f) => !q.trim() || f.name.toLowerCase().includes(q.trim().toLowerCase()));
  const activeFilters = [fType, fStatus, fEngine].filter((v) => v !== "all").length;
  const dayLabel = (d) => d.toLocaleDateString(lang === "en" ? "en-GB" : "ar-AE", { day: "numeric", month: "short" });
  const dateBtn = (val, set, label) => (
    <label className="z-input" style={{ flex: 1, position: "relative", display: "flex", alignItems: "center", gap: 8, cursor: "pointer", overflow: "hidden", color: val ? "var(--z-ink)" : "var(--z-muted)" }}>
      <Icon name="calendar" size={18} style={{ color: "var(--z-muted)" }} />
      <span style={{ fontSize: 14, fontWeight: 600, whiteSpace: "nowrap" }}>{val ? dayLabel(new Date(val + "T00:00:00")) : label}</span>
      <input type="date" aria-label={label} value={val} onChange={(e) => set(e.target.value)} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer", fontSize: 16 }} />
    </label>
  );
  const badge = { ok: "", bad: "z-badge-bad", run: "z-badge-mute" };

  return (
    <main dir={dir} lang={lang} className="z-page">
      <Link href="/account" style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--z-muted)", textDecoration: "none", fontWeight: 600, minHeight: 40 }}><Icon name={lang === "en" ? "chevL" : "chevR"} size={18} />{t.back}</Link>
      <h1 className="z-title">{t.title}</h1>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
        {[["today", t.today], ["d7", t.d7], ["d30", t.d30], ["custom", t.custom]].map(([id, l]) => <button key={id} type="button" className="z-chip" aria-pressed={period === id} onClick={() => setPeriod(id)}>{l}</button>)}
      </div>
      {period === "custom" && <div style={{ display: "flex", gap: 8, marginTop: 10 }}>{dateBtn(from, setFrom, t.from)}{dateBtn(to, setTo, t.to)}</div>}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
        <button type="button" className="z-chip" onClick={() => setFOpen(true)} aria-haspopup="dialog" style={{ minHeight: 44 }}><Icon name="sliders" size={18} />{t.filters}{activeFilters > 0 && <span className="z-badge" style={{ background: "var(--z-primary)", color: "#fff" }}>{activeFilters}</span>}</button>
        {activeFilters > 0 && <button type="button" className="z-more" onClick={() => { setFType("all"); setFStatus("all"); setFEngine("all"); }}>{t.reset}</button>}
      </div>
      <Sheet open={fOpen} onClose={() => setFOpen(false)} title={t.filters} dir={dir}>
        <Chips label={t.type} value={fType} onChange={setFType} items={[["all", t.all], ["image", t.design], ["video", t.video], ["marketing", t.mkt]]} />
        <Chips label={t.status} value={fStatus} onChange={setFStatus} items={[["all", t.all], ["ok", t.ok], ["bad", t.bad], ["run", t.run]]} />
        <Chips label={t.engine} value={fEngine} onChange={setFEngine} items={[["all", t.all], ["local", t.local], ["paid", t.paid], ["unknown", t.unknown]]} />
        <div style={{ display: "flex", gap: 8, marginTop: 16 }}><button type="button" className="z-btn z-btn-ghost" onClick={() => { setFType("all"); setFStatus("all"); setFEngine("all"); }}>{t.reset}</button><button type="button" className="z-btn" onClick={() => setFOpen(false)}>{t.apply} ({nf(base.length)} {t.results})</button></div>
      </Sheet>

      {st.loading && <p className="z-sub" style={{ marginTop: 14 }}>{t.loading}</p>}
      {st.error && <div style={{ marginTop: 14 }}><div className="z-notice" role="alert" style={{ background: "#fef2f2", color: "#991b1b" }}>{t.err}</div><button className="z-btn" style={{ marginTop: 10 }} onClick={load}>{t.retry}</button></div>}

      {!st.loading && !st.error && <>
        <h2 className="z-h2" style={{ margin: "20px 0 8px" }}>{t.secProjects}</h2>
        <div className="z-grid" style={{ gridTemplateColumns: "repeat(3,minmax(0,1fr))" }}>
          <Kpi n={nf(k.designs)} l={t.savedDesigns} /><Kpi n={nf(k.videos)} l={t.savedVideos} /><Kpi n={nf(k.mkt)} l={t.savedMkt} />
        </div>
        <div className="z-sub" style={{ fontSize: 12.5 }}>{t.localNote}</div>
        <h2 className="z-h2" style={{ margin: "18px 0 8px" }}>{t.secOps}</h2>
        <div className="z-grid">
          <Kpi n={nf(k.ops)} l={t.ops} /><Kpi n={nf(k.run)} l={t.runOps} tone="var(--z-muted)" />
          <Kpi n={nf(k.ok)} l={t.okOps} /><Kpi n={nf(k.bad)} l={t.badOps} tone={k.bad ? "var(--z-danger)" : undefined} />
        </div>
        <h2 className="z-h2" style={{ margin: "18px 0 8px" }}>{t.secEngine}</h2>
        <div className="z-grid" style={{ gridTemplateColumns: "repeat(3,minmax(0,1fr))" }}>
          <Kpi n={nf(k.local)} l={t.local} /><Kpi n={nf(k.paid)} l={t.paid} /><Kpi n={nf(k.unknown)} l={t.unknown} tone="var(--z-muted)" />
        </div>
        <div className="z-sub" style={{ fontSize: 12.5 }}>{t.engineNote}</div>
        <h2 className="z-h2" style={{ margin: "18px 0 8px" }}>{t.secPoints}</h2>
        <div className="z-grid"><Kpi n={st.pointsUsed === null ? t.ptsUnavailable : nf(st.pointsUsed)} l={t.pointsPeriod} sub={st.pointsUsed === null} tone={st.pointsUsed === null ? "var(--z-muted)" : undefined} /><Kpi n={t.notActive} sub l={t.publish} tone="var(--z-muted)" /></div>

        <div className="z-card" style={{ marginTop: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}><b style={{ fontSize: 15.5 }}>{t.chart}</b><span className="z-sub" style={{ margin: 0, fontSize: 12.5 }}>{t.chartNote}</span></div>
          <div role="img" aria-label={t.chart} style={{ display: "flex", gap: days.length > 14 ? 2 : 6, height: 130, alignItems: "flex-end", marginTop: 12 }}>
            {days.map((d, i) => <div key={i} title={`${dayLabel(d.d)}: ${d.n}`} style={{ flex: 1, display: "flex", alignItems: "flex-end", height: "100%" }}><div style={{ width: "100%", maxWidth: 26, margin: "0 auto", height: d.n ? `${Math.max(6, (d.n / maxN) * 100)}%` : 3, borderRadius: "6px 6px 2px 2px", background: d.n ? "var(--z-primary)" : "var(--z-line)" }} /></div>)}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--z-muted)", marginTop: 6 }}><span>{days[0] ? dayLabel(days[0].d) : ""}</span><span>{days.length ? dayLabel(days[days.length - 1].d) : ""}</span></div>
          {st.truncated && <div className="z-sub" style={{ fontSize: 12.5 }}>{lang === "en" ? "Showing the latest 500 per type." : "يُعرض آخر 500 سجل لكل نوع."}</div>}
        </div>

        <h2 className="z-h2" style={{ margin: "20px 0 8px" }}>{t.log}</h2>
        <div style={{ position: "relative" }}>
          <Icon name="search" size={18} style={{ position: "absolute", top: 15, insetInlineStart: 14, color: "var(--z-muted)" }} />
          <input className="z-input" style={{ paddingInlineStart: 40 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.search} aria-label={t.search} />
        </div>
        {feed.length === 0 ? <p className="z-sub" style={{ marginTop: 12 }}>{t.none}</p> : shown.length === 0 ? <p className="z-sub" style={{ marginTop: 12 }}>{t.noneF}</p> : (
          <div className="z-card" style={{ padding: "0 14px", marginTop: 10 }}>
            {shown.slice(0, limit).map((a, i) => (
              <Link key={a.key} href={a.href} style={{ display: "flex", gap: 11, padding: "12px 0", borderTop: i ? "1px solid var(--z-line)" : 0, textDecoration: "none", color: "inherit" }}>
                <span style={{ width: 54, height: 54, borderRadius: 12, background: "var(--z-soft)", overflow: "hidden", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--z-primary)" }}>{a.media ? <img src={a.media} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Icon name={a.kind === "video" ? "video" : a.kind === "marketing" ? "spark" : "image"} size={22} />}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "flex-start" }}><b style={{ fontSize: 15 }}>{a.name || OP_LABEL[a.kind][lang]}</b><span className={`z-badge ${badge[a.status]}`}>{a.status === "ok" ? t.ok : a.status === "bad" ? t.bad : t.run}</span></span>
                  <span className="z-sub" style={{ display: "block", margin: 0, fontSize: 13 }}>{OP_LABEL[a.kind][lang]} · {df(a.at)}</span>
                  <span style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}><span className="z-badge z-badge-mute">{t[a.engine]}</span><span className="z-badge" style={{ background: "#F8EBC4", color: "#5E4200" }}>{(() => { const p = a.points ?? (a.studio ? 0 : null); return p === null ? `${t.points}: ${t.unknown}` : `${nf(p)} ${t.points}`; })()}</span></span>
                </span>
              </Link>
            ))}
          </div>
        )}
        {shown.length > limit && <button type="button" className="z-btn z-btn-ghost" style={{ marginTop: 10 }} onClick={() => setLimit((n) => n + 20)}>{t.more}</button>}
        <Link href="/dashboard/details" className="z-more" style={{ marginTop: 14 }}>{t.old}</Link>
      </>}
    </main>
  );
}
