/*
 * تخزين نماذج الصوت على جهاز المستخدم: تنزيل مع تقدم، تحقق SHA-256، حفظ في Cache Storage، حذف.
 * المفتاح = بصمة الملف (وليس الرابط): تغيير الرابط لا يعيد التنزيل، وتغيير المحتوى يفرضه.
 * لا يُحمَّل شيء إلا عند طلب صوت بعينه (loadVoiceFiles)، ولا تُحمَّل كل النماذج معاً.
 */
const CACHE = "zahla-voice-models-v1";
const keyFor = (sha) => `https://zahla.invalid/voice-model/${sha}`;

export const voiceFiles = (voice) => (Array.isArray(voice?.files) ? voice.files : []);
export const voiceBytes = (voice) => voiceFiles(voice).reduce((a, f) => a + (f.bytes || 0), 0);
export const fmtMB = (b) => (b >= 1e6 ? `${(b / 1e6).toFixed(b >= 1e8 ? 0 : 1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

export async function sha256Hex(buf) {
  const d = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, "0")).join("");
}
async function cache() { try { return typeof caches !== "undefined" ? await caches.open(CACHE) : null; } catch { return null; } }

/** هل كل ملفات الصوت محفوظة على الجهاز؟ (بدون قراءتها) */
export async function cachedState(voice) {
  const c = await cache(); const files = voiceFiles(voice);
  if (!c || !files.length) return { cached: false, bytes: 0 };
  let ok = 0, bytes = 0;
  for (const f of files) { if (await c.match(keyFor(f.sha256))) { ok++; bytes += f.bytes || 0; } }
  return { cached: ok === files.length, partial: ok > 0 && ok < files.length, bytes };
}

async function download(url, expected, onChunk, signal) {
  const res = await fetch(url, { signal, credentials: "omit", redirect: "follow", cache: "no-store" });
  if (!res.ok) throw new Error(`download_failed_${res.status}`);
  if (!res.body) { const b = new Uint8Array(await res.arrayBuffer()); onChunk(b.length); return b; }
  const reader = res.body.getReader(); let buf = new Uint8Array(Math.max(expected || 0, 1024)), n = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    if (n + value.length > buf.length) { const g = new Uint8Array(Math.max(buf.length * 2, n + value.length)); g.set(buf.subarray(0, n)); buf = g; }
    buf.set(value, n); n += value.length; onChunk(value.length);
  }
  return buf.slice(0, n);
}

/**
 * يرجع { [role]: ArrayBuffer } بعد التحقق من الحجم والبصمة.
 * onProgress({ loaded, total, file, phase: "download"|"verify"|"cache" })
 * يُرجع أيضاً notCached=true إن تعذّر الحفظ المحلي (مساحة/وضع خاص) فيعمل للجلسة الحالية فقط.
 */
export async function loadVoiceFiles(voice, { onProgress = () => {}, signal } = {}) {
  const files = voiceFiles(voice); if (!files.length) throw new Error("no_files");
  const total = voiceBytes(voice) || 1; let loaded = 0; const out = {}; let notCached = false;
  const c = await cache();
  for (const f of files) {
    if (!/^[0-9a-f]{64}$/.test(f.sha256 || "")) throw new Error("missing_sha256");
    let data = null;
    const hit = c ? await c.match(keyFor(f.sha256)) : null;
    if (hit) {
      onProgress({ loaded, total, file: f.role, phase: "verify" });
      const ab = await hit.arrayBuffer();
      if ((await sha256Hex(ab)) === f.sha256) { data = ab; loaded += f.bytes || ab.byteLength; }
      else { await c.delete(keyFor(f.sha256)); }   // ملف تالف محلياً: يُحذف ويُعاد تنزيله
    }
    if (!data) {
      const base = loaded;
      const u8 = await download(f.url, f.bytes, (d) => { loaded += d; onProgress({ loaded, total, file: f.role, phase: "download" }); }, signal);
      loaded = base + u8.length;
      onProgress({ loaded, total, file: f.role, phase: "verify" });
      if (f.bytes && u8.length !== f.bytes) throw new Error("integrity_size_mismatch");
      if ((await sha256Hex(u8)) !== f.sha256) throw new Error("integrity_hash_mismatch");
      data = u8.buffer.byteLength === u8.length ? u8.buffer : u8.slice().buffer;
      if (c) { try { onProgress({ loaded, total, file: f.role, phase: "cache" }); await c.put(keyFor(f.sha256), new Response(data.slice(0), { headers: { "content-type": "application/octet-stream" } })); } catch { notCached = true; } }
      else notCached = true;
    }
    out[f.role] = data;
  }
  try { navigator.storage?.persist?.(); } catch { /* اختياري */ }
  onProgress({ loaded: total, total, file: "", phase: "done" });
  return { files: out, notCached };
}

export async function deleteVoiceFiles(voice) {
  const c = await cache(); if (!c) return 0; let n = 0;
  for (const f of voiceFiles(voice)) if (await c.delete(keyFor(f.sha256))) n++;
  return n;
}
/** يحذف من الجهاز ملفات الإصدارات القديمة/المسحوبة: كل ما ليس بصمته ضمن ملفات الكتالوج الحالي. لا يلمس شيئاً إن كان الكتالوج فارغاً. */
export async function pruneStaleFiles(voices) {
  const c = await cache(); if (!c) return 0;
  const keep = new Set(); for (const v of voices || []) for (const f of voiceFiles(v)) if (f.sha256) keep.add(keyFor(f.sha256));
  if (!keep.size) return 0;
  let n = 0; for (const req of await c.keys()) if (!keep.has(req.url) && await c.delete(req)) n++;
  return n;
}
export async function clearAllVoiceFiles() { try { return await caches.delete(CACHE); } catch { return false; } }
export async function storageEstimate() { try { const e = await navigator.storage.estimate(); return { usage: e.usage || 0, quota: e.quota || 0 }; } catch { return null; } }
