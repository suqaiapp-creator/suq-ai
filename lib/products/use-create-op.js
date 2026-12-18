"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { newOp } from "./flow";
import { safeStorage, loadPending, savePending, clearPending, fileSig } from "./pending";

/* عملية إنشاء المنتج المستمرة عبر sessionStorage (لكل مستخدم+متجر+مسار). لا إرسال تلقائي بعد الاستعادة. */
export default function useCreateOp(userId, shopId, flow) {
  const opRef = useRef(null);
  const upSaved = useRef(null);            // { sig, url } للصورة المرفوعة سابقاً (تُستعمل فقط إن طابق الملف المختار)
  const [pend, setPend] = useState(null);  // null | { restored: boolean }
  const ctx = { uid: userId, sid: shopId, flow };

  useEffect(() => {
    if (!userId || !shopId) return;
    opRef.current = null; upSaved.current = null; setPend(null);   // تبديل الحساب/المتجر لا يُسرّب عملية آخر
    const s = loadPending(safeStorage(), { uid: userId, sid: shopId, flow }, () => newOp());
    if (s) { opRef.current = s.op; upSaved.current = s.up; setPend({ restored: true }); }
  }, [userId, shopId, flow]);

  const getOp = useCallback(() => { if (!opRef.current) opRef.current = newOp(); return opRef.current; }, []);
  const isBlocked = () => !!opRef.current?.restored;          // عملية مستعادة تنتظر قرار المستخدم
  const persist = (op, up) => savePending(safeStorage(), ctx, op, up || upSaved.current);
  const restoreUpload = (upRef, file) => {                    // نفس الملف (اسم/حجم/تاريخ) => استعمل الرابط المرفوع
    const u = upSaved.current;
    if (file && u && u.sig === fileSig(file) && !(upRef.current && upRef.current.url)) upRef.current = { file, id: "restored", url: u.url };
  };
  const rememberUpload = (file, url) => { upSaved.current = { sig: fileSig(file), url }; persist(opRef.current, upSaved.current); };
  const settle = (result) => {                                // بعد كل محاولة
    const op = opRef.current;
    if (result.status === "done") { clearPending(safeStorage(), ctx); opRef.current = null; upSaved.current = null; setPend(null); return; }
    if (result.unknown || op?.needUpdate) { persist(op); setPend({ restored: false }); }
    else { clearPending(safeStorage(), ctx); setPend(null); }
  };
  const continuePrevious = () => { if (opRef.current) opRef.current.restored = false; setPend({ restored: false }); };
  const startNew = (upRef) => { opRef.current = null; upSaved.current = null; if (upRef) upRef.current = null; clearPending(safeStorage(), ctx); setPend(null); };
  return { getOp, isBlocked, persist, restoreUpload, rememberUpload, settle, continuePrevious, startNew, pend };
}
