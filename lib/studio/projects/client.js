"use client";
/* عميل مشاريع الاستوديو (المتصفح): بصمة SHA-256 + رفع مباشر بروابط موقّعة (لا يمر الفيديو عبر دوال Vercel) + قائمة/حذف. */
import { createClient } from "../../supabase/client";

export async function sha256Hex(blob) {
  const buf = await blob.arrayBuffer(); const d = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function api(method, body, qs = "") {
  const r = await fetch("/api/studio/projects" + qs, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok || !j.success) { const e = new Error(j.code || "request_failed"); e.code = j.code; e.max = j.max; throw e; } return j;
}
export const listProjects = () => api("GET");
export const deleteProject = (id) => api("DELETE", null, `?id=${encodeURIComponent(id)}`);
/** يرسم لقطة المنتج المقصوصة (شفافة) PNG بحد أقصى 1600px ≤ الحد (تصغير تدريجي إن لزم) */
export async function snapshotBlob(bitmap, maxBytes = 1.5 * 1048576) {
  for (const cap of [1600, 1280, 1024, 800]) {
    const sc = Math.min(1, cap / Math.max(bitmap.width, bitmap.height)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(bitmap.width * sc)); c.height = Math.max(1, Math.round(bitmap.height * sc));
    c.getContext("2d").drawImage(bitmap, 0, 0, c.width, c.height);
    const b = await new Promise((res) => c.toBlob(res, "image/png")); c.width = 0; if (b && b.size <= maxBytes) return b;
  }
  throw new Error("src_too_large");
}
/** يحفظ فيديو + مصغّرة + لقطة منتج + إعدادات. الرفع يتم أولاً بمسارات جديدة، ولا يُحذف القديم إلا بعد نجاح التثبيت (يقرره الخادم). onStep(0..2) */
async function saveOnce({ video, thumb, src, project, replaceId = null, onStep = () => {} }) {
  onStep(0); const [sha, srcSha] = await Promise.all([sha256Hex(video), sha256Hex(src)]);
  const init = await api("POST", { action: "init", project, sha256: sha, src_sha256: srcSha, video_bytes: video.size, thumb_bytes: thumb.size, src_bytes: src.size, replace_id: replaceId });
  if (init.duplicate) return { id: init.id, duplicate: true };
  onStep(1); const st = createClient().storage.from(init.bucket), blobs = { video: [video, "video/mp4"], thumb: [thumb, "image/jpeg"], src: [src, "image/png"] };
  for (const [k, u] of Object.entries(init.upload)) {
    let last = null; for (let a = 0; a < 3; a++) { const { error } = await st.uploadToSignedUrl(u.path, u.token, blobs[k][0], { contentType: blobs[k][1], upsert: k === "src" }); if (!error) { last = null; break; } last = error; await new Promise((r) => setTimeout(r, 800 * (a + 1))); }
    if (last) throw new Error("upload_failed"); // الخادم يكنس الملفات اليتيمة؛ المشروع القديم لم يُمس
  }
  onStep(2); let fin, last; // التثبيت idempotent على الخادم: إعادته بعد انقطاع الاتصال آمنة ولا تنشئ مشروعاً ثانياً
  for (let a = 0; a < 4 && !fin; a++) { try { fin = await api("POST", { action: "finalize", id: init.id, project, sha256: sha, src_sha256: srcSha, replace_id: replaceId }); } catch (e) { if (e.code && e.code !== "server_error") throw e; last = e; await new Promise((r) => setTimeout(r, 1000 * (a + 1))); } }
  if (!fin) throw last || new Error("request_failed");
  return { id: fin.id, warn: fin.warn };
}
export async function saveProject(args) {
  try { return await saveOnce(args); }
  catch (e) { if (e.code === "files_missing") return saveOnce(args); throw e; } // تزامن مع إطلاق لقطة مشتركة: إعادة واحدة ترفعها من جديد
}
