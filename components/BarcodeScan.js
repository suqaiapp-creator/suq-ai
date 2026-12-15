"use client";
import { useEffect, useRef, useState } from "react";
import Icon from "./Icon";

/* مسح الباركود بالكاميرا عبر BarcodeDetector المدمج في المتصفح (بدون مكتبات ولا خدمات خارجية).
   غير متاح في كل المتصفحات (خصوصاً Safari على iPhone) — عندها يبقى الإدخال اليدوي. */
export function barcodeSupported() {
  return typeof window !== "undefined" && "BarcodeDetector" in window;
}

export default function BarcodeScan({ onResult, onClose, tx }) {
  const vref = useRef(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let stream, stop = false, timer;
    (async () => {
      try {
        const det = new window.BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code"] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (vref.current) { vref.current.srcObject = stream; await vref.current.play(); }
        const tick = async () => {
          if (stop) return;
          try { const r = await det.detect(vref.current); if (r && r[0]?.rawValue) { onResult(r[0].rawValue); return; } } catch {}
          timer = setTimeout(tick, 300);
        };
        tick();
      } catch { setErr(tx.denied); }
    })();
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return (
    <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, zIndex: 95, background: "#000", display: "flex", flexDirection: "column" }}>
      <div style={{ flex: 1, position: "relative" }}>
        <video ref={vref} playsInline muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        <div style={{ position: "absolute", left: "10%", right: "10%", top: "38%", height: "24%", border: "3px solid #D9AE45", borderRadius: 14 }} />
      </div>
      <div style={{ padding: "14px 16px calc(16px + env(safe-area-inset-bottom))", background: "#fff" }}>
        <p className="z-sub" style={{ margin: "0 0 10px", textAlign: "center" }}>{err || tx.hint}</p>
        <button type="button" className="z-btn z-btn-ghost" onClick={onClose}><Icon name="x" size={18} />{tx.close}</button>
      </div>
    </div>
  );
}
