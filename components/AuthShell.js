"use client";
import Logo from "./Logo";
import useLang from "./useLang";

export const A = {
  main: { minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: "calc(20px + env(safe-area-inset-top)) 16px calc(20px + env(safe-area-inset-bottom))", boxSizing: "border-box" },
  card: { width: "100%", maxWidth: 460, boxSizing: "border-box", background: "#fff", borderRadius: 24, padding: "26px 20px", border: "1px solid var(--z-line)", boxShadow: "0 10px 30px rgba(12,42,30,.07)" },
  label: { display: "block", margin: "16px 0 8px", fontSize: 14, fontWeight: 700, color: "var(--z-ink)" },
  input: { width: "100%", boxSizing: "border-box", border: "1px solid #C6D8CA", borderRadius: 12, padding: 14, minHeight: 50, fontSize: 16, background: "#fff", color: "var(--z-ink)" },
  link: { color: "var(--z-primary)", fontWeight: 700, textDecoration: "none" },
  submit: { width: "100%", border: 0, background: "var(--z-primary)", color: "#fff", borderRadius: 14, padding: "15px 18px", minHeight: 52, fontSize: 16, fontWeight: 700, cursor: "pointer" },
  error: { background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", borderRadius: 12, padding: 14, fontSize: 14, lineHeight: 1.7, marginBottom: 14 },
  ok: { background: "var(--z-soft)", border: "1px solid var(--z-line)", color: "var(--z-primary-dark)", borderRadius: 12, padding: 14, fontSize: 15, lineHeight: 1.8 },
  hint: { color: "var(--z-muted)", fontSize: 12.5, lineHeight: 1.6, margin: "6px 0 0" },
  reveal: { position: "absolute", insetInlineEnd: 6, top: 0, bottom: 0, border: 0, background: "transparent", color: "var(--z-primary)", fontWeight: 700, cursor: "pointer", padding: "0 10px" },
};

export function LangToggle() {
  const { lang, setLang } = useLang();
  return <button type="button" onClick={() => setLang(lang === "en" ? "ar" : "en")} className="z-chip" style={{ minHeight: 34, fontSize: 13 }}>{lang === "en" ? "العربية" : "English"}</button>;
}

/* غلاف موحد لصفحات الدخول والتسجيل واستعادة كلمة المرور */
export default function AuthShell({ title, sub, children }) {
  const { lang, dir } = useLang();
  return (
    <main dir={dir} lang={lang} style={A.main}>
      <div style={A.card}>
        <div style={{ display: "flex", justifyContent: "flex-end" }}><LangToggle /></div>
        <header style={{ textAlign: "center", margin: "2px 0 20px" }}>
          <div style={{ display: "flex", justifyContent: "center" }}><Logo size={64} /></div>
          <div style={{ color: "var(--z-primary)", fontWeight: 800, letterSpacing: 1, marginTop: 8 }}>{lang === "en" ? "ZAHLA AI" : "زهلة | ZAHLA AI"}</div>
          <h1 style={{ fontSize: 25, color: "var(--z-ink)", margin: "14px 0 6px" }}>{title}</h1>
          {sub && <p style={{ color: "var(--z-muted)", fontSize: 14.5, lineHeight: 1.7, margin: 0 }}>{sub}</p>}
        </header>
        {children}
      </div>
    </main>
  );
}

/* ترجمة الرسائل العربية المعروفة؛ ما لا يُعرف يبقى كما هو (رسائل Supabase إنجليزية أصلاً) */
const EN = {
  "تعذر التحقق من حالة الحساب.": "Could not verify the account status.", "لم يتم العثور على بيانات الحساب.": "Account data not found.",
  "تم حظر حسابك.": "Your account is blocked.", "تم إيقاف حسابك مؤقتًا.": "Your account is temporarily suspended.", "حسابك غير متاح حاليًا.": "Your account is currently unavailable.",
  "تعذر التحقق من السياسات الحالية. حاول مرة أخرى.": "Could not verify current policies. Try again.", "تعذر التحقق من مكافأة التسجيل. حاول مرة أخرى.": "Could not verify the sign-up bonus. Try again.",
  "يرجى تأكيد البريد الإلكتروني أولاً.": "Please confirm your email first.", "يجب التحقق من رقم الهاتف أولاً.": "Please verify your phone number first.", "تعذر التحقق من استحقاق المكافأة.": "Could not verify bonus eligibility.",
  "تعذر التحقق من الحساب.": "Could not verify the account.", "يرجى إدخال البريد الإلكتروني وكلمة المرور.": "Enter your email and password.",
  "يرجى تأكيد البريد الإلكتروني قبل تسجيل الدخول.": "Please confirm your email before signing in.", "تعذر تسجيل الدخول.": "Could not sign in.",
  "اكتب بريداً إلكترونياً صحيحاً.": "Enter a valid email address.", "طلبات كثيرة. حاول بعد قليل.": "Too many requests. Try again shortly.", "تعذر الاتصال. تحقق من الإنترنت وحاول مرة أخرى.": "Connection failed. Check your internet and try again.",
  "اكتب اسمك الكامل (120 حرفًا كحد أقصى).": "Enter your full name (max 120 characters).", "اكتب البريد الإلكتروني.": "Enter your email.", "أدخل رقم هاتف متحرك صحيحًا دون مفتاح الدولة.": "Enter a valid mobile number without the country code.",
  "كلمة المرور يجب أن تحتوي على 8 أحرف على الأقل، وأحرف وأرقام.": "Password must be at least 8 characters with letters and numbers.", "كلمتا المرور غير متطابقتين.": "Passwords do not match.", "يجب الموافقة على الشروط والسياسات.": "You must accept the terms and policies.",
  "تعذر إكمال الطلب. تحقق من الاتصال وحاول مرة أخرى.": "Could not complete the request. Check your connection and try again.",
  "إذا كان التسجيل متاحًا لهذا البريد، ستصلك رسالة التأكيد. افتح بريدك لتأكيد الحساب، ثم سجل الدخول.": "If sign-up is available for this email, a confirmation message will arrive. Confirm your account, then sign in.",
};
export function authTr(msg, lang) {
  if (lang !== "en" || !msg) return msg;
  if (EN[msg]) return EN[msg];
  const m = String(msg).match(/^(.*?)( السبب: .*)?$/);
  return EN[m?.[1]] ? EN[m[1]] + (m[2] ? ` Reason:${m[2].slice(7)}` : "") : msg;
}
