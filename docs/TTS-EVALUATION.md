# تقييم محركات الصوت المرشّحة (بحث فقط — لا تغيير على الإنتاج)
التاريخ: 2026-12-06 · الشيل لا يصل إلى huggingface.co/GitHub releases، لذا لم يُنزَّل أي نموذج ولم يُختبر أي نطق. كل ما يلي من قراءة صفحات النماذج.

| | Nabra 7M | Piper Emirati Female | Audar-TTS-V1-Flash |
|---|---|---|---|
| اللهجة | فصحى فقط | إماراتي (مُعلن) | فصحى + خليجي/إماراتي + إنجليزي |
| الجنس | صوت واحد غير محدد | نسائي | أصوات مرجعية (استنساخ بموافقة) |
| الحجم | 16–30 MB | 63.5 MB | 462–595 MB (GGUF) + codec |
| ترخيص النموذج | Apache-2.0 | MIT (بطاقة النموذج) | AudarAI Open License v1.0 (ملخص فقط) |
| ترخيص بيانات التدريب | غير مذكور | غير مذكور | غير مذكور |
| ترخيص تابع | espeak-ng GPL-3.0 | espeak-ng (مدخلات IPA) GPL-3.0 | لا phonemizer |
| متصفح/آيفون | ONNX Runtime Web (مؤلفه) | يحتاج تحويل لـ sherpa-onnx — لم يُختبر | غير مذكور؛ ثقيل (انظر التقرير) |
| الحالة | **لا licenseVerified** | **لا licenseVerified** | **لا licenseVerified** |

## ملفات الاختبار المطلوبة (أنزلها يدوياً)
- Piper Emirati: https://huggingface.co/vadimbelsky/arabic-emirati-female-piper/resolve/main/arabic-emirati-female-model.onnx و `.onnx.json`
- Nabra: https://huggingface.co/oddadmix/Nabra-7M-Distill-ONNX/resolve/main/onnx/model_fp16.onnx و `voices/af_msa.bin` و `config.json`
- Audar Flash: https://huggingface.co/audarai/Audar-TTS-V1-Flash/resolve/main/Audar-TTS-V1-Flash-Q4_K_M.gguf (+ ملفات codec حسب README)

## تصميم متعدد المحركات (مقترح، غير منفّذ بعد)
`manifest.json` يصف كل صوت: `engine` (sherpa | nabra-ort | audar-llama)، `dialect`، `gender`، `minDevice`، `licenseVerified`. يختار النظام أول صوت مطابق للهجة والجنس ومتاح على الجهاز. sherpa الحالي يبقى كما هو.
