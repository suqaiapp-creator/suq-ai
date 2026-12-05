"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../lib/supabase/client";

// ZAHLA AI — Home page v1.0.1 — CSS syntax-safe hotfix
// Presentation only: existing authentication and routes are preserved.

const HOME_STYLES = [
  "",
  "  .zahla-home, .zahla-home * { box-sizing: border-box; }",
  "  .zahla-home {",
  "    min-height: 100vh; min-height: 100svh;",
  "    margin: 0; padding: 0 clamp(16px, 4vw, 52px);",
  "    color: #142c22; background: #f4f8f5;",
  "    font-family: Arial, \"Tahoma\", sans-serif;",
  "    -webkit-font-smoothing: antialiased;",
  "    line-height: 1.65;",
  "  }",
  "  .zahla-home button { font: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }",
  "  .zahla-home button:focus-visible { outline: 3px solid #3a9463; outline-offset: 4px; }",
  "  .zh-shell { max-width: 1160px; margin: 0 auto; }",
  "  .zh-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 24px 0; border-bottom: 1px solid #dce8df; }",
  "  .zh-brand { display: flex; align-items: center; gap: 11px; flex-shrink: 0; }",
  "  .zh-wordmark { display: flex; flex-direction: column; line-height: 1.25; color: #17633e; }",
  "  .zh-wordmark strong { font-size: 21px; letter-spacing: 1px; }",
  "  .zh-wordmark span { font-size: 17px; font-weight: 700; }",
  "  .zh-header-login { min-height: 44px; color: #17633e; background: transparent; border: 1px solid #bad0c1; border-radius: 12px; padding: 8px 19px; font-weight: 700 !important; }",
  "  .zh-hero { display: grid; grid-template-columns: minmax(0,1.08fr) minmax(0,.92fr); gap: clamp(30px,5vw,70px); align-items: center; padding: clamp(38px,6vw,80px) 0; }",
  "  .zh-hero-copy { min-width: 0; }",
  "  .zh-eyebrow { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; color: #17633e; background: #e5f2e8; padding: 6px 12px; border-radius: 999px; }",
  "  .zh-eyebrow span { width: 8px; height: 8px; border-radius: 50%; background: #308858; }",
  "  .zh-hero h1 { font-size: clamp(34px,4.8vw,61px); font-weight: 800; letter-spacing: -1.1px; line-height: 1.37; margin: 19px 0 16px; }",
  "  .zh-hero h1 span { color: #17633e; }",
  "  .zh-lead { font-size: clamp(16px,1.65vw,19px); line-height: 1.95; color: #53675b; margin: 0 0 24px; max-width: 590px; }",
  "  .zh-offer { display: flex; gap: 13px; align-items: center; border: 1px solid #cfe5d4; border-radius: 17px; padding: 13px 15px; background: #eaf6ec; margin: 0 0 17px; }",
  "  .zh-gift, .zh-feature-icon { display: grid; place-items: center; flex: 0 0 46px; width: 46px; height: 46px; border-radius: 14px; color: #17633e; background: #dceee0; }",
  "  .zh-offer strong { color: #1c5737; font-size: 16px; }",
  "  .zh-offer p { margin: 2px 0 0; color: #42674e; font-size: 13px; }",
  "  .zh-actions { display: flex; flex-wrap: wrap; gap: 10px; }",
  "  .zh-primary, .zh-secondary { min-height: 54px; padding: 13px 19px; border-radius: 14px; font-weight: 700 !important; font-size: 16px !important; display: flex; align-items: center; justify-content: center; gap: 10px; }",
  "  .zh-primary { flex: 1 1 225px; background: #17633e; color: #fff; border: 1px solid #17633e; box-shadow: 0 9px 22px #17633e24; }",
  "  .zh-secondary { flex: 1 1 140px; background: #fff; color: #17633e; border: 1px solid #b8d1bf; }",
  "  .zh-primary:hover { background: #114f30; }",
  "  .zh-secondary:hover, .zh-header-login:hover { background: #eaf4ec; }",
  "  .zh-hint { font-size: 13px; color: #5a6d61; margin: 14px 0 0; }",
  "  .zh-visual { min-width: 0; background: #102f24; color: #fff; border: 1px solid #315e49; border-radius: 27px; padding: clamp(17px,2.5vw,27px); box-shadow: 0 22px 45px #193d2820; }",
  "  .zh-visual-heading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; font-size: 14px; color: #d5e9dc; }",
  "  .zh-visual-label { font-size: 11px; color: #d0ead7; border: 1px solid #507b60; border-radius: 20px; padding: 3px 10px; }",
  "  .zh-art { aspect-ratio: 420 / 290; margin: 16px 0 8px; background: #163a2c; border-radius: 19px; overflow: hidden; }",
  "  .zh-art svg { display: block; }",
  "  .zh-visual-bottom { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding-top: 12px; }",
  "  .zh-visual-bottom strong { display: block; font-size: clamp(16px,2vw,22px); }",
  "  .zh-visual-bottom span { display: block; color: #c4e1cc; font-size: 12px; margin-top: 4px; }",
  "  .zh-art-icon { width: 42px; height: 42px; border-radius: 12px; background: #2c5c43; display: grid; place-items: center; color: #d6f6de; flex-shrink: 0; }",
  "  .zh-features { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 13px; padding-bottom: 32px; }",
  "  .zh-feature { display: flex; align-items: flex-start; gap: 13px; padding: 19px; background: #fff; border: 1px solid #dce8df; border-radius: 18px; min-width: 0; }",
  "  .zh-feature h2 { font-size: 17px; margin: 0 0 4px; line-height: 1.5; }",
  "  .zh-feature p { font-size: 13px; line-height: 1.8; margin: 0; color: #53675b; }",
  "  .zh-footer { padding: 19px 0 26px; border-top: 1px solid #dce8df; display: flex; flex-wrap: wrap; gap: 7px 20px; align-items: center; justify-content: space-between; color: #5a6d61; font-size: 12px; }",
  "  .zh-loading { min-height: 90vh; display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 16px; color: #17633e; }",
  "  .zh-loading-ring { width: 23px; height: 23px; border: 2px solid #c7decf; border-top-color: #17633e; border-radius: 50%; animation: zh-spin .85s linear infinite; }",
  "  @keyframes zh-spin { to { transform: rotate(360deg); } }",
  "  @media (max-width: 820px) {",
  "    .zh-hero { grid-template-columns: minmax(0,1fr); gap: 26px; padding: 30px 0; }",
  "    .zh-visual { max-width: 580px; width: 100%; margin: 0 auto; }",
  "    .zh-features { grid-template-columns: 1fr; gap: 10px; }",
  "    .zh-header { padding: 18px 0; }",
  "  }",
  "  @media (max-width: 480px) {",
  "    .zh-header-login { padding: 8px 11px; font-size: 13px; }",
  "    .zh-brand { gap: 8px; }",
  "    .zh-brand svg { width: 42px; height: 42px; }",
  "    .zh-wordmark strong { font-size: 18px; }",
  "    .zh-hero h1 { font-size: clamp(31px,8.7vw,42px); margin: 15px 0 12px; }",
  "    .zh-actions { flex-direction: column; }",
  "    .zh-primary, .zh-secondary { flex: 0 0 auto; width: 100%; }",
  "    .zh-lead { margin-bottom: 18px; }",
  "    .zh-feature { padding: 15px; }",
  "    .zh-footer { justify-content: center; text-align: center; }",
  "  }",
  "  @media (prefers-reduced-motion: reduce) { .zh-loading-ring { animation: none; } }",
  "",
].join("\n");

function BrandMark() {
  return (
    <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
      <rect width="48" height="48" rx="15" fill="#17633e" />
      <path d="M13 14h22L13 34h22" fill="none" stroke="white" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M36 5l2.1 5.9L44 13l-5.9 2.1L36 21l-2.1-5.9L28 13l5.9-2.1Z" fill="#b9f4ca" />
    </svg>
  );
}

function FeatureIcon({ type }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {type === "image" ? (
        <><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m3 17 5-5 4 4 4-6 5 7"/></>
      ) : type === "video" ? (
        <><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/></>
      ) : type === "gift" ? (
        <><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13M12 8H8.5A2.5 2.5 0 1 1 11 5.5L12 8Zm0 0h3.5A2.5 2.5 0 1 0 13 5.5L12 8Z"/></>
      ) : (
        <><path d="m3 11 15-6v14L3 15zM7 16l2 5h4l-2-4M21 9v6"/></>
      )}
    </svg>
  );
}

const FEATURES = [
  { type: "image", title: "تصميم الصور", description: "حوّل صورة منتجك إلى تصميم إعلاني يبرز هويته." },
  { type: "video", title: "تصميم الفيديو", description: "اعرض منتجاتك بمحتوى مرئي مناسب للمنصات الاجتماعية." },
  { type: "marketing", title: "التسويق الذكي", description: "جهّز النصوص التسويقية ووصف المنتجات من مكان واحد." },
];

export default function HomePage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;

    async function checkUser() {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!active) return;
        if (user) {
          router.replace("/dashboard");
          return;
        }
        setChecking(false);
      } catch {
        // The public landing page remains available if the auth check fails.
        // Protected routes must continue to enforce their own authentication.
        if (active) setChecking(false);
      }
    }

    checkUser();
    return () => { active = false; };
  }, [router]);

  return (
    <main className="zahla-home" dir="rtl" lang="ar">
      <style>{HOME_STYLES}</style>
      {checking ? (
        <div className="zh-loading" role="status" aria-live="polite">
          <BrandMark />
          <span className="zh-loading-ring" aria-hidden="true" />
          <span>جاري التحميل...</span>
        </div>
      ) : (
        <div className="zh-shell">
          <header className="zh-header">
            <div className="zh-brand" aria-label="زهلة AI">
              <BrandMark />
              <div className="zh-wordmark">
                <strong dir="ltr">ZAHLA AI</strong>
                <span>زهلة</span>
              </div>
            </div>
            <button type="button" className="zh-header-login" onClick={() => router.push("/login")}>تسجيل الدخول</button>
          </header>

          <section className="zh-hero" aria-labelledby="zh-title">
            <div className="zh-hero-copy">
              <div className="zh-eyebrow"><span /> استوديو التسويق الذكي</div>
              <h1 id="zh-title">منتجاتك تستاهل<br/><span>إعلان يميّزها.</span></h1>
              <p className="zh-lead">من صورة منتجك إلى محتوى إعلاني متكامل. صمّم الصور والفيديو، وجهّز نصوصك التسويقية، وأبرز هوية متجرك مع زهلة AI.</p>

              <div className="zh-offer">
                <div className="zh-gift"><FeatureIcon type="gift" /></div>
                <div><strong>20 نقطة مجانية عند التسجيل</strong><p>ابدأ تجربتك بدون بطاقة بنكية.</p></div>
              </div>

              <div className="zh-actions">
                <button type="button" className="zh-primary" onClick={() => router.push("/register")}>
                  ابدأ تجربتك المجانية
                  <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 12H4m7 7-7-7 7-7"/></svg>
                </button>
                <button type="button" className="zh-secondary" onClick={() => router.push("/login")}>تسجيل الدخول</button>
              </div>
              <p className="zh-hint">أنشئ حسابك، أضف متجرك ومنتجاتك، وابدأ التصميم.</p>
            </div>

            <div className="zh-visual" aria-label="رسم توضيحي لفكرة استوديو زهلة، وليس إعلاناً منتجاً من المحرك">
              <div className="zh-visual-heading"><span>من المنتج إلى الإعلان</span><span className="zh-visual-label">تصور توضيحي</span></div>
              <div className="zh-art" aria-hidden="true">
                <svg viewBox="0 0 420 290" width="100%" height="100%" fill="none">
                  <defs>
                    <radialGradient id="zhHalo"><stop stopColor="#88dbad" stopOpacity=".4"/><stop offset="1" stopColor="#88dbad" stopOpacity="0"/></radialGradient>
                    <linearGradient id="zhBottle" x1="130" y1="66" x2="276" y2="235" gradientUnits="userSpaceOnUse"><stop stopColor="#e5f5ec"/><stop offset=".5" stopColor="#83c9a3"/><stop offset="1" stopColor="#3b8761"/></linearGradient>
                    <linearGradient id="zhCap" x1="178" y1="35" x2="241" y2="35" gradientUnits="userSpaceOnUse"><stop stopColor="#a7d1bc"/><stop offset=".5" stopColor="#eaf8ef"/><stop offset="1" stopColor="#6f9d85"/></linearGradient>
                  </defs>
                  <ellipse cx="210" cy="139" rx="196" ry="134" fill="url(#zhHalo)"/>
                  <ellipse cx="210" cy="151" rx="167" ry="93" stroke="#87bc9f" strokeOpacity=".32" transform="rotate(-20 210 151)"/>
                  <ellipse cx="210" cy="151" rx="153" ry="78" stroke="#87bc9f" strokeOpacity=".18" transform="rotate(20 210 151)"/>
                  <ellipse cx="210" cy="239" rx="122" ry="18" fill="#061f16" fillOpacity=".62"/>
                  <path d="M109 221v17c0 11 45 20 101 20s101-9 101-20v-17" fill="#478568"/>
                  <ellipse cx="210" cy="221" rx="101" ry="17" fill="#afd6bb"/>
                  <rect x="174" y="38" width="72" height="42" rx="10" fill="url(#zhCap)"/>
                  <rect x="183" y="76" width="54" height="13" rx="4" fill="#b6dfc5"/>
                  <rect x="148" y="86" width="124" height="135" rx="25" fill="url(#zhBottle)" stroke="#e0f6e5" strokeOpacity=".65"/>
                  <rect x="163" y="99" width="94" height="103" rx="17" stroke="#ffffff" strokeOpacity=".28"/>
                  <rect x="166" y="124" width="88" height="52" rx="4" fill="#eef7ee"/>
                  <text x="210" y="146" textAnchor="middle" fontFamily="Arial,sans-serif" fontWeight="bold" fontSize="14" letterSpacing="2" fill="#154a32">ZAHLA</text>
                  <path d="M188 155h44" stroke="#6a9980" strokeWidth="1"/>
                  <path d="M159 113v75" stroke="white" strokeOpacity=".55" strokeWidth="3" strokeLinecap="round"/>
                  <path d="M323 53l3 10 10 3-10 3-3 10-3-10-10-3 10-3Z" fill="#d0f9d9"/>
                  <circle cx="87" cy="113" r="3" fill="#a2e5b9"/><circle cx="336" cy="189" r="2" fill="#a2e5b9"/>
                </svg>
              </div>
              <div className="zh-visual-bottom"><div><strong>هويتك. منتجك. إعلانك.</strong><span>صورة • فيديو • محتوى تسويقي</span></div><div className="zh-art-icon"><FeatureIcon type="image"/></div></div>
            </div>
          </section>

          <section className="zh-features" aria-label="خدمات زهلة">
            {FEATURES.map((feature) => (
              <article className="zh-feature" key={feature.type}>
                <div className="zh-feature-icon"><FeatureIcon type={feature.type}/></div>
                <div><h2>{feature.title}</h2><p>{feature.description}</p></div>
              </article>
            ))}
          </section>

          <footer className="zh-footer">
            <span>زهلة AI — استوديو التسويق لمتجرك</span>
            <span dir="ltr">© {new Date().getFullYear()} ZAHLA AI</span>
          </footer>
        </div>
      )}
    </main>
  );
}

// END OF FILE — ZAHLA HOME v1.0.1
