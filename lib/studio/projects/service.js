/*
 * منطق حفظ/قراءة/حذف مشاريع التاجر. كل عملية تبدأ من المستخدم المسجَّل → محله (owner_id) ولا تقبل shop_id من العميل.
 * admin = عميل الخدمة (يُمرَّر للاختبار بنسخة وهمية). التخزين خاص: العرض بروابط موقّعة مؤقتة فقط.
 */
import { BUCKET, KIND, LIMITS, sanitizeProject, packPrompt, parsePrompt, projectPaths, srcPath, sniff, ownsPath, checkQuota, validSha, isUuid, usage } from "./model.js";

const err = (code, status = 400, extra = {}) => ({ ok: false, status, code, ...extra });
const st = (admin) => admin.storage.from(BUCKET);
const marker = (p) => `private://${BUCKET}/${p}`; // قيمة وصفية في ad_videos؛ الرابط الحقيقي يُوقَّع عند القراءة
export async function shopOf(admin, userId) {
  const { data } = await admin.from("shops").select("id").eq("owner_id", userId).maybeSingle();
  return data?.id || null;
}
async function rowsOf(admin, shopId) {
  const { data, error } = await admin.from("ad_videos").select("id, product_id, title, format, duration_seconds, video_url, thumbnail_url, prompt, created_at").eq("shop_id", shopId).eq("mode", KIND).order("created_at", { ascending: true });
  if (error) throw new Error("list_failed");
  return data || [];
}
const filesOf = (p) => [p?.files?.video, p?.files?.thumb, p?.files?.src].filter(Boolean);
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
/** يكنس ملفات لم يُنشأ لها صف (رفع انقطع/فشل). الشروط: لا يرتبط بأي مشروع، وآخر تعديل/رفع للملف قبل أكثر من ساعة (upsert يحدّث updated_at فيحمي لقطة قيد الاستخدام)، وإعادة قراءة المشاريع قبل الحذف مباشرة */
async function sweepOrphans(admin, shopId, rows) {
  const keepOf = (rs) => new Set(rs.flatMap((r) => filesOf(parsePrompt(r.prompt)))), keep = keepOf(rows), old = Date.now() - LIMITS.orphanAgeMs, cand = [];
  for (const dir of [`studio/${shopId}`, `studio/${shopId}/src`]) {
    const { data } = await st(admin).list(dir, { limit: 200 });
    for (const f of data || []) { if (!f.metadata) continue; const p = `${dir}/${f.name}`, t = Math.max(new Date(f.updated_at || 0).getTime(), new Date(f.created_at || 0).getTime()); if (!keep.has(p) && t < old) cand.push(p); }
  }
  if (!cand.length) return 0;
  const fresh = keepOf(await rowsOf(admin, shopId)), dead = cand.filter((p) => !fresh.has(p));
  if (dead.length) await st(admin).remove(dead);
  return dead.length;
}

export async function listProjects(admin, userId) {
  const shopId = await shopOf(admin, userId); if (!shopId) return err("no_shop", 404);
  const rows = await rowsOf(admin, shopId); try { await sweepOrphans(admin, shopId, rows); } catch { /* best-effort */ }
  const parsed = rows.map((r) => ({ r, p: parsePrompt(r.prompt) })).filter((x) => x.p).reverse();
  const paths = [...new Set(parsed.flatMap((x) => filesOf(x.p)))], urls = new Map();
  if (paths.length) { const { data } = await st(admin).createSignedUrls(paths, LIMITS.signedTtl); for (const d of data || []) if (d.signedUrl) urls.set(d.path, d.signedUrl); }
  const items = parsed.map(({ r, p }) => ({ id: r.id, title: r.title, created_at: r.created_at, project: p, video_url: urls.get(p.files?.video) || null, thumbnail_url: urls.get(p.files?.thumb) || null, src_url: urls.get(p.files?.src) || null, src_missing: !urls.get(p.files?.src) }));
  return { ok: true, items, usage: usage(rows), limits: { maxProjects: LIMITS.maxProjects, maxTotalBytes: LIMITS.maxTotalBytes } };
}

/** الخطوة 1: فحص الحصة + منع التكرار + روابط رفع موقّعة لمسارات المحل فقط (لقطة المنتج لا تُرفع إن كانت موجودة) */
export async function initSave(admin, userId, body) {
  const shopId = await shopOf(admin, userId); if (!shopId) return err("no_shop", 404);
  const project = sanitizeProject(body?.project); if (!project) return err("invalid_project");
  const videoBytes = Number(body?.video_bytes), thumbBytes = Number(body?.thumb_bytes), srcBytes = Number(body?.src_bytes), sha = String(body?.sha256 || "").toLowerCase(), srcSha = String(body?.src_sha256 || "").toLowerCase();
  if (!validSha(sha) || !validSha(srcSha)) return err("invalid_hash");
  if (!(srcBytes > 0)) return err("invalid_src");
  if (project.product.id) { const { data: pr } = await admin.from("products").select("id, shop_id").eq("id", project.product.id).maybeSingle(); if (!pr || pr.shop_id !== shopId) return err("product_not_yours", 403); }
  const rows = await rowsOf(admin, shopId), replaceId = body?.replace_id ? String(body.replace_id) : null;
  let replaceRow = null; if (replaceId) { if (!isUuid(replaceId)) return err("invalid_id"); replaceRow = rows.find((r) => r.id === replaceId); if (!replaceRow) return err("not_found", 404); }
  const same = rows.map((r) => ({ r, p: parsePrompt(r.prompt) })).find((x) => x.p && x.p.sha256 === sha && x.p.src?.sha256 === srcSha);
  if (same && (!replaceRow || same.r.id !== replaceRow.id)) return { ok: true, duplicate: true, id: same.r.id };
  const q = checkQuota(rows, { videoBytes, thumbBytes, srcBytes, srcSha, seconds: project.seconds }, replaceRow?.id);
  if (!q.ok) return err(q.code, 413, { max: q.max, used: q.used });
  const id = crypto.randomUUID(), paths = projectPaths(shopId, id), reuseSrc = srcUsedBy(rows, srcSha, null), want = { video: paths.video, thumb: paths.thumb, ...(reuseSrc ? {} : { src: srcPath(shopId, srcSha) }) }, upload = {};
  for (const [k, path] of Object.entries(want)) { const { data, error } = await st(admin).createSignedUploadUrl(path, { upsert: k === "src" }); if (error || !data?.token) return err("upload_url_failed", 500); upload[k] = { path, token: data.token }; }
  return { ok: true, id, bucket: BUCKET, upload, src_reused: reuseSrc, used: q.used };
}

/** الخطوة 2: تحقق من الملفات (وجود + حجم فعلي + محتوى فعلي) → حصة نهائية → صف جديد → ثم فقط حذف القديم */
export async function finalizeSave(admin, userId, body, deps = {}) {
  const head = deps.head || ((p) => headBytes(admin, p));
  const shopId = await shopOf(admin, userId); if (!shopId) return err("no_shop", 404);
  const id = String(body?.id || ""); if (!isUuid(id)) return err("invalid_id");
  const project = sanitizeProject(body?.project); if (!project) return err("invalid_project");
  const sha = String(body?.sha256 || "").toLowerCase(), srcSha = String(body?.src_sha256 || "").toLowerCase(); if (!validSha(sha) || !validSha(srcSha)) return err("invalid_hash");
  const rows = await rowsOf(admin, shopId), replaceId = body?.replace_id ? String(body.replace_id) : null, replaceRow = replaceId ? rows.find((r) => r.id === replaceId) : null;
  if (replaceId && !replaceRow) return err("not_found", 404);
  const paths = { ...projectPaths(shopId, id), src: srcPath(shopId, srcSha) }, reuse = srcUsedBy(rows, srcSha, null);
  const fresh = [paths.video, paths.thumb], dropNew = () => st(admin).remove(fresh).catch(() => {}); // لقطة المنتج لا تُحذف عند الفشل (مشتركة؛ يكنسها الكنس إن يتيمت)
  const sizes = { video: await sizeOf(admin, paths.video), thumb: await sizeOf(admin, paths.thumb), src: await sizeOf(admin, paths.src) }; // الوجود يُتحقق دائماً من التخزين حتى لو كانت اللقطة مشتركة
  if (!sizes.video || !sizes.thumb || !sizes.src) { await dropNew(); return err("files_missing"); }
  const q = checkQuota(rows, { videoBytes: sizes.video, thumbBytes: sizes.thumb, srcBytes: sizes.src, srcSha, seconds: project.seconds }, replaceRow?.id);
  if (!q.ok) { await dropNew(); return err(q.code, 413, { max: q.max }); }
  for (const [k, p] of [["video", paths.video], ["thumb", paths.thumb], ...(reuse ? [] : [["src", paths.src]])]) { if (!sniff(k, await head(p))) { await dropNew(); return err("invalid_file_type", 415); } }
  const prompt = packPrompt(project, { sha256: sha, bytes: { video: sizes.video, thumb: sizes.thumb }, src: { sha256: srcSha, bytes: sizes.src }, files: paths });
  if (prompt.length > LIMITS.maxPromptChars) { await dropNew(); return err("project_too_large", 413); }
  const row = { shop_id: shopId, product_id: project.product.id, status: "completed", mode: KIND, video_type: "studio", provider: "zahla-studio", title: project.title || "إعلان", format: project.format, duration_seconds: Math.round(project.seconds), video_url: marker(paths.video), thumbnail_url: marker(paths.thumb), prompt, completed_at: new Date().toISOString() };
  const { data: ins, error } = await admin.from("ad_videos").insert(row).select("id, created_at").single();
  if (error || !ins) { await dropNew(); return err("save_failed", 500); }
  // حفظ متزامن (بلا قفل قاعدة بيانات): بعد الإدراج نعدّ كل المشاريع المثبّتة؛ إن تجاوز المجموع الحصة يتراجع هذا الحفظ ويُحذف صفه. قد يتراجع حفظان متزامنان معاً (يعيد المستخدم)، لكن لا يتجاوز المجموع الحد أبداً.
  // ونتأكد أن لقطة المنتج المشتركة لم تُحذف بالتزامن مع إدراجنا.
  const after = (await rowsOf(admin, shopId)).filter((r) => r.id !== replaceRow?.id), fin = usage(after), srcOk = (await sizeOf(admin, paths.src)) > 0;
  if (!srcOk || fin.projects > LIMITS.maxProjects || fin.bytes > LIMITS.maxTotalBytes) { await admin.from("ad_videos").delete().eq("id", ins.id).eq("shop_id", shopId); await dropNew(); return err(!srcOk ? "files_missing" : fin.projects > LIMITS.maxProjects ? "too_many_projects" : "storage_full", !srcOk ? 409 : 413); }
  let warn = null;
  if (replaceRow) { // الاستبدال الآمن: القديم يُحذف فقط بعد نجاح الجديد كاملاً
    const rp = parsePrompt(replaceRow.prompt), { error: de } = await admin.from("ad_videos").delete().eq("id", replaceRow.id).eq("shop_id", shopId);
    if (de) warn = "old_not_removed"; else {
      const old = [rp?.files?.video, rp?.files?.thumb].filter((p) => ownsPath(shopId, p)); if (rp?.src?.sha256 && rp.src.sha256 !== srcSha && !srcUsedBy(after, rp.src.sha256, null) && ownsPath(shopId, rp.files?.src)) old.push(rp.files.src);
      if (old.length) await st(admin).remove(old).catch(() => { warn = "old_files_pending"; }); // إن فشل: يكنسها الكنس لاحقاً
    }
  }
  return { ok: true, id: ins.id, ...(warn ? { warn } : {}) };
}

export async function removeProject(admin, userId, id) {
  const shopId = await shopOf(admin, userId); if (!shopId) return err("no_shop", 404);
  if (!isUuid(id)) return err("invalid_id");
  const rows = await rowsOf(admin, shopId), row = rows.find((r) => r.id === id); if (!row) return err("not_found", 404);
  const { error } = await admin.from("ad_videos").delete().eq("id", id).eq("shop_id", shopId); if (error) return err("delete_failed", 500);
  const left = await rowsOf(admin, shopId); // إعادة قراءة بعد الحذف: لقطة يستخدمها مشروع أُدرج للتو لا تُحذف
  const p = parsePrompt(row.prompt), files = [p?.files?.video, p?.files?.thumb].filter((x) => ownsPath(shopId, x));
  if (p?.src?.sha256 && !srcUsedBy(left, p.src.sha256, id) && ownsPath(shopId, p.files?.src)) files.push(p.files.src);
  if (files.length) await st(admin).remove(files).catch(() => {}); // الصف حُذف أولاً؛ إن بقي ملف يكنسه الكنس
  return { ok: true };
}
