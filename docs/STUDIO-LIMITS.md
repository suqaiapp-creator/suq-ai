# Studio (studio-photography engine) — real limits & tests

## What it is
Programmatic product-photography simulation (Canvas only): seamless/surface/low-key sets, perspective floors with
procedural marble/wood/concrete/metal/gloss, key light + rim light, contact + cast shadow, reflections, depth of field,
film grain, real pedestals, three compositions (hero / title-behind / side), multi-shot video (5/10/15 s) with
macro camera moves and light/whip/zoom/wipe transitions. No OpenAI/Runway/FLUX/any external generator is called.

## Tested here
- 10 products x 3 designs x (1:1, 4:5, 9:16) Arabic and 1:1/4:5 English (server render, ~0.4-0.9 s each, ~225 MB RSS per render).
- Video recorded in a real headless Chrome (MediaRecorder): 1080x1080 H.264 MP4 at 5/10/15 s. Server-side ffmpeg frames for 9:16 and 4:5.
- Cutout rim completion: geometric test on a cup silhouette with a flat-cut top; no false positives on the 10 test cutouts.

## Not tested / limits
- Real iPhone Safari recording (no device here). The engine avoids ctx.filter and shadowOffset tricks; resolution/duration auto-downgrade on slow devices.
- The user's original cup photo was not available: rim completion restores the cut geometrically using the original pixels, but its colour result on that photo is unverified.
- `next build` not runnable (no npm network). package-lock.json must be generated locally: `npm install --package-lock-only`.
- Cutout quality still depends on the photo (white-on-white, glass, busy cloth can leave specks); `cut_uncertain` is returned.
- Zoom depth is capped by the source photo resolution (low-res photos zoom less).

## محرك 3D (studio-v3)
- الاستوديو الآن مشهد ثلاثي الأبعاد حقيقي (WebGL2 shader مكتوب يدوياً، بدون Three.js وبدون أي مكتبة جديدة): كاميرا منظورية، أرضية/جدار/منصة، خامات إجرائية، ظل مساحي لين، انعكاس فريزنل، حبيبات 1.2% فقط.
- يعمل على جهاز المستخدم (GPU الجهاز) — لا GPU سحابي ولا خدمة مدفوعة. السيرفر لا يملك GPU، لذلك صورة السيرفر المحفوظة في قاعدة البيانات تبقى بتصميم v2 (Canvas)، والصورة المعروضة/المحفوظة من الجهاز تكون 3D عند دعم WebGL2، وإلا تُستخدم صورة السيرفر.
- المنتج «لوح» ثنائي الأبعاد واقف في مشهد ثلاثي الأبعاد: لا يمكن تدويره حقيقياً (لا توجد جوانب خلفية في الصورة).
- لم يُختبر على آيفون حقيقي؛ الاختبار تم في Chrome بمحاكي GPU برمجي (SwiftShader): فيديو 1080×1080 MP4 تم تسجيله فعلاً لكن بمعدل ~12 إطار/ث بسبب المحاكاة البرمجية. على GPU حقيقي المتوقع أسرع، والجهاز البطيء ينزل تلقائياً بالدقة.
- `cut_mode: "original"` يبقي الصورة الأصلية كاملة بلا قص.

## studio-v3.2 — التشخيص والدقة
- الملف النهائي يبقى 1080 ما أمكن؛ الجهاز البطيء يخفض أولاً عمق حساب المشهد (دقة الرسم الداخلية وعينات الظل) ثم الدقة فقط إن لزم.
- تظهر تحت الصورة والفيديو معلومات: المحرك الفعلي، GPU، أبعاد الملف المقروءة من الملف نفسه، fps، ومستوى الجودة، وسبب أي مسار احتياطي (أحمر عند الرجوع للمحرك القديم).
- الموسيقى والمؤثرات اختيارية ومولّدة برمجياً (WebAudio) فلا توجد ملفات أو ترخيص. الصوت لم يُختبر على iOS الحقيقي.
