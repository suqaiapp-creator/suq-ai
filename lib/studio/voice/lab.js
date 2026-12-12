/* وضع المختبر: الأصوات غير المعتمدة تظهر للسوبر أدمن فقط، وفي بيئات غير الإنتاج فقط، وبعد VOICE_LAB=1 صريح. */
export function labAllowed({ voiceLab, vercelEnv, isSuperAdmin }) {
  if (voiceLab !== "1") return false;                 // لا يعمل إلا بتفعيل صريح
  if (vercelEnv === "production") return false;       // يُتجاهل حتى لو وُضع بالخطأ في الإنتاج
  return isSuperAdmin === true;                        // ولا يراه إلا السوبر أدمن
}
