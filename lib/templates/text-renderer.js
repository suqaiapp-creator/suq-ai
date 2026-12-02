import "server-only";
import sharp from "sharp";
import path from "node:path";

import {
  access,
  mkdir,
  writeFile,
  readFile,
} from "node:fs/promises";

export const TEXT_RENDERER_VERSION = "1.2.0";

const MAX_TEXT_LENGTH = 500;
const MAX_TEXT_PIXELS = 4194304;
const MAX_RENDER_ATTEMPTS = 12;

const FONT_ROOT = path.join(
  process.cwd(),
  "node_modules",
  "@fontsource"
);

const FONT_CONFIG_ROOT =
  "/tmp/zahla-fontconfig-v1";

const FONT_CACHE_ROOT = path.join(
  FONT_CONFIG_ROOT,
  "cache"
);

const LOCAL_FONT_ROOT = path.join(
  FONT_CONFIG_ROOT,
  "fonts"
);

let fontInitialization = null;

// =========================================================
// XML protection
// =========================================================

function escapeMarkup(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// =========================================================
// Initialize Fontconfig
// =========================================================

async function initializeFonts() {
  await mkdir(FONT_CONFIG_ROOT, {
    recursive: true,
  });

  await mkdir(FONT_CACHE_ROOT, {
    recursive: true,
  });

  await mkdir(LOCAL_FONT_ROOT, {
    recursive: true,
  });

  const packages = [
    {
      name: "noto-sans-arabic",
      subset: "arabic",
    },
    {
      name: "noto-sans",
      subset: "latin",
    },
  ];

  for (const item of packages) {
    for (const weight of ["400", "700"]) {
      const fileName =
        `${item.name}-${item.subset}-` +
        `${weight}-normal.woff`;

      const source = path.join(
        FONT_ROOT,
        item.name,
        "files",
        fileName
      );

      const destination = path.join(
        LOCAL_FONT_ROOT,
        fileName
      );

      let fontBuffer;

      try {
        fontBuffer = await readFile(source);
      } catch {
        throw new Error(
          `FONT_FILE_NOT_FOUND: ${fileName}`
        );
      }

      if (
        fontBuffer.length === 0 ||
        fontBuffer.length > 5 * 1024 * 1024
      ) {
        throw new Error(
          `INVALID_FONT_FILE: ${fileName}`
        );
      }

      await writeFile(
        destination,
        fontBuffer
      );
    }
  }

  const configFile = path.join(
    FONT_CONFIG_ROOT,
    "fonts.conf"
  );

  const config = [
    '<?xml version="1.0"?>',
    "<fontconfig>",

    `  <dir>${escapeMarkup(
      LOCAL_FONT_ROOT
    )}</dir>`,

    `  <cachedir>${escapeMarkup(
      FONT_CACHE_ROOT
    )}</cachedir>`,

    "  <alias>",
    "    <family>sans-serif</family>",
    "    <prefer>",
    "      <family>Noto Sans</family>",
    "      <family>Noto Sans Arabic</family>",
    "    </prefer>",
    "  </alias>",

    "</fontconfig>",
  ].join("\n");

  await writeFile(
    configFile,
    config,
    "utf8"
  );

  process.env.FONTCONFIG_PATH =
    FONT_CONFIG_ROOT;

  process.env.FONTCONFIG_FILE =
    configFile;

  return {
    initialized: true,
    configFile,
  };
}

async function ensureFontsInitialized() {
  if (!fontInitialization) {
    fontInitialization =
      initializeFonts().catch((error) => {
        fontInitialization = null;
        throw error;
      });
  }

  return fontInitialization;
}

// =========================================================
// Resolve font
// =========================================================

async function resolveFont(
  language,
  weight
) {
  await ensureFontsInitialized();

  const fontWeight =
    weight === "bold"
      ? "700"
      : "400";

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
    LOCAL_FONT_ROOT,
    fileName
  );

  try {
    await access(fontFile);
  } catch {
    throw new Error(
      `FONT_FILE_UNAVAILABLE: ${fileName}`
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

// =========================================================
// Validation
// =========================================================

function validateInteger(
  value,
  name,
  min,
  max
) {
  if (
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new Error(
      `قيمة ${name} غير صالحة`
    );
  }

  return value;
}

function validateColor(value) {
  if (
    typeof value !== "string" ||
    !/^#[0-9a-fA-F]{6}$/.test(value)
  ) {
    throw new Error(
      "لون النص غير صالح"
    );
  }

  return value;
}

function normalizeText(value) {
  if (typeof value !== "string") {
    throw new Error(
      "النص غير صالح"
    );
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
    Array.from(text).length >
      MAX_TEXT_LENGTH
  ) {
    throw new Error(
      "طول النص غير صالح"
    );
  }

  return text;
}

function resolveAlignment(
  align,
  language
) {
  if (align === "auto") {
    return language === "ar"
      ? "right"
      : "left";
  }

  if (
    !["left", "centre", "right"]
      .includes(align)
  ) {
    throw new Error(
      "محاذاة النص غير مدعومة"
    );
  }

  return align;
}

// =========================================================
// Bounded font-size attempts
// =========================================================

function createFontSizes(fontSize) {
  const minimumFontSize = Math.max(
    12,
    Math.floor(fontSize * 0.6)
  );

  const difference =
    fontSize - minimumFontSize;

  const step = Math.max(
    2,
    Math.ceil(
      difference /
      (MAX_RENDER_ATTEMPTS - 1)
    )
  );

  const sizes = [];

  let current = fontSize;

  while (
    current > minimumFontSize &&
    sizes.length <
      MAX_RENDER_ATTEMPTS - 1
  ) {
    sizes.push(current);

    current = Math.max(
      minimumFontSize,
      current - step
    );
  }

  if (
    !sizes.includes(minimumFontSize)
  ) {
    sizes.push(minimumFontSize);
  }

  return sizes;
}

// =========================================================
// Recoverable text errors
// =========================================================

function isRecoverableTextError(error) {
  const message = String(
    error?.message || ""
  ).toLowerCase();

  return (
    message.includes("invalid value") ||
    message.includes("too big") ||
    message.includes("too large") ||
    message.includes("image dimensions") ||
    message.includes("zero width") ||
    message.includes("zero height")
  );
}

// =========================================================
// Main text renderer
// =========================================================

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
  const normalizedText =
    normalizeText(text);

  validateInteger(
    width,
    "عرض النص",
    1,
    4096
  );

  validateInteger(
    height,
    "ارتفاع النص",
    1,
    4096
  );

  validateInteger(
    fontSize,
    "حجم الخط",
    12,
    240
  );

  if (
    width * height > MAX_TEXT_PIXELS
  ) {
    throw new Error(
      "مساحة النص كبيرة جدًا"
    );
  }

  if (
    !["ar", "en"].includes(language)
  ) {
    throw new Error(
      "اللغة غير مدعومة"
    );
  }

  if (
    !["normal", "bold"]
      .includes(fontWeight)
  ) {
    throw new Error(
      "وزن الخط غير مدعوم"
    );
  }

  if (
    !["top", "centre", "bottom"]
      .includes(verticalAlign)
  ) {
    throw new Error(
      "المحاذاة العمودية غير صالحة"
    );
  }

  const safeColor =
    validateColor(color);

  const alignment =
    resolveAlignment(
      align,
      language
    );

  const selectedFont =
    await resolveFont(
      language,
      fontWeight
    );

  const safeText =
    escapeMarkup(normalizedText);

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

  let attempts = 0;

  let lastRenderError = null;

  const fontSizes =
    createFontSizes(fontSize);

  // =======================================================
  // Render and fit text
  // =======================================================

  for (const currentSize of fontSizes) {
    attempts += 1;

    try {
      const result = await sharp({
        text: {
          text: markup,

          font:
            `${selectedFont.family} ` +
            `${selectedFont.style} ` +
            `${currentSize}`,

          fontfile:
            selectedFont.file,

          width,

          align:
            alignment,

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
        result.info.width > 0 &&
        result.info.height > 0 &&
        result.info.width <= width &&
        result.info.height <= height
      ) {
        rendered = result;

        finalFontSize =
          currentSize;

        break;
      }

      lastRenderError =
        "TEXT_EXCEEDS_LAYER_BOUNDS";
    } catch (error) {
      lastRenderError = String(
        error?.message ||
        "UNKNOWN_TEXT_RENDER_ERROR"
      );

      if (
        !isRecoverableTextError(error)
      ) {
        throw new Error(
          "TEXT_RENDER_FAILED: " +
          lastRenderError
        );
      }
    }
  }

  if (!rendered) {
    console.error(
      "[Template Text]",
      JSON.stringify({
        renderer_version:
          TEXT_RENDERER_VERSION,

        language,
        width,
        height,

        requested_font_size:
          fontSize,

        attempts,

        error:
          lastRenderError ||
          "TEXT_DOES_NOT_FIT",
      })
    );

    throw new Error(
      "TEXT_RENDER_FAILED: " +
      (
        lastRenderError ||
        "TEXT_DOES_NOT_FIT"
      )
    );
  }

  // =======================================================
  // Position rendered text
  // =======================================================

  let left = 0;
  let top = 0;

  if (alignment === "centre") {
    left = Math.floor(
      (
        width -
        rendered.info.width
      ) / 2
    );
  }

  if (alignment === "right") {
    left =
      width -
      rendered.info.width;
  }

  if (
    verticalAlign === "centre"
  ) {
    top = Math.floor(
      (
        height -
        rendered.info.height
      ) / 2
    );
  }

  if (
    verticalAlign === "bottom"
  ) {
    top =
      height -
      rendered.info.height;
  }

  // =======================================================
  // Compose transparent text layer
  // =======================================================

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
        input:
          rendered.data,

        left,
        top,
      },
    ])
    .png()
    .toBuffer();

  // =======================================================
  // Final result
  // =======================================================

  return {
    buffer,

    metadata: {
      renderer:
        "zahla-text-renderer",

      renderer_version:
        TEXT_RENDERER_VERSION,

      width,
      height,
      language,

      font_family:
        selectedFont.family,

      font_weight:
        fontWeight,

      font_source:
        "fontsource",

      fontconfig_initialized:
        true,

      requested_font_size:
        fontSize,

      rendered_font_size:
        finalFontSize,

      font_size_adjusted:
        finalFontSize !== fontSize,

      render_attempts:
        attempts,

      alignment,

      vertical_alignment:
        verticalAlign,

      mime_type:
        "image/png",

      file_size_bytes:
        buffer.length,

      openai_used:
        false,

      runway_used:
        false,
    },
  };
}
