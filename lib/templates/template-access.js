import "server-only";

import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export const TEMPLATE_ACCESS_VERSION = "1.1.0";

export const RESPONSIBILITY_POLICY_VERSION = "1.0";

const BLOCKED_SAFETY_STATUSES = new Set([
  "locked",
  "violation",
  "blocked",
]);

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// =========================================================
// Error handling
// =========================================================

export class TemplateAccessError extends Error {
  constructor(message, status = 403, code = "ACCESS_DENIED") {
    super(message);

    this.name = "TemplateAccessError";
    this.status = status;
    this.code = code;
  }
}

function deny(message, status, code) {
  throw new TemplateAccessError(
    message,
    status,
    code
  );
}

function validateUUID(value, field) {
  if (
    typeof value !== "string" ||
    !UUID_PATTERN.test(value)
  ) {
    deny(
      `معرف ${field} غير صالح`,
      400,
      "INVALID_ID"
    );
  }

  return value;
}

function normalizeStatus(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

// =========================================================
// Supabase admin client
// =========================================================

function getAdminClient() {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL;

  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    deny(
      "إعدادات الاتصال غير مكتملة",
      500,
      "SERVER_CONFIGURATION_ERROR"
    );
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

// =========================================================
// Authenticated client
// =========================================================

async function getAuthenticatedClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,

    process.env
      .NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,

    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },

        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(
              ({ name, value, options }) => {
                cookieStore.set(
                  name,
                  value,
                  options
                );
              }
            );
          } catch {
            // Cookie writes may be unavailable.
          }
        },
      },
    }
  );
}

// =========================================================
// Database errors
// =========================================================

function checkDatabaseError(error, stage) {
  if (!error) return;

  console.error(
    "[Template Access]",
    stage,
    error.code || "DATABASE_ERROR"
  );

  deny(
    "تعذر التحقق من صلاحيات إنتاج الإعلان",
    500,
    "DATABASE_ERROR"
  );
}

// =========================================================
// Authentication and active profile
// =========================================================

async function requireActiveUser(admin) {
  const supabaseAuth =
    await getAuthenticatedClient();

  const {
    data: { user },
    error: authError,
  } = await supabaseAuth.auth.getUser();

  if (authError || !user) {
    deny(
      "يجب تسجيل الدخول أولاً",
      401,
      "AUTH_REQUIRED"
    );
  }

  const {
    data: profile,
    error: profileError,
  } = await admin
    .from("profiles")
    .select(
      "id, role, account_status, is_super_admin"
    )
    .eq("id", user.id)
    .maybeSingle();

  checkDatabaseError(
    profileError,
    "load_profile"
  );

  if (
    !profile ||
    profile.account_status !== "active"
  ) {
    deny(
      "الحساب غير نشط",
      403,
      "ACCOUNT_INACTIVE"
    );
  }

  return {
    user,
    profile,
    supabaseAuth,
  };
}

// =========================================================
// Product ownership and advertising data
// =========================================================

async function loadOwnedProduct({
  admin,
  user,
  productId,
}) {
  const {
    data: product,
    error: productError,
  } = await admin
    .from("products")
    .select(`
      id,
      shop_id,
      name,
      brand,
      category,
      description,
      price,
      currency,
      image_url,
      specifications,
      features,
      manufacturer,
      model_number,
      country_of_origin,
      size_or_volume,
      warranty,
      verification_status,
      ai_status,
      confidence,
      safety_status,
      safety_level,
      locked_at
    `)
    .eq("id", productId)
    .maybeSingle();

  checkDatabaseError(
    productError,
    "load_product"
  );

  if (!product || !product.shop_id) {
    deny(
      "المنتج غير موجود أو غير متاح",
      404,
      "PRODUCT_NOT_FOUND"
    );
  }

  const {
    data: shop,
    error: shopError,
  } = await admin
    .from("shops")
    .select(`
      id,
      owner_id,
      name,
      logo_url,
      currency,
      status,
      phone,
      whatsapp,
      email,
      instagram,
      tiktok,
      snapchat,
      website,
      address,
      emirate,
      country,
      working_hours
    `)
    .eq("id", product.shop_id)
    .eq("owner_id", user.id)
    .maybeSingle();

  checkDatabaseError(
    shopError,
    "load_owned_shop"
  );

  if (!shop) {
    deny(
      "المنتج غير موجود أو غير متاح",
      404,
      "PRODUCT_NOT_FOUND"
    );
  }

  if (shop.status !== "active") {
    deny(
      "المتجر غير نشط",
      403,
      "SHOP_INACTIVE"
    );
  }

  return {
    product,
    shop,
  };
}

// =========================================================
// Confidence classification
// =========================================================

function classifyConfidence(value) {
  if (
    value === null ||
    value === undefined ||
    String(value).trim() === ""
  ) {
    return "unknown";
  }

  const text = normalizeStatus(value);

  if (
    [
      "high",
      "عالي",
      "عالية",
      "مرتفع",
      "مرتفعة",
    ].includes(text)
  ) {
    return "high";
  }

  if (
    [
      "low",
      "medium",
      "منخفض",
      "منخفضة",
      "متوسط",
      "متوسطة",
    ].includes(text)
  ) {
    return "uncertain";
  }

  if (/^\d+(\.\d+)?$/.test(text)) {
    const numeric = Number(text);

    if (
      Number.isFinite(numeric) &&
      numeric >= 0 &&
      numeric <= 1
    ) {
      return numeric >= 0.7
        ? "high"
        : "uncertain";
    }
  }

  return "unknown";
}

// =========================================================
// Product safety
// =========================================================

function validateProductSafety(product) {
  const safetyStatus =
    normalizeStatus(product.safety_status);

  const safetyLevel =
    normalizeStatus(product.safety_level);

  if (
    BLOCKED_SAFETY_STATUSES.has(safetyStatus) ||
    product.locked_at
  ) {
    deny(
      "لا يمكن إنتاج إعلان لهذا المنتج لأنه مقفل أو عليه مخالفة",
      403,
      "PRODUCT_BLOCKED"
    );
  }

  if (safetyLevel === "critical") {
    deny(
      "لا يمكن إنتاج إعلان لهذا المنتج بسبب مستوى الخطورة",
      403,
      "PRODUCT_CRITICAL"
    );
  }

  if (
    safetyStatus !== "clear" ||
    safetyLevel !== "low"
  ) {
    deny(
      "يحتاج المنتج إلى مراجعة السلامة قبل إنتاج الإعلان",
      403,
      "PRODUCT_SAFETY_REVIEW_REQUIRED"
    );
  }
}

// =========================================================
// Responsibility requirements
// =========================================================

function requiresResponsibility(product) {
  const verificationStatus =
    normalizeStatus(
      product.verification_status
    );

  const aiStatus =
    normalizeStatus(product.ai_status);

  const confidence =
    classifyConfidence(product.confidence);

  return (
    verificationStatus !== "verified" ||

    aiStatus !== "completed" ||

    confidence !== "high" ||

    !String(product.brand ?? "").trim() ||

    !String(product.category ?? "").trim() ||

    !String(product.description ?? "").trim()
  );
}

// =========================================================
// Responsibility acceptance
// =========================================================

async function validateResponsibility({
  admin,
  user,
  shop,
  product,
}) {
  const required =
    requiresResponsibility(product);

  if (!required) {
    return {
      required: false,
      accepted: false,
      acceptance_id: null,
      policy_version: null,
    };
  }

  const {
    data: acceptance,
    error: acceptanceError,
  } = await admin
    .from("product_responsibility_acceptances")
    .select(
      "id, policy_version, accepted_at"
    )
    .eq("user_id", user.id)
    .eq("shop_id", shop.id)
    .eq("product_id", product.id)
    .eq(
      "policy_version",
      RESPONSIBILITY_POLICY_VERSION
    )
    .order("accepted_at", {
      ascending: false,
    })
    .limit(1)
    .maybeSingle();

  checkDatabaseError(
    acceptanceError,
    "responsibility_acceptance"
  );

  if (!acceptance) {
    deny(
      "هذا المنتج يحتاج إلى تأكيد مسؤوليتك عن صحة البيانات قبل إنتاج الإعلان",
      409,
      "RESPONSIBILITY_ACCEPTANCE_REQUIRED"
    );
  }

  return {
    required: true,
    accepted: true,
    acceptance_id: acceptance.id,
    policy_version:
      acceptance.policy_version,
    accepted_at:
      acceptance.accepted_at,
  };
}

// =========================================================
// Template and version
// =========================================================

async function loadTemplateVersion({
  admin,
  profile,
  templateVersionId,
  allowDraftPreview,
}) {
  const {
    data: version,
    error: versionError,
  } = await admin
    .from("ad_template_versions")
    .select("*")
    .eq("id", templateVersionId)
    .maybeSingle();

  checkDatabaseError(
    versionError,
    "load_template_version"
  );

  if (!version) {
    deny(
      "القالب غير متاح",
      404,
      "TEMPLATE_NOT_FOUND"
    );
  }

  const {
    data: template,
    error: templateError,
  } = await admin
    .from("ad_templates")
    .select("*")
    .eq("id", version.template_id)
    .maybeSingle();

  checkDatabaseError(
    templateError,
    "load_template"
  );

  if (!template) {
    deny(
      "القالب غير متاح",
      404,
      "TEMPLATE_NOT_FOUND"
    );
  }

  const isPublished =
    template.status === "published" &&
    version.status === "published";

  const isDraftPreview =
    allowDraftPreview === true &&
    profile.is_super_admin === true &&
    version.status === "draft" &&
    ["draft", "published"].includes(
      template.status
    );

  if (!isPublished && !isDraftPreview) {
    deny(
      "القالب غير متاح للاستخدام",
      404,
      "TEMPLATE_NOT_AVAILABLE"
    );
  }

  if (
    template.template_type !== "image" ||
    version.renderer !== "image"
  ) {
    deny(
      "القالب ليس قالب صور",
      400,
      "INVALID_TEMPLATE_TYPE"
    );
  }

  if (
    !["template", "hybrid"].includes(
      template.generation_mode
    )
  ) {
    deny(
      "وضع إنتاج القالب غير مدعوم",
      400,
      "INVALID_GENERATION_MODE"
    );
  }

  if (
    version.schema_version !== 1 ||
    !Array.isArray(version.elements) ||
    version.elements.length === 0 ||
    version.elements.length > 20
  ) {
    deny(
      "القالب غير جاهز للإنتاج",
      409,
      "TEMPLATE_NOT_READY"
    );
  }

  return {
    template,
    version,
    isDraftPreview,
  };
}

// =========================================================
// Main access function
// =========================================================

export async function authorizeImageTemplate({
  productId,
  templateVersionId,
  allowDraftPreview = false,
} = {}) {
  validateUUID(productId, "المنتج");

  validateUUID(
    templateVersionId,
    "إصدار القالب"
  );

  const admin = getAdminClient();

  const {
    user,
    profile,
    supabaseAuth,
  } = await requireActiveUser(admin);

  const {
    product,
    shop,
  } = await loadOwnedProduct({
    admin,
    user,
    productId,
  });

  validateProductSafety(product);

  if (
    typeof product.image_url !== "string" ||
    !product.image_url.trim()
  ) {
    deny(
      "المنتج لا يحتوي على صورة",
      400,
      "PRODUCT_IMAGE_REQUIRED"
    );
  }

  const responsibility =
    await validateResponsibility({
      admin,
      user,
      shop,
      product,
    });

  const {
    template,
    version,
    isDraftPreview,
  } = await loadTemplateVersion({
    admin,
    profile,
    templateVersionId,
    allowDraftPreview,
  });

  return {
    authorized: true,

    user,
    profile,
    shop,
    product,

    template,
    version,

    responsibility,

    admin,
    supabaseAuth,

    metadata: {
      access_version:
        TEMPLATE_ACCESS_VERSION,

      ownership_verified: true,

      account_active: true,

      shop_active: true,

      product_safety_verified: true,

      responsibility_required:
        responsibility.required,

      responsibility_accepted:
        responsibility.accepted,

      draft_preview:
        isDraftPreview,

      generation_mode:
        "template",

      openai_used: false,

      runway_used: false,
    },
  };
}
