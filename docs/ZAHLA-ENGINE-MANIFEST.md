# Zahla Creative Engine — file manifest (NOT committed; awaiting approval)

Base commit on branch `zahla-recovery`: 388b165 (Studio V3). Everything below is uncommitted.

## New engine files
- lib/studio/recipes/engine.js — director, camera, shots/transitions, durations 5/10/15/30, defringe rule
- lib/studio/recipes/recipes.js — round-1/2 recipes (perfume, neon, food × 3 variants)
- lib/studio/recipes/directions.js — generic directions: studio / editorial / architect (kit-driven)
- lib/studio/recipes/intel.js — local product intelligence (category detection, scene kits, text plan, 3-option planner); no API
- lib/studio/recipes/library.js — asset-library loader + textured floor/plinth
- lib/studio/recipes/fx.js, fonts.js, audio-synth.js (code-generated music/SFX, no third-party audio)
- scripts/recipes-render.mjs (CLI: poster/video/aposter/avideo); scripts/_sheet2.mjs (dev contact sheet)
- docs/ZAHLA-ENGINE-MANIFEST.md (this file)

## Assets (public/studio-lib/)
- manifest.json + textures/*.jpg (8 files, 1024px, ~1.2 MB total)

## Do NOT commit
docs/ROADMAP-FUTURE.md, supabase/test-db/voice-*-check.sql, tools/ (lab folders), anything under /tmp.

## Texture licences (must be verified before commercial release)
Source: Hugging Face dataset `nyuuzyou/cc0-textures` (dataset card: license cc0-1.0; images from cc0-textures.com; names follow ambientCG convention).
| id | source asset | claimed licence |
|---|---|---|
| marble-white | Marble026 | CC0-1.0 |
| wood-floor-dark | WoodFloor057 | CC0-1.0 |
| wood-warm | Wood033 | CC0-1.0 |
| metal-plate | Metal037 | CC0-1.0 |
| metal-dark | Metal028 | CC0-1.0 |
| leather-dark | Leather002 | CC0-1.0 |
| tiles-stone | Tiles024 | CC0-1.0 |
| concrete-fine | Concrete002 | CC0-1.0 |
Status: UNVERIFIED at the original publisher (ambientcg.com is blocked in the build session). Per-file licence text is not in the dataset. Verify each asset page, then record URL + date here.
Fonts: OFL (see public/fonts/templates/LICENSES.md). Audio: synthesized in code (no licence needed). Voice: untouched.

## Runtime cost
No API/paid service/server. Local CPU only (≈0.15–0.45 s per image; ≈70 s per 15 s 1080×1920 video on 2 vCPU).

## الدفعة الثانية (12 فئة + 4 مقاسات + 4 مدد)
- `intel.js`: 12 فئة + kit عام `general`؛ الاسم/بيانات التاجر هي المرجع؛ بلا دليل نصي → `needsConfirm` (تصميم عام + طلب تأكيد الفئة، لا تخمين من الصورة). المعلبات ضمن الأغذية.
- `directions.js`: 7 أنماط (studio, editorial, architect, pop, tabletop, showcase, photo) + ظل ذكي + تخطيط أفقي جانبي لـ16:9.
- `engine.js`: cutQuality / restType / قصّ تقريب آمن (يشمل dx) / تظليل نص للتباين / تكبير المنتج العريض وتوسيطه / حركة «حياة» خفيفة للمنتج.
- `library.js`: إذا غابت `public/studio-lib` تُولَّد الخامات بالكود (ترخيص مملوك) — الخامات المنزّلة تبقى محلية للتقييم ولا تُلتزَم.
- `audio-synth.js`: مزاجات جديدة jewel/pop/home.
- أدوات فحص: `scripts/_coverage.mjs` (فئة×مقاس×خيار)، `scripts/_vmatrix.mjs` (نمط×مقاس×مدة).
- التحقق: 168 تركيبة فيديو (مقاس×مدة×نمط) تُرسم بلا أخطاء والمدة مطابقة.
- غير مكتمل: منتجا المجوهرات/السيارات اختباريان مرسومان برمجياً (لا قص حقيقي)؛ الصوت على سماعات؛ رخص الخامات المنزّلة UNVERIFIED؛ مرحلة التعليق الصوتي لم تبدأ.

## ZAHLA Voice Engine (تجريبي — غير معتمد للإنتاج، غير مُلتزَم به)
`lib/studio/voice/`: `copy.js` (كاتب النص حسب المدة/اللهجة/الأسلوب، من بيانات التاجر فقط)، `lexicon.js` (قاموس النطق)، `engines/index.js` (سجل محركات بقدرات معلنة + اختيار)، `cache.js` (إعادة استخدام الصوت)، `index.js` (renderVoice/voiceTrack)، `py/kokoro_worker.py`. CLI: `scripts/voice-render.mjs`. الدمج بالفيديو: `ZAHLA_AUDIO=voice|music|silent` و`ZAHLA_VOICE=manifest.json` في `recipes-render.mjs`؛ خفض الموسيقى سلس (هجوم 60ms/تحرير 350ms).
| المحرك | الحجم | RAM | السرعة (2 vCPU) | CPU | ترخيص |
|---|---|---|---|---|---|
| Kokoro-82M int8 ONNX | 92MB + أصوات 0.5MB | ~320MB | ~1.2–2× زمن الصوت (يشمل تحميل ~3ث) | نعم | كود/أوزان Apache-2.0؛ حقوق الأصوات تحتاج تحقق قانوني |
| Emirati VITS male | ckpt 998MB | ≥4GB (8 مُفضّل) | بطيء على CPU حسب صفحة النموذج | بطيء | Apache-2.0؛ مصدر البيانات وموافقة المتحدث غير مذكورين — لم يُشغَّل |

## محرك النصوص الإعلانية (copy.js v2) — 2026-12-25
مدخلات brief: اسم المنتج، الفئة kind، وصف التاجر description، claims المؤكدة (بلغة التعليق نفسها، بلا ترجمة تلقائية)، goal (sale/launch/offer/visit/awareness)، audience (يؤثر على صيغة المخاطبة المؤنثة فقط)، offer/store نصوص التاجر حرفياً، المدة واللغة/اللهجة والأسلوب. محلي، بلا API.
- الوصف الحر لا يُنطق أبداً؛ `candidateClaims()` يقترح عبارات ليؤكدها التاجر.
- `claimProblem()` يرفض: أرقام/أسعار/نسب (تُقبل فقط داخل offer)، تفضيل/مقارنة/ضمان/ادعاء صحي (دائماً)، وكلمات تحتاج إثباتاً (طبيعي/أصلي/عضوي/متوفر/توصيل…) إلا بـ verified:true من التاجر.
- بدون claims → دعوات فعل عامة حسب الفئة (شوف/جرّب/اطلب) لا صفات للمنتج. ميزة لا تتسع في اللقطة → تحذير في report.warnings.
- اللهجات: قوالب أولية تحتاج مراجعة متحدث أصلي. `scripts/voice-render.mjs ... --brief brief.json` يمرّر الحقول ويُرجع copyReport.

## VoxCPM2 (تجربة Kaggle — لم تُشغَّل بعد)
`scripts/kaggle/ZAHLA_VoxCPM2_Kaggle_Trial.ipynb` (غير مُلتزَم به). المصدر: huggingface.co/openbmb/VoxCPM2 + PyPI voxcpm 2.0.3.
| البند | القيمة (من الصفحة الرسمية) |
|---|---|
| الترخيص | Apache-2.0 (أوزان وكود)؛ مصدر بيانات التدريب غير مفصّل → مراجعة قانونية قبل أي اعتماد |
| الحجم | 2B معامل، BF16 safetensors؛ ~8GB VRAM مذكورة |
| المتطلبات | Python ≥3.10 (<3.13)، PyTorch ≥2.5، CUDA ≥12 |
| السرعة | RTF ≈0.30 على RTX 4090 (0.13 مع Nano-vLLM)؛ على T4 غير مقاس بعد |
| العربية/اللهجات | العربية ضمن 30 لغة؛ لا ذكر للهجات إماراتية/خليجية → تُختبر بالسمع |
| تصميم الصوت | وصف نصي بين قوسين قبل النص؛ النتائج تتفاوت بين التشغيلات (1–3 محاولات) |
| قيود الاستخدام | منع الانتحال والاحتيال؛ يجب وسم المحتوى كمولَّد بالذكاء الاصطناعي |
ملاحظة T4: لا bf16 أصلي → الدفتر يختار float32 تلقائياً (≈8GB أوزان). لم يُختبر على GPU حقيقي من بيئتي.

## VoxCPM2 — نتيجة تجربة Kaggle (T4 x2) — 2026-12-25
مرشح تجريبي فقط، غير معتمد تجارياً. تقييم المالك بالسمع: الأصوات تحسنت لكن فيها بعض الخشونة والتردد، واللهجة والأداء الإعلاني يحتاجان تحسيناً. لا تجارب صوت إضافية ولا نماذج أخرى حالياً.
التشغيل يحتاج GPU (T4 fp32 ≈ 11–12GB تقديري)، فلا يعمل على Vercel ولا على CPU عملياً؛ استضافته = تكلفة تشغيلية. الحقوق: Apache-2.0 للكود/الأوزان حسب الصفحة الرسمية، مصدر بيانات التدريب غير مفصّل، ويُشترط وسم المحتوى كمولَّد. لا اعتماد قبل التحقق من الحقوق والجودة والاستضافة.
