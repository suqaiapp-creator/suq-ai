import "server-only";

import path from "node:path";

import {
  access,
} from "node:fs/promises";

import {
  createCanvas,
  GlobalFonts,
} from "@napi-rs/canvas";

export const TEXT_RENDERER_VERSION = "1.3.0";

const MAX_TEXT_LENGTH = 500;
const MAX_TEXT_PIXELS = 4194304;
const MAX_RENDER_ATTEMPTS = 12;

const FONT_ROOT = path.join(
  process.cwd(),
  "assets",
  "fonts"
);

const FONT_FILES = [
  {
    file: "NotoSansArabic-Regular.ttf",
    family: "ZahlaArabicRegular",
  },
  {
    file: "NotoSansArabic-Bold.ttf",
    family: "ZahlaArabicBold",
  },
  {
    file: "NotoSans-Regular.ttf",
    family: "ZahlaEnglishRegular",
  },
  {
    file: "NotoSans-Bold.ttf",
    family: "ZahlaEnglishBold",
  },
];

let fontInitialization = null;

// =========================================================
// Initialize local fonts
// =========================================================

async function initializeFonts() {
  for (const item of FONT_FILES) {
    const fontPath = path.join(
      FONT_ROOT,
      item.file
    );

    try {
      await access(fontPath);
    } catch {
      throw new Error(
        `FONT_FILE_NOT_FOUND: ${item.file}`
      );
    }

    const registered =
      GlobalFonts.registerFromPath(
        fontPath,
        item.family
      );

    if (!registered) {
      throw new Error(
        `FONT_REGISTRATION_FAILED: ${item.file}`
      );
    }
  }

  return true;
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

function resolveFont(language, weight) {
  const bold = weight === "bold";

  if (language === "ar") {
    return {
      family: bold
        ? "ZahlaArabicBold"
        : "ZahlaArabicRegular",

      fallback: bold
        ? "ZahlaEnglishBold"
        : "ZahlaEnglishRegular",

      displayFamily:
        "Noto Sans Arabic",
    };
  }

  return {
    family: bold
      ? "ZahlaEnglishBold"
      : "ZahlaEnglishRegular",

    fallback: bold
      ? "ZahlaArabicBold"
      : "ZahlaArabicRegular",

    displayFamily:
      "Noto Sans",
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
// Font sizes
// =========================================================

function createFontSizes(fontSize) {
  const minimum = Math.max(
    12,
    Math.floor(fontSize * 0.6)
  );

  const step = Math.max(
    2,
    Math.ceil(
      (fontSize - minimum) /
      (MAX_RENDER_ATTEMPTS - 1)
    )
  );

  const sizes = [];

  let current = fontSize;

  while (
    current > minimum &&
    sizes.length <
      MAX_RENDER_ATTEMPTS - 1
  ) {
    sizes.push(current);

    current = Math.max(
      minimum,
      current - step
    );
  }

  if (!sizes.includes(minimum)) {
    sizes.push(minimum);
  }

  return sizes;
}

// =========================================================
// Canvas font configuration
// =========================================================

function configureFont(
  context,
  font,
  size,
  language
) {
  context.font =
    `${size}px "${font.family}", ` +
    `"${font.fallback}"`;

  context.direction =
    language === "ar"
      ? "rtl"
      : "ltr";

  context.textBaseline =
    "alphabetic";

  context.textAlign = "left";
}

// =========================================================
// Measure text
// =========================================================

function measureLine(
  context,
  text,
  fontSize
) {
  const metrics =
    context.measureText(text);

  const ascent = Math.max(
    0,
    Number(
      metrics.actualBoundingBoxAscent
    ) || fontSize * 0.8
  );

  const descent = Math.max(
    0,
    Number(
      metrics.actualBoundingBoxDescent
    ) || fontSize * 0.2
  );

  const left = Number(
    metrics.actualBoundingBoxLeft
  ) || 0;

  const right = Number(
    metrics.actualBoundingBoxRight
  ) || metrics.width;

  const minX = Math.min(
    0,
    -left
  );

  const maxX = Math.max(
    metrics.width,
    right
  );

  return {
    width: maxX - minX,
    minX,
    ascent,
    descent,
  };
}

// =========================================================
// Grapheme segmentation
// =========================================================

function splitGraphemes(
  text,
  language
) {
  if (
    typeof Intl.Segmenter ===
      "function"
  ) {
    const segmenter =
      new Intl.Segmenter(
        language,
        {
          granularity: "grapheme",
        }
      );

    return Array.from(
      segmenter.segment(text),
      (item) => item.segment
    );
  }

  return Array.from(text);
}

// =========================================================
// Split long words
// =========================================================

function splitLongWord(
  context,
  word,
  maxWidth,
  fontSize,
  language
) {
  const parts = [];

  let current = "";

  for (
    const character of
    splitGraphemes(word, language)
  ) {
    const candidate =
      current + character;

    const measured = measureLine(
      context,
      candidate,
      fontSize
    );

    if (
      measured.width > maxWidth &&
      current
    ) {
      parts.push(current);
      current = character;
    } else {
      current = candidate;
    }
  }

  if (current) {
    parts.push(current);
  }

  return parts;
}

// =========================================================
// Word wrapping
// =========================================================

function wrapText(
  context,
  text,
  maxWidth,
  fontSize,
  language
) {
  const lines = [];

  const paragraphs =
    text.split("\n");

  for (const paragraph of paragraphs) {
    const trimmed =
      paragraph.trim();

    if (!trimmed) {
      lines.push("");
      continue;
    }

    const words =
      trimmed.split(/\s+/);

    let currentLine = "";

    for (const word of words) {
      const candidate =
        currentLine
          ? `${currentLine} ${word}`
          : word;

      if (
        measureLine(
          context,
          candidate,
          fontSize
        ).width <= maxWidth
      ) {
        currentLine = candidate;
        continue;
      }

      if (currentLine) {
        lines.push(currentLine);
        currentLine = "";
      }

      if (
        measureLine(
          context,
          word,
          fontSize
        ).width <= maxWidth
      ) {
        currentLine = word;
        continue;
      }

      const parts =
        splitLongWord(
          context,
          word,
          maxWidth,
          fontSize,
          language
        );

      for (
        let index = 0;
        index < parts.length;
        index += 1
      ) {
        if (
          index === parts.length - 1
        ) {
          currentLine =
            parts[index];
        } else {
          lines.push(parts[index]);
        }
      }
    }

    if (currentLine) {
      lines.push(currentLine);
    }
  }

  return lines;
}

// =========================================================
// Calculate text layout
// =========================================================

function calculateLayout({
  context,
  text,
  width,
  height,
  font,
  fontSize,
  language,
}) {
  configureFont(
    context,
    font,
    fontSize,
    language
  );

  const padding = 2;

  const availableWidth =
    width - padding * 2;

  const availableHeight =
    height - padding * 2;

  if (
    availableWidth <= 0 ||
    availableHeight <= 0
  ) {
    return null;
  }

  const lines = wrapText(
    context,
    text,
    availableWidth,
    fontSize,
    language
  );

  if (lines.length === 0) {
    return null;
  }

  const measuredLines =
    lines.map((line) => ({
      text: line,

      ...measureLine(
        context,
        line,
        fontSize
      ),
    }));

  const maximumWidth = Math.max(
    ...measuredLines.map(
      (line) => line.width
    )
  );

  const ascent = Math.max(
    ...measuredLines.map(
      (line) => line.ascent
    )
  );

  const descent = Math.max(
    ...measuredLines.map(
      (line) => line.descent
    )
  );

  const lineHeight = Math.max(
    Math.ceil(fontSize * 1.25),

    Math.ceil(
      ascent + descent
    )
  );

  const totalHeight =
    ascent +
    descent +
    (lines.length - 1) *
      lineHeight;

  if (
    maximumWidth >
      availableWidth ||

    totalHeight >
      availableHeight
  ) {
    return null;
  }

  return {
    lines: measuredLines,
    ascent,
    descent,
    lineHeight,
    totalHeight,
    padding,
  };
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
    width * height >
      MAX_TEXT_PIXELS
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

  await ensureFontsInitialized();

  const selectedFont =
    resolveFont(
      language,
      fontWeight
    );

  // =======================================================
  // Create transparent canvas
  // =======================================================

  const canvas = createCanvas(
    width,
    height
  );

  const context =
    canvas.getContext("2d");

  context.clearRect(
    0,
    0,
    width,
    height
  );

  // =======================================================
  // Fit text to layer
  // =======================================================

  let layout = null;

  let finalFontSize = fontSize;

  let attempts = 0;

  for (
    const currentSize of
    createFontSizes(fontSize)
  ) {
    attempts += 1;

    const candidate =
      calculateLayout({
        context,

        text:
          normalizedText,

        width,
        height,

        font:
          selectedFont,

        fontSize:
          currentSize,

        language,
      });

    if (candidate) {
      layout = candidate;

      finalFontSize =
        currentSize;

      break;
    }
  }

  if (!layout) {
    console.error(
      "[Template Text]",
      JSON.stringify({
        renderer_version:
          TEXT_RENDERER_VERSION,

        engine:
          "canvas",

        language,
        width,
        height,

        requested_font_size:
          fontSize,

        attempts,

        error:
          "TEXT_DOES_NOT_FIT",
      })
    );

    throw new Error(
      "TEXT_DOES_NOT_FIT"
    );
  }

  // =======================================================
  // Configure final text
  // =======================================================

  configureFont(
    context,
    selectedFont,
    finalFontSize,
    language
  );

  context.fillStyle =
    safeColor;

  let top = layout.padding;

  if (
    verticalAlign === "centre"
  ) {
    top =
      (
        height -
        layout.totalHeight
      ) / 2;
  }

  if (
    verticalAlign === "bottom"
  ) {
    top =
      height -
      layout.totalHeight -
      layout.padding;
  }

  let baseline =
    top + layout.ascent;

  // =======================================================
  // Draw text lines
  // =======================================================

  for (const line of layout.lines) {
    let left =
      layout.padding;

    if (
      alignment === "centre"
    ) {
      left =
        (width - line.width) / 2;
    }

    if (
      alignment === "right"
    ) {
      left =
        width -
        line.width -
        layout.padding;
    }

    if (line.text) {
      context.fillText(
        line.text,

        left - line.minX,

        baseline
      );
    }

    baseline +=
      layout.lineHeight;
  }

  // =======================================================
  // Export transparent PNG
  // =======================================================

  const buffer =
    canvas.toBuffer("image/png");

  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length === 0
  ) {
    throw new Error(
      "EMPTY_TEXT_RENDER"
    );
  }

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

      engine:
        "canvas",

      width,
      height,
      language,

      font_family:
        selectedFont.displayFamily,

      font_weight:
        fontWeight,

      font_source:
        "local-ttf",

      requested_font_size:
        fontSize,

      rendered_font_size:
        finalFontSize,

      font_size_adjusted:
        finalFontSize !== fontSize,

      render_attempts:
        attempts,

      lines_count:
        layout.lines.length,

      alignment,

      vertical_alignment:
        verticalAlign,

      mime_type:
        "image/png",

      file_size_bytes:
        buffer.length,

      openai_used: false,
      runway_used: false,
    },
  };
}
