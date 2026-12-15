"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import AuthShell, { A } from "../../components/AuthShell";
import useLang from "../../components/useLang";

const GREEN = "#16a34a";

export default function ResetPasswordPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { lang } = useLang();
  const en = lang === "en";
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
    if (password.length < 8 || !/[A-Za-z؀-ۿ]/.test(password) || !/[0-9٠-٩]/.test(password)) return setError(en ? "Password must be at least 8 characters with letters and numbers." : "كلمة المرور يجب أن تحتوي على 8 أحرف على الأقل، وأحرف وأرقام.");
    if (password !== confirm) return setError(en ? "Passwords do not match." : "كلمتا المرور غير متطابقتين.");
    setLoading(true);
    try {
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) setError(en ? "Could not change the password. The link may have expired; request a new one." : "تعذر تغيير كلمة المرور. قد يكون الرابط منتهياً؛ اطلب رابطاً جديداً.");
      else { setDone(true); await supabase.auth.signOut(); setTimeout(() => router.replace("/login"), 2500); }
    } catch { setError(en ? "Connection failed. Try again." : "تعذر الاتصال. حاول مرة أخرى."); }
    finally { setLoading(false); }
  }

  return (
    <AuthShell title={en ? "New password" : "كلمة مرور جديدة"}>
        {done ? (
          <div role="status" style={A.ok}>{en ? "Password changed. Taking you to sign in." : "تم تغيير كلمة المرور. سننقلك إلى تسجيل الدخول."}</div>
        ) : !checked ? (
          <p role="status" style={{ textAlign: "center" }}>{en ? "Checking the link..." : "جاري التحقق من الرابط..."}</p>
        ) : !ready ? (
          <div role="alert" style={A.error}>{en ? "The reset link is invalid or expired." : "رابط الاستعادة غير صالح أو منتهٍ."} <Link href="/forgot-password" style={A.link}>{en ? "Request a new link" : "اطلب رابطاً جديداً"}</Link></div>
        ) : (
          <form onSubmit={submit}>
            {error && <div role="alert" style={A.error}>{error}</div>}
            <label htmlFor="rp-pass" style={A.label}>{en ? "New password" : "كلمة المرور الجديدة"}</label>
            <input id="rp-pass" dir="ltr" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" disabled={loading} required style={A.input} />
            <label htmlFor="rp-confirm" style={A.label}>{en ? "Confirm password" : "تأكيد كلمة المرور"}</label>
            <input id="rp-confirm" dir="ltr" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" disabled={loading} required style={A.input} />
            <button type="submit" disabled={loading} style={{ ...A.submit, marginTop: 20, opacity: loading ? 0.65 : 1 }}>{loading ? (en ? "Saving..." : "جاري الحفظ...") : (en ? "Save password" : "حفظ كلمة المرور")}</button>
          </form>
        )}
    </AuthShell>
  );
}
