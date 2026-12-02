import "server-only";
import sharp from "sharp";

export const TEMPLATE_STORAGE_VERSION = "1.0.0";

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 25000000;

const ALLOWED_IMAGE_FORMATS = new Set([
  "jpeg",
  "png",
  "webp",
]);

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// =========================================================
// Errors
// =========================================================

export class TemplateStorageError extends Error {
  constructor(
    message,
    status = 400,
    code = "STORAGE_ERROR"
  ) {
    super(message);

    this.name = "TemplateStorageError";
    this.status = status;
    this.code = code;
  }
}

function fail(message, status, code) {
  throw new TemplateStorageError(
    message,
    status,
    code
  );
}

// =========================================================
// Validate identifiers
// =========================================================

function validateUUID(value) {
  if (
    typeof value !== "string" ||
    !UUID_PATTERN.test(value)
  ) {
    fail(
      "معرف التخزين غير صالح",
      400,
      "INVALID_STORAGE_ID"
    );
  }

  return value;
}

// =========================================================
// Validate authorized context
// =========================================================

function validateAccess(access) {
  if (
    !access ||
    access.authorized !== true ||
    !access.admin ||
    !access.user?.id ||
    !access.shop?.id ||
    !access.product?.id ||
    access.shop.owner_id !== access.user.id ||
    access.product.shop_id !== access.shop.id
  ) {
    fail(
      "صلاحية الوصول إلى ملفات المنتج غير متوفرة",
      403,
      "STORAGE_ACCESS_DENIED"
    );
  }

  validateUUID(access.user.id);
  validateUUID(access.shop.id);
  validateUUID(access.product.id);

  return access;
}

// =========================================================
// Parse trusted Supabase storage URL
// =========================================================

function parseStorageUrl(value) {
  if (
    typeof value !== "string" ||
    value.length > 2048 ||
    !value.trim()
  ) {
    fail(
      "رابط الصورة غير صالح",
      400,
      "INVALID_IMAGE_URL"
    );
  }

  let url;
  let trustedOrigin;

  try {
    url = new URL(value);

    trustedOrigin = new URL(
      process.env.NEXT_PUBLIC_SUPABASE_URL
    ).origin;
  } catch {
    fail(
      "رابط التخزين غير صالح",
      400,
      "INVALID_STORAGE_URL"
    );
  }

  if (
    url.protocol !== "https:" ||
    url.origin !== trustedOrigin ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    fail(
      "مصدر الصورة غير مصرح به",
      403,
      "UNTRUSTED_IMAGE_SOURCE"
    );
  }

  const prefix =
    "/storage/v1/object/public/";

  if (
    !url.pathname.startsWith(prefix)
  ) {
    fail(
      "مسار الصورة غير مدعوم",
      400,
      "INVALID_STORAGE_PATH"
    );
  }

  const relativePath =
    url.pathname.slice(prefix.length);

  if (
    !relativePath ||
    relativePath.includes("%") ||
    relativePath.includes("\\")
  ) {
    fail(
      "مسار الصورة غير صالح",
      400,
      "INVALID_STORAGE_PATH"
    );
  }

  const parts = relativePath.split("/");

  if (
    parts.length < 3 ||
    parts.some(
      (part) =>
        !part ||
        part === "." ||
        part === ".." ||
        !/^[a-zA-Z0-9._-]+$/.test(part)
    )
  ) {
    fail(
      "مسار ملف التخزين غير صالح",
      400,
      "INVALID_STORAGE_PATH"
    );
  }

  const bucket = parts.shift();

  return {
    bucket,
    path: parts.join("/"),
    parts,
  };
}

// =========================================================
// Product image ownership
// =========================================================

function resolveProductImage(access) {
  const source = parseStorageUrl(
    access.product.image_url
  );

  const ownerFolder = source.parts[0];

  const validLegacyPath =
    source.bucket === "product-images" &&
    ownerFolder === access.product.id;

  const validCurrentPath =
    source.bucket === "products" &&
    ownerFolder === access.user.id;

  if (
    !validLegacyPath &&
    !validCurrentPath
  ) {
    fail(
      "صورة المنتج ليست ضمن المسارات المصرح بها",
      403,
      "PRODUCT_IMAGE_ACCESS_DENIED"
    );
  }

  return source;
}

// =========================================================
// Image validation
// =========================================================

async function validateImageBuffer(buffer) {
  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length === 0 ||
    buffer.length > MAX_IMAGE_BYTES
  ) {
    fail(
      "حجم الصورة غير صالح",
      400,
      "INVALID_IMAGE_SIZE"
    );
  }

  let metadata;

  try {
    metadata = await sharp(buffer, {
      limitInputPixels: MAX_IMAGE_PIXELS,
      failOn: "error",
    }).metadata();
  } catch {
    fail(
      "ملف الصورة تالف أو غير مدعوم",
      400,
      "INVALID_IMAGE_CONTENT"
    );
  }

  if (
    !ALLOWED_IMAGE_FORMATS.has(
      metadata.format
    )
  ) {
    fail(
      "صيغة الصورة غير مدعومة",
      400,
      "UNSUPPORTED_IMAGE_FORMAT"
    );
  }

  if (
    !metadata.width ||
    !metadata.height ||
    metadata.width * metadata.height >
      MAX_IMAGE_PIXELS
  ) {
    fail(
      "أبعاد الصورة غير صالحة",
      400,
      "INVALID_IMAGE_DIMENSIONS"
    );
  }

  if ((metadata.pages || 1) > 1) {
    fail(
      "الصور المتحركة غير مدعومة",
      400,
      "ANIMATED_IMAGE_NOT_SUPPORTED"
    );
  }

  return metadata;
}

// =========================================================
// Download from Supabase
// =========================================================

async function downloadImage({
  admin,
  bucket,
  path,
}) {
  const {
    data,
    error,
  } = await admin.storage
    .from(bucket)
    .download(path);

  if (error || !data) {
    fail(
      "تعذر تحميل صورة المنتج",
      502,
      "IMAGE_DOWNLOAD_FAILED"
    );
  }

  if (
    !data.size ||
    data.size > MAX_IMAGE_BYTES
  ) {
    fail(
      "حجم الصورة أكبر من الحد المسموح",
      400,
      "IMAGE_TOO_LARGE"
    );
  }

  const buffer = Buffer.from(
    await data.arrayBuffer()
  );

  const metadata =
    await validateImageBuffer(buffer);

  return {
    buffer,

    metadata: {
      bucket,
      path,
      width: metadata.width,
      height: metadata.height,
      format: metadata.format,
      file_size_bytes: buffer.length,
    },
  };
}

// =========================================================
// Load product image
// =========================================================

export async function loadTemplateProductImage(
  access
) {
  validateAccess(access);

  const source =
    resolveProductImage(access);

  return downloadImage({
    admin: access.admin,
    bucket: source.bucket,
    path: source.path,
  });
}

// =========================================================
// Load optional shop logo
// =========================================================

export async function loadTemplateShopLogo(
  access
) {
  validateAccess(access);

  if (!access.shop.logo_url) {
    return null;
  }

  // Logo storage will be enabled after
  // its ownership rules are verified.

  return null;
}

// =========================================================
// Save admin preview
// =========================================================

export async function saveTemplatePreview({
  access,
  renderId,
  buffer,
} = {}) {
  validateAccess(access);
  validateUUID(renderId);

  if (
    access.profile?.is_super_admin !== true
  ) {
    fail(
      "المعاينة التجريبية متاحة للإدارة فقط",
      403,
      "ADMIN_PREVIEW_REQUIRED"
    );
  }

  const metadata =
    await validateImageBuffer(buffer);

  if (metadata.format !== "png") {
    fail(
      "صيغة المعاينة يجب أن تكون PNG",
      400,
      "INVALID_PREVIEW_FORMAT"
    );
  }

  const bucket = "template-previews";

  const path =
    `${access.user.id}/` +
    `${access.shop.id}/` +
    `${access.product.id}/` +
    `${renderId}.png`;

  const {
    error,
  } = await access.admin.storage
    .from(bucket)
    .upload(path, buffer, {
      contentType: "image/png",
      cacheControl: "60",
      upsert: false,
    });

  if (error) {
    fail(
      "تعذر حفظ معاينة الإعلان",
      500,
      "PREVIEW_UPLOAD_FAILED"
    );
  }

  return {
    success: true,

    storage_bucket: bucket,
    storage_path: path,

    mime_type: "image/png",

    width: metadata.width,
    height: metadata.height,

    file_size_bytes: buffer.length,

    private_storage: true,

    storage_version:
      TEMPLATE_STORAGE_VERSION,
  };
}

// =========================================================
// Create temporary preview URL
// =========================================================

export async function createTemplatePreviewUrl({
  access,
  renderId,
} = {}) {
  validateAccess(access);
  validateUUID(renderId);

  if (
    access.profile?.is_super_admin !== true
  ) {
    fail(
      "غير مصرح لك بعرض المعاينة",
      403,
      "PREVIEW_ACCESS_DENIED"
    );
  }

  const path =
    `${access.user.id}/` +
    `${access.shop.id}/` +
    `${access.product.id}/` +
    `${renderId}.png`;

  const expiresIn = 300;

  const {
    data,
    error,
  } = await access.admin.storage
    .from("template-previews")
    .createSignedUrl(
      path,
      expiresIn
    );

  if (
    error ||
    !data?.signedUrl
  ) {
    fail(
      "تعذر إنشاء رابط المعاينة",
      500,
      "PREVIEW_URL_FAILED"
    );
  }

  return {
    success: true,
    signed_url: data.signedUrl,
    expires_in: expiresIn,
  };
}
