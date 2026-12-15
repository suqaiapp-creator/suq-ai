"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";
import AuthShell, { A, authTr } from "../../components/AuthShell";
import useLang from "../../components/useLang";

const GREEN = "#16a34a";

export default function ForgotPasswordPage() {
  const supabase = useMemo(() => createClient(), []);
  const { lang } = useLang();
  const en = lang === "en";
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
    <AuthShell title={en ? "Reset password" : "استعادة كلمة المرور"} sub={en ? "Enter your email and we will send a link to set a new password." : "اكتب بريدك الإلكتروني وسنرسل لك رابطاً لتعيين كلمة مرور جديدة."}>
        {sent ? (
          <div role="status" style={A.ok}>{en ? "If this email is registered, a reset link has been sent. Check your inbox and spam folder." : "إن كان هذا البريد مسجلاً لدينا فقد أرسلنا إليه رابط الاستعادة. افحص الوارد والبريد المزعج."}</div>
        ) : (
          <form onSubmit={submit}>
            {error && <div role="alert" style={A.error}>{authTr(error, lang)}</div>}
            <label htmlFor="fp-email" style={A.label}>{en ? "Email" : "البريد الإلكتروني"}</label>
            <input id="fp-email" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="example@email.com" autoComplete="email" disabled={loading} required style={A.input} />
            <button type="submit" disabled={loading} style={{ ...A.submit, marginTop: 20, opacity: loading ? 0.65 : 1 }}>{loading ? (en ? "Sending..." : "جاري الإرسال...") : (en ? "Send reset link" : "إرسال رابط الاستعادة")}</button>
          </form>
        )}
        <div style={{ textAlign: "center", marginTop: 22 }}><Link href="/login" style={A.link}>{en ? "Back to sign in" : "العودة لتسجيل الدخول"}</Link></div>
    </AuthShell>
  );
}
