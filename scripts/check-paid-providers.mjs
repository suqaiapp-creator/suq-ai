// يفشل البناء في بيئة الاختبار إن وُجد مفتاح OpenAI/Runway. لا يؤثر على الإنتاج.
import { checkPaidProviders } from "./lib/paid-providers-check.mjs";
const r = checkPaidProviders(process.env);
for (const m of r.info) console.log(`[paid-providers] ${m}`);
for (const m of r.warnings) console.warn(`[paid-providers] ⚠ ${m}`);
for (const m of r.errors) console.error(`[paid-providers] ✗ ${m}`);
if (r.errors.length) { console.error("[paid-providers] تم إيقاف البناء: بيئة الاختبار يجب ألا تحوي مفاتيح مزودين مدفوعين."); process.exit(1); }
