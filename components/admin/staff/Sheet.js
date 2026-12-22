"use client";
import { useEffect } from "react";
import Icon from "../../Icon";
import { Tabs } from "../ui";
import { useTx } from "../../../lib/admin/tx";

/* نافذة كاملة على الجوال ووسيعة على الكمبيوتر: رأس وتبويبات وتذييل ثابتة، والمحتوى وحده يتمرر */
export default function Sheet({ title, sub, onClose, tabs, tab, onTab, footer, children }) {
  const tx = useTx();
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k); const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div className="zs-bg" role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined}>
      <div className="zs-panel">
        <div className="zs-hd">
          <div style={{ minWidth: 0, flex: 1 }}><h2 dir="auto">{title}</h2>{sub ? <small dir="auto">{sub}</small> : null}</div>
          <button className="zs-x" onClick={onClose} aria-label={tx("إغلاق", "Close")}><Icon name="x" size={20} /></button>
        </div>
        {tabs ? <div className="zs-tabs"><Tabs tabs={tabs} value={tab} onChange={onTab} /></div> : null}
        <div className="zs-body">{children}</div>
        {footer ? <div className="zs-ft">{footer}</div> : null}
      </div>
    </div>
  );
}
export function SaveBar({ onCancel, dirty }) {
  const tx = useTx();
  return (<>
    <button className="zp-btn" disabled title={tx("الحفظ الفعلي يُفعَّل بعد اعتماد B5.2", "Real saving is enabled after B5.2 is approved")}>{tx("حفظ", "Save")}</button>
    <button className="zp-btn ghost" onClick={onCancel}>{dirty ? tx("إلغاء التعديلات", "Discard changes") : tx("إغلاق", "Close")}</button>
    <small className="zs-ftn">{tx("الحفظ الفعلي معطّل حتى اعتماد B5.2؛ التعديلات معاينة فقط.", "Real saving is disabled until B5.2 is approved; edits are preview only.")}</small>
  </>);
}
