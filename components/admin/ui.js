"use client";
import Link from "next/link";
import Icon from "../Icon";
import { useAdminLang } from "../../lib/admin/i18n";

export function PageHeader({ title, sub, actions }) {
  return (
    <div className="zp-h">
      <div style={{ flex: 1, minWidth: 220 }}><h1>{title}</h1>{sub ? <p>{sub}</p> : null}</div>
      {actions}
    </div>
  );
}
export function Card({ title, action, children, style }) {
  return <section className="zp-card" style={style}>{title ? <h2><span>{title}</span>{action}</h2> : null}{children}</section>;
}
/* بطاقة رقم: value=null أثناء التحميل → هيكل رمادي (لا أصفار مضلِّلة)، value=undefined بعد فشل → — */
export function StatCard({ icon, label, value, sub, href, gold, loading }) {
  const { lang } = useAdminLang();
  const body = (
    <>
      <span className="ic"><Icon name={icon} size={19} /></span>
      {loading ? <span className="zp-sk" style={{ height: 30, width: "55%" }} /> : <span className="v">{value == null ? "—" : Number(value).toLocaleString(lang === "en" ? "en-US" : "ar-AE")}</span>}
      <span className="l">{label}</span>
      {sub ? <span className="s">{sub}</span> : null}
    </>
  );
  const cls = "zp-card zp-stat" + (gold ? " gold" : "");
  return href ? <Link href={href} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}
export function Skeleton({ h = 16, w = "100%", style }) { return <span className="zp-sk" style={{ height: h, width: w, ...style }} aria-hidden="true" />; }
export function ErrorBox({ message, onRetry }) {
  const { t } = useAdminLang();
  return (
    <div className="zp-err" role="alert"><Icon name="alert" size={20} /><span style={{ flex: 1 }}>{t("ui.error")}{message ? ` — ${message}` : ""}</span>
      {onRetry ? <button className="zp-btn ghost" onClick={onRetry}><Icon name="refresh" size={16} />{t("ui.retry")}</button> : null}</div>
  );
}
export function Empty({ children }) { const { t } = useAdminLang(); return <div className="zp-empty">{children || t("ui.empty")}</div>; }
export function Modal({ title, onClose, children }) {
  const { t } = useAdminLang();
  return (
    <div className="zp-modal-bg" onClick={onClose}><div className="zp-modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
      <div style={{ display: "flex", alignItems: "center", marginBottom: 12 }}><h2 style={{ margin: 0, fontSize: 18, flex: 1 }}>{title}</h2>
        <button className="zp-btn ghost" onClick={onClose} aria-label={t("ui.close")} style={{ minHeight: 40, padding: "0 10px" }}><Icon name="x" size={18} /></button></div>
      {children}
    </div></div>
  );
}
/* مخطط أعمدة SVG بسيط (بيانات حقيقية فقط) */
export function BarChart({ data, height = 140, label }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const w = 100 / data.length;
  return (
    <svg viewBox={`0 0 100 ${height / 2}`} preserveAspectRatio="none" role="img" aria-label={label} style={{ width: "100%", height }}>
      {data.map((d, i) => { const h = (d.value / max) * (height / 2 - 6); return <rect key={i} x={i * w + w * 0.18} y={height / 2 - h} width={w * 0.64} height={Math.max(h, d.value ? 1 : 0)} rx="1.2" fill={d.value ? "#0E5A3F" : "#D3E2D6"}><title>{`${d.label}: ${d.value}`}</title></rect>; })}
    </svg>
  );
}

/* مخطط أعمدة تفاعلي: اضغط عموداً لإظهار قيمته وتاريخه. بيانات حقيقية فقط. */
import { useState } from "react";
export function InteractiveBars({ data, label, unit, locale }) {
  const [sel, setSel] = useState(null);
  const idx = sel != null && sel < data.length ? sel : data.length - 1;
  const max = Math.max(1, ...data.map((d) => d.value));
  const cur = data[idx];
  const showVals = data.length <= 14;
  return (
    <div>
      <div role="status" aria-live="polite" style={{ fontSize: 14, marginBottom: 8, minHeight: 22 }}>
        <b style={{ color: "var(--z-primary)" }}>{cur.full}</b> — <b>{cur.value.toLocaleString(locale)}</b> {unit}
      </div>
      <div className="zp-bars" role="group" aria-label={label}>
        {data.map((d, i) => (
          <button key={d.key} type="button" data-z={d.value ? "1" : "0"} aria-pressed={i === idx} onClick={() => setSel(i)} aria-label={`${d.full}: ${d.value} ${unit}`}>
            <span style={{ minHeight: 13 }}>{showVals && d.value > 0 ? d.value : ""}</span>
            <span className="bw"><i style={{ height: `${Math.max(d.value ? 4 : 1, (d.value / max) * 100)}%` }} /></span>
          </button>
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--z-muted)", marginTop: 6 }}>
        <span>{data[0].label}</span><span>{data[Math.floor(data.length / 2)].label}</span><span>{data[data.length - 1].label}</span>
      </div>
    </div>
  );
}

/* ===== B3: مكوّنات مشتركة ===== */
import { statusTone } from "../../lib/admin/format";
const BADGE = { ok: ["#DCFCE7", "#166534"], warn: ["#FEF3C7", "#92400E"], bad: ["#FEE2E2", "#991B1B"], info: ["#EEF1EE", "#374151"] };
export function StatusBadge({ status, label }) {
  const { t } = useAdminLang();
  const [bg, fg] = BADGE[statusTone(status)];
  return <span style={{ background: bg, color: fg, borderRadius: 999, padding: "2px 10px", fontSize: 12.5, fontWeight: 800, whiteSpace: "nowrap" }}>{label || (t("st." + (status || "unknown")) === "st." + status ? status : t("st." + (status || "unknown")))}</span>;
}
export function Pager({ page, pages, total, onPage }) {
  const { t, lang } = useAdminLang();
  const n = (x) => Number(x).toLocaleString(lang === "en" ? "en-US" : "ar-AE");
  return (
    <div className="zp-pager">
      <span>{n(total)} {t("m.results")}</span><span style={{ flex: 1 }} />
      <button className="zp-btn ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>{t("m.prev")}</button>
      <span>{t("m.page")} {n(page)} {t("m.of")} {n(Math.max(pages, 1))}</span>
      <button className="zp-btn ghost" disabled={page >= pages} onClick={() => onPage(page + 1)}>{t("m.next")}</button>
    </div>
  );
}
export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="zp-tabs" role="tablist">
      {tabs.map((x) => <button key={x.key} role="tab" aria-selected={value === x.key} onClick={() => onChange(x.key)}>{x.label}</button>)}
    </div>
  );
}
export function InfoRow({ label, children }) {
  return <div className="zp-info"><span>{label}</span><b dir="auto">{children ?? "—"}</b></div>;
}
