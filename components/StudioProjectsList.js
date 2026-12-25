"use client";
/* IM-4: مشاريع الاستوديو المحفوظة (IM-3) أعلى «مشاريعي». تظهر فقط حين يكون مفتاح التاجر مفعّلاً؛ القديمة تبقى تحتها كما هي. */
import { useEffect, useState } from "react";
import Link from "next/link";
import { listProjects, deleteProject } from "../lib/studio/projects/client";

const T = {
  ar: { h: "إعلانات الاستوديو المحفوظة", none: "لا توجد إعلانات محفوظة بعد. أنشئ إعلانك الأول وسيظهر هنا.", open: "فتح وتعديل", dl: "تنزيل / مشاركة", del: "حذف", sure: "حذف هذا المشروع نهائياً؟", err: "تعذر تحميل المشاريع.", retry: "إعادة المحاولة", of: "من", fail: "تعذر إتمام العملية. حاول مرة أخرى.", busy: "جاري..." },
  en: { h: "Saved studio ads", none: "No saved ads yet. Create your first ad and it will appear here.", open: "Open & edit", dl: "Download / share", del: "Delete", sure: "Delete this project permanently?", err: "Could not load projects.", retry: "Retry", of: "of", fail: "Could not complete the action. Try again.", busy: "Working..." },
};
const bt = { border: 0, borderRadius: 10, background: "#E6F0E8", color: "#0E5A3F", fontWeight: 700, padding: "9px 12px", minHeight: 40, cursor: "pointer", fontSize: 13 };

export default function StudioProjectsList({ lang = "ar" }) {
  const t = T[lang === "en" ? "en" : "ar"];
  const [on, setOn] = useState(false), [data, setData] = useState(null), [err, setErr] = useState(""), [busy, setBusy] = useState("");
  async function load() { setErr(""); try { setData(await listProjects()); } catch { setErr(t.err); } }
  useEffect(() => { (async () => { try { const r = await fetch("/api/capabilities", { cache: "no-store" }); const c = r.ok ? await r.json() : {}; if (c.merchant_recipes || c.recipes_experimental) { setOn(true); load(); } } catch {} })(); }, []); // eslint-disable-line
  if (!on) return null;
  async function download(it) {
    setBusy(it.id); setErr("");
    try {
      const b = await (await fetch(it.video_url)).blob(); const file = new File([b], "zahla-" + it.id.slice(0, 8) + ".mp4", { type: "video/mp4" });
      if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e?.name === "AbortError") return; } }
      const u = URL.createObjectURL(b); const a = document.createElement("a"); a.href = u; a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000);
    } catch { setErr(t.fail); } finally { setBusy(""); }
  }
  async function remove(it) { if (!window.confirm(t.sure)) return; setBusy(it.id); try { await deleteProject(it.id); await load(); } catch { setErr(t.fail); } finally { setBusy(""); } }
  const items = data?.items || [];
  return (
    <section data-testid="studio-projects" style={{ marginTop: 14 }} aria-label={t.h}>
      <h2 style={{ fontSize: 16, margin: "0 0 6px", fontWeight: 800 }}>{t.h}</h2>
      {data && <div style={{ fontSize: 12, color: "var(--z-muted)" }}>{data.usage.projects}/{data.limits.maxProjects} · {(data.usage.bytes / 1048576).toFixed(1)} MB {t.of} {Math.round(data.limits.maxTotalBytes / 1048576)} MB</div>}
      {err && <div className="z-notice" role="alert" style={{ background: "#fef2f2", color: "#991b1b", marginTop: 8 }}>{err} <button type="button" style={{ ...bt, marginInlineStart: 8 }} onClick={load}>{t.retry}</button></div>}
      {data && items.length === 0 && <div className="z-card" style={{ marginTop: 8, padding: 14, fontSize: 13 }}>{t.none}</div>}
      {items.map((it) => (
        <div key={it.id} className="z-card" style={{ display: "flex", gap: 10, marginTop: 8, padding: 10, alignItems: "center" }}>
          {it.thumbnail_url && <img src={it.thumbnail_url} alt="" style={{ width: 72, height: 72, objectFit: "cover", borderRadius: 10, background: "#1b1410", flexShrink: 0 }} />}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.title}</div>
            <div style={{ fontSize: 12, color: "var(--z-muted)" }} dir="ltr">{it.project?.format} · {it.project?.seconds}s · {((it.project?.bytes?.video || 0) / 1048576).toFixed(1)} MB</div>
            <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
              <Link href={`/studio?project=${it.id}&product=${it.project?.product?.id || it.product_id || ""}`} style={{ ...bt, textDecoration: "none", display: "inline-flex", alignItems: "center" }}>{t.open}</Link>
              <button type="button" style={bt} disabled={busy === it.id} onClick={() => download(it)}>{busy === it.id ? t.busy : t.dl}</button>
              <button type="button" style={{ ...bt, background: "#fdecec", color: "#b3261e" }} disabled={busy === it.id} onClick={() => remove(it)}>{t.del}</button>
            </div>
          </div>
        </div>
      ))}
    </section>
  );
}
