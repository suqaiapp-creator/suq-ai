"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";

const GREEN = "#16a34a";

export default function ForgotPasswordPage() {
  const supabase = useMemo(() => createClient(), []);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    setError("");
    const value = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return setError("اكتب بريداً إلكترونياً صحيحاً.");
    setLoading(true);
    try {
      const { error: err } = await supabase.auth.resetPasswordForEmail(value, { redirectTo: `${window.location.origin}/reset-password` });
      // رسالة موحدة سواء وُجد الحساب أم لا (لا كشف عن وجود البريد). الأخطاء الحقيقية (شبكة/حد طلبات) تُعرض.
      if (err && (err.status === 429 || /rate|limit/i.test(err.message || ""))) setError("طلبات كثيرة. حاول بعد قليل.");
      else if (err && !err.status) setError("تعذر الاتصال. تحقق من الإنترنت وحاول مرة أخرى.");
      else setSent(true);
    } catch {
      setError("تعذر الاتصال. تحقق من الإنترنت وحاول مرة أخرى.");
    } finally { setLoading(false); }
  }

  return (
    <main dir="rtl" style={styles.main}>
      <div style={styles.card}>
        <header style={{ textAlign: "center", marginBottom: 24 }}>
          <div style={{ color: GREEN, fontSize: 30, fontWeight: 800, letterSpacing: 1 }}>ZAHLA AI</div>
          <div style={{ color: GREEN, fontSize: 22, fontWeight: 700, marginTop: 4 }}>زهلة</div>
          <h1 style={{ fontSize: 26, color: "#111827", margin: "22px 0 10px" }}>استعادة كلمة المرور</h1>
          <p style={{ color: "#6b7280", fontSize: 15, lineHeight: 1.7 }}>اكتب بريدك الإلكتروني وسنرسل لك رابطاً لتعيين كلمة مرور جديدة.</p>
        </header>
        {sent ? (
          <div role="status" style={styles.ok}>إن كان هذا البريد مسجلاً لدينا فقد أرسلنا إليه رابط الاستعادة. افحص الوارد والبريد المزعج.</div>
        ) : (
          <form onSubmit={submit}>
            {error && <div role="alert" style={styles.error}>{error}</div>}
            <label htmlFor="fp-email" style={styles.label}>البريد الإلكتروني</label>
            <input id="fp-email" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="example@email.com" autoComplete="email" disabled={loading} required style={styles.input} />
            <button type="submit" disabled={loading} style={{ ...styles.submit, marginTop: 22, opacity: loading ? 0.65 : 1 }}>{loading ? "جاري الإرسال..." : "إرسال رابط الاستعادة"}</button>
          </form>
        )}
        <div style={{ textAlign: "center", marginTop: 22 }}><Link href="/login" style={styles.link}>العودة لتسجيل الدخول</Link></div>
      </div>
    </main>
  );
}

const styles = {
  main: { minHeight: "100vh", background: "#f5f8f6", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, boxSizing: "border-box", fontFamily: "Arial, sans-serif" },
  card: { width: "100%", maxWidth: 460, boxSizing: "border-box", background: "#fff", borderRadius: 24, padding: "32px 24px", border: "1px solid #e5e7eb" },
  label: { display: "block", margin: "18px 0 8px", fontSize: 14, fontWeight: "bold", color: "#374151" },
  input: { width: "100%", boxSizing: "border-box", border: "1px solid #d1d5db", borderRadius: 12, padding: 14, fontSize: 16, background: "#fff", color: "#111827" },
  link: { color: GREEN, fontWeight: "bold", textDecoration: "none" },
  submit: { width: "100%", border: 0, background: GREEN, color: "#fff", borderRadius: 12, padding: "15px 18px", fontSize: 16, fontWeight: "bold", cursor: "pointer" },
  error: { background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", borderRadius: 12, padding: 14, fontSize: 14, lineHeight: 1.7, marginBottom: 6 },
  ok: { background: "#f0fdf4", border: "1px solid #bbf7d0", color: "#166534", borderRadius: 12, padding: 14, fontSize: 15, lineHeight: 1.8 },
};
