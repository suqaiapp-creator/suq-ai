import "server-only";
import path from "node:path";
import { access } from "node:fs/promises";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";

export const TEXT_RENDERER_VERSION = "1.5.0";
const MAX_TEXT_LENGTH = 500;
const MAX_TEXT_PIXELS = 4194304;
const MAX_SOURCE_PIXELS = 16777216;
const MIN_FONT_SIZE = 12;
const FONT_ROOT = path.join(process.cwd(), "assets", "fonts");
const FONT_FILES = [
  ["NotoSansArabic-Regular.ttf", "ZahlaArabicRegular"],
  ["NotoSansArabic-Bold.ttf", "ZahlaArabicBold"],
  ["NotoSans-Regular.ttf", "ZahlaEnglishRegular"],
  ["NotoSans-Bold.ttf", "ZahlaEnglishBold"],
];
let fontInitialization;
async function ensureFonts() {
  if (!fontInitialization) {
    fontInitialization = (async () => {
      for (const [file, family] of FONT_FILES) {
        const filename = path.join(FONT_ROOT, file);
        await access(filename);
        if (!GlobalFonts.registerFromPath(filename, family)) {
          throw new Error(`FONT_REGISTRATION_FAILED: ${file}`);
        }
      }
    })().catch(error => { fontInitialization = null; throw error; });
  }
  await fontInitialization;
}
function integer(value, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) throw new Error("INVALID_TEXT_DIMENSION");
}
function configure(ctx, font, size, language, color) {
  ctx.font = `${size}px "${font.family}", "${font.fallback}"`;
  ctx.direction = language === "ar" ? "rtl" : "ltr";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
}
// Never use actualBoundingBoxLeft/Right to allocate a canvas.
function safeAdvance(ctx, text, size) {
  const width = ctx.measureText(text).width;
  const limit = Math.max(size * 4, Array.from(text).length * size * 4);
  return Number.isFinite(width) && width > 0 && width <= limit ? width : null;
}
function wrap(ctx, text, size, width) {
  const lines = [];
  for (const paragraph of text.split("\n")) {
    const words = paragraph.trim().split(/\s+/);
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      const advance = safeAdvance(ctx, candidate, size);
      // If metrics are invalid, keep the phrase intact for raster fitting.
      if (line && advance !== null && advance > width) {
        lines.push(line); line = word;
      } else line = candidate;
    }
    lines.push(line);
  }
  return lines;
}
function pixelBounds(ctx, width, height) {
  const data = ctx.getImageData(0, 0, width, height).data;
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] !== 0) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  return right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}
function rasterLine(text, font, size, language, color, measure) {
  if (!text.trim()) return null;
  const advance = safeAdvance(measure, text, size);
  const count = Array.from(text).length;
  // Bounded scratch space independent of anomalous glyph bounds.
  const width = Math.ceil(Math.max(128, (advance ?? count * size * 2) + size * 8));
  const height = Math.ceil(Math.max(64, size * 8));
  if (width > 8192 || height > 8192 || width * height > MAX_SOURCE_PIXELS) throw new Error("TEXT_SOURCE_TOO_LARGE");
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  configure(ctx, font, size, language, color);
  ctx.fillText(text, width / 2, height / 2);
  const bounds = pixelBounds(ctx, width, height);
  if (!bounds) throw new Error("EMPTY_TEXT_RENDER");
  if (bounds.left < 2 || bounds.top < 2 || bounds.left + bounds.width > width - 2 || bounds.top + bounds.height > height - 2) throw new Error("TEXT_RASTER_CLIPPED");
  const cropped = createCanvas(bounds.width, bounds.height);
  cropped.getContext("2d").drawImage(canvas, bounds.left, bounds.top, bounds.width, bounds.height, 0, 0, bounds.width, bounds.height);
  return cropped;
}
function rasterLayout(text, font, size, language, color, width) {
  const measure = createCanvas(64, 64).getContext("2d");
  configure(measure, font, size, language, color);
  const lines = wrap(measure, text, size, width);
  if (lines.length > 100) throw new Error("TEXT_TOO_MANY_LINES");
  const rendered = [];
  let totalPixels = 0;
  for (const line of lines) {
    const canvas = rasterLine(line, font, size, language, color, measure);
    totalPixels += canvas ? canvas.width * canvas.height : 0;
    if (totalPixels > MAX_SOURCE_PIXELS) throw new Error("TEXT_SOURCE_TOO_LARGE");
    rendered.push(canvas);
  }
  const gap = Math.max(1, Math.round(size * 0.2));
  const lineHeights = rendered.map(c => c ? c.height : Math.ceil(size));
  const sourceWidth = Math.max(1, ...rendered.map(c => c ? c.width : 0));
  const sourceHeight = lineHeights.reduce((a,b) => a+b, 0) + gap * (lines.length - 1);
  if (sourceWidth > 8192 || sourceHeight > 8192 || sourceWidth * sourceHeight > MAX_SOURCE_PIXELS) throw new Error("TEXT_SOURCE_TOO_LARGE");
  return { rendered, lineHeights, gap, sourceWidth, sourceHeight, linesCount: lines.length };
}
export async function renderTemplateText({ text, width = 900, height = 200, fontSize = 48, color = "#111827", fontWeight = "normal", language = "ar", align = "auto", verticalAlign = "centre" } = {}) {
  integer(width, 1, 4096); integer(height, 1, 4096); integer(fontSize, MIN_FONT_SIZE, 240);
  if (width * height > MAX_TEXT_PIXELS || width <= 4 || height <= 4) throw new Error("INVALID_TEXT_AREA");
  if (typeof text !== "string") throw new Error("INVALID_TEXT");
  const normalized = text.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (!normalized || Array.from(normalized).length > MAX_TEXT_LENGTH) throw new Error("INVALID_TEXT_LENGTH");
  if (!/^#[0-9a-fA-F]{6}$/.test(color) || !["ar", "en"].includes(language) || !["normal", "bold"].includes(fontWeight)) throw new Error("INVALID_TEXT_STYLE");
  const alignment = align === "auto" ? (language === "ar" ? "right" : "left") : align;
  if (!["left", "centre", "right"].includes(alignment) || !["top", "centre", "bottom"].includes(verticalAlign)) throw new Error("INVALID_TEXT_ALIGNMENT");
  await ensureFonts();
  const suffix = fontWeight === "bold" ? "Bold" : "Regular";
  const font = { family: `Zahla${language === "ar" ? "Arabic" : "English"}${suffix}`, fallback: `Zahla${language === "ar" ? "English" : "Arabic"}${suffix}` };
  let best = null, attempts = 0, lastError = null;
  const sizes = [...new Set([fontSize, Math.max(12, Math.floor(fontSize * .8)), Math.max(12, Math.floor(fontSize * .6)), 12])];
  for (const size of sizes) {
    attempts++;
    try {
      const layout = rasterLayout(normalized, font, size, language, color, width - 4);
      const scale = Math.min(1, (width - 4) / layout.sourceWidth, (height - 4) / layout.sourceHeight);
      if (!best || size * scale > best.size * best.scale) best = { layout, size, scale };
      if (scale === 1) break;
    } catch (error) { lastError = error; }
  }
  if (!best) {
    console.error("[Template Text]", JSON.stringify({ renderer_version: TEXT_RENDERER_VERSION, language, width, height, attempts, error: lastError?.message || "TEXT_LAYOUT_FAILED" }));
    throw new Error("TEXT_LAYOUT_FAILED");
  }
  const { layout, size, scale } = best;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const drawHeight = layout.sourceHeight * scale;
  let y = verticalAlign === "top" ? 2 : verticalAlign === "bottom" ? height - drawHeight - 2 : (height - drawHeight) / 2;
  for (let i = 0; i < layout.rendered.length; i++) {
    const line = layout.rendered[i];
    if (line) {
      const w = line.width * scale, h = line.height * scale;
      const x = alignment === "left" ? 2 : alignment === "right" ? width - w - 2 : (width - w) / 2;
      ctx.drawImage(line, x, y, w, h);
    }
    y += (layout.lineHeights[i] + layout.gap) * scale;
  }
  if (!pixelBounds(ctx, width, height)) throw new Error("EMPTY_TEXT_RENDER");
  const buffer = canvas.toBuffer("image/png");
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error("EMPTY_TEXT_RENDER");
  const effective = Math.round(size * scale * 100) / 100;
  const metadata = {
    renderer: "zahla-text-renderer", renderer_version: TEXT_RENDERER_VERSION, engine: "canvas", width, height, language,
    font_family: language === "ar" ? "Noto Sans Arabic" : "Noto Sans", font_weight: fontWeight, font_source: "local-ttf",
    requested_font_size: fontSize, rendered_font_size: effective, font_size_adjusted: size !== fontSize || scale < 1,
    render_attempts: attempts, lines_count: layout.linesCount, proportional_scaling: scale < 1, scale_factor: scale,
    readability_warning: effective < MIN_FONT_SIZE, source_width: layout.sourceWidth, source_height: layout.sourceHeight,
    alignment, vertical_alignment: verticalAlign, mime_type: "image/png", file_size_bytes: buffer.length, openai_used: false, runway_used: false,
  };
  console.info("[Template Text Fit]", JSON.stringify(metadata));
  return { buffer, metadata };
}
