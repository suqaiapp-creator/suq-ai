"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [error, setError] = useState("");

  async function checkAccountStatus(userId) {
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("id, role, is_super_admin, account_status, suspension_reason")
      .eq("id", userId).maybeSingle();
    if (profileError) throw new Error("تعذر التحقق من حالة الحساب.");
    if (!profile) throw new Error("لم يتم العثور على بيانات الحساب.");
    if (profile.account_status !== "active") {
      const status = profile.account_status;
      const message = status === "blocked" ? "تم حظر حسابك." : status === "suspended" ? "تم إيقاف حسابك مؤقتًا." : "حسابك غير متاح حاليًا.";
      throw new Error(message + (profile.suspension_reason ? ` السبب: ${profile.suspension_reason}` : " يرجى التواصل مع إدارة زهلة AI."));
    }
  }

  async function checkPolicies(userId) {
    const { data: policies, error: policiesError } = await supabase
      .from("legal_policies").select("id, version, title, policy_type").eq("is_active", true);
    if (policiesError) throw new Error("تعذر التحقق من السياسات الحالية. حاول مرة أخرى.");
    if (!policies?.length) { router.replace("/dashboard"); return; }
    const { data: acceptances, error: acceptancesError } = await supabase
      .from("policy_acceptances").select("policy_id, policy_version").eq("user_id", userId);
    if (acceptancesError) throw new Error("تعذر التحقق من السياسات الحالية. حاول مرة أخرى.");
    const acceptedMap = new Map((acceptances || []).map(item => [item.policy_id, item.policy_version]));
    router.replace(policies.some(policy => acceptedMap.get(policy.id) !== policy.version) ? "/policies" : "/dashboard");
  }

  async function continueLogin(user) {
    try {
      await checkAccountStatus(user.id);
      const { data: bonus, error: bonusError } = await supabase.rpc("claim_welcome_bonus");
      if (bonusError) {
        throw new Error("تعذر التحقق من مكافأة التسجيل. حاول مرة أخرى.");
      }
      if (bonus?.success !== true) {
        throw new Error(bonus?.reason === "email_not_verified"
          ? "يرجى تأكيد البريد الإلكتروني أولاً."
          : bonus?.reason === "phone_not_verified"
            ? "يجب التحقق من رقم الهاتف أولاً."
            : "تعذر التحقق من استحقاق المكافأة.");
      }
      // Phone verification will be enabled only after server-side enforcement is ready.
      await checkPolicies(user.id);
    } catch (err) {
      await supabase.auth.signOut();
      throw err;
    }
  }

  useEffect(() => {
    async function checkExistingSession() {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) await continueLogin(user);
      } catch (err) {
        setError(err?.message || "تعذر التحقق من الحساب.");
      } finally { setCheckingSession(false); }
    }
    checkExistingSession();
  }, []);

  async function handleLogin(e) {
    e.preventDefault();
    if (loading) return;
    setError("");
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) { setError("يرجى إدخال البريد الإلكتروني وكلمة المرور."); return; }
    setLoading(true);
    try {
      const { data, error: loginError } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
      if (loginError) {
        const message = loginError.message?.toLowerCase() || "";
        throw new Error(message.includes("email not confirmed") ? "يرجى تأكيد البريد الإلكتروني قبل تسجيل الدخول." : message.includes("invalid login credentials") ? "البريد الإلكتروني أو كلمة المرور غير صحيحة." : "تعذر تسجيل الدخول. حاول مرة أخرى لاحقًا.");
      }
      if (!data?.user) throw new Error("تعذر تسجيل الدخول.");
      await continueLogin(data.user);
    } catch (err) { setError(err?.message || "تعذر تسجيل الدخول."); }
    finally { setLoading(false); }
  }

  return (
    <main dir="rtl" style={styles.main}>
      <div style={styles.card}>
        <header style={{ textAlign: "center", marginBottom: 28 }}>
          <div style={{ color: GREEN, fontSize: 30, fontWeight: 800, letterSpacing: 1 }}>ZAHLA AI</div>
          <div style={{ color: GREEN, fontSize: 22, fontWeight: 700, marginTop: 4 }}>زهلة</div>
          <h1 style={{ fontSize: 28, color: "#111827", margin: "24px 0 10px" }}>تسجيل الدخول</h1>
          <p style={{ color: "#6b7280", fontSize: 15, lineHeight: 1.7 }}>ادخل إلى حسابك لإدارة متجرك ومنتجاتك.</p>
        </header>
        {checkingSession ? <p role="status" style={{ textAlign: "center" }}>جاري التحقق من الحساب...</p> : <>
          {error && <div role="alert" style={styles.error}>{error}</div>}
          <form onSubmit={handleLogin}>
            <label htmlFor="login-email" style={styles.label}>البريد الإلكتروني</label>
            <input id="login-email" type="email" dir="ltr" value={email} onChange={e => setEmail(e.target.value)} placeholder="example@email.com" autoComplete="email" disabled={loading} required style={styles.input}/>
            <label htmlFor="login-password" style={styles.label}>كلمة المرور</label>
            <div style={{ position: "relative" }}>
              <input id="login-password" type={showPassword ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} placeholder="كلمة المرور" autoComplete="current-password" disabled={loading} required style={{ ...styles.input, paddingLeft: 80 }}/>
              <button type="button" aria-pressed={showPassword} onClick={() => setShowPassword(v => !v)} style={styles.reveal}>{showPassword ? "إخفاء" : "إظهار"}</button>
            </div>
            <div style={{ textAlign: "left", margin: "14px 0 22px" }}><Link href="/forgot-password" style={styles.link}>نسيت كلمة المرور؟</Link></div>
            <button type="submit" disabled={loading} style={{ ...styles.submit, opacity: loading ? 0.65 : 1 }}>{loading ? "جاري تسجيل الدخول..." : "تسجيل الدخول"}</button>
          </form>
          <div style={{ textAlign: "center", marginTop: 24, paddingTop: 20, borderTop: "1px solid #eee", fontSize: 14, color: "#6b7280" }}>ليس لديك حساب؟{" "}<Link href="/register" style={styles.link}>إنشاء حساب مجاني</Link></div>
        </>}
      </div>
    </main>
  );
}

const GREEN = "#16a34a";
const styles = {
  main: { minHeight: "100vh", background: "#f5f8f6", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, boxSizing: "border-box", fontFamily: "Arial, sans-serif" },
  card: { width: "100%", maxWidth: 460, boxSizing: "border-box", background: "#fff", borderRadius: 24, padding: "32px 24px", border: "1px solid #e5e7eb", boxShadow: "0 10px 30px rgba(0,0,0,0.06)" },
  label: { display: "block", margin: "18px 0 8px", fontSize: 14, fontWeight: "bold", color: "#374151" },
  input: { width: "100%", boxSizing: "border-box", border: "1px solid #d1d5db", borderRadius: 12, padding: 14, fontSize: 16, background: "#fff", color: "#111827" },
  reveal: { position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", border: 0, background: "transparent", color: GREEN, fontWeight: "bold", cursor: "pointer", padding: 8 },
  link: { color: GREEN, fontWeight: "bold", textDecoration: "none" },
  submit: { width: "100%", border: 0, background: GREEN, color: "#fff", borderRadius: 12, padding: "15px 18px", fontSize: 16, fontWeight: "bold", cursor: "pointer" },
  error: { background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", borderRadius: 12, padding: 14, fontSize: 14, lineHeight: 1.7, marginBottom: 18 },
};
