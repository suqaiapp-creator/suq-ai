"use client";
/* لوحة السوبر أدمن لإدارة مكتبة الأصوات. كل التعديلات تمرّ عبر /api/admin/voices (تحقق + RLS + قيود النشر + سجل تدقيق في قاعدة البيانات). */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "../../../lib/supabase/client";

const C = { bg: "#f5f2ff", card: "#fff", line: "#e2dcf7", ink: "#1d1440", mut: "#6d6590", pri: "#6a4df0", bad: "#b3261e", ok: "#0f7b3f", warn: "#8a6d00" };
const st = {
  page: { minHeight: "100dvh", background: C.bg, padding: "16px 14px 60px", color: C.ink, direction: "rtl" },
  wrap: { maxWidth: 980, margin: "0 auto" },
  card: { background: C.card, border: `1px solid ${C.line}`, borderRadius: 14, padding: 14, marginTop: 12 },
  input: { width: "100%", padding: 10, borderRadius: 10, border: "1px solid #d9d2f3", fontSize: 15, boxSizing: "border-box", background: "#fff", color: C.ink },
  btn: { minHeight: 42, padding: "8px 14px", borderRadius: 10, border: 0, background: C.pri, color: "#fff", fontWeight: 700, cursor: "pointer", fontSize: 14 },
  alt: { background: "#ece7ff", color: C.pri },
  label: { display: "block", fontSize: 12.5, color: C.mut, marginTop: 10, marginBottom: 3 },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 10 },
  chip: (c) => ({ display: "inline-block", padding: "2px 8px", borderRadius: 99, fontSize: 11.5, fontWeight: 700, background: c + "22", color: c, marginInlineStart: 6 }),
};
const STATUS_LABEL = { draft: ["مسودة", C.mut], testing: ["قيد الاختبار", C.warn], approved: ["معتمد", C.ok], retired: ["متقاعد", C.bad] };
const fmtMB = (b) => (b >= 1e6 ? (b / 1e6).toFixed(1) + " MB" : Math.round(b / 1e3) + " KB");
const stateOpts = ["untested", "tested", "unsupported"];

function Field({ label, children }) { return <label style={st.label}>{label}{children}</label>; }

export default function AdminVoicesPage() {
  const supabase = useMemo(() => createClient(), []);
  const [auth, setAuth] = useState("loading");
  const [data, setData] = useState({ engines: [], voices: [], audit: [] });
  const [sel, setSel] = useState(null);
  const [form, setForm] = useState(null);
  const [filesText, setFilesText] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const audioRef = useRef(null);

  const api = useCallback(async (method, body, qs = "") => {
    const r = await fetch("/api/admin/voices" + qs, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.message || j.error || r.status), { code: j.error }); return j;
  }, []);
  const load = useCallback(async (slug) => {
    try { const j = await api("GET", null, slug ? `?audit=${encodeURIComponent(slug)}` : ""); setData(j); setMsg(null); return j; }
    catch (e) { setMsg({ bad: true, text: e.code === "migration_not_applied" ? "جداول مكتبة الأصوات غير مثبّتة بعد على قاعدة البيانات (لم يُنفَّذ ملف الـ migration)." : "تعذر التحميل: " + e.message }); return null; }
  }, [api]);

  useEffect(() => { (async () => {
    const { data: { user } } = await supabase.auth.getUser(); if (!user) return setAuth("no");
    const { data: p } = await supabase.from("profiles").select("is_super_admin,account_status").eq("id", user.id).maybeSingle();
    if (p?.is_super_admin === true && p?.account_status === "active") { setAuth("ok"); load(); } else setAuth("no");
  })(); }, [supabase, load]);

  const pick = (v) => { setSel(v.slug); setAdding(false); setForm({ ...v, dialect: (v.dialect || []).join(","), styles: (v.styles || []).join(",") }); setFilesText(JSON.stringify(v.files || [], null, 1)); load(v.slug); };
  const blank = () => { setAdding(true); setSel(null); setForm({ slug: "", name_ar: "", name_en: "", lang: "ar", dialect: "", gender: "female", engine_id: data.engines[0]?.id || "piper-ort", styles: "", default_speed: 1, sample_rate: 22050, needs_tashkeel: false, sample_url: "", source_url: "", model_license: "", training_data_license: "", libs_license: "", license_evidence: "", notes: "", supported_devices: { desktop: "untested", ios: "untested", android: "untested" }, supported_browsers: { chrome: "untested", safari: "untested" }, min_ram_mb: 1500, sort_order: 100, status: "draft", is_active: false }); setFilesText("[]"); };
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setMap = (k, key, v) => setForm((f) => ({ ...f, [k]: { ...(f[k] || {}), [key]: v } }));

  function payload(includeApprovals) {
    const files = JSON.parse(filesText || "[]");
    const p = { name_ar: form.name_ar, name_en: form.name_en, lang: form.lang, gender: form.gender, engine_id: form.engine_id, dialect: String(form.dialect || "").split(",").map((x) => x.trim()).filter(Boolean), styles: String(form.styles || "").split(",").map((x) => x.trim()).filter(Boolean),
      default_speed: Number(form.default_speed), sample_rate: form.sample_rate ? Number(form.sample_rate) : null, files, needs_tashkeel: !!form.needs_tashkeel, sample_url: form.sample_url || null, source_url: form.source_url || null,
      model_license: form.model_license, training_data_license: form.training_data_license, libs_license: form.libs_license, license_evidence: form.license_evidence, notes: form.notes,
      supported_devices: form.supported_devices, supported_browsers: form.supported_browsers, min_ram_mb: form.min_ram_mb === "" ? null : Number(form.min_ram_mb), engine_version: form.engine_version || null, runtime_components: JSON.parse(form.runtime_text ?? JSON.stringify(form.runtime_components || {})), sort_order: Number(form.sort_order) };
    if (includeApprovals) Object.assign(p, { license_verified: !!form.license_verified, quality_approved: !!form.quality_approved, tech_approved: !!form.tech_approved, status: form.status, is_active: !!form.is_active });
    return p;
  }
  async function run(fn, okText) { setBusy(true); setMsg(null); try { await fn(); setMsg({ text: okText }); } catch (e) { setMsg({ bad: true, text: (e instanceof SyntaxError ? "JSON الملفات غير صالح" : e.message) }); } finally { setBusy(false); } }
  const saveVoice = () => run(async () => {
    if (adding) { const j = await api("POST", { slug: form.slug, ...payload(false) }); await load(); pick(j.voice); }
    else { const j = await api("PATCH", { slug: sel, changes: payload(false) }); const all = await load(sel); pick((all?.voices || []).find((x) => x.slug === sel) || j.voice); }
  }, "تم الحفظ. (تغيير الملفات أو التراخيص يسقط الاعتماد تلقائياً)");
  const saveApprovals = () => run(async () => {
    const wants = form.status === "approved" || form.is_active;
    if (wants && !window.confirm("اعتماد الصوت يجعله ظاهراً لكل التجار في الإنتاج. هل تحققت من الترخيص (النموذج والبيانات والمكتبات) ومن الجودة والتوافق؟")) throw new Error("أُلغي");
    const body = { license_verified: !!form.license_verified, quality_approved: !!form.quality_approved, tech_approved: !!form.tech_approved, status: form.status, is_active: !!form.is_active };
    await api("PATCH", { slug: sel, changes: body }); const all = await load(sel); pick(all.voices.find((x) => x.slug === sel));
  }, "تم تحديث الاعتماد.");
  const kill = () => run(async () => { await api("PATCH", { slug: sel, changes: { is_active: false } }); const all = await load(sel); pick(all.voices.find((x) => x.slug === sel)); }, "أُوقف الصوت فوراً.");
  const toggleEngine = (e) => run(async () => { await api("PATCH", { kind: "engine", id: e.id, changes: { enabled: !e.enabled } }); await load(sel); }, "تم تحديث المحرك.");
  const play = () => { if (!form?.sample_url) return; audioRef.current?.pause(); audioRef.current = new Audio(form.sample_url); audioRef.current.play().catch(() => {}); };

  if (auth === "loading") return <main style={st.page}><p>جاري التحقق…</p></main>;
  if (auth === "no") return <main style={st.page}><div style={st.wrap}><div style={st.card}><b>هذه الصفحة للسوبر أدمن فقط.</b><p><Link href="/admin">← لوحة الإدارة</Link></p></div></div></main>;

  const v = form, isApproved = v?.status === "approved";
  const gate = (ok) => <span style={st.chip(ok ? C.ok : C.bad)}>{ok ? "✓" : "✗"}</span>;
  return (
    <main style={st.page}><div style={st.wrap}>
      <Link href="/admin" style={{ color: C.pri, fontSize: 14 }}>← لوحة الإدارة</Link>
      <h1 style={{ fontSize: 22, margin: "8px 0 0" }}>مكتبة الأصوات</h1>
      <p style={{ color: C.mut, fontSize: 13, margin: "4px 0 0" }}>لا يظهر أي صوت للتاجر إلا إذا كان: معتمد الترخيص + معتمد الجودة + معتمد التوافق + الحالة «معتمد» + مفعّل + محركه مفعّل. تغيير ملفات الصوت أو تراخيصه يسقط الاعتماد تلقائياً.</p>
      {msg && <div role="status" style={{ ...st.card, borderColor: msg.bad ? C.bad : C.ok, color: msg.bad ? C.bad : C.ok }}>{msg.text}</div>}

      <section style={st.card}>
        <b>المحركات</b>
        {data.engines.map((e) => (
          <div key={e.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 0", borderTop: `1px solid ${C.line}`, flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: 200 }}><b>{e.name}</b> <span style={{ color: C.mut, fontSize: 12 }} dir="ltr">{e.id}</span>
              <div style={{ fontSize: 12, color: C.mut }} dir="ltr">code: {e.code_license || "?"} · libs: {e.libs_license || "?"} · ram≥{e.min_ram_mb || "?"}MB · {Object.entries(e.supported_browsers || {}).map(([a, b]) => `${a}:${b}`).join(" ")}</div>
              {e.notes && <div style={{ fontSize: 12, color: C.mut }}>{e.notes}</div>}</div>
            <button style={{ ...st.btn, ...(e.enabled ? {} : st.alt) }} disabled={busy} onClick={() => toggleEngine(e)}>{e.enabled ? "مفعّل — إيقاف" : "معطّل — تفعيل"}</button>
          </div>))}
      </section>

      <section style={st.card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><b>الأصوات ({data.voices.length})</b><button style={st.btn} onClick={blank}>+ إضافة صوت</button></div>
        {data.voices.map((x) => { const [sl, sc] = STATUS_LABEL[x.status] || ["?", C.mut]; return (
          <button key={x.slug} onClick={() => pick(x)} style={{ display: "block", width: "100%", textAlign: "right", background: sel === x.slug ? "#f0ecff" : "none", border: 0, borderTop: `1px solid ${C.line}`, padding: "10px 6px", cursor: "pointer", color: C.ink, minHeight: 48 }}>
            <b>{x.name_ar}</b> <span dir="ltr" style={{ color: C.mut, fontSize: 12 }}>{x.slug}</span>
            <span style={st.chip(sc)}>{sl}</span>{x.is_active && <span style={st.chip(C.ok)}>مفعّل</span>}
            <div style={{ fontSize: 12, color: C.mut }}>{x.lang === "ar" ? "عربي" : "English"} · {x.gender === "female" ? "نسائي" : "رجالي"} · {(x.dialect || []).join("/")} · {x.engine_id} · {fmtMB(x.model_size_bytes)} · ترخيص {x.license_verified ? "✓" : "✗"} جودة {x.quality_approved ? "✓" : "✗"} توافق {x.tech_approved ? "✓" : "✗"}</div>
          </button>); })}
        {!data.voices.length && <p style={{ color: C.mut }}>لا أصوات.</p>}
      </section>

      {v && <section style={st.card}>
        <b>{adding ? "صوت جديد" : `تعديل: ${v.name_ar}`}</b>
        <div style={st.grid}>
          {adding && <Field label="المعرّف (slug، أحرف لاتينية صغيرة وشرطات)"><input style={st.input} dir="ltr" value={v.slug} onChange={(e) => set("slug", e.target.value)} /></Field>}
          <Field label="الاسم بالعربية"><input style={st.input} value={v.name_ar} onChange={(e) => set("name_ar", e.target.value)} /></Field>
          <Field label="الاسم بالإنجليزية"><input style={st.input} dir="ltr" value={v.name_en} onChange={(e) => set("name_en", e.target.value)} /></Field>
          <Field label="اللغة"><select style={st.input} value={v.lang} onChange={(e) => set("lang", e.target.value)}><option value="ar">العربية</option><option value="en">English</option></select></Field>
          <Field label="الجنس"><select style={st.input} value={v.gender} onChange={(e) => set("gender", e.target.value)}><option value="female">نسائي</option><option value="male">رجالي</option></select></Field>
          <Field label="اللهجة (مفصولة بفاصلة: msa, gulf, emirati, en-us)"><input style={st.input} dir="ltr" value={v.dialect} onChange={(e) => set("dialect", e.target.value)} /></Field>
          <Field label="المحرك"><select style={st.input} value={v.engine_id} onChange={(e) => set("engine_id", e.target.value)}>{data.engines.map((e) => <option key={e.id} value={e.id}>{e.id}</option>)}</select></Field>
          <Field label="الأساليب التي يدعمها الصوت فعلاً (اتركه فارغاً إن لم يدعم)"><input style={st.input} dir="ltr" value={v.styles} onChange={(e) => set("styles", e.target.value)} /></Field>
          <Field label="السرعة الافتراضية"><input style={st.input} type="number" step="0.05" min="0.5" max="1.5" value={v.default_speed} onChange={(e) => set("default_speed", e.target.value)} /></Field>
          <Field label="معدل العينات (Hz)"><input style={st.input} type="number" value={v.sample_rate ?? ""} onChange={(e) => set("sample_rate", e.target.value)} /></Field>
          <Field label="ترتيب الظهور"><input style={st.input} type="number" value={v.sort_order} onChange={(e) => set("sort_order", e.target.value)} /></Field>
          <Field label="الحد الأدنى للذاكرة (MB)"><input style={st.input} type="number" value={v.min_ram_mb ?? ""} onChange={(e) => set("min_ram_mb", e.target.value)} /></Field>
          <Field label="إصدار المحرك المُختبَر (تغييره يُسقط اعتماد التوافق)"><input style={st.input} dir="ltr" value={v.engine_version ?? ""} onChange={(e) => set("engine_version", e.target.value)} /></Field>
          <Field label="مكوّنات التشغيل JSON (تغييرها يُسقط اعتماد التوافق)"><input style={st.input} dir="ltr" value={v.runtime_text ?? JSON.stringify(v.runtime_components || {})} onChange={(e) => set("runtime_text", e.target.value)} /></Field>
        </div>
        <label style={{ ...st.label, display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={!!v.needs_tashkeel} onChange={(e) => set("needs_tashkeel", e.target.checked)} /> يحتاج تشكيلاً تلقائياً</label>

        <Field label="ملفات النموذج (JSON: role, url https, bytes, sha256) — الحجم الكلي يُحسب تلقائياً">
          <textarea style={{ ...st.input, minHeight: 150, fontFamily: "monospace", fontSize: 12 }} dir="ltr" value={filesText} onChange={(e) => setFilesText(e.target.value)} /></Field>
        <p style={{ fontSize: 12, color: C.mut, margin: "2px 0" }}>الحجم الحالي: {fmtMB(v.model_size_bytes || 0)}. تُتحقق بصمة SHA-256 على جهاز التاجر قبل التشغيل.</p>

        <div style={st.grid}>
          <Field label="مصدر النموذج (https)"><input style={st.input} dir="ltr" value={v.source_url || ""} onChange={(e) => set("source_url", e.target.value)} /></Field>
          <Field label="ترخيص النموذج"><input style={st.input} dir="ltr" value={v.model_license || ""} onChange={(e) => set("model_license", e.target.value)} /></Field>
          <Field label="ترخيص بيانات التدريب"><input style={st.input} dir="ltr" value={v.training_data_license || ""} onChange={(e) => set("training_data_license", e.target.value)} /></Field>
          <Field label="تراخيص المكتبات"><input style={st.input} dir="ltr" value={v.libs_license || ""} onChange={(e) => set("libs_license", e.target.value)} /></Field>
        </div>
        <Field label="دليل التحقق من الترخيص (رابط/مراسلة/تاريخ/اسم المراجع)"><textarea style={{ ...st.input, minHeight: 70 }} value={v.license_evidence || ""} onChange={(e) => set("license_evidence", e.target.value)} /></Field>
        <Field label="ملاحظات"><textarea style={{ ...st.input, minHeight: 50 }} value={v.notes || ""} onChange={(e) => set("notes", e.target.value)} /></Field>
        <Field label="العينة الصوتية (https أو /tts/samples/…)">
          <div style={{ display: "flex", gap: 8 }}><input style={st.input} dir="ltr" value={v.sample_url || ""} onChange={(e) => set("sample_url", e.target.value)} /><button style={{ ...st.btn, ...st.alt }} onClick={play}>▶</button></div></Field>

        <b style={{ display: "block", marginTop: 12 }}>الأجهزة والمتصفحات المدعومة (ما اختُبر فعلاً فقط يُعلَّم tested)</b>
        <div style={st.grid}>
          {["desktop", "ios", "android"].map((k) => <Field key={k} label={`جهاز: ${k}`}><select style={st.input} value={v.supported_devices?.[k] || "untested"} onChange={(e) => setMap("supported_devices", k, e.target.value)}>{stateOpts.map((o) => <option key={o}>{o}</option>)}</select></Field>)}
          {["chrome", "safari", "firefox"].map((k) => <Field key={k} label={`متصفح: ${k}`}><select style={st.input} value={v.supported_browsers?.[k] || "untested"} onChange={(e) => setMap("supported_browsers", k, e.target.value)}>{stateOpts.map((o) => <option key={o}>{o}</option>)}</select></Field>)}
        </div>
        <button style={{ ...st.btn, marginTop: 14 }} disabled={busy} onClick={saveVoice}>{adding ? "إنشاء كمسودة" : "حفظ التعديلات"}</button>
        {adding && <span style={{ fontSize: 12, color: C.mut, marginInlineStart: 8 }}>يدخل الصوت الجديد دائماً كمسودة غير معتمدة.</span>}

        {!adding && <div style={{ marginTop: 18, paddingTop: 12, borderTop: `2px solid ${C.line}` }}>
          <b>الاعتماد والنشر</b> {gate(isApproved && v.is_active)}
          <p style={{ fontSize: 12.5, color: C.mut, margin: "4px 0" }}>ثلاثة اعتمادات مستقلة. قاعدة البيانات ترفض «معتمد» إن نقص ترخيص النموذج أو ترخيص البيانات أو الدليل أو العينة أو الملفات.</p>
          {[["license_verified", "الترخيص موثّق ومتحقق منه (النموذج + البيانات + المكتبات)"], ["quality_approved", "الجودة مُعتمدة بعد الاستماع والاختبار"], ["tech_approved", "التوافق التقني مُختبر على الأجهزة والمتصفحات المعلنة"]].map(([k, l]) => (
            <label key={k} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 0", fontSize: 14 }}><input type="checkbox" checked={!!v[k]} onChange={(e) => set(k, e.target.checked)} /> {l}
              {v[k + "_at"] && <span style={{ color: C.mut, fontSize: 11.5 }} dir="ltr">({String(v[k + "_by"] || "").slice(0, 8)} · {String(v[k + "_at"]).slice(0, 10)})</span>}</label>))}
          <div style={st.grid}>
            <Field label="الحالة"><select style={st.input} value={v.status} onChange={(e) => set("status", e.target.value)}>{Object.entries(STATUS_LABEL).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="التفعيل"><select style={st.input} value={v.is_active ? "1" : "0"} onChange={(e) => set("is_active", e.target.value === "1")}><option value="0">موقوف</option><option value="1">مفعّل (يظهر للتجار)</option></select></Field>
          </div>
          <button style={{ ...st.btn, marginTop: 10 }} disabled={busy} onClick={saveApprovals}>حفظ الاعتماد</button>
          <button style={{ ...st.btn, ...st.alt, color: C.bad, marginInlineStart: 8 }} disabled={busy || !v.is_active} onClick={kill}>إيقاف فوري</button>
        </div>}
      </section>}

      <section style={st.card}>
        <b>سجل التعديلات {sel ? `(${sel})` : "(الأحدث)"}</b>
        {data.audit.length === 0 && <p style={{ color: C.mut, fontSize: 13 }}>لا سجلات.</p>}
        {data.audit.map((a) => (
          <div key={a.id} style={{ borderTop: `1px solid ${C.line}`, padding: "6px 0", fontSize: 12.5 }} dir="ltr">
            <b>{a.action}</b> · {a.slug} · {String(a.created_at).replace("T", " ").slice(0, 19)} · by {String(a.actor || "").slice(0, 8) || "system"}
            <div style={{ color: C.mut, wordBreak: "break-all" }}>{Object.keys(a.changes || {}).join(", ").slice(0, 200)}</div>
          </div>))}
      </section>
    </div></main>
  );
}
