
/*
 * ==========================================
 * SUQ AI - WALM KNOWLEDGE ENGINE
 * Version 1.0.0
 * ==========================================
 *
 * Read-only npm registry verification.
 * No installation.
 * No execution.
 * No database writes.
 * No GitHub writes.
 */

const VERSION = "1.0.0";

const NPM_REGISTRY =
  "https://registry.npmjs.org";

const MAX_CONTENT_BYTES = 24000;
const MAX_PACKAGES = 20;
const MAX_RESPONSE_BYTES = 1000000;
const REQUEST_TIMEOUT_MS = 5000;
const MAX_CONCURRENT_REQUESTS = 5;

/*
 * Public packages approved for
 * external registry verification.
 */

const PUBLIC_PACKAGES = new Set([
  "next",
  "react",
  "react-dom",
  "@supabase/supabase-js",
  "@supabase/ssr",
  "openai",
  "@runwayml/sdk",
  "typescript",
  "eslint",
  "eslint-config-next",
  "tailwindcss",
  "postcss",
  "autoprefixer",
  "lucide-react",
  "zod",
  "sharp",
  "semver",
  "@types/node",
  "@types/react",
  "@types/react-dom",
]);

const DEPENDENCY_SECTIONS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
];

/*
 * SERVER PROTECTION
 */

function ensureServer() {
  if (typeof window !== "undefined") {
    throw new Error(
      "Walm Knowledge must run on the server."
    );
  }
}

/*
 * PACKAGE VALIDATION
 */

function isValidPackageName(name) {
  return (
    typeof name === "string" &&
    name.length <= 214 &&
    /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(
      name
    )
  );
}

function isValidExactVersion(version) {
  return (
    typeof version === "string" &&
    version.length <= 100 &&
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(
      version
    )
  );
}

/*
 * VERSION SPECIFICATION
 *
 * Supports exact versions and
 * simple caret / tilde declarations.
 *
 * Does not resolve full semver ranges.
 */

function parseVersionSpec(value) {
  if (
    typeof value !== "string" ||
    value.length > 100
  ) {
    return null;
  }

  const spec = value.trim();

  const operator =
    spec.startsWith("^")
      ? "^"
      : spec.startsWith("~")
        ? "~"
        : "";

  const version = operator
    ? spec.slice(1)
    : spec;

  if (!isValidExactVersion(version)) {
    return null;
  }

  return {
    declared_version: spec,
    checked_version: version,

    verification_kind: operator
      ? "declared_base_version"
      : "exact_version",

    range_operator:
      operator || null,
  };
}

/*
 * PACKAGE.JSON PARSING
 */

function parsePackageJson(content) {
  if (
    typeof content !== "string" ||
    !content.trim()
  ) {
    throw new Error(
      "محتوى package.json غير صالح."
    );
  }

  if (
    Buffer.byteLength(content, "utf8") >
    MAX_CONTENT_BYTES
  ) {
    throw new Error(
      "محتوى الملف يتجاوز الحد المسموح."
    );
  }

  let parsed;

  try {
    parsed = JSON.parse(
      content.replace(/^\uFEFF/, "")
    );
  } catch {
    throw new Error(
      "تعذر قراءة صيغة package.json."
    );
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    Array.isArray(parsed)
  ) {
    throw new Error(
      "بنية package.json غير صالحة."
    );
  }

  return parsed;
}

/*
 * EXTRACT DEPENDENCIES
 */

function extractDependencies(parsed) {
  const packages = [];

  const seen = new Set();

  let skippedCount = 0;

  for (const section of DEPENDENCY_SECTIONS) {
    const values = parsed[section];

    if (
      !values ||
      typeof values !== "object" ||
      Array.isArray(values)
    ) {
      continue;
    }

    for (const [name, spec] of Object.entries(values)) {
      if (
        !isValidPackageName(name) ||
        !PUBLIC_PACKAGES.has(name)
      ) {
        skippedCount += 1;
        continue;
      }

      const versionInfo =
        parseVersionSpec(spec);

      if (!versionInfo) {
        skippedCount += 1;
        continue;
      }

      const key = JSON.stringify([
        name,
        versionInfo.declared_version,
      ]);

      if (seen.has(key)) {
        continue;
      }

      seen.add(key);

      if (
        packages.length >= MAX_PACKAGES
      ) {
        skippedCount += 1;
        continue;
      }

      packages.push({
        name,
        section,
        ...versionInfo,
      });
    }
  }

  return {
    packages,
    skipped_count: skippedCount,
  };
}

/*
 * LIMITED JSON RESPONSE
 */

async function readLimitedJson(response) {
  const length = Number(
    response.headers.get("content-length")
  );

  if (
    Number.isFinite(length) &&
    length > MAX_RESPONSE_BYTES
  ) {
    await response.body?.cancel();

    throw new Error(
      "Registry response too large."
    );
  }

  if (!response.body) {
    throw new Error(
      "Registry response is empty."
    );
  }

  const reader =
    response.body.getReader();

  const chunks = [];

  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } =
        await reader.read();

      if (done) {
        break;
      }

      totalBytes += value.byteLength;

      if (
        totalBytes > MAX_RESPONSE_BYTES
      ) {
        throw new Error(
          "Registry response too large."
        );
      }

      chunks.push(Buffer.from(value));
    }

    return JSON.parse(
      Buffer.concat(chunks).toString("utf8")
    );
  } finally {
    try {
      await reader.cancel();
    } catch {
      // No further action required.
    }

    reader.releaseLock();
  }
}

/*
 * VERIFY SINGLE PACKAGE
 */

async function verifyPackage(entry) {
  const sourceUrl =
    `${NPM_REGISTRY}/` +
    `${encodeURIComponent(entry.name)}/` +
    `${encodeURIComponent(entry.checked_version)}`;

  const result = {
    name: entry.name,

    section: entry.section,

    declared_version:
      entry.declared_version,

    checked_version:
      entry.checked_version,

    verification_kind:
      entry.verification_kind,

    range_operator:
      entry.range_operator,

    source: "npm_registry",

    source_url: sourceUrl,

    status: "unknown",

    version_exists: null,

    published_version: null,

    deprecated: null,

    installed_version_verified: false,

    compatibility_verified: false,

    security_verified: false,

    checked_at:
      new Date().toISOString(),
  };

  const controller =
    new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    REQUEST_TIMEOUT_MS
  );

  try {
    const response = await fetch(
      sourceUrl,
      {
        method: "GET",

        headers: {
          Accept: "application/json",
        },

        cache: "no-store",

        redirect: "error",

        signal: controller.signal,
      }
    );

    /*
     * Not found in the public registry
     * does not prove a version is fake.
     */

    if (response.status === 404) {
      await response.body?.cancel();

      return {
        ...result,

        status: "not_found",

        version_exists: false,

        message:
          "لم يظهر الإصدار المطلوب في سجل npm العام.",
      };
    }

    if (!response.ok) {
      await response.body?.cancel();

      return {
        ...result,

        status: "registry_unavailable",

        http_status: response.status,

        message:
          "تعذر التحقق من سجل npm.",
      };
    }

    const data =
      await readLimitedJson(response);

    /*
     * Validate registry identity.
     */

    if (
      !data ||
      data.name !== entry.name ||
      data.version !== entry.checked_version
    ) {
      return {
        ...result,

        status: "invalid_registry_response",

        message:
          "تعذر مطابقة بيانات الإصدار.",
      };
    }

    return {
      ...result,

      status: "verified",

      version_exists: true,

      published_version: data.version,

      deprecated: Boolean(
        typeof data.deprecated === "string" &&
        data.deprecated.trim()
      ),

      message:
        entry.verification_kind === "exact_version"
          ? "تم تأكيد وجود الإصدار في سجل npm."
          : "تم تأكيد وجود الإصدار الأساسي، وليس الإصدار المثبت فعلياً.",
    };
  } catch (error) {
    return {
      ...result,

      status:
        controller.signal.aborted
          ? "timeout"
          : "verification_failed",

      message:
        "تعذر التحقق من الإصدار. لا يمكن الحكم على صحته.",
    };
  } finally {
    clearTimeout(timeout);
  }
}

/*
 * VERIFY PACKAGES IN LIMITED BATCHES
 */

async function verifyPackages(packages) {
  const results = [];

  for (
    let index = 0;
    index < packages.length;
    index += MAX_CONCURRENT_REQUESTS
  ) {
    const batch = packages.slice(
      index,
      index + MAX_CONCURRENT_REQUESTS
    );

    const verified =
      await Promise.all(
        batch.map(verifyPackage)
      );

    results.push(...verified);
  }

  return results;
}

/*
 * KNOWLEDGE ENGINE
 */

export async function verifyPackageDependencies({
  path,
  content,
  consent,
} = {}) {
  ensureServer();

  const startedAt = Date.now();

  if (consent !== true) {
    throw new Error(
      "الموافقة مطلوبة قبل التحقق الخارجي."
    );
  }

  if (path !== "package.json") {
    return {
      success: false,

      applicable: false,

      status: "unsupported_file",

      results: [],

      message:
        "التحقق الحالي يدعم package.json الرئيسي فقط.",
    };
  }

  const parsed =
    parsePackageJson(content);

  const extracted =
    extractDependencies(parsed);

  const results =
    await verifyPackages(
      extracted.packages
    );

  const verifiedCount =
    results.filter(
      (item) =>
        item.status === "verified"
    ).length;

  const notFoundCount =
    results.filter(
      (item) =>
        item.status === "not_found"
    ).length;

  const unknownCount =
    results.length -
    verifiedCount -
    notFoundCount;

  return {
    success: true,

    applicable: true,

    engine: "walm_knowledge",

    version: VERSION,

    source: "npm_registry",

    path: "package.json",

    checked_at:
      new Date().toISOString(),

    status:
      results.length === 0
        ? "no_supported_packages"
        : unknownCount > 0 ||
            extracted.skipped_count > 0
          ? "partial"
          : "completed",

    summary: {
      total_checked:
        results.length,

      verified:
        verifiedCount,

      not_found:
        notFoundCount,

      unknown:
        unknownCount,

      skipped:
        extracted.skipped_count,
    },

    results,

    duration_ms:
      Date.now() - startedAt,

    limitations: [
      "التحقق يثبت وجود الإصدار في سجل npm فقط.",
      "لا يؤكد الإصدار المثبت فعلياً.",
      "لا يفحص توافق المكتبات.",
      "لا يفحص الثغرات الأمنية.",
      "عدم العثور على إصدار لا يثبت أنه مزيف.",
      "تعذر الاتصال لا يعني أن الإصدار غير صحيح.",
      "التحقق من نطاقات caret وtilde يقتصر على الإصدار الأساسي.",
      "الحزم غير المعتمدة للتحقق الخارجي يتم تجاوزها.",
    ],

    safety: {
      read_only: true,

      consent_required: true,

      consent_received: true,

      public_registry_only: true,

      approved_packages_only: true,

      redirects_allowed: false,

      source_code_sent: false,

      credentials_sent: false,

      package_installation: false,

      command_execution: false,

      github_write: false,

      database_write: false,

      openai_used: false,
    },
  };
}

/*
 * KNOWLEDGE ENGINE INFO
 */

export function getWalmKnowledgeInfo() {
  return {
    name: "Walm Knowledge",

    version: VERSION,

    source: "npm_registry",

    registry: NPM_REGISTRY,

    server_only: true,

    read_only: true,

    supported_files: [
      "package.json",
    ],

    capabilities: {
      package_version_verification: true,
      exact_version_verification: true,
      base_version_verification: true,
      deprecation_detection: true,

      full_semver_resolution: false,
      installed_version_verification: false,
      compatibility_verification: false,
      vulnerability_scanning: false,

      web_search: false,
      automatic_execution: false,
      automatic_installation: false,
      github_write: false,
      database_write: false,
    },

    limits: {
      max_content_bytes:
        MAX_CONTENT_BYTES,

      max_packages:
        MAX_PACKAGES,

      request_timeout_ms:
        REQUEST_TIMEOUT_MS,

      max_concurrent_requests:
        MAX_CONCURRENT_REQUESTS,
    },

    safety: {
      consent_required: true,
      approved_packages_only: true,
      public_registry_only: true,
      credentials_required: false,
      redirects_allowed: false,
      source_code_sent: false,
    },
  };
}
