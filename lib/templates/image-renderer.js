import "server-only";
import sharp from "sharp";

import {
  renderTemplateText,
  TEXT_RENDERER_VERSION,
} from "./text-renderer";

export const IMAGE_RENDERER_VERSION = "1.1.0";

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_INPUT_PIXELS = 25000000;
const MAX_OUTPUT_PIXELS = 8294400;
const MAX_TOTAL_LAYER_PIXELS = 25000000;

const SUPPORTED_FORMATS = new Set([
  "jpeg",
  "png",
  "webp",
]);

const SUPPORTED_RATIOS = {
  "1:1": [1, 1],
  "4:5": [4, 5],
  "9:16": [9, 16],
  "16:9": [16, 9],
};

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

function validateColor(value, fallback = "#FFFFFF") {
  const color = value ?? fallback;

  if (
    typeof color !== "string" ||
    !/^#[0-9a-fA-F]{6}$/.test(color)
  ) {
    throw new Error("لون غير صالح");
  }

  return color;
}

function validateCanvas(width, height, format) {
  validateInteger(width, "العرض", 1, 4096);
  validateInteger(height, "الارتفاع", 1, 4096);

  if (width * height > MAX_OUTPUT_PIXELS) {
    throw new Error("مساحة التصميم أكبر من الحد المسموح");
  }

  if (
    typeof format !== "string" ||
    !Object.prototype.hasOwnProperty.call(
      SUPPORTED_RATIOS,
      format
    )
  ) {
    throw new Error("مقاس التصميم غير مدعوم");
  }

  const ratio = SUPPORTED_RATIOS[format];

  if (width * ratio[1] !== height * ratio[0]) {
    throw new Error("أبعاد التصميم لا تطابق المقاس");
  }
}

async function validateImage(buffer) {
  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length === 0 ||
    buffer.length > MAX_IMAGE_BYTES
  ) {
    throw new Error("ملف الصورة غير صالح أو كبير الحجم");
  }

  const metadata = await sharp(buffer, {
    limitInputPixels: MAX_INPUT_PIXELS,
    failOn: "error",
  }).metadata();

  if (!SUPPORTED_FORMATS.has(metadata.format)) {
    throw new Error("نوع الصورة غير مدعوم");
  }

  if (
    !metadata.width ||
    !metadata.height ||
    metadata.width * metadata.height > MAX_INPUT_PIXELS
  ) {
    throw new Error("أبعاد الصورة غير صالحة");
  }

  if ((metadata.pages || 1) > 1) {
    throw new Error("الصور المتحركة غير مدعومة");
  }

  return metadata;
}

async function prepareImage(
  buffer,
  width,
  height,
  fit = "contain"
) {
  await validateImage(buffer);

  return sharp(buffer, {
    limitInputPixels: MAX_INPUT_PIXELS,
    failOn: "error",
  })
    .rotate()
    .resize({
      width,
      height,
      fit,
      position: "centre",
      background: {
        r: 0,
        g: 0,
        b: 0,
        alpha: 0,
      },
    })
    .ensureAlpha()
    .png()
    .toBuffer();
}

function validateLayer(layer, width, height) {
  if (
    !layer ||
    typeof layer !== "object" ||
    Array.isArray(layer)
  ) {
    throw new Error("طبقة تصميم غير صالحة");
  }

  const left = validateInteger(
    layer.left,
    "موضع الطبقة الأفقي",
    0,
    width - 1
  );

  const top = validateInteger(
    layer.top,
    "موضع الطبقة العمودي",
    0,
    height - 1
  );

  const layerWidth = validateInteger(
    layer.width,
    "عرض الطبقة",
    1,
    width
  );

  const layerHeight = validateInteger(
    layer.height,
    "ارتفاع الطبقة",
    1,
    height
  );

  if (
    left + layerWidth > width ||
    top + layerHeight > height
  ) {
    throw new Error("الطبقة خارج حدود التصميم");
  }

  return {
    left,
    top,
    width: layerWidth,
    height: layerHeight,
  };
}

export async function renderTemplateImage({
  width = 1080,
  height = 1080,
  format = "1:1",
  backgroundColor = "#FFFFFF",
  layers = [],
  outputFormat = "png",
  quality = 90,
} = {}) {
  const startedAt = Date.now();

  validateCanvas(width, height, format);

  const background = validateColor(backgroundColor);

  if (!Array.isArray(layers) || layers.length > 20) {
    throw new Error("عدد طبقات التصميم غير صالح");
  }

  if (!SUPPORTED_FORMATS.has(outputFormat)) {
    throw new Error("صيغة الإخراج غير مدعومة");
  }

  validateInteger(quality, "جودة الصورة", 1, 100);

  const composites = [];

  const layerStatistics = {
    image: 0,
    rectangle: 0,
    text: 0,
  };

  const textLayersMetadata = [];

  let totalLayerPixels = 0;

  for (const layer of layers) {
    const position = validateLayer(
      layer,
      width,
      height
    );

    totalLayerPixels +=
      position.width * position.height;

    if (
      totalLayerPixels > MAX_TOTAL_LAYER_PIXELS
    ) {
      throw new Error(
        "إجمالي مساحة الطبقات أكبر من الحد المسموح"
      );
    }

    /*
     * -----------------------------------------
     * IMAGE LAYER
     * -----------------------------------------
     */

    if (layer.type === "image") {
      const fit = layer.fit ?? "contain";

      if (!["contain", "cover"].includes(fit)) {
        throw new Error("طريقة تركيب الصورة غير مدعومة");
      }

      const image = await prepareImage(
        layer.buffer,
        position.width,
        position.height,
        fit
      );

      composites.push({
        input: image,
        left: position.left,
        top: position.top,
      });

      layerStatistics.image += 1;

      continue;
    }

    /*
     * -----------------------------------------
     * RECTANGLE LAYER
     * -----------------------------------------
     */

    if (layer.type === "rectangle") {
      const color = validateColor(layer.color);

      const rectangle = await sharp({
        create: {
          width: position.width,
          height: position.height,
          channels: 4,
          background: color,
        },
      })
        .png()
        .toBuffer();

      composites.push({
        input: rectangle,
        left: position.left,
        top: position.top,
      });

      layerStatistics.rectangle += 1;

      continue;
    }

    /*
     * -----------------------------------------
     * TEXT LAYER
     * -----------------------------------------
     */

    if (layer.type === "text") {
      const textResult = await renderTemplateText({
        text: layer.text,

        width: position.width,
        height: position.height,

        fontSize: layer.fontSize ?? 48,

        color: validateColor(
          layer.color,
          "#111827"
        ),

        fontWeight:
          layer.fontWeight ?? "normal",

        language:
          layer.language ?? "ar",

        align:
          layer.align ?? "auto",

        verticalAlign:
          layer.verticalAlign ?? "centre",
      });

      if (
        !Buffer.isBuffer(textResult.buffer) ||
        textResult.buffer.length === 0
      ) {
        throw new Error(
          "تعذر إنتاج طبقة النص"
        );
      }

      composites.push({
        input: textResult.buffer,
        left: position.left,
        top: position.top,
      });

      layerStatistics.text += 1;

      textLayersMetadata.push({
        layer_index: composites.length - 1,

        language:
          textResult.metadata.language,

        font_family:
          textResult.metadata.font_family,

        font_weight:
          textResult.metadata.font_weight,

        font_source:
          textResult.metadata.font_source,

        requested_font_size:
          textResult.metadata.requested_font_size,

        rendered_font_size:
          textResult.metadata.rendered_font_size,

        font_size_adjusted:
          textResult.metadata.font_size_adjusted,

        alignment:
          textResult.metadata.alignment,

        vertical_alignment:
          textResult.metadata.vertical_alignment,
      });

      continue;
    }

    throw new Error(
      `نوع طبقة غير مدعوم: ${String(layer.type)}`
    );
  }

  /*
   * -----------------------------------------
   * COMPOSE FINAL IMAGE
   * -----------------------------------------
   */

  let pipeline = sharp({
    create: {
      width,
      height,
      channels: 4,
      background,
    },
  });

  if (composites.length > 0) {
    pipeline = pipeline.composite(composites);
  }

  /*
   * -----------------------------------------
   * OUTPUT FORMAT
   * -----------------------------------------
   */

  if (outputFormat === "jpeg") {
    pipeline = pipeline
      .flatten({ background })
      .jpeg({ quality });
  } else if (outputFormat === "webp") {
    pipeline = pipeline.webp({ quality });
  } else {
    pipeline = pipeline.png({
      compressionLevel: 6,
    });
  }

  const { data, info } = await pipeline.toBuffer({
    resolveWithObject: true,
  });

  /*
   * -----------------------------------------
   * FINAL RESULT
   * -----------------------------------------
   */

  return {
    buffer: data,

    metadata: {
      renderer: "zahla-image-renderer",

      renderer_version:
        IMAGE_RENDERER_VERSION,

      text_renderer_version:
        TEXT_RENDERER_VERSION,

      width: info.width,
      height: info.height,
      format,

      output_format: outputFormat,
      mime_type: `image/${outputFormat}`,
      file_size_bytes: data.length,

      layers_count: composites.length,

      layer_statistics: layerStatistics,

      total_layer_pixels: totalLayerPixels,

      text_layers: textLayersMetadata,

      processing_time_ms:
        Date.now() - startedAt,

      generation_mode: "template",

      openai_used: false,
      runway_used: false,
    },
  };
}
