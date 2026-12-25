/*
 * منطق حفظ/قراءة/حذف مشاريع التاجر. كل عملية تبدأ من المستخدم المسجَّل → محله (owner_id) ولا تقبل shop_id من العميل.
 * admin = عميل الخدمة (يُمرَّر للاختبار بنسخة وهمية). التخزين خاص: العرض بروابط موقّعة مؤقتة فقط.
 * السلطة النهائية في قاعدة البيانات: دوال zahla_studio_commit/remove (docs/IM3-DB-SETUP.sql) تعمل بقفل لكل محل داخل معاملة واحدة
 * (فحص الحصة + الإدراج + حذف المستبدَل)، فلا يمكن تجاوز الحصة بالتزامن. هنا تحقق مسبق للتجربة + إدارة الملفات.
 */
import { BUCKET, KIND, LIMITS, sanitizeProject, packPrompt, parsePrompt, projectPaths, srcPath, okPath, sniff, checkQuota, validSha, isUuid, usage } from "./model.js";

const err = (code, status = 400, extra = {}) => ({ ok: false, status, code, ...extra });
const st = (admin) => admin.storage.from(BUCKET);
const marker = (p) => `private://${BUCKET}/${p}`; // قيمة وصفية في ad_videos؛ الرابط الحقيقي يُوقَّع عند القراءة
const STATUS = { too_many_projects: 413, storage_full: 413, product_not_yours: 403, forbidden: 403, not_found: 404, invalid_project: 400, invalid_size: 400, invalid_hash: 400, invalid_path: 400 };
async function rpc(admin, fn, args) { const { data, error } = await admin.rpc(fn, args); if (error || data === null || data === undefined) throw new Error("rpc_failed"); return data; }
export async function shopOf(admin, userId) {
  const { data } = await admin.from("shops").select("id").eq("owner_id", userId).maybeSingle();
  return data?.id || null;
}
async function rowsOf(admin, shopId) {
  const { data, error } = await admin.from("ad_videos").select("id, product_id, title, format, duration_seconds, video_url, thumbnail_url, prompt, created_at").eq("shop_id", shopId).eq("mode", KIND).order("created_at", { ascending: true });
  if (error) throw new Error("list_failed");
  return data || [];
}
/** ملفات المشروع المقبولة فقط (مسارات بالشكل المتوقع داخل مجلد هذا المحل) */
const filesOf = (shopId, p) => ["video", "thumb", "src"].map((k) => (okPath(shopId, k, p?.files?.[k]) ? p.files[k] : null)).filter(Boolean);
const srcUsedBy = (rows, sha, exceptId) => rows.some((r) => r.id !== exceptId && parsePrompt(r.prompt)?.src?.sha256 === sha);

/** يقرأ أول بايتات الملف من التخزين عبر رابط موقّع قصير (لفحص المحتوى الفعلي) */
async function headBytes(admin, path) {
  const { data } = await st(admin).createSignedUrl(path, 60); if (!data?.signedUrl) return null;
  const res = await fetch(data.signedUrl, { headers: { Range: "bytes=0-31" } }); if (!res.ok) return null;
  const rd = res.body.getReader(), { value } = await rd.read(); rd.cancel().catch(() => {}); return value || null;
}
async function sizeOf(admin, path) {
  const dir = path.slice(0, path.lastIndexOf("/")), name = path.split("/").pop();
  const { data } = await st(admin).list(dir, { search: name }); const f = (data || []).find((x) => x.name === name);
  return Number(f?.metadata?.size ?? 0);
}
const fileTime = (f) => Math.max(new Date(f.updated_at || 0).getTime(), new Date(f.created_at || 0).getTime());
/** ملفات في مجلدات المحل غير مرتبطة بأي مشروع: {path,size,time} */
async function unreferenced(admin, shopId, rows) {
  const keep = new Set(rows.flatMap((r) => filesOf(shopId, parsePrompt(r.prompt)))), out = [];
  for (const dir of [`studio/${shopId}`, `studio/${shopId}/src`, `studio/${shopId}/trash`]) {
    const { data } = await st(admin).list(dir, { limit: 200 });
    for (const f of data || []) { if (!f.metadata) continue; const path = `${dir}/${f.name}`; if (!keep.has(path)) out.push({ path, trash: dir.endsWith("/trash"), size: Number(f.metadata.size || 0), time: dir.endsWith("/trash") ? Number(/-(\d+)\.png$/.exec(f.name)?.[1] || 0) : fileTime(f) }); }
  }
  return out;
}
/** كنس اليتامى: غير مرتبط بأي مشروع + أقدم من ساعة (آخر رفع/تعديل)، ولقطات السلة أقدم من 7 أيام (وقت النقل) + إعادة قراءة المشاريع قبل الحذف مباشرة */
async function sweepOrphans(admin, shopId, rows) {
  const now = Date.now(), cand = (await unreferenced(admin, shopId, rows)).filter((f) => f.time < now - (f.trash ? LIMITS.trashAgeMs : LIMITS.orphanAgeMs));
  if (!cand.length) return 0;
  const keep = new Set((await rowsOf(admin, shopId)).flatMap((r) => filesOf(shopId, parsePrompt(r.prompt)))), dead = cand.map((f) => f.path).filter((p) => !keep.has(p));
  if (dead.length) await st(admin).remove(dead);
  return dead.length;
}
/**
 * إطلاق لقطة مشتركة لم يعد يستخدمها أي مشروع، بلا سباق مع حفظ متزامن: ننقلها لسلة المحذوفات (لا نحذفها)،
 * ثم نعيد فحص المراجع؛ إن ظهر مشروع جديد يستخدمها تُعاد لمكانها. والحفظ يتحقق من وجودها بعد تثبيته ويتراجع إن غابت.
 * (إما يرى الحفظ الملف غائباً فيتراجع، أو ترى هذه الدالة مرجعه فتعيد الملف.) وإلا يكنسها الكنس بعد ساعة.
 */
async function releaseSrc(admin, shopId, sha, path) {
  if (!sha || !okPath(shopId, "src", path)) return;
  const trash = `studio/${shopId}/trash/${sha}-${Date.now()}.png`;
  const { error } = await st(admin).move(path, trash); if (error) return;
  let refs = 0; try { refs = await rpc(admin, "zahla_studio_src_refs", { p_shop: shopId, p_sha: sha, p_exclude: null }); } catch { refs = 1; } // عند الشك: نُعيدها
  if (Number(refs) > 0) await st(admin).move(trash, path);
}

/** إن غابت لقطة مشروع عن مسارها وكانت في السلة: تُعاد (الحفاظ على هوية الإعلان القديم) */
async function restoreSrc(admin, shopId, sha) {
  if (!validSha(sha)) return false;
  const { data } = await st(admin).list(`studio/${shopId}/trash`, { search: sha }); const f = (data || []).filter((x) => x.name.startsWith(sha + "-")).sort((a, b) => b.name.localeCompare(a.name))[0];
  if (!f) return false; const { error } = await st(admin).move(`studio/${shopId}/trash/${f.name}`, srcPath(shopId, sha)); return !error;
}

export async function listProjects(admin, userId) {
  const shopId = await shopOf(admin, userId); if (!shopId) return err("no_shop", 404);
  const rows = await rowsOf(admin, shopId); try { await sweepOrphans(admin, shopId, rows); } catch { /* best-effort */ }
  const parsed = rows.map((r) => ({ r, p: parsePrompt(r.prompt) })).filter((x) => x.p).reverse();
  for (const { p } of parsed) { if (p.src?.sha256 && okPath(shopId, "src", p.files?.src) && (await sizeOf(admin, p.files.src)) <= 0) await restoreSrc(admin, shopId, p.src.sha256).catch(() => {}); } // لقطة غابت: نعيدها من السلة إن وُجدت
  const paths = [...new Set(parsed.flatMap((x) => filesOf(shopId, x.p)))], urls = new Map();
  if (paths.length) { const { data } = await st(admin).createSignedUrls(paths, LIMITS.signedTtl); for (const d of data || []) if (d.signedUrl) urls.set(d.path, d.signedUrl); }
  const u = (k, p) => (okPath(shopId, k, p.files?.[k]) ? urls.get(p.files[k]) || null : null);
  const items = parsed.map(({ r, p }) => ({ id: r.id, title: r.title, created_at: r.created_at, project: p, video_url: u("video", p), thumbnail_url: u("thumb", p), src_url: u("src", p), src_missing: !u("src", p) }));
  return { ok: true, items, usage: usage(rows), limits: { maxProjects: LIMITS.maxProjects, maxTotalBytes: LIMITS.maxTotalBytes } };
}

/** الخطوة 1: فحص الحصة + منع التكرار + روابط رفع موقّعة لمسارات المحل فقط (لقطة المنتج لا تُرفع إن كانت موجودة) */
export async function initSave(admin, userId, body) {
  const shopId = await shopOf(admin, userId); if (!shopId) return err("no_shop", 404);
  const project = sanitizeProject(body?.project); if (!project || !project.product.id) return err("invalid_project"); // product_id إلزامي في الجدول
  const videoBytes = Number(body?.video_bytes), thumbBytes = Number(body?.thumb_bytes), srcBytes = Number(body?.src_bytes), sha = String(body?.sha256 || "").toLowerCase(), srcSha = String(body?.src_sha256 || "").toLowerCase();
  if (!validSha(sha) || !validSha(srcSha)) return err("invalid_hash");
  if (!(srcBytes > 0)) return err("invalid_src");
  const { data: pr } = await admin.from("products").select("id, shop_id").eq("id", project.product.id).maybeSingle(); if (!pr || pr.shop_id !== shopId) return err("product_not_yours", 403);
  const rows = await rowsOf(admin, shopId), replaceId = body?.replace_id ? String(body.replace_id) : null;
  let replaceRow = null; if (replaceId) { if (!isUuid(replaceId)) return err("invalid_id"); replaceRow = rows.find((r) => r.id === replaceId); if (!replaceRow) return err("not_found", 404); }
  const same = rows.map((r) => ({ r, p: parsePrompt(r.prompt) })).find((x) => x.p && x.p.sha256 === sha && x.p.src?.sha256 === srcSha);
  if (same && (!replaceRow || same.r.id !== replaceRow.id)) return { ok: true, duplicate: true, id: same.r.id };
  const q = checkQuota(rows, { videoBytes, thumbBytes, srcBytes, srcSha, seconds: project.seconds }, replaceRow?.id);
  if (!q.ok) return err(q.code, 413, { max: q.max, used: q.used });
  // سقف الملفات المرفوعة غير المثبّتة (init متكرر بدون finalize): يُقيّد تراكم اليتامى خلال الساعة قبل أن يكنسها الكنس
  const pending = (await unreferenced(admin, shopId, rows)).filter((f) => !f.trash).reduce((s, f) => s + f.size, 0); if (pending > LIMITS.maxPendingBytes) return err("upload_busy", 429);
  const id = crypto.randomUUID(), paths = projectPaths(shopId, id), reuseSrc = srcUsedBy(rows, srcSha, null), want = { video: paths.video, thumb: paths.thumb, ...(reuseSrc ? {} : { src: srcPath(shopId, srcSha) }) }, upload = {};
  for (const [k, path] of Object.entries(want)) { const { data, error } = await st(admin).createSignedUploadUrl(path, { upsert: k === "src" }); if (error || !data?.token) return err("upload_url_failed", 500); upload[k] = { path, token: data.token }; }
  return { ok: true, id, bucket: BUCKET, upload, src_reused: reuseSrc, used: q.used };
}

/** الخطوة 2: تحقق من الملفات (وجود + حجم فعلي + محتوى فعلي) → تثبيت ذري في قاعدة البيانات → ثم فقط حذف القديم */
export async function finalizeSave(admin, userId, body, deps = {}) {
  const head = deps.head || ((p) => headBytes(admin, p));
  const shopId = await shopOf(admin, userId); if (!shopId) return err("no_shop", 404);
  const id = String(body?.id || ""); if (!isUuid(id)) return err("invalid_id");
  const project = sanitizeProject(body?.project); if (!project || !project.product.id) return err("invalid_project");
  const sha = String(body?.sha256 || "").toLowerCase(), srcSha = String(body?.src_sha256 || "").toLowerCase(); if (!validSha(sha) || !validSha(srcSha)) return err("invalid_hash");
  const rows = await rowsOf(admin, shopId), replaceId = body?.replace_id ? String(body.replace_id) : null, replaceRow = replaceId ? rows.find((r) => r.id === replaceId) : null;
  const paths = { ...projectPaths(shopId, id), src: srcPath(shopId, srcSha) };
  const done = rows.find((r) => parsePrompt(r.prompt)?.files?.video === paths.video); if (done) return { ok: true, id: done.id, replayed: true }; // idempotent: إعادة الطلب بعد انقطاع الاتصال لا تنشئ مشروعاً ثانياً
  if (replaceId && !replaceRow) return err("not_found", 404);
  const reuse = srcUsedBy(rows, srcSha, null);
  const dropNew = () => st(admin).remove([paths.video, paths.thumb]).catch(() => {}); // لقطة المنتج لا تُحذف عند الفشل (مشتركة؛ يكنسها الكنس إن يتيمت)
  if (reuse && (await sizeOf(admin, paths.src)) <= 0) await restoreSrc(admin, shopId, srcSha).catch(() => {}); // لقطة مشتركة غابت: من السلة قبل أي رفض
  const sizes = { video: await sizeOf(admin, paths.video), thumb: await sizeOf(admin, paths.thumb), src: await sizeOf(admin, paths.src) };
  if (!sizes.video || !sizes.thumb || !sizes.src) { await dropNew(); return err("files_missing", 409); }
  const q = checkQuota(rows, { videoBytes: sizes.video, thumbBytes: sizes.thumb, srcBytes: sizes.src, srcSha, seconds: project.seconds }, replaceRow?.id);
  if (!q.ok) { await dropNew(); return err(q.code, 413, { max: q.max }); }
  for (const [k, p] of [["video", paths.video], ["thumb", paths.thumb], ...(reuse ? [] : [["src", paths.src]])]) { if (!sniff(k, await head(p))) { await dropNew(); return err("invalid_file_type", 415); } }
  const prompt = packPrompt(project, { sha256: sha, bytes: { video: sizes.video, thumb: sizes.thumb }, src: { sha256: srcSha, bytes: sizes.src }, files: paths });
  if (prompt.length > LIMITS.maxPromptChars) { await dropNew(); return err("project_too_large", 413); }
  const row = { product_id: project.product.id, title: project.title || "إعلان", format: project.format, duration_seconds: Math.round(project.seconds), video_url: marker(paths.video), thumbnail_url: marker(paths.thumb), prompt };
  let r; try { r = await rpc(admin, "zahla_studio_commit", { p_shop: shopId, p_owner: userId, p_row: row, p_replace: replaceRow?.id || null, p_max_projects: LIMITS.maxProjects, p_max_bytes: LIMITS.maxTotalBytes }); } catch { await dropNew(); return err("save_failed", 500); }
  if (!r.ok) { await dropNew(); return err(r.code || "save_failed", STATUS[r.code] || 500, { max: r.code === "storage_full" ? LIMITS.maxTotalBytes : undefined }); }
  // اللقطة المشتركة قد تكون أُطلقت بالتزامن مع تثبيتنا. لا نتراجع (قد يكون القديم استُبدل في نفس المعاملة)؛ المشروع محفوظ والفيديو سليم،
  // وتُعلَّم اللقطة مفقودة (src_missing) فتعيد الواجهة القص من المنتج وتنبّه التاجر؛ وإعادة الحفظ ترفعها من جديد.
  let warn = (await sizeOf(admin, paths.src)) > 0 || (await restoreSrc(admin, shopId, srcSha).catch(() => false)) ? null : "snapshot_missing";
 const old = (r.old_files || []).filter((p) => okPath(shopId, p.endsWith(".mp4") ? "video" : "thumb", p));
  if (old.length) await st(admin).remove(old).catch(() => { warn = "old_files_pending"; }); // إن فشل: يكنسها الكنس لاحقاً
  if (r.old_src && r.old_sha !== srcSha) await releaseSrc(admin, shopId, r.old_sha, r.old_src).catch(() => {});
  return { ok: true, id: r.id, ...(warn ? { warn } : {}) };
}

export async function removeProject(admin, userId, id) {
  const shopId = await shopOf(admin, userId); if (!shopId) return err("no_shop", 404);
  if (!isUuid(id)) return err("invalid_id");
  let r; try { r = await rpc(admin, "zahla_studio_remove", { p_shop: shopId, p_owner: userId, p_id: id }); } catch { return err("delete_failed", 500); }
  if (!r.ok) return err(r.code || "delete_failed", STATUS[r.code] || 500);
  const files = (r.old_files || []).filter((p) => okPath(shopId, p?.endsWith(".mp4") ? "video" : "thumb", p)); // الصف حُذف أولاً؛ إن بقي ملف يكنسه الكنس
  if (files.length) await st(admin).remove(files).catch(() => {});
  if (r.old_src) await releaseSrc(admin, shopId, r.old_sha, r.old_src).catch(() => {});
  return { ok: true };
}
