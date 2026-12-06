// يمنع ربط بيئة Preview/Development بقاعدة بيانات الإنتاج. يفشل فقط إن تأكد التطابق.
// الإعداد: ضع ZAHLA_PROD_SUPABASE_REF (معرّف مشروع الإنتاج، الجزء الأول من رابط Supabase) في Vercel لكل البيئات.
const env = process.env.VERCEL_ENV || process.env.NODE_ENV || "";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const prod = (process.env.ZAHLA_PROD_SUPABASE_REF || "").trim();
const ref = (url.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/i) || [])[1] || "";
if (env === "production" || !url) process.exit(0);
if (!prod) { console.warn(`[isolation] ZAHLA_PROD_SUPABASE_REF غير مضبوط؛ لا يمكن التحقق من عزل بيئة ${env || "غير معروفة"} عن الإنتاج.`); process.exit(0); }
if (ref && ref.toLowerCase() === prod.toLowerCase()) { console.error(`[isolation] ✗ بيئة ${env} تشير إلى مشروع Supabase الإنتاجي (${ref}). أوقف البناء: استخدم مشروعاً/فرع Supabase مستقلاً للـ Preview.`); process.exit(1); }
console.log(`[isolation] ✓ بيئة ${env} تستخدم مشروعاً مختلفاً عن الإنتاج.`);
