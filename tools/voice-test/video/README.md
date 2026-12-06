مختبر الفيديو والصوت (Chrome + Playwright + ffmpeg + faster-whisper). للتشغيل المحلي فقط، لا يدخل في البناء.
1. أنشئ مجلداً مؤقتاً `mktemp -d`، اربط فيه `public/tts` و`public/fonts` وضع `product.png` (قص منتج PNG شفاف) و`entry.js`/`index.html`.
2. `esbuild entry.js --bundle --format=esm --outfile=bundle.js` ثم `python3 -m http.server 8793` في المجلد.
3. `drive.py '<jobs json>'` يصيّر فيديوهات (منتج → نص → صوت → موسيقى → MP4) إلى `out/`.
4. `analyze.py` / `sd2.py` / `final_check.py`: فحص الترميز والتزامن والخفض والنوافذ. `device.py`: الكاش والعمل دون إنترنت وسرعة التوليد. `tune*.py` و`cta*.py`: قياس وضوح النطق بـ Whisper (مؤشر تقريبي لا بديل عن الاستماع).
المسارات داخل الملفات مكتوبة لبيئة الاختبار (/tmp/tts/whisper-small, /usr/bin/google-chrome) وتُعدَّل حسب بيئتك.
