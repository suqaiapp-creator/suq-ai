// يمنع ربط بيئة Preview/Development بقاعدة بيانات الإنتاج، ويفشل البناء إن لم يمكن إثبات العزل.
// الإعداد في Vercel (Preview + Development فقط): ZAHLA_PROD_SUPABASE_REF و ZAHLA_TEST_SUPABASE_REF + مفاتيح مشروع الاختبار.
// تفاصيل: docs/VOICE-PHASE3-REPORT.md و docs/VOICE-PREVIEW-SETUP.md
import { checkIsolation } from "./lib/isolation.mjs";
const r = checkIsolation(process.env);
for (const m of r.info) console.log(`[isolation] ${m}`);
for (const m of r.warnings) console.warn(`[isolation] ⚠ ${m}`);
for (const m of r.errors) console.error(`[isolation] ✗ ${m}`);
if (r.errors.length) { console.error("[isolation] تم إيقاف البناء لحماية قاعدة بيانات الإنتاج."); process.exit(1); }
console.log("[isolation] ✓ اجتاز فحص العزل.");
