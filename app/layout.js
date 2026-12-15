import BottomNav from "../components/BottomNav";

export const metadata = {
  title: "زهلة | ZAHLA AI",
  description: "من منتجك إلى إعلانك بالذكاء الاصطناعي",
  appleWebApp: { capable: true, title: "زهلة | ZAHLA AI", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

// iPhone: يملأ الشاشة كاملة (الواجهة تحترم المناطق الآمنة بـ env(safe-area-inset-*))
export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#14532d",
};

const GLOBAL_CSS = `
@font-face{font-family:"Tajawal";font-weight:400;font-display:swap;src:url("/fonts/templates/Tajawal-Regular.ttf") format("truetype")}
@font-face{font-family:"Tajawal";font-weight:500;font-display:swap;src:url("/fonts/templates/Tajawal-Medium.ttf") format("truetype")}
@font-face{font-family:"Tajawal";font-weight:700 800;font-display:swap;src:url("/fonts/templates/Tajawal-ExtraBold.ttf") format("truetype")}
:root{--z-primary:#0E5A3F;--z-primary-dark:#0A4430;--z-accent:#D9AE45;--z-bg:#F4F7F2;--z-card:#fff;--z-ink:#0C2A1E;--z-muted:#56705F;--z-line:#D3E2D6;--z-soft:#E6F0E8;--z-danger:#B3261E;--z-warn:#8A5A00;--z-radius:16px;--z-font:"Tajawal",-apple-system,"SF Arabic","Segoe UI",Tahoma,Arial,sans-serif}
body, body *:not(svg):not(svg *):not(canvas){font-family:var(--z-font) !important}
main{background:var(--z-bg) !important}
main[style*="min-height: 100vh"],main[style*="minHeight"]{min-height:100dvh}
img{max-width:100%}
.z-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
@media(min-width:700px){.z-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
.z-thumb{position:relative;aspect-ratio:1/1;background:var(--z-soft);border-radius:14px;overflow:hidden;display:block}
.z-thumb img,.z-thumb video{width:100%;height:100%;object-fit:cover;display:block}
.z-badge{display:inline-flex;align-items:center;gap:4px;font:700 11.5px var(--z-font);padding:3px 9px;border-radius:999px;background:var(--z-soft);color:var(--z-primary)}
.z-badge-warn{background:#FFF4D6;color:#7A5200}.z-badge-bad{background:#FDECEA;color:#9A1F18}.z-badge-mute{background:#EEF1EE;color:#56705F}
.z-page{min-height:100dvh;padding:calc(18px + env(safe-area-inset-top)) 16px 8px;max-width:640px;margin:0 auto;box-sizing:border-box}
body{font-family:var(--z-font);color:var(--z-ink);background:var(--z-bg)}
.z-nav{position:fixed;left:0;right:0;bottom:0;z-index:50;display:flex;align-items:flex-end;justify-content:space-around;background:#fff;border-top:1px solid var(--z-line);padding:6px 6px calc(8px + env(safe-area-inset-bottom));box-shadow:0 -4px 20px rgba(12,42,30,.06)}
.z-nav-item{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:3px;text-decoration:none;min-height:54px;color:var(--z-muted);-webkit-tap-highlight-color:transparent}
.z-nav-label{font-size:11.5px;line-height:1.2}
.z-nav-fab{width:56px;height:56px;margin-top:-30px;margin-bottom:6px;border-radius:50%;background:var(--z-primary);color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 16px rgba(14,90,63,.38),0 0 0 4px #fff,0 0 0 5.5px var(--z-accent)}
.z-btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:50px;padding:12px 16px;border:0;border-radius:14px;background:var(--z-primary);color:#fff;font:700 16px var(--z-font);cursor:pointer;text-decoration:none;box-sizing:border-box}
.z-btn:disabled{opacity:.55;cursor:not-allowed}
.z-btn-soft{background:var(--z-soft);color:var(--z-primary)}
.z-btn-ghost{background:#fff;color:var(--z-primary);border:1px solid var(--z-line)}
.z-card{background:var(--z-card);border:1px solid #E3ECE5;border-radius:var(--z-radius);padding:14px;box-sizing:border-box;box-shadow:0 1px 2px rgba(12,42,30,.05),0 8px 22px rgba(12,42,30,.06)}
.z-hero{border-radius:22px;color:#fff;background:radial-gradient(circle at 12% 0%,rgba(217,174,69,.28),transparent 55%),linear-gradient(145deg,var(--z-primary),#073826);box-shadow:0 12px 28px rgba(14,90,63,.26)}
.z-gold{border-radius:22px;color:var(--z-ink);background:linear-gradient(145deg,#E7C569,var(--z-accent));box-shadow:0 12px 28px rgba(217,174,69,.3)}
.z-h2{font-size:17px;font-weight:800;margin:0}
.z-more{color:var(--z-primary);font-weight:700;font-size:14px;text-decoration:none;display:inline-flex;align-items:center;gap:2px;min-height:40px}
.z-input{width:100%;box-sizing:border-box;min-height:48px;padding:12px;border:1px solid #C6D8CA;border-radius:12px;background:#fff;color:var(--z-ink);font-family:var(--z-font)}
.z-label{display:block;margin:14px 0 6px;font-size:13.5px;font-weight:700;color:#2E4D3D}
.z-chip{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 14px;border-radius:999px;border:1px solid var(--z-line);background:#fff;color:var(--z-ink);font:600 14px var(--z-font);cursor:pointer;white-space:nowrap}
.z-chip[aria-pressed="true"]{background:var(--z-primary);border-color:var(--z-primary);color:#fff}
.z-title{font-size:22px;font-weight:800;margin:0}
.z-sub{color:var(--z-muted);font-size:14px;margin:4px 0 0;line-height:1.7}
.z-scroll-x{display:flex;gap:8px;overflow-x:auto;padding-bottom:6px;scrollbar-width:none}
.z-scroll-x::-webkit-scrollbar{display:none}
.z-notice{border-radius:12px;padding:12px;font-size:14px;line-height:1.7}

html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;min-height:100vh;min-height:100dvh;-webkit-tap-highlight-color:transparent;overflow-x:hidden}
input,select,textarea{font-size:16px !important}
button,select,input{touch-action:manipulation}
img,video,canvas{max-width:100%}
`;

export default function RootLayout({ children }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <style dangerouslySetInnerHTML={{ __html: GLOBAL_CSS }} />
      </head>
      <body>{children}<BottomNav /></body>
    </html>
  );
}
