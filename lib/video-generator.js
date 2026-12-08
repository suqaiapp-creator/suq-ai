import { assertPaidProvidersAllowed } from "./security/paid-providers";
import { assertSafeImageUrl } from "./security/safe-url";
import { cleanText } from "./security/sanitize";

const VIDEO_ENGINE = "runway";

const ENGINE_ENABLED =
  process.env.VIDEO_GENERATION_ENABLED === "true";

const RUNWAY_API_URL =
  "https://api.dev.runwayml.com";

const RUNWAY_VERSION =
  "2024-11-06";

const DEFAULT_MODEL =
  "grok_imagine_1_5_lite";

/*
 * Grok Imagine Video 1.5 Lite
 *
 * Image-to-video:
 * 480p = 2 credits / second
 * 720p = 3 credits / second
 * 1080p = 14 credits / second
 *
 * Image-to-video start frame:
 * +1 credit
 *
 * نستخدم 480p في البداية
 * لتقليل التكلفة.
 */

// الدقة: 720p افتراضياً لمظهر احترافي (480p أرخص لكن أقل وضوحاً).
// غيّرها من البيئة: VIDEO_RESOLUTION=480p | 720p | 1080p
const RESOLUTION = ["480p", "720p", "1080p"].includes(process.env.VIDEO_RESOLUTION)
  ? process.env.VIDEO_RESOLUTION
  : "720p";

const FORMAT_MAP = {
  "9:16": `auto_${RESOLUTION}`,
  "16:9": `auto_${RESOLUTION}`,
  "1:1": `auto_${RESOLUTION}`,
};

const DURATION_MAP = {
  5: 5,
  8: 8,
  10: 10,
};

function getFormat(format) {
  return (
    FORMAT_MAP[format] ||
    FORMAT_MAP["9:16"]
  );
}

function getDuration(duration) {
  const value = Number(duration);

  return (
    DURATION_MAP[value] ||
    5
  );
}

const MOTION_BY_TYPE = {
  product_ad:
    "slow cinematic push-in toward the product with a gentle parallax, then a subtle arc around it to reveal its form",
  showcase:
    "smooth 3/4 orbit around the product, slow and steady, highlighting its materials and edges",
  lifestyle:
    "natural handheld-feel camera drift in a realistic setting, shallow depth of field, product stays in sharp focus",
  offer:
    "confident slow push-in with a soft light sweep across the product, ending on a stable hero framing",
};

const STYLE_LOOK = {
  modern: "clean modern look, crisp contrast, cool-neutral color grade",
  luxury: "luxury look, deep tones, warm highlights, glossy reflections, elegant slow pacing",
  minimal: "minimal look, soft light, lots of negative space, very calm motion",
  bold: "bold high-energy look, saturated color, punchy contrast, slightly faster motion",
  festive: "warm festive look with golden light and tasteful Gulf-region atmosphere",
};

function buildVideoPrompt({ product, shop, video }) {
  const productName = cleanText(product?.name, 80) || "the product";
  const brand = cleanText(product?.brand, 60);
  const category = cleanText(product?.category, 60);
  const type = cleanText(video?.video_type, 30).toLowerCase();
  const style = cleanText(video?.style, 30).toLowerCase();
  const background = cleanText(video?.background, 40);
  const custom = cleanText(typeof video?.prompt === "string" ? video.prompt : "", 400);

  const motion = MOTION_BY_TYPE[type] || MOTION_BY_TYPE.product_ad;
  const look = STYLE_LOOK[style] || STYLE_LOOK.modern;

  return [
    "A premium commercial product video, shot like a high-end brand advertisement.",
    "",
    `Subject: ${productName}${brand ? ` by ${brand}` : ""}${category ? ` (${category})` : ""}. The first frame is the real product photo: keep this exact product, its shape, proportions, colors, materials and logo unchanged in every frame.`,
    "",
    `Camera: ${motion}. Single continuous shot, no cuts, smooth easing, no shaking.`,
    `Look: ${look}. Realistic studio lighting, soft natural shadows and reflections, sharp product detail.`,
    background ? `Environment: ${background}, subtle and uncluttered.` : "Environment: clean, uncluttered, premium.",
    "Motion: only the camera and light move gently; the product itself stays solid, undistorted and in focus. Optional tiny atmospheric details (soft dust, light glints) are fine.",
    "Ending: a stable, well-composed hero frame of the product with empty space around it for later branding.",
    custom ? `Additional direction from the shop owner: ${custom}` : "",
    "",
    "Do not add any text, captions, numbers, prices, logos, watermarks, QR codes or subtitles.",
    "Do not duplicate, morph, redesign or distort the product. No people or hands unless clearly requested. No sudden zooms, flashes or glitches.",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

export async function generateVideo({
  product,
  shop,
  video,
}) {
  assertPaidProvidersAllowed();
  // -----------------------------------------
  // المحرك غير مفعّل
  // -----------------------------------------

  if (!ENGINE_ENABLED) {
    return {
      success: false,
      enabled: false,
      status: "disabled",
      engine: VIDEO_ENGINE,
      model: DEFAULT_MODEL,
      message:
        "محرك الفيديو غير مفعّل حالياً.",
    };
  }

  // -----------------------------------------
  // مفتاح Runway
  // -----------------------------------------

  if (
    !process.env.RUNWAYML_API_SECRET
  ) {
    throw new Error(
      "RUNWAYML_API_SECRET غير موجود في إعدادات الخادم."
    );
  }

  // -----------------------------------------
  // التحقق من البيانات
  // -----------------------------------------

  if (!product) {
    throw new Error(
      "بيانات المنتج مطلوبة."
    );
  }

  if (!shop) {
    throw new Error(
      "بيانات المحل مطلوبة."
    );
  }

  const productImage =
    product?.image_url
      ? assertSafeImageUrl(product.image_url)
      : null;

  if (!productImage) {
    throw new Error(
      "صورة المنتج مطلوبة لإنشاء الفيديو."
    );
  }

  if (!product?.name) {
    throw new Error(
      "اسم المنتج مطلوب."
    );
  }

  // -----------------------------------------
  // حماية المنتج
  // -----------------------------------------

  if (
    product?.safety_status ===
      "locked" ||
    product?.safety_status ===
      "violation"
  ) {
    throw new Error(
      "هذا المنتج مقفل ولا يمكن إنشاء فيديو له."
    );
  }

  if (
    product?.safety_status ===
    "review"
  ) {
    throw new Error(
      "هذا المنتج يحتاج إلى مراجعة قبل إنشاء الفيديو."
    );
  }

  // -----------------------------------------
  // الإعدادات
  // -----------------------------------------

  const ratio =
    getFormat(video?.format);

  const duration =
    getDuration(
      video?.duration_seconds
    );

  const promptText =
    buildVideoPrompt({
      product,
      shop,
      video,
    });

  const model =
    process.env.RUNWAY_VIDEO_MODEL ||
    DEFAULT_MODEL;

  // -----------------------------------------
  // طلب Runway
  // -----------------------------------------

  const requestBody = {
    model,

    promptImage:
      productImage,

    promptText,

    ratio,

    duration,
  };

  let response;

  try {
    response = await fetch(
      `${RUNWAY_API_URL}/v1/image_to_video`,
      {
        method: "POST",

        headers: {
          Authorization:
            `Bearer ${process.env.RUNWAYML_API_SECRET}`,

          "Content-Type":
            "application/json",

          "X-Runway-Version":
            RUNWAY_VERSION,
        },

        body: JSON.stringify(
          requestBody
        ),
      }
    );
  } catch (error) {
    console.error(
      "RUNWAY CONNECTION ERROR:",
      error
    );

    throw new Error(
      `تعذر الاتصال بمحرك الفيديو: ${
        error?.message ||
        "خطأ غير معروف"
      }`
    );
  }

  // -----------------------------------------
  // قراءة الرد
  // -----------------------------------------

  let result = null;

  try {
    result =
      await response.json();
  } catch {
    result = null;
  }

  // -----------------------------------------
  // خطأ من Runway
  // -----------------------------------------

  if (!response.ok) {
    console.error(
      "RUNWAY VIDEO ERROR:",
      result
    );

    const providerMessage =
      result?.error ||
      result?.message ||
      result?.issues?.[0]?.message ||
      `HTTP ${response.status}`;

    throw new Error(
      `فشل إرسال طلب إنشاء الفيديو: ${providerMessage}`
    );
  }

  // -----------------------------------------
  // Task ID
  // -----------------------------------------

  const taskId =
    result?.id ||
    result?.taskId ||
    null;

  if (!taskId) {
    console.error(
      "RUNWAY INVALID RESPONSE:",
      result
    );

    throw new Error(
      "تم إرسال طلب الفيديو ولكن لم يتم استلام رقم المهمة."
    );
  }

  // -----------------------------------------
  // النتيجة
  // -----------------------------------------

  return {
    success: true,

    enabled: true,

    status:
      result?.status ||
      "PENDING",

    taskId,

    engine:
      VIDEO_ENGINE,

    model,

    ratio,

    duration,

    promptText,
  };
}
