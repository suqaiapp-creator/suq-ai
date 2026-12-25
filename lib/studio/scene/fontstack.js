// مصدر واحد لخطوط الهويات: السيرفر (PNG/MP4 من السيرفر) والمتصفح (المعاينة والفيديو المصدَّر) يستخدمان نفس الملفات ونفس أسماء العائلات ونفس ترتيب البدائل.
// كل الخطوط ثابتة (غير متغيرة) كي يطابق الوزن في @napi-rs/canvas وفي المتصفح؛ الخط المتغير كان يُرسم بوزنه الافتراضي (Thin) على السيرفر.
export const TPL_FONT_FILES = [
  ["Amiri-Bold.ttf", "ZahlaAmiri"], ["Tajawal-ExtraBold.ttf", "ZahlaTajawal"], ["Tajawal-Medium.ttf", "ZahlaTajawalMd"],
  ["ArchivoBlack-Regular.ttf", "ZahlaArchivo"], ["Orbitron-Bold.ttf", "ZahlaOrbitron"], ["Cinzel-Bold.ttf", "ZahlaCinzel"], ["Montserrat-Bold.ttf", "ZahlaMontserrat"],
];
// اللاتيني أولاً ثم العربي: كل خط يخدم هوية القالب
export const FACE_STACKS = {
  serif: '"ZahlaCinzel","ZahlaAmiri","ZahlaArabicBold","ZahlaEnglishBold",serif',
  modern: '"ZahlaMontserrat","ZahlaTajawal","ZahlaArabicBold","ZahlaEnglishBold",sans-serif',
  display: '"ZahlaArchivo","ZahlaTajawal","ZahlaArabicBold",sans-serif',
  tech: '"ZahlaOrbitron","ZahlaTajawal","ZahlaArabicBold",sans-serif',
};
