"use client";
import { useEffect, useState } from "react";

/* قدرات التطبيق الحالية (هل الخدمات المدفوعة متاحة؟). الافتراضي: مغلقة حتى يرد الخادم. */
export default function useCaps() {
  const [caps, setCaps] = useState({ free_studio: true, paid_ai: false });
  useEffect(() => {
    let off = false;
    fetch("/api/capabilities", { cache: "no-store" }).then((r) => r.json()).then((d) => { if (!off && d) setCaps({ free_studio: d.free_studio !== false, paid_ai: d.paid_ai === true }); }).catch(() => {});
    return () => { off = true; };
  }, []);
  return caps;
}
