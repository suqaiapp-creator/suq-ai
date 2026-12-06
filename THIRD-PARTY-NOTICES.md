# إشعارات الأطراف الثالثة / Third-party notices

## U²-Net (u2netp) — نموذج إزالة الخلفية المحلي
- الملف: `lib/templates/u2netp.onnx` (SHA-256: `309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8`، 4,574,861 بايت).
- المصدر: نموذج U²-Net «u2netp» من Xuebin Qin وآخرين (https://github.com/xuebinqin/U-2-Net)، بصيغة ONNX كما تنشرها حزمة rembg (https://github.com/danielgatis/rembg) دون تعديل على الأوزان.
- الترخيص: **Apache License 2.0** (نصه في `licenses/Apache-2.0.txt`، والأصلي: https://www.apache.org/licenses/LICENSE-2.0). يسمح بالاستخدام التجاري بشرط الإبقاء على الإشعار والإسناد؛ لا يوجد تعديل على الأوزان في هذا المشروع.
- الإسناد المطلوب عند الاستشهاد: Qin, Zhang, Huang, Dehghan, Zaiane, Jagersand — "U²-Net: Going Deeper with Nested U-Structure for Salient Object Detection", Pattern Recognition 106 (2020).
- الاستخدام هنا: تشغيل على خادمك فقط (CPU عبر onnxruntime-node)؛ لا يُرسل النموذج ولا صور المنتجات لأي جهة خارجية، ولا يُوزَّع النموذج للمستخدمين النهائيين.
- تنبيه صريح (ليس استشارة قانونية): الأوزان منشورة من مؤلفيها بترخيص Apache-2.0، لكن النموذج دُرِّب على مجموعة بيانات بحثية (DUTS-TR) لا تحمل ترخيصاً تجارياً صريحاً من المؤلفين. هذا خطر منخفض ومعتاد في الصناعة (النموذج مستخدم تجارياً على نطاق واسع عبر rembg)، لكن إن كان مشروعك يتطلب خلوّاً كاملاً من أي غموض في بيانات التدريب فاعرض الأمر على مستشار قانوني قبل الإطلاق التجاري.

## onnxruntime-node — MIT (Microsoft)
## sharp — Apache-2.0 · @napi-rs/canvas — MIT
## خطوط Noto Sans / Noto Sans Arabic — SIL Open Font License 1.1

## BiRefNet (اختياري، معطّل افتراضياً)
`scripts/prepare-birefnet.mjs` لا ينزّل شيئاً إلا إذا ضُبط `ZAHLA_BIREFNET_PREPARE=1`، ولا يعتمد عليه الاستوديو المجاني ولا البناء.

## Fonts in public/fonts
Noto Sans / Noto Sans Arabic (SIL Open Font License 1.1) — used by the Studio video recorder in the browser.
