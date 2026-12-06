"use client";

// شاشة خطأ تعرض سبب الانهيار بدل "Application error" الغامضة (مفيدة للاختبار على الآيفون).
export default function GlobalError({ error, reset }) {
  return (
    <html lang="ar" dir="rtl">
      <body style={{ fontFamily: "system-ui", padding: 20, background: "#0D0A1F", color: "#fff" }}>
        <h2>حدث خطأ في الصفحة</h2>
        <p style={{ opacity: 0.8 }}>أرسل لقطة لهذه الشاشة للمطوّر.</p>
        <pre dir="ltr" style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", background: "#1a1535", padding: 12, borderRadius: 8, fontSize: 13 }}>
          {String((error && (error.stack || error.message)) || error).slice(0, 1200)}
        </pre>
        <button onClick={() => reset()} style={{ padding: "12px 20px", fontSize: 16, borderRadius: 8 }}>إعادة المحاولة</button>
      </body>
    </html>
  );
}
