import "server-only";
import sharp from "sharp";
import path from "node:path";
import { access } from "node:fs/promises";

export const TEXT_RENDERER_VERSION = "1.1.0";

const MAX_TEXT_LENGTH = 500;
const MAX_TEXT_PIXELS = 4194304;

const FONT_ROOT = path.join(
  process.cwd(),
  "node_modules",
  "@fontsource"
);

async function resolveFont(language, weight) {
  const fontWeight =
    weight === "bold" ? "700" : "400";

  const family =
    language === "ar"
      ? "Noto Sans Arabic"
      : "Noto Sans";

  const packageName =
    language === "ar"
      ? "noto-sans-arabic"
      : "noto-sans";

  const subset =
    language === "ar"
      ? "arabic"
      : "latin";

  const fileName =
    `${packageName}-${subset}-` +
    `${fontWeight}-normal.woff`;

  const fontFile = path.join(
    FONT_ROOT,
    packageName,
    "files",
    fileName
  );

  try {
    await access(fontFile);
  } catch {
    throw new Error(
      `ملف الخط المطلوب غير متوفر: ${fileName}`
    );
  }

  return {
    family,
    file: fontFile,
    weight: fontWeight,
    style:
      weight === "bold"
        ? "Bold"
        : "Regular",
  };
}

function validateInteger(value, name, min, max) {
  if (
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new Error(`قيمة ${name} غير صالحة`);
  }

  return value;
}

function validateColor(value) {
  if (
    typeof value !== "string" ||
    !/^#[0-9a-fA-F]{6}$/.test(value)
  ) {
    throw new Error("لون النص غير صالح");
  }

  return value;
}

function normalizeText(value) {
  if (typeof value !== "string") {
    throw new Error("النص غير صالح");
  }

  const text = value
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g,
      ""
    )
    .trim();

  if (
    !text ||
    Array.from(text).length > MAX_TEXT_LENGTH
  ) {
    throw new Error("طول النص غير صالح");
  }

  return text;
}

function escapeMarkup(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function resolveAlignment(align, language) {
  if (align === "auto") {
    return language === "ar"
      ? "right"
      : "left";
  }

  if (
    !["left", "centre", "right"].includes(align)
  ) {
    throw new Error("محاذاة النص غير مدعومة");
  }

  return align;
}

export async function renderTemplateText({
  text,
  width = 900,
  height = 200,
  fontSize = 48,
  color = "#111827",
  fontWeight = "normal",
  language = "ar",
  align = "auto",
  verticalAlign = "centre",
} = {}) {
  const normalizedText = normalizeText(text);

  validateInteger(width, "عرض النص", 1, 4096);
  validateInteger(height, "ارتفاع النص", 1, 4096);
  validateInteger(fontSize, "حجم الخط", 12, 240);

  if (width * height > MAX_TEXT_PIXELS) {
    throw new Error("مساحة النص كبيرة جدًا");
  }

  if (!["ar", "en"].includes(language)) {
    throw new Error("اللغة غير مدعومة");
  }

  if (
    !["normal", "bold"].includes(fontWeight)
  ) {
    throw new Error("وزن الخط غير مدعوم");
  }

  if (
    !["top", "centre", "bottom"].includes(
      verticalAlign
    )
  ) {
    throw new Error("المحاذاة العمودية غير صالحة");
  }

  const safeColor = validateColor(color);

  const alignment = resolveAlignment(
    align,
    language
  );

  const selectedFont = await resolveFont(
    language,
    fontWeight
  );

  const safeText = escapeMarkup(normalizedText);

  const directionMark =
    language === "ar"
      ? "\u200F"
      : "\u200E";

  const markup =
    `<span foreground="${safeColor}" ` +
    `lang="${language}">` +
    directionMark +
    safeText +
    "</span>";

  let rendered = null;
  let finalFontSize = fontSize;

  const minimumFontSize = Math.max(
    12,
    Math.floor(fontSize * 0.6)
  );

  while (true) {
    const result = await sharp({
      text: {
        text: markup,

        font:
          `${selectedFont.family} ` +
          `${selectedFont.style} ` +
          `${finalFontSize}`,

        fontfile: selectedFont.file,

        width,
        align: alignment,
        rgba: true,
        dpi: 72,
        wrap: "word-char",
      },
    })
      .png()
      .toBuffer({
        resolveWithObject: true,
      });

    if (
      result.info.width <= width &&
      result.info.height <= height
    ) {
      rendered = result;
      break;
    }

    if (finalFontSize === minimumFontSize) {
      break;
    }

    finalFontSize = Math.max(
      minimumFontSize,
      finalFontSize - 2
    );
  }

  if (!rendered) {
    throw new Error(
      "النص لا يتناسب مع مساحة التصميم"
    );
  }

  let left = 0;
  let top = 0;

  if (alignment === "centre") {
    left = Math.floor(
      (width - rendered.info.width) / 2
    );
  }

  if (alignment === "right") {
    left = width - rendered.info.width;
  }

  if (verticalAlign === "centre") {
    top = Math.floor(
      (height - rendered.info.height) / 2
    );
  }

  if (verticalAlign === "bottom") {
    top = height - rendered.info.height;
  }

  const buffer = await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: {
        r: 0,
        g: 0,
        b: 0,
        alpha: 0,
      },
    },
  })
    .composite([
      {
        input: rendered.data,
        left,
        top,
      },
    ])
    .png()
    .toBuffer();

  return {
    buffer,

    metadata: {
      renderer: "zahla-text-renderer",
      renderer_version: TEXT_RENDERER_VERSION,

      width,
      height,
      language,

      font_family: selectedFont.family,
      font_weight: fontWeight,
      font_source: "fontsource",

      requested_font_size: fontSize,
      rendered_font_size: finalFontSize,

      font_size_adjusted:
        finalFontSize !== fontSize,

      alignment,
      vertical_alignment: verticalAlign,

      mime_type: "image/png",
      file_size_bytes: buffer.length,

      openai_used: false,
      runway_used: false,
    },
  };
}
