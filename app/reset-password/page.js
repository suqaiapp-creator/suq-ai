"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";

const GREEN = "#16a34a";

export default function ResetPasswordPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [ready, setReady] = useState(false);
  const [checked, setChecked] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  // الرابط القادم من البريد يُنشئ جلسة استعادة؛ بدونها لا يمكن تغيير كلمة المرور.
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (event === "SIGNED_IN" && session)) setReady(true);
    });
    supabase.auth.getSession().then(({ data }) => { if (data?.session) setReady(true); setChecked(true); }).catch(() => setChecked(true));
    const timer = setTimeout(() => setChecked(true), 2500);
    return () => { sub?.subscription?.unsubscribe(); clearTimeout(timer); };
  }, [supabase]);

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (password.length < 8 || !/[A-Za-z؀-ۿ]/.test(password) || !/[0-9٠-٩]/.test(password)) return setError("كلمة المرور يجب أن تحتوي على 8 أحرف على الأقل، وأحرف وأرقام.");
    if (password !== confirm) return setError("كلمتا المرور غير متطابقتين.");
    setLoading(true);
    try {
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) setError("تعذر تغيير كلمة المرور. قد يكون الرابط منتهياً؛ اطلب رابطاً جديداً.");
      else { setDone(true); await supabase.auth.signOut(); setTimeout(() => router.replace("/login"), 2500); }
    } catch { setError("تعذر الاتصال. حاول مرة أخرى."); }
    finally { setLoading(false); }
  }

  return (
    <main dir="rtl" style={styles.main}>
      <div style={styles.card}>
        <header style={{ textAlign: "center", marginBottom: 24 }}>
          <div style={{ color: GREEN, fontSize: 30, fontWeight: 800, letterSpacing: 1 }}>ZAHLA AI</div>
          <div style={{ color: GREEN, fontSize: 22, fontWeight: 700, marginTop: 4 }}>زهلة</div>
          <h1 style={{ fontSize: 26, color: "#111827", margin: "22px 0 10px" }}>كلمة مرور جديدة</h1>
        </header>
        {done ? (
          <div role="status" style={styles.ok}>تم تغيير كلمة المرور. سننقلك إلى تسجيل الدخول.</div>
        ) : !checked ? (
          <p role="status" style={{ textAlign: "center" }}>جاري التحقق من الرابط...</p>
        ) : !ready ? (
          <div role="alert" style={styles.error}>رابط الاستعادة غير صالح أو منتهٍ. <Link href="/forgot-password" style={styles.link}>اطلب رابطاً جديداً</Link></div>
        ) : (
          <form onSubmit={submit}>
            {error && <div role="alert" style={styles.error}>{error}</div>}
            <label htmlFor="rp-pass" style={styles.label}>كلمة المرور الجديدة</label>
            <input id="rp-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" disabled={loading} required style={styles.input} />
            <label htmlFor="rp-confirm" style={styles.label}>تأكيد كلمة المرور</label>
            <input id="rp-confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" disabled={loading} required style={styles.input} />
            <button type="submit" disabled={loading} style={{ ...styles.submit, marginTop: 22, opacity: loading ? 0.65 : 1 }}>{loading ? "جاري الحفظ..." : "حفظ كلمة المرور"}</button>
          </form>
        )}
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
