import "server-only";

import path from "node:path";
import { access } from "node:fs/promises";

import {
  createCanvas,
  GlobalFonts,
} from "@napi-rs/canvas";

export const TEXT_RENDERER_VERSION = "1.4.0";

const MAX_TEXT_LENGTH = 500;
const MAX_TEXT_PIXELS = 4194304;
const MAX_RENDER_ATTEMPTS = 20;
const MIN_FONT_SIZE = 12;
const MAX_SOURCE_PIXELS = 16777216;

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
// Initialize fonts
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

function resolveFont(language, weight) {
  const bold = weight === "bold";

  const arabic = bold
    ? "ZahlaArabicBold"
    : "ZahlaArabicRegular";

  const english = bold
    ? "ZahlaEnglishBold"
    : "ZahlaEnglishRegular";

  return {
    family:
      language === "ar" ? arabic : english,

    fallback:
      language === "ar" ? english : arabic,

    displayFamily:
      language === "ar"
        ? "Noto Sans Arabic"
        : "Noto Sans",
  };
}

// =========================================================
// Validation
// =========================================================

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

// =========================================================
// Canvas configuration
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
    language === "ar" ? "rtl" : "ltr";

  context.textBaseline = "alphabetic";
  context.textAlign = "left";
}

function finiteNumber(value, fallback = 0) {
  return Number.isFinite(value)
    ? value
    : fallback;
}

// =========================================================
// Measure actual text bounds
// =========================================================

function measureLine(context, text, fontSize) {
  const metrics = context.measureText(text);

  const advance = Math.max(
    0,
    finiteNumber(metrics.width)
  );

  const actualLeft = finiteNumber(
    metrics.actualBoundingBoxLeft
  );

  const actualRight = finiteNumber(
    metrics.actualBoundingBoxRight,
    advance
  );

  const minX = Math.min(
    0,
    -actualLeft
  );

  const maxX = Math.max(
    advance,
    actualRight
  );

  const ascent = Math.max(
    0,
    finiteNumber(
      metrics.actualBoundingBoxAscent,
      fontSize * 0.8
    )
  );

  const descent = Math.max(
    0,
    finiteNumber(
      metrics.actualBoundingBoxDescent,
      fontSize * 0.2
    )
  );

  return {
    width: Math.max(0, maxX - minX),
    minX,
    ascent,
    descent,
  };
}

// =========================================================
// Font size candidates
// =========================================================

function createFontSizes(fontSize) {
  const difference =
    fontSize - MIN_FONT_SIZE;

  const step = Math.max(
    1,
    Math.ceil(
      difference /
      (MAX_RENDER_ATTEMPTS - 1)
    )
  );

  const sizes = [];

  let current = fontSize;

  while (
    current > MIN_FONT_SIZE &&
    sizes.length < MAX_RENDER_ATTEMPTS - 1
  ) {
    sizes.push(current);

    current = Math.max(
      MIN_FONT_SIZE,
      current - step
    );
  }

  if (!sizes.includes(MIN_FONT_SIZE)) {
    sizes.push(MIN_FONT_SIZE);
  }

  return sizes;
}

// =========================================================
// Grapheme segmentation
// =========================================================

function splitGraphemes(text, language) {
  if (typeof Intl.Segmenter === "function") {
    const segmenter = new Intl.Segmenter(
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
// Wrap text without dropping characters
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

    if (
      current &&
      measureLine(
        context,
        candidate,
        fontSize
      ).width > maxWidth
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

function wrapText(
  context,
  text,
  maxWidth,
  fontSize,
  language
) {
  const lines = [];

  for (const paragraph of text.split("\n")) {
    const trimmed = paragraph.trim();

    if (!trimmed) {
      lines.push("");
      continue;
    }

    const words = trimmed.split(/\s+/);

    let currentLine = "";

    for (const word of words) {
      const candidate = currentLine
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

      const parts = splitLongWord(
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
        if (index === parts.length - 1) {
          currentLine = parts[index];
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
// Calculate layout
// =========================================================

function calculateLayout({
  context,
  text,
  width,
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

  const lines = wrapText(
    context,
    text,
    width,
    fontSize,
    language
  );

  const measuredLines = lines.map(
    (line) => ({
      text: line,

      ...measureLine(
        context,
        line,
        fontSize
      ),
    })
  );

  if (!measuredLines.length) {
    throw new Error("EMPTY_TEXT_LAYOUT");
  }

  const maximumWidth = Math.max(
    1,
    ...measuredLines.map(
      (line) => line.width
    )
  );

  const ascent = Math.max(
    1,
    ...measuredLines.map(
      (line) => line.ascent
    )
  );

  const descent = Math.max(
    0,
    ...measuredLines.map(
      (line) => line.descent
    )
  );

  const lineHeight = Math.max(
    fontSize * 1.15,
    ascent + descent
  );

  const totalHeight = Math.max(
    1,

    ascent +
      descent +
      (measuredLines.length - 1) *
        lineHeight
  );

  return {
    lines: measuredLines,
    maximumWidth,
    ascent,
    descent,
    lineHeight,
    totalHeight,
  };
}

// =========================================================
// Render complete text to temporary canvas
// =========================================================

function renderSource({
  layout,
  font,
  fontSize,
  language,
  alignment,
  color,
}) {
  const padding = Math.max(
    4,
    Math.ceil(fontSize * 0.2)
  );

  const width = Math.ceil(
    layout.maximumWidth + padding * 2
  );

  const height = Math.ceil(
    layout.totalHeight + padding * 2
  );

  if (
    width > 8192 ||
    height > 8192 ||
    width * height > MAX_SOURCE_PIXELS
  ) {
    throw new Error("TEXT_SOURCE_TOO_LARGE");
  }

  const canvas = createCanvas(
    width,
    height
  );

  const context =
    canvas.getContext("2d");

  configureFont(
    context,
    font,
    fontSize,
    language
  );

  context.fillStyle = color;

  let baseline =
    padding + layout.ascent;

  for (const line of layout.lines) {
    let left = padding;

    if (alignment === "centre") {
      left +=
        (layout.maximumWidth - line.width) / 2;
    }

    if (alignment === "right") {
      left +=
        layout.maximumWidth - line.width;
    }

    if (line.text) {
      context.fillText(
        line.text,
        left - line.minX,
        baseline
      );
    }

    baseline += layout.lineHeight;
  }

  return canvas;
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
    MIN_FONT_SIZE,
    240
  );

  if (width * height > MAX_TEXT_PIXELS) {
    throw new Error("مساحة النص كبيرة جدًا");
  }

  if (!["ar", "en"].includes(language)) {
    throw new Error("اللغة غير مدعومة");
  }

  if (!["normal", "bold"].includes(fontWeight)) {
    throw new Error("وزن الخط غير مدعوم");
  }

  if (
    !["top", "centre", "bottom"].includes(
      verticalAlign
    )
  ) {
    throw new Error(
      "المحاذاة العمودية غير صالحة"
    );
  }

  const safeColor = validateColor(color);

  const alignment = resolveAlignment(
    align,
    language
  );

  await ensureFontsInitialized();

  const selectedFont = resolveFont(
    language,
    fontWeight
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
    throw new Error("TEXT_LAYER_TOO_SMALL");
  }

  const measurementCanvas =
    createCanvas(1, 1);

  const measurementContext =
    measurementCanvas.getContext("2d");

  let layout = null;

  let finalFontSize = fontSize;

  let attempts = 0;

  let lastMeasurement = null;

  let bestCandidate = null;

  // =======================================================
  // Try smaller font sizes
  // =======================================================

  for (
    const currentSize of
    createFontSizes(fontSize)
  ) {
    attempts += 1;

    const candidate = calculateLayout({
      context: measurementContext,
      text: normalizedText,
      width: availableWidth,
      font: selectedFont,
      fontSize: currentSize,
      language,
    });

    const sourcePadding = Math.max(
      4,
      Math.ceil(currentSize * 0.2)
    );

    const sourceWidth = Math.ceil(
      candidate.maximumWidth +
      sourcePadding * 2
    );

    const sourceHeight = Math.ceil(
      candidate.totalHeight +
      sourcePadding * 2
    );

    lastMeasurement = {
      font_size: currentSize,
      measured_width: sourceWidth,
      measured_height: sourceHeight,
      lines_count: candidate.lines.length,
    };

    if (
      !Number.isFinite(sourceWidth) ||
      !Number.isFinite(sourceHeight) ||
      sourceWidth > 8192 ||
      sourceHeight > 8192 ||
      sourceWidth * sourceHeight >
        MAX_SOURCE_PIXELS
    ) {
      continue;
    }

    const scale = Math.min(
      1,
      availableWidth / sourceWidth,
      availableHeight / sourceHeight
    );

    const effectiveSize =
      currentSize * scale;

    if (
      !bestCandidate ||
      effectiveSize >
        bestCandidate.effectiveSize
    ) {
      bestCandidate = {
        layout: candidate,
        fontSize: currentSize,
        effectiveSize,
      };
    }

    if (scale === 1) {
      layout = candidate;
      finalFontSize = currentSize;
      break;
    }
  }

  // =======================================================
  // Proportional fallback
  // =======================================================

  if (!layout && bestCandidate) {
    layout = bestCandidate.layout;
    finalFontSize = bestCandidate.fontSize;
  }

  if (!layout) {
    console.error(
      "[Template Text]",
      JSON.stringify({
        renderer_version:
          TEXT_RENDERER_VERSION,

        engine: "canvas",
        language,
        width,
        height,

        requested_font_size: fontSize,

        text_length:
          Array.from(normalizedText).length,

        attempts,
        last_measurement: lastMeasurement,

        error: "TEXT_LAYOUT_FAILED",
      })
    );

    throw new Error("TEXT_LAYOUT_FAILED");
  }

  // =======================================================
  // Draw full text
  // =======================================================

  const source = renderSource({
    layout,
    font: selectedFont,
    fontSize: finalFontSize,
    language,
    alignment,
    color: safeColor,
  });

  // =======================================================
  // Fit complete rendered text into final layer
  // =======================================================

  const scale = Math.min(
    1,
    availableWidth / source.width,
    availableHeight / source.height
  );

  if (!Number.isFinite(scale) || scale <= 0) {
    throw new Error("INVALID_TEXT_SCALE");
  }

  const drawWidth =
    source.width * scale;

  const drawHeight =
    source.height * scale;

  const effectiveFontSize =
    finalFontSize * scale;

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

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";

  let left = padding;
  let top = padding;

  if (alignment === "centre") {
    left = (width - drawWidth) / 2;
  }

  if (alignment === "right") {
    left =
      width - drawWidth - padding;
  }

  if (verticalAlign === "centre") {
    top = (height - drawHeight) / 2;
  }

  if (verticalAlign === "bottom") {
    top =
      height - drawHeight - padding;
  }

  context.drawImage(
    source,
    left,
    top,
    drawWidth,
    drawHeight
  );

  // =======================================================
  // Verify visible text pixels
  // =======================================================

  const pixels = context.getImageData(
    0,
    0,
    width,
    height
  ).data;

  let hasVisiblePixels = false;

  for (
    let index = 3;
    index < pixels.length;
    index += 4
  ) {
    if (pixels[index] > 0) {
      hasVisiblePixels = true;
      break;
    }
  }

  if (!hasVisiblePixels) {
    throw new Error("EMPTY_TEXT_RENDER");
  }

  // =======================================================
  // Export PNG
  // =======================================================

  const buffer =
    canvas.toBuffer("image/png");

  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length === 0
  ) {
    throw new Error("EMPTY_TEXT_RENDER");
  }

  const roundedFontSize =
    Math.round(effectiveFontSize * 100) / 100;

  const roundedScale =
    Math.round(scale * 10000) / 10000;

  console.info(
    "[Template Text Fit]",
    JSON.stringify({
      renderer_version:
        TEXT_RENDERER_VERSION,

      engine: "canvas",

      language,
      width,
      height,

      requested_font_size: fontSize,

      rendered_font_size:
        roundedFontSize,

      source_width: source.width,
      source_height: source.height,

      scale: roundedScale,

      lines_count: layout.lines.length,

      attempts,

      text_length:
        Array.from(normalizedText).length,

      readability_warning:
        effectiveFontSize < MIN_FONT_SIZE,
    })
  );

  // =======================================================
  // Final result
  // =======================================================

  return {
    buffer,

    metadata: {
      renderer: "zahla-text-renderer",

      renderer_version:
        TEXT_RENDERER_VERSION,

      engine: "canvas",

      width,
      height,
      language,

      font_family:
        selectedFont.displayFamily,

      font_weight: fontWeight,
      font_source: "local-ttf",

      requested_font_size: fontSize,

      rendered_font_size:
        roundedFontSize,

      font_size_adjusted:
        finalFontSize !== fontSize ||
        scale < 1,

      render_attempts: attempts,

      lines_count:
        layout.lines.length,

      proportional_scaling:
        scale < 1,

      scale_factor:
        roundedScale,

      readability_warning:
        effectiveFontSize < MIN_FONT_SIZE,

      source_width:
        source.width,

      source_height:
        source.height,

      alignment,

      vertical_alignment:
        verticalAlign,

      mime_type: "image/png",

      file_size_bytes:
        buffer.length,

      openai_used: false,
      runway_used: false,
    },
  };
}
