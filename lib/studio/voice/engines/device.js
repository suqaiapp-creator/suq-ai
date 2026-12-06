/* فحص توافق الجهاز قبل تنزيل صوت: لا نعد بما لم يُختبر، ونعرض سبب الرفض بوضوح. */
export function deviceInfo() {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && typeof navigator !== "undefined" && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  return { ios, android, desktop: !ios && !android, memGB: typeof navigator !== "undefined" ? navigator.deviceMemory || null : null, wasm: typeof WebAssembly === "object", worker: typeof Worker === "function", cache: typeof caches !== "undefined", crypto: typeof crypto !== "undefined" && !!crypto.subtle };
}
/** @returns {{ok:boolean, reason?:string, warn?:string}} */
export function checkVoiceDevice(voice, info = deviceInfo()) {
  if (!info.wasm) return { ok: false, reason: "wasm_unsupported" };
  if (!info.worker) return { ok: false, reason: "worker_unsupported" };
  if (!info.crypto) return { ok: false, reason: "secure_context_required" };
  if (voice?.min_ram_mb && info.memGB && info.memGB * 1024 < voice.min_ram_mb) return { ok: false, reason: "low_memory" };
  const kind = info.ios ? "ios" : info.android ? "android" : "desktop";
  const st = voice?.supported_devices?.[kind];
  if (st === "unsupported") return { ok: false, reason: "device_unsupported" };
  if (st !== "tested") return { ok: true, warn: `${kind}_untested` };
  return { ok: true };
}
export const REASONS = {
  wasm_unsupported: ["المتصفح لا يدعم WebAssembly.", "This browser does not support WebAssembly."],
  worker_unsupported: ["المتصفح لا يدعم Web Workers.", "This browser does not support Web Workers."],
  secure_context_required: ["يلزم اتصال آمن (https).", "A secure (https) connection is required."],
  low_memory: ["ذاكرة الجهاز لا تكفي لهذا الصوت.", "This device does not have enough memory for this voice."],
  device_unsupported: ["هذا الصوت غير مدعوم على جهازك.", "This voice is not supported on your device."],
  ios_untested: ["لم يُختبر هذا الصوت على آيفون بعد.", "This voice has not been tested on iPhone yet."],
  android_untested: ["لم يُختبر هذا الصوت على أندرويد بعد.", "This voice has not been tested on Android yet."],
  desktop_untested: ["لم يُختبر هذا الصوت على الكمبيوتر بعد.", "This voice has not been tested on desktop yet."],
  integrity_hash_mismatch: ["فشل التحقق من سلامة ملف الصوت. لم يُستخدم.", "Voice file integrity check failed. It was not used."],
  integrity_size_mismatch: ["حجم ملف الصوت غير مطابق. لم يُستخدم.", "Voice file size mismatch. It was not used."],
  missing_sha256: ["بصمة الملف غير موجودة في الكتالوج.", "File fingerprint missing in the catalog."],
  engine_unavailable: ["محرك هذا الصوت غير متاح.", "This voice's engine is not available."],
};
export const reasonText = (code, lang = "ar") => (REASONS[code] || [String(code), String(code)])[lang === "en" ? 1 : 0];
