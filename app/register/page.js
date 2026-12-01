"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";

const GREEN = "#16a34a";
const countries = [
  ["+971", "الإمارات"], ["+966", "السعودية"],
  ["+968", "عمان"], ["+965", "الكويت"],
  ["+973", "البحرين"], ["+974", "قطر"],
];

export default function RegisterPage() {
  const router = useRouter();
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
    <main dir="rtl" style={{ minHeight: "100dvh", background: "#f3f7f5", display: "flex", alignItems: "center", justifyContent: "center", padding: "20px 14px", fontFamily: "Arial, sans-serif", boxSizing: "border-box" }}>
      <div style={{ width: "100%", maxWidth: 460, background: "#fff", borderRadius: 24, padding: "28px 22px", boxSizing: "border-box", boxShadow: "0 10px 35px rgba(0,0,0,0.08)" }}>
        <header style={{ textAlign: "center", marginBottom: 22 }}>
          <div dir="ltr" style={{ color: GREEN, fontWeight: 800, fontSize: 30, letterSpacing: 1 }}>ZAHLA AI</div>
          <div style={{ color: GREEN, fontSize: 20, fontWeight: 700, marginTop: 4 }}>زهلة</div>
          <h1 style={{ margin: "18px 0 8px", fontSize: 27, color: "#111827" }}>أنشئ حسابك</h1>
          <p style={{ color: "#6b7280", fontSize: 15, lineHeight: 1.7, margin: 0 }}>ابدأ بإدارة متجرك وتسويق منتجاتك بالذكاء الاصطناعي</p>
        </header>
        <div style={{ background: "#ecfdf5", border: "1px solid #bbf7d0", borderRadius: 14, padding: 14, marginBottom: 18, color: "#166534" }}>
          <strong style={{ fontSize: 18 }}>🎁 20 نقطة مجانية عند التسجيل</strong>
          <p style={{ margin: "6px 0 0", fontSize: 13, lineHeight: 1.7 }}>ابدأ تجربتك دون بطاقة بنكية.</p>
        </div>
        {!done && <form onSubmit={handleRegister}>
          <fieldset disabled={loading} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <label htmlFor="fullName" style={labelStyle}>الاسم الكامل</label>
            <input id="fullName" required maxLength={120} value={fullName} onChange={e => setFullName(e.target.value)} placeholder="أدخل اسمك الكامل" autoComplete="name" style={inputStyle} />
            <label htmlFor="email" style={labelStyle}>البريد الإلكتروني</label>
            <input id="email" required type="email" maxLength={254} dir="ltr" value={email} onChange={e => setEmail(e.target.value)} placeholder="example@email.com" autoComplete="email" style={inputStyle} />
            <label htmlFor="phone" style={labelStyle}>رقم الهاتف</label>
            <div dir="ltr" style={{ display: "flex", gap: 8 }}>
              <select aria-label="مفتاح الدولة" value={country} onChange={e => setCountry(e.target.value)} style={{ ...inputStyle, width: 110, padding: "12px 6px", flexShrink: 0 }}>
                {countries.map(([code, label]) => <option key={code} value={code}>{code} {label}</option>)}
              </select>
              <input id="phone" required type="tel" inputMode="tel" autoComplete="tel-national" maxLength={18} value={phone} onChange={e => setPhone(e.target.value.replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 1776)))} placeholder="50 123 4567" style={{ ...inputStyle, minWidth: 0, flex: 1 }} />
            </div>
            <p style={hintStyle}>رقم للتواصل حاليًا. التحقق برسالة SMS غير مفعل بعد.</p>
            <label htmlFor="password" style={labelStyle}>كلمة المرور</label>
            <PasswordField id="password" value={password} setValue={setPassword} visible={showPassword} toggle={() => setShowPassword(v => !v)} placeholder="8 أحرف على الأقل" />
            {password && <div style={{ display: "flex", gap: 4, marginTop: 8 }} aria-label="مؤشر قوة تقريبي لكلمة المرور">
              {[1,2,3,4].map(n => <span key={n} style={{ flex: 1, height: 4, borderRadius: 4, background: n <= strength ? (strength < 2 ? "#dc2626" : strength < 3 ? "#d97706" : GREEN) : "#e5e7eb" }} />)}
            </div>}
            <p style={hintStyle}>8 أحرف على الأقل، تشمل أحرفًا وأرقامًا. يفضل 12 حرفًا أو أكثر.</p>
            <label htmlFor="confirmPassword" style={labelStyle}>تأكيد كلمة المرور</label>
            <PasswordField id="confirmPassword" value={confirmPassword} setValue={setConfirmPassword} visible={showConfirm} toggle={() => setShowConfirm(v => !v)} placeholder="أعد كتابة كلمة المرور" />
            <label style={{ display: "flex", alignItems: "flex-start", gap: 10, marginTop: 18, fontSize: 14, color: "#4b5563", lineHeight: 1.7 }}>
              <input type="checkbox" required checked={accepted} onChange={e => setAccepted(e.target.checked)} style={{ marginTop: 5, width: 18, height: 18, flexShrink: 0, accentColor: GREEN }} />
              <span>أوافق على شروط الاستخدام وسياسة الخصوصية وسياسة المحتوى والاستخدام بالذكاء الاصطناعي.</span>
            </label>
            <button type="submit" disabled={loading} style={{ ...buttonStyle, background: loading ? "#9ca3af" : GREEN }}>{loading ? "جاري إنشاء الحساب..." : "إنشاء حساب مجاني"}</button>
          </fieldset>
        </form>}
        {error && <div role="alert" style={{ ...noticeStyle, background: "#fef2f2", color: "#b91c1c" }}>{error}</div>}
        {message && <div role="status" style={{ ...noticeStyle, background: "#ecfdf5", color: "#047857" }}>{message}</div>}
        <div style={{ textAlign: "center", marginTop: 22, color: "#6b7280", fontSize: 14 }}>
          {done ? "بعد تأكيد البريد" : "لديك حساب بالفعل؟"}
          <button type="button" onClick={() => router.push("/login")} style={{ border: 0, background: "none", color: "#15803d", fontWeight: 700, cursor: "pointer", marginRight: 6, padding: 8 }}>تسجيل الدخول</button>
        </div>
      </div>
    </main>
  );
}

function PasswordField({ id, value, setValue, visible, toggle, placeholder }) {
  return <div style={{ position: "relative" }}>
    <input id={id} required type={visible ? "text" : "password"} value={value} onChange={e => setValue(e.target.value)} placeholder={placeholder} autoComplete="new-password" style={{ ...inputStyle, paddingLeft: 65 }} />
    <button type="button" aria-label={visible ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"} aria-pressed={visible} onClick={toggle} style={{ position: "absolute", left: 8, top: 0, bottom: 0, border: 0, background: "transparent", color: "#15803d", fontWeight: 700, cursor: "pointer" }}>{visible ? "إخفاء" : "إظهار"}</button>
  </div>;
}

const labelStyle = { display: "block", marginBottom: 8, marginTop: 16, color: "#374151", fontSize: 14, fontWeight: 700 };
const inputStyle = { width: "100%", boxSizing: "border-box", padding: 14, border: "1px solid #d1d5db", borderRadius: 12, fontSize: 16, background: "#fff", color: "#111827" };
const hintStyle = { color: "#6b7280", fontSize: 12, lineHeight: 1.6, margin: "6px 0 0" };
const buttonStyle = { width: "100%", marginTop: 22, padding: 15, border: 0, borderRadius: 14, color: "#fff", fontSize: 17, fontWeight: 700, cursor: "pointer" };
const noticeStyle = { marginTop: 18, padding: 12, borderRadius: 12, fontSize: 14, lineHeight: 1.7 };
