import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { rateLimit, tooManyRequests } from "../../../../lib/security/rate-limit";
import { cleanText, cleanNumber } from "../../../../lib/security/sanitize";
import { fetchImageSafely } from "../../../../lib/security/safe-url";
import { cutoutProduct, productLuminance } from "../../../../lib/studio/cutout";
import { chooseStyle } from "../../../../lib/studio/styles";
import { buildStudioRender } from "../../../../lib/studio/layouts";
import { PALETTES, FORMATS, LAYOUTS } from "../../../../lib/studio/themes";
import { renderTemplateImage } from "../../../../lib/templates/image-renderer";
import { lazyClient } from "../../../../lib/security/lazy-client";
import sharp from "sharp";
import { analyzeProduct } from "../../../../lib/studio/scene/analysis";
import { createPlan, COMPOSITIONS } from "../../../../lib/studio/scene/director";
import { SCENES, rankScenes } from "../../../../lib/studio/scene/scenes";
import { getTemplate } from "../../../../lib/studio/scene/templates";
import { COMPOSITION_CYCLE } from "../../../../lib/studio/scene/campaign";
import { computeDiscount } from "../../../../lib/studio/scene/discount";
import { claimAdvisories, tidyCopy } from "../../../../lib/studio/scene/copyrules";
import { makeSceneAssets, renderSceneImage } from "../../../../lib/studio/scene/server";

/*
 * مولد الإعلانات المجاني (بدون ذكاء اصطناعي وبدون تكلفة):
 * إزالة خلفية محلية + قوالب + نصوص عربية بمحرك الخطوط المحلي.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BLOCKED = ["locked", "violation", "blocked"];

const admin = lazyClient(() => createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }
));

const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function fail(error, status = 400, extra = {}) {
  return NextResponse.json({ success: false, error, ...extra }, { status });
}

async function getUser() {
  const jar = await cookies();
  const client = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    { cookies: { getAll: () => jar.getAll(), setAll() {} } }
  );
  const { data: { user }, error } = await client.auth.getUser();
  return error || !user ? null : user;
}

async function markFailed(id, message, code) {
  if (!id) return;
  try {
    await admin.from("ad_images").update({
      status: "failed", error_message: message, error_code: code,
      completed_at: new Date().toISOString(),
    }).eq("id", id);
  } catch {}
}

async function loadLogo(shop) {
  try {
    const ref = typeof shop?.logo_url === "string" ? shop.logo_url : "";
    if (!ref || /^https?:/i.test(ref)) return null;
    const path = ref.replace(/^shop-logos\//, "");
    const { data, error } = await admin.storage.from("shop-logos").download(path);
    if (error || !data) return null;
    return Buffer.from(await data.arrayBuffer());
  } catch {
    return null;
  }
}

export async function POST(request) {
  let designId = null;
  // تشخيص آمن: مدد المراحل بالمللي ثانية وسبب الفشل فقط (بلا مفاتيح أو روابط أو بيانات مستخدم)
  const T0 = Date.now(), tm = {}, mark = (k) => { tm[k] = Date.now() - T0; }, diag = (extra) => { try { console.log("STUDIO_RENDER_TIMING " + JSON.stringify({ ...tm, total: Date.now() - T0, ...extra })); } catch {} };
  try {
    const user = await getUser();
    if (!user) return fail("يجب تسجيل الدخول أولاً", 401);

    const limit = rateLimit(`studio:${user.id}`, { limit: 12, windowMs: 60_000 });
    if (!limit.ok) return tooManyRequests(NextResponse, limit.retryAfter);

    const { data: profile } = await admin
      .from("profiles").select("account_status").eq("id", user.id).maybeSingle();
    if (profile && profile.account_status !== "active") return fail("الحساب غير نشط", 403);

    let body;
    try { body = await request.json(); } catch { return fail("طلب غير صالح"); }

    const productId = String(body?.product_id || "");
    if (!UUID.test(productId)) return fail("معرّف المنتج غير صالح");

    const format = body?.format in FORMATS ? body.format : "1:1";
    // "auto" (الافتراضي): نختار اللوحة والتخطيط حسب فئة المنتج ولونه بعد القص
    const reqPalette = body?.palette in PALETTES ? body.palette : "auto";
    const reqLayout = LAYOUTS.includes(body?.layout) ? body.layout : "auto";
    const language = body?.language === "en" ? "en" : "ar";

    // ---------- المنتج والمحل + الملكية ----------
    const { data: product } = await admin.from("products").select("*").eq("id", productId).maybeSingle();
    if (!product || !product.shop_id) return fail("المنتج غير موجود", 404);

    const { data: shop } = await admin.from("shops").select("*").eq("id", product.shop_id).maybeSingle();
    if (!shop || shop.owner_id !== user.id) return fail("غير مسموح", 403);

    if (BLOCKED.includes(product.safety_status) || product.safety_level === "critical") {
      return fail("لا يمكن إنشاء تصميم لهذا المنتج لأنه مقفل أو عليه مخالفة.", 403);
    }
    if (!product.image_url) return fail("المنتج لا يحتوي على صورة");

    // ---------- إقرار مسؤولية المنتج (نفس قواعد generate-design) ----------
    const confidence = typeof product.confidence === "number" ? product.confidence : Number(product.confidence || 0);
    const unclear =
      product.ai_status === "unclear" ||
      product.verification_status === "review" ||
      (confidence > 0 && confidence < 0.7) ||
      // منتج أُضيف يدوياً ولم يُحلَّل ولم يُتحقق منه: يلزم إقرار المسؤولية
      (product.ai_status === "pending" && product.verification_status === "unverified");
    if (unclear) {
      const { data: acceptance, error: accErr } = await admin
        .from("product_responsibility_acceptances")
        .select("id")
        .eq("user_id", user.id)
        .eq("product_id", product.id)
        .maybeSingle();
      if (accErr) return fail("تعذر التحقق من إقرار المسؤولية", 500);
      if (!acceptance) {
        return fail(
          "هذا المنتج يحتاج إلى تأكيد مسؤوليتك عن صحة البيانات قبل إنشاء التصميم.",
          409,
          { code: "RESPONSIBILITY_ACCEPTANCE_REQUIRED" }
        );
      }
    }

    // ---------- النصوص (منظفة ومحدودة الطول) ----------
    const priceNumber = cleanNumber(body?.price ?? product.price);
    const currency = cleanText(product.currency || "AED", 6).toUpperCase();
    // لا نقصّ نص التاجر بصمت: أي قصّ أو تجاهل يُسجَّل في copyWarnings ويصل للواجهة
    const copyWarnings = [];
    const rawFeatures = (Array.isArray(body?.features) ? body.features : []).map((f) => String(f ?? "").trim()).filter(Boolean);
    const features = rawFeatures.slice(0, 3).map((f) => { const c = cleanText(f, 24); if (c.length < f.length) copyWarnings.push({ code: "feature_truncated", text: f }); return c; }).filter(Boolean);
    if (rawFeatures.length > 3) copyWarnings.push({ code: "features_ignored", count: rawFeatures.length - 3 });
    for (const [k, lim] of [["title", 70], ["subtitle", 90]]) { const v = String(body?.[k] ?? "").trim(); if (v.length > lim) copyWarnings.push({ code: `${k}_truncated`, text: v }); }

    // إظهار/إخفاء بيانات التواصل: contact = { whatsapp, instagram, location, website } (الافتراضي كلها ظاهرة)
    const legacyHide = body?.show_contact === false;
    const showC = (k) => !legacyHide && body?.contact?.[k] !== false;

    const copyRaw = {
      title: cleanText(body?.title, 70) || cleanText(product.name, 70) || (language === "en" ? "Product" : "منتج"),
      subtitle: cleanText(body?.subtitle, 90),
      features,
      price: body?.show_price === false ? "" : priceNumber ? `${priceNumber} ${currency === "AED" ? (language === "en" ? "AED" : "د.إ") : currency}` : "",
      discount: cleanText(body?.discount, 24),
      oldPrice: cleanText(body?.old_price, 14),
      cta: body?.show_cta === false ? "" : cleanText(body?.cta ?? (language === "en" ? "Order now" : "اطلبه الحين"), 24),
      shopName: cleanText(shop.name, 40),
      whatsapp: showC("whatsapp") ? cleanText(shop.whatsapp || shop.phone, 24) : "",
      instagram: showC("instagram") ? cleanText(shop.instagram, 30) : "",
      location: showC("location") ? cleanText(body?.location || shop.address, 40) : "",
      website: showC("website") ? cleanText(shop.website, 40) : "",
    };
    const tidy = tidyCopy(copyRaw), copy = tidy.copy; copyWarnings.push(...tidy.warnings); // تنظيف شكلي (مسافات/تطويل/إيموجي) مع تنبيه التاجر

    // ---------- سجل التصميم ----------
    const { data: design, error: insertError } = await admin
      .from("ad_images")
      .insert({
        product_id: product.id, shop_id: shop.id, status: "generating",
        generation_started_at: new Date().toISOString(), error_message: null, error_code: null,
      })
      .select("*").single();
    if (insertError || !design) return fail("تعذر إنشاء سجل التصميم", 500);
    designId = design.id;

    // ---------- المعالجة ----------
    mark("prep");
    const { buffer: original } = await fetchImageSafely(product.image_url);
    mark("fetch_src"); const srcBytes = original.length;
    const cut = await cutoutProduct(original, { keepOriginal: body?.cut_mode === "original", engine: body?.cut_mode === "precise" ? "precise" : "fast" });
    mark("cutout");
    // صورة صغيرة: تكبير Lanczos مع شحذ خفيف (بلا ذكاء اصطناعي ولا تغيير للشكل) لتبقى اللقطات المقرّبة واضحة
    try {
      const longest = Math.max(cut.width || 0, cut.height || 0);
      if (longest > 0 && longest < 1000) {
        const k = Math.min(2, 2000 / longest);
        const up = await sharp(cut.buffer).ensureAlpha().resize({ width: Math.round(cut.width * k), height: Math.round(cut.height * k), kernel: "lanczos3" }).sharpen({ sigma: 1.2, m1: 0.8, m2: 0.6 }).png().toBuffer();
        const meta = await sharp(up).metadata();
        if (meta.width && meta.height) { cut.buffer = up; cut.width = meta.width; cut.height = meta.height; cut.upscaled = true; }
      }
    } catch {}
    const logo = await loadLogo(shop);
    const luminance = await productLuminance(cut.buffer);
    // الخصم يُحسب من السعرين (لا نسبة مخترعة ولا سعر قديم أقل من الجديد)
    let discountNote = null;
    if (body?.show_discount === false) { copy.discount = ""; copy.oldPrice = ""; discountNote = "hidden_by_user"; } else { const dc = computeDiscount(copy.oldPrice, priceNumber, copy.discount); copy.discount = dc.discount; copy.oldPrice = dc.oldPrice; discountNote = dc.note; }
    const reqScene = typeof body?.scene === "string" && Object.prototype.hasOwnProperty.call(SCENES, body.scene) ? body.scene : null;
    // قالب زهلة (M2): "auto" أو معرّف قالب؛ غيابه = المسار القديم كما هو (توافق التصاميم المحفوظة)
    const reqTemplate = typeof body?.template === "string" && (body.template === "auto" || getTemplate(body.template)) ? body.template : null;
    const hasContact = !!(copy.whatsapp || copy.instagram || copy.location || copy.website);
    const reqComposition = COMPOSITIONS.includes(body?.composition) ? body.composition : null;
    const seed = Number.isInteger(body?.seed) ? (body.seed >>> 0) : Math.floor(Math.random() * 2 ** 31); // كل ضغطة = تصميم مختلف
    const variant = Number.isInteger(body?.variant) ? clampInt(body.variant, 0, 2) : 0;

    let rendered, plan = null, plans = null, engine = "studio-v2", paletteId, layoutId, group;
    try {
      const analysis = await analyzeProduct(cut.buffer, { width: cut.width, height: cut.height });
      plan = createPlan({
        product: { id: product.id, name: product.name, category: product.category, description: product.description },
        analysis, copy, format, language, seed, variant, hasContact,
        productSize: { width: cut.width, height: cut.height },
        mode: cut.processed ? "cut" : "framed",
        request: { composition: reqComposition, scene: reqScene, ...(reqTemplate ? { template: reqTemplate } : {}) },
      });
      // مشاهد الحملة (حتى 4): فئة المنتج تحدد ترتيب المشاهد، والتكوين يتنوع؛ التكوين اليدوي يُطبَّق على الجميع
      const order = rankScenes({ group: plan.group, name: product.name, category: product.category, requested: reqScene, analysis, hasDiscount: !!copy.discount });
      const top = order.slice(0, 3);
      plans = [plan];
      for (let i = 1; i < 4; i++) {
        try {
          plans.push(createPlan({
            product: { id: product.id, name: product.name, category: product.category, description: product.description },
            analysis, copy, format, language, seed: (seed + i * 7919) >>> 0, variant: i, hasContact,
            productSize: { width: cut.width, height: cut.height }, mode: cut.processed ? "cut" : "framed",
            request: reqTemplate ? { template: reqTemplate, scene: reqScene } : { composition: reqComposition || (format === "9:16" && COMPOSITION_CYCLE[i % COMPOSITION_CYCLE.length] === "split" ? "hero" : format === "16:9" ? ["split", "hero", "split", "split"][i] : COMPOSITION_CYCLE[i % COMPOSITION_CYCLE.length]), scene: [null, top[1] || top[0], top[2] || top[0], copy.discount ? "commercial-burst" : top[0]][i] },
          }));
        } catch { plans.push(plan); }
      }
      const assets = await makeSceneAssets({ productBuffer: cut.buffer, logoBuffer: logo });
      rendered = { buffer: await renderSceneImage(plan, assets) };
      paletteId = plan.P.id; layoutId = plan.comp; group = plan.group;
    } catch (sceneError) {
      // خطة بديلة آمنة: المحرك السابق (قوالب) إن فشل محرك المشاهد لأي سبب
      console.error("STUDIO SCENE ENGINE FALLBACK:", sceneError?.message || sceneError);
      engine = "template-fallback"; plan = null; plans = null;
      const chosen = chooseStyle({
        category: product.category, name: product.name, description: product.description,
        productId: product.id, luminance: cut.processed ? luminance : null, format,
        requested: { palette: reqPalette, layout: reqLayout },
      });
      paletteId = chosen.palette; layoutId = chosen.layout; group = chosen.group;
      const options = buildStudioRender({
        format, palette: chosen.palette, layout: chosen.layout, language, copy,
        productBuffer: cut.buffer, productSize: { width: cut.width, height: cut.height }, logoBuffer: logo,
      });
      rendered = await renderTemplateImage({ ...options, outputFormat: "png", maxLayers: 40 });
    }

    mark("scenes");
    // شعار صغير (data URL) ليستخدمه الفيديو في المتصفح بنفس شكل الصورة
    let logoDataUrl = null;
    if (logo) {
      try { logoDataUrl = "data:image/png;base64," + (await sharp(logo).resize(160, 160, { fit: "cover" }).png().toBuffer()).toString("base64"); } catch {}
    }

    // ---------- التخزين ----------
    const base = `${shop.id}/${product.id}`;
    const imagePath = `${base}/${design.id}.png`;
    const up = await admin.storage.from("ad-images").upload(imagePath, rendered.buffer, { contentType: "image/png", upsert: true });
    if (up.error) throw new Error(up.error.message);

    mark("upload_main");
    let cutoutUrl = null;
    const cutPath = `${base}/cutout-${design.id}.png`;
    const upCut = await admin.storage.from("ad-images").upload(cutPath, cut.buffer, { contentType: "image/png", upsert: true });
    if (!upCut.error) cutoutUrl = admin.storage.from("ad-images").getPublicUrl(cutPath).data?.publicUrl || null;

    const publicUrl = admin.storage.from("ad-images").getPublicUrl(imagePath).data?.publicUrl;
    if (!publicUrl) throw new Error("تعذر إنشاء رابط الصورة");

    const now = new Date().toISOString();
    const { data: done, error: doneError } = await admin
      .from("ad_images")
      .update({ status: "completed", image_url: publicUrl, generated_at: now, completed_at: now, error_message: null, error_code: null })
      .eq("id", design.id).select("*").single();
    if (doneError) throw new Error(doneError.message);

    // بيانات إضافية للتعديل لاحقاً (كل تحديث مستقل، ولا يُفشل العملية إن اختلف المخطط)
    for (const extra of [
      { format },
      { mode: "studio" },
      { title: copy.title },
      { discount: copy.discount || null },
      { call_to_action: copy.cta || null },
    ]) {
      try { await admin.from("ad_images").update(extra).eq("id", design.id); } catch {}
    }

    try {
      await admin.from("activity_logs").insert({
        user_id: user.id, shop_id: shop.id, action: "design_generated", entity_type: "ad_image",
        entity_id: design.id, description: "تم إنشاء تصميم بالاستوديو المجاني",
        metadata: { product_id: product.id, mode: "studio", points_charged: 0, openai_used: false },
      });
    } catch {}

    mark("upload_cut"); diag({ ok: true, src_bytes: srcBytes, cut_processed: !!cut.processed, cut_reason: cut.reason || null, scene_engine: engine });
    return NextResponse.json({
      success: true,
      design: done,
      image_url: publicUrl,
      cutout_url: cutoutUrl,
      cutout_processed: cut.processed,
      cutout_reason: cut.reason,
      cutout_engine: cut.engine || "fast",
      cutout_precise_fallback: cut.precise_fallback || null,
      original_url: product.image_url || null,
      copy,
      palette: paletteId,
      layout: layoutId,
      engine,
      template: plan?.tpl?.id || null,
      copy_warnings: [...copyWarnings, ...claimAdvisories(copy)],
      audit: plan?.audit || [],
      dropped: plan?.dropped || [], // معلومات لم تتسع في التصميم: تُعرض للتاجر بدل حذفها بصمت
      plan,
      plans,
      seed,
      logo_data_url: logoDataUrl,
      discount_note: discountNote,
      cut_uncertain: cut.uncertain ?? null,
      cut_completed: cut.completed ?? 0,
      format,
      language,
      style_group: group,
      contact_shown: { whatsapp: !!copy.whatsapp, instagram: !!copy.instagram, location: !!copy.location, website: !!copy.website },
      product_size: { width: cut.width, height: cut.height },
      openai_used: false,
      points_charged: 0,
    });
  } catch (error) {
    console.error("STUDIO RENDER ERROR:", error?.message || error); diag({ ok: false, error: String(error?.message || error).slice(0, 120) });
    await markFailed(designId, String(error?.message || "خطأ غير معروف").slice(0, 300), "STUDIO_RENDER_FAILED");
    return fail("تعذر إنشاء التصميم، حاول مرة أخرى", 500);
  }
}
