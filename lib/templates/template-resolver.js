import "server-only";

export const TEMPLATE_RESOLVER_VERSION = "1.0.0";

const MAX_LAYERS = 20;

const TEXT_SOURCES = new Set([
  "product_name",
  "headline",
  "price_display",
  "discount_label",
  "call_to_action",
]);

const IMAGE_SOURCES = new Set([
  "product_image",
  "shop_logo",
]);

const CUSTOMIZATION_KEYS = new Set([
  "headline",
  "call_to_action",
  "primary_color",
  "background_color",
  "language",
  "discount_label",
]);

const RATIOS = {
  "1:1": [1, 1],
  "4:5": [4, 5],
  "9:16": [9, 16],
  "16:9": [16, 9],
};

function isObject(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function normalizeText(value, max = 500) {
  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value !== "string") {
    throw new Error("قيمة النص غير صالحة");
  }

  const text = value
    .normalize("NFC")
    .replace(
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g,
      ""
    )
    .trim();

  if (Array.from(text).length > max) {
    throw new Error("النص أكبر من الحد المسموح");
  }

  return text;
}

function validateColor(value) {
  if (
    typeof value !== "string" ||
    !/^#[0-9a-fA-F]{6}$/.test(value)
  ) {
    throw new Error("لون القالب غير صالح");
  }

  return value;
}

function validateDimensions(width, height, format) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > 4096 ||
    height > 4096 ||
    width * height > 8294400
  ) {
    throw new Error("أبعاد القالب غير صالحة");
  }

  if (
    !Object.prototype.hasOwnProperty.call(
      RATIOS,
      format
    )
  ) {
    throw new Error("مقاس القالب غير مدعوم");
  }

  const ratio = RATIOS[format];

  if (width * ratio[1] !== height * ratio[0]) {
    throw new Error("أبعاد القالب لا تطابق المقاس");
  }
}

function validatePosition(element, width, height) {
  const position = {
    left: element.left,
    top: element.top,
    width: element.width,
    height: element.height,
  };

  if (
    !Object.values(position).every(Number.isInteger) ||
    position.left < 0 ||
    position.top < 0 ||
    position.width < 1 ||
    position.height < 1 ||
    position.left + position.width > width ||
    position.top + position.height > height
  ) {
    throw new Error("إحداثيات طبقة القالب غير صالحة");
  }

  return position;
}

function resolvePrice(price, currency) {
  if (
    price === null ||
    price === undefined ||
    price === ""
  ) {
    return "";
  }

  if (
    typeof price !== "number" &&
    typeof price !== "string"
  ) {
    throw new Error("سعر المنتج غير صالح");
  }

  if (
    typeof price === "string" &&
    !/^\d+(\.\d+)?$/.test(price.trim())
  ) {
    throw new Error("سعر المنتج غير صالح");
  }

  const amount = Number(price);

  if (
    !Number.isFinite(amount) ||
    amount < 0 ||
    amount > 1000000000
  ) {
    throw new Error("سعر المنتج غير صالح");
  }

  if (
    typeof currency !== "string" ||
    !/^[A-Z]{3}$/.test(currency)
  ) {
    throw new Error("عملة المنتج غير صالحة");
  }

  const formatted = new Intl.NumberFormat(
    "en-US",
    {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }
  ).format(amount);

  return `${formatted} ${currency}`;
}

function resolveCustomization(
  schema,
  defaults,
  customization
) {
  if (!isObject(customization)) {
    throw new Error("تخصيصات القالب غير صالحة");
  }

  const values = {
    ...defaults,
  };

  for (const [key, value] of Object.entries(
    customization
  )) {
    if (
      !CUSTOMIZATION_KEYS.has(key) ||
      schema[key] !== true
    ) {
      throw new Error(
        `تخصيص غير مسموح: ${key}`
      );
    }

    values[key] = value;
  }

  return values;
}

function resolveImage(buffer, required, key) {
  if (buffer === null || buffer === undefined) {
    if (required) {
      throw new Error(
        `صورة مطلوبة غير متوفرة: ${key}`
      );
    }

    return null;
  }

  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length === 0 ||
    buffer.length > 20 * 1024 * 1024
  ) {
    throw new Error(
      `ملف صورة غير صالح: ${key}`
    );
  }

  return buffer;
}

export function resolveImageTemplate({
  template,
  version,
  product,
  customization = {},
  productImageBuffer = null,
  shopLogoBuffer = null,
} = {}) {
  if (
    !isObject(template) ||
    !isObject(version) ||
    !isObject(product)
  ) {
    throw new Error("بيانات القالب أو المنتج غير صالحة");
  }

  if (
    template.template_type !== "image" ||
    version.renderer !== "image"
  ) {
    throw new Error("القالب ليس قالب صور");
  }

  if (
    !template.id ||
    !version.id ||
    version.template_id !== template.id
  ) {
    throw new Error("إصدار القالب غير مطابق");
  }

  if (version.schema_version !== 1) {
    throw new Error("إصدار بنية القالب غير مدعوم");
  }

  const width = version.width;
  const height = version.height;
  const format = template.format;

  validateDimensions(width, height, format);

  const layout = version.layout_config ?? {};
  const schema = version.customization_schema ?? {};
  const defaults = version.default_values ?? {};
  const settings = version.render_settings ?? {};

  if (
    ![layout, schema, defaults, settings].every(
      isObject
    )
  ) {
    throw new Error("إعدادات القالب غير صالحة");
  }

  if (
    !Array.isArray(version.elements) ||
    version.elements.length === 0 ||
    version.elements.length > MAX_LAYERS
  ) {
    throw new Error("طبقات القالب غير صالحة");
  }

  const values = resolveCustomization(
    schema,
    defaults,
    customization
  );

  const language = values.language ?? "ar";

  if (!["ar", "en"].includes(language)) {
    throw new Error("لغة القالب غير مدعومة");
  }

  const backgroundColor = validateColor(
    values.background_color ??
    layout.background_color ??
    "#FFFFFF"
  );

  const defaultPrimaryColor = validateColor(
    defaults.primary_color ?? "#16A34A"
  );

  const primaryColor = validateColor(
    values.primary_color ?? defaultPrimaryColor
  );

  const currency =
    product.currency ??
    defaults.currency ??
    "AED";

  const sources = {
    product_name: normalizeText(product.name),

    headline: normalizeText(
      values.headline,
      160
    ),

    price_display: resolvePrice(
      product.price,
      currency
    ),

    discount_label: normalizeText(
      values.discount_label,
      40
    ),

    call_to_action: normalizeText(
      values.call_to_action ??
      (language === "ar"
        ? "اطلب الآن"
        : "Order Now"),
      80
    ),
  };

  const imageSources = {
    product_image: productImageBuffer,
    shop_logo: shopLogoBuffer,
  };

  const layers = [];
  const skippedLayers = [];
  const usedKeys = new Set();

  function resolveColor(color) {
    const original = validateColor(color);

    if (
      original.toUpperCase() ===
      defaultPrimaryColor.toUpperCase()
    ) {
      return primaryColor;
    }

    return original;
  }

  for (const element of version.elements) {
    if (!isObject(element)) {
      throw new Error("طبقة قالب غير صالحة");
    }

    const key = element.key;

    if (
      typeof key !== "string" ||
      !/^[a-zA-Z0-9_-]{1,120}$/.test(key) ||
      usedKeys.has(key)
    ) {
      throw new Error("معرف طبقة غير صالح أو مكرر");
    }

    usedKeys.add(key);

    const position = validatePosition(
      element,
      width,
      height
    );

    if (
      element.required !== undefined &&
      typeof element.required !== "boolean"
    ) {
      throw new Error("إعداد الطبقة المطلوبة غير صالح");
    }

    if (
      element.visible_when !== undefined
    ) {
      if (
        !TEXT_SOURCES.has(element.visible_when)
      ) {
        throw new Error("شرط ظهور الطبقة غير مدعوم");
      }

      if (!sources[element.visible_when]) {
        skippedLayers.push(key);
        continue;
      }
    }

    if (element.type === "rectangle") {
      layers.push({
        type: "rectangle",
        ...position,
        color: resolveColor(
          element.color ?? "#FFFFFF"
        ),
      });

      continue;
    }

    if (element.type === "image") {
      if (!IMAGE_SOURCES.has(element.source)) {
        throw new Error("مصدر الصورة غير مدعوم");
      }

      const buffer = resolveImage(
        imageSources[element.source],
        element.required === true,
        key
      );

      if (!buffer) {
        skippedLayers.push(key);
        continue;
      }

      const fit = element.fit ?? "contain";

      if (!["contain", "cover"].includes(fit)) {
        throw new Error("طريقة تركيب الصورة غير مدعومة");
      }

      layers.push({
        type: "image",
        ...position,
        buffer,
        fit,
      });

      continue;
    }

    if (element.type === "text") {
      if (!TEXT_SOURCES.has(element.source)) {
        throw new Error("مصدر النص غير مدعوم");
      }

      const text = sources[element.source];

      if (!text) {
        if (element.required === true) {
          throw new Error(
            `نص مطلوب غير متوفر: ${key}`
          );
        }

        skippedLayers.push(key);
        continue;
      }

      layers.push({
        type: "text",
        ...position,

        text,

        fontSize:
          element.fontSize ?? 48,

        fontWeight:
          element.fontWeight ?? "normal",

        color: resolveColor(
          element.color ?? "#111827"
        ),

        language,

        align:
          element.align ?? "auto",

        verticalAlign:
          element.verticalAlign ?? "centre",
      });

      continue;
    }

    throw new Error("نوع طبقة القالب غير مدعوم");
  }

  if (layers.length === 0) {
    throw new Error("لا توجد طبقات قابلة للإنتاج");
  }

  const outputFormat =
    settings.output_format ?? "png";

  if (
    !["png", "jpeg", "webp"].includes(
      outputFormat
    )
  ) {
    throw new Error("صيغة الإخراج غير مدعومة");
  }

  return {
    renderOptions: {
      width,
      height,
      format,
      backgroundColor,
      layers,
      outputFormat,
      quality: 90,
    },

    metadata: {
      resolver: "zahla-template-resolver",

      resolver_version:
        TEMPLATE_RESOLVER_VERSION,

      template_id: template.id,

      template_version_id: version.id,

      version_number:
        version.version_number,

      schema_version:
        version.schema_version,

      language,
      currency,

      original_layers_count:
        version.elements.length,

      resolved_layers_count:
        layers.length,

      skipped_layers:
        skippedLayers,

      generation_mode: "template",

      openai_used: false,
      runway_used: false,
    },
  };
}
