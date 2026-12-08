import { assertPaidProvidersAllowed } from "./security/paid-providers";
import "server-only";
import OpenAI from "openai";
import sharp from "sharp";
import { fetchImageSafely } from "./security/safe-url";
import { cleanFormat } from "./security/sanitize";
import { lazyClient } from "./security/lazy-client";

const openai = lazyClient(() => new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
}));

const MODEL = "gpt-image-2";

// الجودة: high للإعلانات الاحترافية. تقدر تغيّرها من البيئة (low | medium | high | auto).
const ALLOWED_QUALITY = ["low", "medium", "high", "auto"];
const QUALITY = ALLOWED_QUALITY.includes(process.env.IMAGE_QUALITY)
  ? process.env.IMAGE_QUALITY
  : "high";

// مقاسات التوليد المدعومة من النموذج
const SIZE_MAP = {
  "1:1": "1024x1024",
  "4:5": "1024x1536",
  "9:16": "1024x1536",
  "16:9": "1536x1024",
};

// المقاس النهائي الجاهز للنشر (يتم القص والتحجيم بدقة بعد التوليد)
const FINAL_MAP = {
  "1:1": { width: 1080, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
  "9:16": { width: 1080, height: 1920 },
  "16:9": { width: 1920, height: 1080 },
};

/*
 * قص الصورة على النسبة المطلوبة من المنتصف ثم تحجيمها للمقاس النهائي
 * مع شحذ خفيف. إذا فشلت المعالجة نرجع الصورة الأصلية بدون تعطيل العملية.
 */
async function finalizeImage(b64, format) {
  const target = FINAL_MAP[format];
  try {
    const input = Buffer.from(b64, "base64");
    const meta = await sharp(input).metadata();
    const ratio = target.width / target.height;

    let cropWidth = meta.width;
    let cropHeight = meta.height;

    if (meta.width / meta.height > ratio) {
      cropWidth = Math.round(meta.height * ratio);
    } else {
      cropHeight = Math.round(meta.width / ratio);
    }

    const left = Math.floor((meta.width - cropWidth) / 2);
    const top = Math.floor((meta.height - cropHeight) / 2);

    const output = await sharp(input)
      .extract({ left, top, width: cropWidth, height: cropHeight })
      .resize(target.width, target.height, { kernel: "lanczos3", fit: "fill" })
      .sharpen({ sigma: 0.6 })
      .png({ compressionLevel: 9 })
      .toBuffer();

    return {
      b64: output.toString("base64"),
      size: `${target.width}x${target.height}`,
    };
  } catch (error) {
    console.error("IMAGE FINALIZE ERROR:", error?.message || error);
    return { b64, size: null };
  }
}

export async function generateDesignImage({
  productImageUrl,
  prompt,
  format = "1:1",
}) {
  assertPaidProvidersAllowed();
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY غير موجود في إعدادات الخادم.");
  }

  if (!productImageUrl) {
    throw new Error("صورة المنتج مطلوبة.");
  }

  if (!prompt) {
    throw new Error("تعليمات التصميم مطلوبة.");
  }

  const safeFormat = cleanFormat(format);
  const size = SIZE_MAP[safeFormat];

  /* تحميل صورة المنتج بشكل آمن (مضيف موثوق، بدون تحويلات، حجم محدود) */
  const { buffer: imageBuffer, contentType } = await fetchImageSafely(productImageUrl);

  const extension =
    contentType === "image/jpeg" ? "jpg" : contentType === "image/webp" ? "webp" : "png";

  const inputFile = new File([imageBuffer], `product.${extension}`, {
    type: contentType,
  });

  const finalPrompt =
    typeof prompt === "string" ? prompt : JSON.stringify(prompt, null, 2);

  let result;

  try {
    result = await openai.images.edit({
      model: MODEL,
      image: inputFile,
      prompt: finalPrompt,
      size,
      quality: QUALITY,
    });
  } catch (error) {
    console.error("OPENAI IMAGE GENERATION ERROR:", error);
    const message =
      error?.message || error?.error?.message || "فشل إنشاء التصميم بواسطة OpenAI.";
    throw new Error(`فشل إنشاء التصميم: ${message}`);
  }

  const image = result?.data?.[0];

  if (!image) {
    throw new Error("OpenAI لم يرجع نتيجة للصورة.");
  }

  if (!image.b64_json) {
    throw new Error("تم تنفيذ طلب التصميم ولكن لم يتم استلام بيانات الصورة.");
  }

  const finalized = await finalizeImage(image.b64_json, safeFormat);

  return {
    b64_json: finalized.b64,
    revised_prompt: image.revised_prompt || null,
    model: MODEL,
    size: finalized.size || size,
    provider: "openai",
    requested_quality: QUALITY,
    quality: result?.quality ?? null,
    output_format: "png",
    usage: result?.usage ?? null,
    request_id: result?._request_id ?? null,
  };
}
