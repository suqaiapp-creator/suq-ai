"use client";
import { useEffect } from "react";

/* ورقة سفلية موحدة: قوائم الخيارات وتأكيد الحذف */
export default function Sheet({ open, onClose, title, children, dir = "rtl" }) {
  useEffect(() => {
    if (!open) return;
    const k = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label={title} dir={dir} onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(12,42,30,.45)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 560, background: "#fff", borderRadius: "20px 20px 0 0", padding: "14px 16px calc(16px + env(safe-area-inset-bottom))", boxSizing: "border-box", maxHeight: "86dvh", overflowY: "auto" }}>
        <div style={{ width: 40, height: 4, borderRadius: 4, background: "var(--z-line)", margin: "0 auto 12px" }} />
        {title && <div style={{ fontWeight: 800, fontSize: 17, marginBottom: 10 }}>{title}</div>}
        {children}
      </div>
    </div>
  );
}
