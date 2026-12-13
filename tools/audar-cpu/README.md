# Audar-TTS-V1-Flash on a standalone CPU machine (test branch — not integrated, not approved)
No subscription, no paid API, no torch, no encoder at run time (voiceprints are precomputed in `voiceprints/*.json`).

## Components & licences
| Component | Size | Licence | Note |
|---|---|---|---|
| Audar-TTS-V1-Flash Q4_K_M GGUF | 441 MB | AudarAI Open License v1.0 | commercial use, no cap, outputs not claimed; ship licence copy + notices; no warranty/indemnity |
| Backbone Qwen2.5-0.5B | (inside GGUF) | Apache-2.0 | |
| llama.cpp (llama-server) | build from source | MIT | |
| NeuCodec decoder ONNX int8 | 298 MB | Apache-2.0 (card) | currently an ungated mirror; replace with the official file after accepting the gate on HF |
| Reference voices (6 built-in) | 40 KB codes | "synthetic, free to use" (model card) | voiceprints = codes of `demo_*_ar.wav`; no real person cloned |
| Distill-NeuCodec encoder ONNX | 496 MB | Apache-2.0 | OFFLINE ONLY, used once to make voiceprints; not shipped |
Residual item for counsel: NeuCodec/encoder cards list training data incl. Emilia (CC BY-NC 4.0). Weights are published Apache-2.0; get written confirmation before commercial launch.

## Setup (any x86-64 or ARM64 Linux/macOS/Windows-WSL machine, 2+ cores, 4 GB RAM)
1. `git clone https://github.com/ggml-org/llama.cpp && cd llama.cpp && cmake -B build -DLLAMA_CURL=OFF && cmake --build build -j --target llama-server`
2. Download Audar GGUF + NeuCodec decoder ONNX; `pip install numpy scipy onnxruntime`.
3. `./build/bin/llama-server -m Audar-TTS-V1-Flash-Q4_K_M.gguf --port 8099 -c 4096 -t <cores> --no-webui`  (keep it running; systemd unit optional)
4. `NEUCODEC_DECODER=/path/dec8.onnx python3 audar.py --voice female_1 --text "..." --out line.wav --lang ar`
Pronunciation: edit `../voice-lexicon/lexicon.json` (`audar_ar`, `audar_en`) — no code change.

## Measured on 2 vCPU, no GPU
- RAM: server 745 MB + python 646 MB ≈ 1.4 GB (was 1.95 GB python alone with the encoder).
- Speed: ≈19.6 tokens/s, 50 tokens = 1 s audio → RTF ≈ 2.7 (3 lines, 8.4 s audio = 22.8 s). First line after a voice change +≈3 s (reference prefill).
- One 15 s ad (4 clips ≈ 9.3 s audio) ≈ 26-30 s compute.
## Capacity (estimate from the above; not load-tested)
- One 2-vCPU box: ≈120-135 ads/hour, ≈3,000/day if running continuously; N merchants × ads/day ÷ 3,000 = boxes needed. Throughput scales roughly with cores for parallel jobs (unmeasured).
- Serve as a queue: group jobs by voice (avoids prefill), cache repeated lines (CTA, shop name) per voice → fewer seconds per ad.
- Cost: electricity + the machine you already own; no per-ad fee. Not suited to real-time on phones.

## تشغيل Audar لاختبار Preview (خطوات)
1. جهاز Linux مستقل (≥2 نواة، ≥4GB RAM، ≈2GB قرص). ابنِ llama.cpp ونزّل ملف GGUF وفكّ NeuCodec كما في الأعلى.
2. شغّل `llama-server -m Audar-TTS-V1-Flash-Q4_K_M.gguf --port 8099 -c 4096 -t 2 --no-webui` (يستمع محلياً فقط).
3. ولّد مفتاحاً طويلاً: `openssl rand -hex 32` واحفظه (لا تضعه في أي ملف في المستودع).
4. `AUDAR_TOKEN=<المفتاح> NEUCODEC_DECODER=/path/dec8.onnx python3 service.py 8100`
5. اكشف الخدمة عبر HTTPS فقط (مثلاً Cloudflare Tunnel المجاني أو Caddy مع نطاقك)؛ لا تفتح المنفذ 8100 مباشرة.
6. Vercel ← Settings ← Environment Variables، لبيئة **Preview فقط**: `VOICE_LAB=1`، `AUDAR_URL=https://…`، `AUDAR_TOKEN=<المفتاح>` (لا تضف أياً منها للإنتاج ولا تبدأ الاسم بـ NEXT_PUBLIC_).
7. أعد نشر Preview. الأصوات تظهر للسوبر أدمن فقط وبعلامة «تجريبي — غير معتمد».
الحماية: المفتاح يبقى على الخادم (وسيط `/api/studio/audar` يضيفه)؛ المتصفح لا يرى AUDAR_URL ولا المفتاح؛ الطلب يتطلب تسجيل دخول + وضع المختبر؛ النص ≤240 حرفاً؛ الأصوات محصورة بالستة.

## هل يعمل على بنية Vercel الحالية؟ لا
Audar يحتاج عملية llama-server طويلة العمر + ≈1.4GB RAM + ≈0.8GB نماذج + ≈25 ثانية CPU لكل إعلان. دوال Vercel بلا عمليات خلفية، ذاكرتها ومدتها وحجم حزمتها (≈250MB) دون ذلك، وتبدأ باردة كل مرة. لذلك لا بد من مضيف مستقل يعمل باستمرار.
## أقل متطلبات المضيف
2 نواة CPU (x86-64 أو ARM64) + 4GB RAM + 3GB قرص، Linux (أو WSL/macOS)، وصول HTTPS صادر/وارد عبر نفق. لا GPU. توليد الجملة ≈5–10 ثوانٍ (غير لحظي).
## خيارات التشغيل الدائم بلا اشتراك
1. جهاز عندك (حاسوب/ميني PC) شغّال دائماً: `Dockerfile` أو `audar.service` (يعيد التشغيل تلقائياً) + Cloudflare Tunnel المجاني لإخراج HTTPS.
2. استضافة مجانية بحاوية (مثل Hugging Face Space بـ Docker على CPU المجاني): يُشغَّل `Dockerfile` نفسه ويكون AUDAR_URL رابط الـSpace. عيبه: ينام بعد خمول فتتأخر أول طلب، والتوفر غير مضمون — مناسب للاختبار فقط. (يحتاج حسابك أنت؛ لم أنشئ شيئاً.)
## الربط
AUDAR_URL = رابط HTTPS للخدمة، AUDAR_TOKEN = المفتاح نفسه في الطرفين، VOICE_LAB=1 — لبيئة Preview فقط. التحقق: افتح الاستوديو؛ تحت كل صوت Audar تظهر الحالة (متصلة/غير متصلة/غير مضبوطة). أو `curl https://…/health`.
## معاينة الأصوات بدون خدمة
العينات الجاهزة (12 ملفاً mp3 صغيراً في `public/voices/audar`، مولّدة بالخدمة نفسها) تعمل دائماً. التوليد الحي لإعلانك يحتاج الخدمة متصلة، وإلا تظهر رسالة صريحة بلا رجوع صامت لصوت آخر.

## Hugging Face Space (CPU basic المجاني) — خطوات
1. أنشئ حساباً على huggingface.co (مجاني، لا بطاقة).
2. New Space ← الاسم `zahla-audar` ← SDK: **Docker** ← Blank ← Hardware: **CPU basic (free)** ← Visibility: Public (الحماية بالمفتاح، لا بالرابط).
3. محلياً: `sh tools/audar-cpu/build-space.sh /tmp/zahla-audar-space` ثم ارفع محتوى المجلد إلى الـSpace (git push أو زر Files ← Upload).
4. Space ← Settings ← Variables and secrets ← **New secret**: الاسم `AUDAR_TOKEN`، القيمة من `openssl rand -hex 32`.
5. انتظر البناء (≈25–40 دقيقة لأول مرة: يبني llama.cpp وينزّل النماذج). تأكد: `https://<user>-zahla-audar.hf.space/health` يرجع `{"ok": true…}` (503 + loading أثناء الإقلاع).
6. Vercel ← Settings ← Environment Variables (Preview فقط): `AUDAR_URL=https://<user>-zahla-audar.hf.space`، `AUDAR_TOKEN=<نفس القيمة>`، `VOICE_LAB=1` ← Redeploy.
7. الخمول: بعد ≈48 ساعة بلا طلبات ينام الـSpace. أي طلب (الاستوديو يفحص الحالة عند فتح قائمة الأصوات) يوقظه تلقائياً ويعيد تشغيل `start.sh`؛ يحتاج 2–5 دقائق، وتظهر الحالة «غير متصلة أو نائمة». الحاوية بلا حالة مهمة فلا شيء يضيع.
حدود: المجاني غير مضمون التوفر؛ لا تستعمله للإنتاج. العينات الاثنتا عشرة تعمل دائماً بدونه.
