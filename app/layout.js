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
      <body>{children}</body>
    </html>
  );
}
