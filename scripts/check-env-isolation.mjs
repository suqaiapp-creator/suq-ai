// يمنع ربط بيئة Preview/Development بقاعدة بيانات الإنتاج، ويفشل البناء إن لم يمكن إثبات العزل. لا يوجد تجاوز.
// الإعداد في Vercel (Preview فقط): ZAHLA_PROD_SUPABASE_REF و ZAHLA_TEST_SUPABASE_REF + مفاتيح مشروع الاختبار (JWT أو sb_).
// المفاتيح sb_ تُثبَّت ملكيتها بفحص حي على مشروع الاختبار فقط (يتطلب شبكة أثناء البناء؛ لا يُرسل أي مفتاح إلى الإنتاج). تفاصيل: docs/ISOLATION-GUARD.md
import { runIsolation } from "./lib/isolation.mjs";
const r = await runIsolation(process.env);
for (const m of r.info) console.log(`[isolation] ${m}`);
for (const m of r.warnings) console.warn(`[isolation] ⚠ ${m}`);
for (const m of r.errors) console.error(`[isolation] ✗ ${m}`);
if (r.errors.length) { console.error("[isolation] تم إيقاف البناء لحماية قاعدة بيانات الإنتاج."); process.exit(1); }
console.log("[isolation] ✓ اجتاز فحص العزل.");
