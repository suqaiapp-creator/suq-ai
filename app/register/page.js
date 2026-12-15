"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import AuthShell, { A, authTr } from "../../components/AuthShell";
import useLang from "../../components/useLang";

const GREEN = "var(--z-primary)";
const countries = [
  ["+971", "الإمارات", "UAE"], ["+966", "السعودية", "Saudi Arabia"],
  ["+968", "عمان", "Oman"], ["+965", "الكويت", "Kuwait"],
  ["+973", "البحرين", "Bahrain"], ["+974", "قطر", "Qatar"],
];

export default function RegisterPage() {
  const router = useRouter();
  const { lang } = useLang();
  const en = lang === "en";
  const supabase = useMemo(() => createClient(), []);
  const submitting = useRef(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [country, setCountry] = useState("+971");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const hasLetter = /\p{L}/u.test(password);
  const hasNumber = /[0-9]/.test(password);
  const strength = Number(password.length >= 8) + Number(hasLetter && hasNumber) + Number(password.length >= 12) + Number(/[^\p{L}\p{N}\s]/u.test(password));

  async function handleRegister(e) {
    e.preventDefault();
    if (submitting.current || done) return;
    setError("");
    setMessage("");
    const name = fullName.trim();
    const address = email.trim().toLowerCase();
    const digits = phone.replace(/[\s-]/g, "").replace(/^0/, "");
    if (!name || name.length > 120) return setError("اكتب اسمك الكامل (120 حرفًا كحد أقصى).");
    if (!address) return setError("اكتب البريد الإلكتروني.");
    if (!/^[0-9]{8,10}$/.test(digits) || (country === "+971" && !/^5[0-9]{8}$/.test(digits))) return setError("أدخل رقم هاتف متحرك صحيحًا دون مفتاح الدولة.");
    if (password.length < 8 || !hasLetter || !hasNumber) return setError("كلمة المرور يجب أن تحتوي على 8 أحرف على الأقل، وأحرف وأرقام.");
    if (password !== confirmPassword) return setError("كلمتا المرور غير متطابقتين.");
    if (!accepted) return setError("يجب الموافقة على الشروط والسياسات.");
    submitting.current = true;
    setLoading(true);
    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: address,
        password,
        options: {
          data: {
            full_name: name,
            accepted_policies: true,
            // Contact information only. Never use metadata as verification evidence.
            pending_contact_phone: country + digits,
          },
          emailRedirectTo: `${window.location.origin}/login`,
        },
      });
      if (signUpError) {
        setError(signUpError.message);
        return;
      }
      setDone(true);
      setPassword("");
      setConfirmPassword("");
      if (data?.session) {
        router.push("/setup-shop");
        return;
      }
      setMessage("إذا كان التسجيل متاحًا لهذا البريد، ستصلك رسالة التأكيد. افتح بريدك لتأكيد الحساب، ثم سجل الدخول.");
    } catch {
      setError("تعذر إكمال الطلب. تحقق من الاتصال وحاول مرة أخرى.");
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  return (
    <AuthShell title={en ? "Create your account" : "أنشئ حسابك"} sub={en ? "Manage your shop and market your products with AI." : "ابدأ بإدارة متجرك وتسويق منتجاتك بالذكاء الاصطناعي"}>
        <div style={{ background: "var(--z-soft)", border: "1px solid var(--z-line)", borderRadius: 14, padding: 14, marginBottom: 6, color: "var(--z-primary-dark)" }}>
          <strong style={{ fontSize: 17 }}>{en ? "20 free points on sign-up" : "20 نقطة مجانية عند التسجيل"}</strong>
          <p style={{ margin: "4px 0 0", fontSize: 13, lineHeight: 1.7 }}>{en ? "Start without a bank card." : "ابدأ تجربتك دون بطاقة بنكية."}</p>
        </div>
        {!done && <form onSubmit={handleRegister}>
          <fieldset disabled={loading} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <label htmlFor="fullName" style={A.label}>{en ? "Full name" : "الاسم الكامل"}</label>
            <input id="fullName" required maxLength={120} value={fullName} onChange={e => setFullName(e.target.value)} placeholder={en ? "Your full name" : "أدخل اسمك الكامل"} autoComplete="name" style={A.input} />
            <label htmlFor="email" style={A.label}>{en ? "Email" : "البريد الإلكتروني"}</label>
            <input id="email" required type="email" maxLength={254} dir="ltr" value={email} onChange={e => setEmail(e.target.value)} placeholder="example@email.com" autoComplete="email" style={A.input} />
            <label htmlFor="phone" style={A.label}>{en ? "Phone number" : "رقم الهاتف"}</label>
            <div dir="ltr" style={{ display: "flex", gap: 8 }}>
              <select aria-label={en ? "Country code" : "مفتاح الدولة"} value={country} onChange={e => setCountry(e.target.value)} style={{ ...A.input, width: 120, padding: "12px 6px", flexShrink: 0 }}>
                {countries.map(([code, label, labelEn]) => <option key={code} value={code}>{code} {en ? labelEn : label}</option>)}
              </select>
              <input id="phone" required type="tel" inputMode="tel" autoComplete="tel-national" maxLength={18} value={phone} onChange={e => setPhone(e.target.value.replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 1776)))} placeholder="50 123 4567" style={{ ...A.input, minWidth: 0, flex: 1 }} />
            </div>
            <p style={A.hint}>{en ? "Contact number for now. SMS verification is not enabled yet." : "رقم للتواصل حاليًا. التحقق برسالة SMS غير مفعل بعد."}</p>
            <label htmlFor="password" style={A.label}>{en ? "Password" : "كلمة المرور"}</label>
            <PasswordField id="password" en={en} value={password} setValue={setPassword} visible={showPassword} toggle={() => setShowPassword(v => !v)} placeholder={en ? "At least 8 characters" : "8 أحرف على الأقل"} />
            {password && <div style={{ display: "flex", gap: 4, marginTop: 8 }} aria-label={en ? "Approximate password strength" : "مؤشر قوة تقريبي لكلمة المرور"}>
              {[1,2,3,4].map(n => <span key={n} style={{ flex: 1, height: 4, borderRadius: 4, background: n <= strength ? (strength < 2 ? "#dc2626" : strength < 3 ? "#d97706" : GREEN) : "#e5e7eb" }} />)}
            </div>}
            <p style={A.hint}>{en ? "At least 8 characters with letters and numbers. 12 or more is better." : "8 أحرف على الأقل، تشمل أحرفًا وأرقامًا. يفضل 12 حرفًا أو أكثر."}</p>
            <label htmlFor="confirmPassword" style={A.label}>{en ? "Confirm password" : "تأكيد كلمة المرور"}</label>
            <PasswordField id="confirmPassword" en={en} value={confirmPassword} setValue={setConfirmPassword} visible={showConfirm} toggle={() => setShowConfirm(v => !v)} placeholder={en ? "Re-enter the password" : "أعد كتابة كلمة المرور"} />
            <label style={{ display: "flex", alignItems: "flex-start", gap: 10, marginTop: 18, fontSize: 14, color: "var(--z-muted)", lineHeight: 1.7 }}>
              <input type="checkbox" required checked={accepted} onChange={e => setAccepted(e.target.checked)} style={{ marginTop: 5, width: 18, height: 18, flexShrink: 0, accentColor: "#0E5A3F" }} />
              <span>{en ? "I accept the terms of use, privacy policy, content policy and AI usage policy." : "أوافق على شروط الاستخدام وسياسة الخصوصية وسياسة المحتوى والاستخدام بالذكاء الاصطناعي."}</span>
            </label>
            <button type="submit" disabled={loading} style={{ ...A.submit, marginTop: 20, background: loading ? "#9ca3af" : GREEN }}>{loading ? (en ? "Creating account..." : "جاري إنشاء الحساب...") : (en ? "Create free account" : "إنشاء حساب مجاني")}</button>
          </fieldset>
        </form>}
        {error && <div role="alert" style={{ ...A.error, marginTop: 16 }}>{authTr(error, lang)}</div>}
        {message && <div role="status" style={{ ...A.ok, marginTop: 16 }}>{authTr(message, lang)}</div>}
        <div style={{ textAlign: "center", marginTop: 20, color: "var(--z-muted)", fontSize: 14 }}>
          {done ? (en ? "After confirming your email" : "بعد تأكيد البريد") : (en ? "Already have an account?" : "لديك حساب بالفعل؟")}
          <button type="button" onClick={() => router.push("/login")} style={{ border: 0, background: "none", color: "var(--z-primary)", fontWeight: 700, cursor: "pointer", padding: 8, font: "inherit", fontWeight: 700 }}>{en ? "Sign in" : "تسجيل الدخول"}</button>
        </div>
    </AuthShell>
  );
}

function PasswordField({ id, value, setValue, visible, toggle, placeholder, en }) {
  return <div style={{ position: "relative" }}>
    <input id={id} dir="ltr" required type={visible ? "text" : "password"} value={value} onChange={e => setValue(e.target.value)} placeholder={placeholder} autoComplete="new-password" style={{ ...A.input, paddingInlineEnd: 76 }} />
    <button type="button" aria-label={visible ? (en ? "Hide password" : "إخفاء كلمة المرور") : (en ? "Show password" : "إظهار كلمة المرور")} aria-pressed={visible} onClick={toggle} style={A.reveal}>{visible ? (en ? "Hide" : "إخفاء") : (en ? "Show" : "إظهار")}</button>
  </div>;
}
