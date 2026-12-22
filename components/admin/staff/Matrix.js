"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useAdminLang } from "../../../lib/admin/i18n";
import { useTx } from "../../../lib/admin/tx";
import { CATALOG, ACTIONS, ACTION_LABEL, MODE_LABEL, MODES, resolve, REASON_LABEL, SOURCE_LABEL } from "../../../lib/admin/staff-catalog";

const TONE = { denied: "#9A1F18", approval: "#7A5200", direct: "#166534" };
export function ModeChip({ mode, lang, small }) {
  return <span className="z-badge" style={{ color: TONE[mode], background: mode === "direct" ? "#E6F4EA" : mode === "approval" ? "#FFF4D6" : "#FBE9E7", fontSize: small ? 11.5 : 12.5 }}>{MODE_LABEL[mode][lang === "en" ? 1 : 0]}</span>;
}
/* mode: "role" تحرير قيم الدور | "staff" تخصيص فردي فوق الدور مع الحالة الفعلية | "view" قراءة */
export default function Matrix({ mode, role, override, ctx, onChange, readOnly }) {
  const { lang } = useAdminLang(); const tx = useTx(); const i = lang === "en" ? 1 : 0;
  const [q, setQ] = useState(""); const [gf, setGf] = useState(""); const [af, setAf] = useState(""); const [closed, setClosed] = useState({});
  const vals = mode === "role" ? role?.perms : override?.perms;
  const searching = !!q.trim();
  const groups = useMemo(() => CATALOG.map((g, gi) => ({ ...g, gi, items: g.items.filter((it) => (!af || it.actions.includes(af)) && (!q.trim() || `${it.label[0]} ${it.label[1]} ${it.key}`.toLowerCase().includes(q.trim().toLowerCase()))) })).filter((g) => (!gf || String(g.gi) === gf) && g.items.length), [q, gf, af]);
  const cols = af ? [af] : ACTIONS;
  const granted = (g) => g.items.reduce((n, it) => n + it.actions.filter((a) => resolve(ctx, it.key, a).mode !== "denied").length, 0);
  return (
    <div className="zs-mx">
      <div className="zs-fl">
        <input className="z-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx("ابحث في الصلاحيات", "Search permissions")} aria-label={tx("بحث", "Search")} />
        <select className="z-input" value={gf} onChange={(e) => setGf(e.target.value)} aria-label={tx("القسم", "Section")}><option value="">{tx("كل الأقسام", "All sections")}</option>{CATALOG.map((g, k) => <option key={k} value={k}>{g.group[i]}</option>)}</select>
        <select className="z-input" value={af} onChange={(e) => setAf(e.target.value)} aria-label={tx("العملية", "Operation")}><option value="">{tx("كل العمليات", "All operations")}</option>{ACTIONS.map((a) => <option key={a} value={a}>{ACTION_LABEL[a][i]}</option>)}</select>
      </div>
      {groups.length === 0 && <div className="zp-empty">{tx("لا نتائج مطابقة.", "No matching results.")}</div>}
      {groups.map((g) => {
        const open = searching || !closed[g.gi];
        return (
          <section key={g.gi} className="zs-sec">
            <button className="zs-sh" aria-expanded={open} onClick={() => setClosed((c) => ({ ...c, [g.gi]: open }))}>
              <span className="zs-chev" aria-hidden="true">{open ? "▾" : "▸"}</span><b dir="auto">{g.group[i]}</b>
              <small>{g.items.length} {tx("بند", "items")}{mode !== "role" ? <> · {granted(g)} {tx("ممنوحة", "granted")}</> : null}</small>
            </button>
            {open && (<>
              <div className={"zs-head" + (af ? " zs-h1" : "")} aria-hidden="true"><span />{cols.map((a) => <span key={a}>{ACTION_LABEL[a][i]}</span>)}</div>
              {g.items.map((it) => {
                const locked = it.saOnly || it.status === "planned" || it.external === "points" || readOnly;
                return (
                  <div className={"zs-row" + (af ? " zs-one" : "")} key={it.key}>
                    <div className="zs-name"><b dir="auto">{it.label[i]}</b>
                      {it.saOnly && <small className="zs-tag">{tx("سوبر أدمن فقط", "Super Admin only")}</small>}
                      {it.status === "planned" && <small className="zs-tag">{tx("مستقبلي", "Future")}</small>}
                      {it.external === "points" && <small className="zs-tag">{tx("من مركز النقاط (B4)", "From Points center (B4)")}</small>}
                      {it.external === "points" && <Link href="/admin/points" className="zs-lnk">{tx("إدارتها هناك", "Manage there")}</Link>}
                    </div>
                    <div className="zs-acts">
                      {cols.map((a) => {
                        if (!it.actions.includes(a)) return <div className="zs-cell zs-na" key={a}><span>—</span></div>;
                        const eff = resolve(ctx, it.key, a); const cur = vals?.[it.key]?.[a] || "";
                        return (
                          <div className="zs-cell" key={a}>
                            <label>{ACTION_LABEL[a][i]}</label>
                            {mode !== "view" && !locked && (
                              <select className="z-input" value={cur} aria-label={`${it.label[i]} ${ACTION_LABEL[a][i]}`} onChange={(e) => onChange && onChange(it.key, a, e.target.value || null)}>
                                <option value="">{mode === "role" ? tx("ممنوع (افتراضي)", "Denied (default)") : tx("موروث", "Inherit")}</option>
                                {MODES.map((m) => { const bad = m === "approval" && !(it.approvalPath || []).includes(a); return <option key={m} value={m} disabled={bad}>{MODE_LABEL[m][i]}{bad ? tx(" (لا مسار)", " (no path)") : ""}</option>; })}
                              </select>)}
                            {mode !== "role" && <div className="zs-eff"><ModeChip mode={eff.mode} lang={lang} small /><small>{eff.mode === "denied" ? REASON_LABEL[eff.reason][i] : SOURCE_LABEL[eff.source][i]}</small></div>}
                          </div>);
                      })}
                    </div>
                  </div>);
              })}
            </>)}
          </section>);
      })}
    </div>
  );
}

/* ملخص الصلاحيات الفعلية مع مصدر كل صلاحية */
export function EffectiveSummary({ ctx }) {
  const { lang } = useAdminLang(); const tx = useTx(); const i = lang === "en" ? 1 : 0;
  const rows = []; let d = 0, ap = 0, dn = 0;
  CATALOG.forEach((g) => g.items.forEach((it) => it.actions.forEach((a) => { const e = resolve(ctx, it.key, a); if (e.mode === "denied") dn++; else { e.mode === "direct" ? d++ : ap++; rows.push({ it, a, e }); } })));
  return (
    <div className="zp-card zs-sum">
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}><b>{tx("ملخص الصلاحيات الفعلية", "Effective permissions summary")}</b>
        <ModeChip mode="direct" lang={lang} small /> <b>{d}</b> <ModeChip mode="approval" lang={lang} small /> <b>{ap}</b> <ModeChip mode="denied" lang={lang} small /> <b>{dn}</b></div>
      {rows.length === 0 ? <p className="zs-note">{tx("لا صلاحيات ممنوحة فعلياً.", "No permissions effectively granted.")}</p> : (
        <details style={{ marginTop: 8 }}><summary>{tx("عرض الصلاحيات الممنوحة ومصدرها", "Show granted permissions and their source")}</summary>
          {rows.map(({ it, a, e }) => <div className="zp-row" key={it.key + a}><span style={{ flex: 1 }} dir="auto"><b>{it.label[i]}</b> · {ACTION_LABEL[a][i]}</span><ModeChip mode={e.mode} lang={lang} small /><small>{SOURCE_LABEL[e.source][i]}</small></div>)}
        </details>)}
    </div>
  );
}
