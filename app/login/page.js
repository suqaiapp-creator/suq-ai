"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";
import AuthShell, { A, authTr } from "../../components/AuthShell";
import useLang from "../../components/useLang";

export default function LoginPage() {
  const router = useRouter();
  const { lang } = useLang();
  const en = lang === "en";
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
    <AuthShell title={en ? "Sign in" : "تسجيل الدخول"} sub={en ? "Sign in to manage your shop and products." : "ادخل إلى حسابك لإدارة متجرك ومنتجاتك."}>
        {checkingSession ? <p role="status" style={{ textAlign: "center" }}>{en ? "Checking your account..." : "جاري التحقق من الحساب..."}</p> : <>
          {error && <div role="alert" style={A.error}>{authTr(error, lang)}</div>}
          <form onSubmit={handleLogin}>
            <label htmlFor="login-email" style={A.label}>{en ? "Email" : "البريد الإلكتروني"}</label>
            <input id="login-email" type="email" dir="ltr" value={email} onChange={e => setEmail(e.target.value)} placeholder="example@email.com" autoComplete="email" disabled={loading} required style={A.input}/>
            <label htmlFor="login-password" style={A.label}>{en ? "Password" : "كلمة المرور"}</label>
            <div style={{ position: "relative" }}>
              <input id="login-password" dir="ltr" type={showPassword ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} placeholder={en ? "Password" : "كلمة المرور"} autoComplete="current-password" disabled={loading} required style={{ ...A.input, paddingInlineEnd: 76 }}/>
              <button type="button" aria-pressed={showPassword} onClick={() => setShowPassword(v => !v)} style={A.reveal}>{showPassword ? (en ? "Hide" : "إخفاء") : (en ? "Show" : "إظهار")}</button>
            </div>
            <div style={{ margin: "14px 0 20px" }}><Link href="/forgot-password" style={A.link}>{en ? "Forgot password?" : "نسيت كلمة المرور؟"}</Link></div>
            <button type="submit" disabled={loading} style={{ ...A.submit, opacity: loading ? 0.65 : 1 }}>{loading ? (en ? "Signing in..." : "جاري تسجيل الدخول...") : (en ? "Sign in" : "تسجيل الدخول")}</button>
          </form>
          <div style={{ textAlign: "center", marginTop: 22, paddingTop: 18, borderTop: "1px solid var(--z-line)", fontSize: 14, color: "var(--z-muted)" }}>{en ? "No account?" : "ليس لديك حساب؟"}{" "}<Link href="/register" style={A.link}>{en ? "Create a free account" : "إنشاء حساب مجاني"}</Link></div>
        </>}
    </AuthShell>
  );
}
