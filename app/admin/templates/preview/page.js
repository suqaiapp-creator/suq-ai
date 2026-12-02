"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import Link from "next/link";

import {
  createClient,
} from "../../../../lib/supabase/client";

const GREEN = "#16A34A";

const COLORS = [
  "#16A34A",
  "#DC2626",
  "#B99B60",
  "#2563EB",
  "#111827",
];

const EMPTY_FORM = {
  headline: "",
  call_to_action: "",
  primary_color: "",
  background_color: "",
  language: "ar",
};

export default function TemplatePreviewPage() {
  const supabase = useMemo(
    () => createClient(),
    []
  );

  const requestLock = useRef(false);

  const [loading, setLoading] =
    useState(true);

  const [authorized, setAuthorized] =
    useState(false);

  const [generating, setGenerating] =
    useState(false);

  const [products, setProducts] =
    useState([]);

  const [templates, setTemplates] =
    useState([]);

  const [productId, setProductId] =
    useState("");

  const [versionId, setVersionId] =
    useState("");

  const [form, setForm] =
    useState({ ...EMPTY_FORM });

  const [result, setResult] =
    useState(null);

  const [error, setError] =
    useState("");

  const [errorCode, setErrorCode] =
    useState("");

  const [errorStage, setErrorStage] =
    useState("");

  const [expiresAt, setExpiresAt] =
    useState(null);

  const [remaining, setRemaining] =
    useState(0);

  // ==========================================
  // Load authorized data
  // ==========================================

  useEffect(() => {
    let active = true;

    async function loadData() {
      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError || !user) {
          throw new Error(
            "يجب تسجيل الدخول أولاً"
          );
        }

        const {
          data: profile,
          error: profileError,
        } = await supabase
          .from("profiles")
          .select(
            "id, account_status, is_super_admin"
          )
          .eq("id", user.id)
          .maybeSingle();

        if (
          profileError ||
          !profile ||
          profile.account_status !== "active" ||
          profile.is_super_admin !== true
        ) {
          throw new Error(
            "هذه الصفحة متاحة للسوبر أدمن فقط"
          );
        }

        if (!active) return;

        setAuthorized(true);

        const {
          data: shops,
          error: shopsError,
        } = await supabase
          .from("shops")
          .select("id, name")
          .eq("owner_id", user.id)
          .eq("status", "active");

        if (shopsError) {
          throw new Error(
            "تعذر تحميل المتاجر"
          );
        }

        const shopIds = (shops || []).map(
          (shop) => shop.id
        );

        let ownedProducts = [];

        if (shopIds.length > 0) {
          const {
            data,
            error: productsError,
          } = await supabase
            .from("products")
            .select(`
              id,
              name,
              shop_id,
              price,
              currency,
              image_url,
              safety_status,
              safety_level,
              locked_at
            `)
            .in("shop_id", shopIds)
            .not("image_url", "is", null)
            .eq("safety_status", "clear")
            .eq("safety_level", "low")
            .is("locked_at", null)
            .order("created_at", {
              ascending: false,
            });

          if (productsError) {
            throw new Error(
              "تعذر تحميل المنتجات"
            );
          }

          ownedProducts = data || [];
        }

        const [
          templateResponse,
          versionResponse,
        ] = await Promise.all([
          supabase
            .from("ad_templates")
            .select(`
              id,
              name_ar,
              slug,
              format,
              category,
              status,
              tier,
              sort_order
            `)
            .eq("template_type", "image")
            .in("status", [
              "draft",
              "published",
            ])
            .order("sort_order"),

          supabase
            .from("ad_template_versions")
            .select(`
              id,
              template_id,
              version_number,
              status,
              width,
              height,
              elements,
              default_values,
              layout_config,
              customization_schema
            `)
            .eq("renderer", "image")
            .eq("schema_version", 1)
            .in("status", [
              "draft",
              "published",
            ])
            .order("version_number", {
              ascending: false,
            }),
        ]);

        if (
          templateResponse.error ||
          versionResponse.error
        ) {
          throw new Error(
            "تعذر تحميل قوالب التصميم"
          );
        }

        const availableTemplates = [];

        for (
          const template of
          templateResponse.data || []
        ) {
          const versions = (
            versionResponse.data || []
          ).filter((version) => {
            return (
              version.template_id ===
                template.id &&
              Array.isArray(
                version.elements
              ) &&
              version.elements.length > 0 &&
              (
                version.status === "draft" ||
                (
                  template.status === "published" &&
                  version.status === "published"
                )
              )
            );
          });

          for (const version of versions) {
            availableTemplates.push({
              ...template,
              version,
            });
          }
        }

        if (!active) return;

        setProducts(ownedProducts);
        setTemplates(availableTemplates);

        if (ownedProducts.length > 0) {
          setProductId(
            ownedProducts[0].id
          );
        }

        if (availableTemplates.length > 0) {
          const first =
            availableTemplates[0];

          setVersionId(
            first.version.id
          );

          applyDefaults(first);
        }
      } catch (err) {
        if (active) {
          setError(
            err.message ||
            "تعذر تحميل الصفحة"
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadData();

    return () => {
      active = false;
    };
  }, [supabase]);

  // ==========================================
  // Preview expiry
  // ==========================================

  useEffect(() => {
    if (!expiresAt) return;

    function updateRemaining() {
      setRemaining(
        Math.max(
          0,
          Math.ceil(
            (expiresAt - Date.now()) /
            1000
          )
        )
      );
    }

    updateRemaining();

    const timer = setInterval(
      updateRemaining,
      1000
    );

    return () => {
      clearInterval(timer);
    };
  }, [expiresAt]);

  // ==========================================
  // Selected records
  // ==========================================

  const selectedProduct =
    products.find(
      (product) =>
        product.id === productId
    ) || null;

  const selectedTemplate =
    templates.find(
      (template) =>
        template.version.id === versionId
    ) || null;

  const schema =
    selectedTemplate?.version
      ?.customization_schema || {};

  // ==========================================
  // Template defaults
  // ==========================================

  function applyDefaults(template) {
    const defaults =
      template.version.default_values ||
      {};

    const layout =
      template.version.layout_config ||
      {};

    setForm({
      headline:
        defaults.headline || "",

      call_to_action:
        defaults.call_to_action ||
        "اطلب الآن",

      primary_color:
        defaults.primary_color ||
        GREEN,

      background_color:
        layout.background_color ||
        "#FFFFFF",

      language:
        defaults.language || "ar",
    });
  }

  function clearResult() {
    setResult(null);
    setExpiresAt(null);
    setRemaining(0);
    setError("");
    setErrorCode("");
    setErrorStage("");
  }

  function selectTemplate(template) {
    if (generating) return;

    setVersionId(
      template.version.id
    );

    applyDefaults(template);
    clearResult();
  }

  function updateField(key, value) {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));

    clearResult();
  }

  // ==========================================
  // Generate preview
  // ==========================================

  async function generatePreview() {
    if (
      requestLock.current ||
      generating ||
      !authorized
    ) {
      return;
    }

    if (
      !selectedProduct ||
      !selectedTemplate
    ) {
      setError(
        "اختر المنتج والقالب أولاً"
      );

      return;
    }

    requestLock.current = true;

    setGenerating(true);
    clearResult();

    const controller =
      new AbortController();

    const timeout = setTimeout(() => {
      controller.abort();
    }, 70000);

    try {
      const customization = {};

      for (
        const [key, value] of
        Object.entries(form)
      ) {
        if (schema[key] === true) {
          customization[key] = value;
        }
      }

      const response = await fetch(
        "/api/templates/preview",
        {
          method: "POST",

          credentials: "same-origin",

          cache: "no-store",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify({
            product_id: productId,

            template_version_id:
              versionId,

            customization,
          }),

          signal: controller.signal,
        }
      );

      let data;

      try {
        data = await response.json();
      } catch {
        throw new Error(
          `استجابة غير صالحة (${response.status})`
        );
      }

      if (
        !response.ok ||
        data.success !== true
      ) {
        setErrorCode(
          data.code || ""
        );

        setErrorStage(
          data.stage || ""
        );

        throw new Error(
          data.error ||
          "تعذر إنتاج المعاينة"
        );
      }

      if (
        typeof data.preview_url !== "string" ||
        !data.preview_url.startsWith(
          "https://"
        )
      ) {
        throw new Error(
          "رابط المعاينة غير صالح"
        );
      }

      const expiresIn = Math.max(
        0,
        Math.min(
          300,
          Number(data.expires_in) || 0
        )
      );

      setResult(data);

      setRemaining(expiresIn);

      setExpiresAt(
        Date.now() +
        expiresIn * 1000
      );
    } catch (err) {
      if (err.name === "AbortError") {
        setError(
          "انتهت مهلة الانتظار. قد يكون الطلب استمر على السيرفر. لا تتم إعادة المحاولة تلقائيًا."
        );
      } else {
        setError(
          err.message ||
          "حدث خطأ أثناء إنتاج المعاينة"
        );
      }
    } finally {
      clearTimeout(timeout);

      requestLock.current = false;

      setGenerating(false);
    }
  }

  // ==========================================
  // Loading
  // ==========================================

  if (loading) {
    return (
      <main
        dir="rtl"
        style={styles.loading}
      >
        جاري تحميل مختبر القوالب...
      </main>
    );
  }

  // ==========================================
  // Unauthorized
  // ==========================================

  if (!authorized) {
    return (
      <main
        dir="rtl"
        style={styles.loading}
      >
        <h2>غير مصرح بالدخول</h2>

        <p>
          {error ||
            "هذه الصفحة للإدارة فقط"}
        </p>

        <Link href="/admin">
          العودة إلى الإدارة
        </Link>
      </main>
    );
  }

  // ==========================================
  // Page
  // ==========================================

  return (
    <main
      dir="rtl"
      style={styles.page}
    >
      <div style={styles.container}>
        <header style={styles.header}>
          <Link
            href="/admin"
            style={styles.backLink}
          >
            العودة إلى لوحة الإدارة
          </Link>

          <div style={styles.badge}>
            معاينة إدارية تجريبية
          </div>

          <h1 style={styles.title}>
            مختبر قوالب زهلة AI
          </h1>

          <p style={styles.subtitle}>
            إنتاج إعلانات بالقوالب الجاهزة
            بدون استخدام محركات الذكاء
            الاصطناعي المدفوعة.
          </p>
        </header>

        <section style={styles.statsGrid}>
          <Stat
            title="OpenAI"
            value="0"
          />

          <Stat
            title="Runway"
            value="0"
          />

          <Stat
            title="النقاط"
            value="0"
          />
        </section>

        <section style={styles.card}>
          <h2 style={styles.sectionTitle}>
            1. اختيار المنتج
          </h2>

          {products.length === 0 ? (
            <p style={styles.muted}>
              لا توجد منتجات متاحة للمعاينة
              في متاجرك النشطة.
            </p>
          ) : (
            <select
              value={productId}
              disabled={generating}
              style={styles.input}
              onChange={(event) => {
                setProductId(
                  event.target.value
                );

                clearResult();
              }}
            >
              {products.map((product) => (
                <option
                  key={product.id}
                  value={product.id}
                >
                  {product.name}
                </option>
              ))}
            </select>
          )}

          {selectedProduct && (
            <div style={styles.productBox}>
              <strong>
                {selectedProduct.name}
              </strong>

              <span style={styles.muted}>
                {selectedProduct.price !== null
                  ? `${selectedProduct.price} ${selectedProduct.currency || "AED"}`
                  : "بدون سعر محدد"}
              </span>
            </div>
          )}
        </section>

        <section style={styles.card}>
          <h2 style={styles.sectionTitle}>
            2. اختيار القالب
          </h2>

          {templates.length === 0 && (
            <p style={styles.muted}>
              لا توجد قوالب جاهزة للمعاينة.
            </p>
          )}

          <div style={styles.templatesGrid}>
            {templates.map((template) => {
              const selected =
                versionId ===
                template.version.id;

              const color =
                template.version
                  .default_values
                  ?.primary_color ||
                GREEN;

              return (
                <button
                  key={template.version.id}
                  type="button"
                  disabled={generating}
                  onClick={() =>
                    selectTemplate(template)
                  }
                  style={{
                    ...styles.templateButton,

                    border: selected
                      ? `2px solid ${GREEN}`
                      : "2px solid #E5E7EB",

                    background: selected
                      ? "#F0FDF4"
                      : "#FFFFFF",
                  }}
                >
                  <div
                    style={{
                      ...styles.templateArt,

                      background:
                        template.version
                          .layout_config
                          ?.background_color ||
                        "#F3F4F6",
                    }}
                  >
                    <div
                      style={{
                        width: "65%",
                        height: 5,
                        background: color,
                        borderRadius: 4,
                      }}
                    />

                    <div
                      style={{
                        width: "75%",
                        height: 48,
                        background: color,
                        opacity: 0.18,
                        borderRadius: 5,
                      }}
                    />

                    <div
                      style={{
                        width: "50%",
                        height: 5,
                        background: color,
                        borderRadius: 4,
                      }}
                    />

                    <div
                      style={{
                        width: "60%",
                        height: 13,
                        background: color,
                        borderRadius: 4,
                      }}
                    />
                  </div>

                  <strong>
                    {template.name_ar}
                  </strong>

                  <span style={styles.muted}>
                    {template.format}
                  </span>

                  <span style={styles.small}>
                    إصدار{" "}
                    {template.version.version_number}
                    {" · "}
                    {template.version.status === "draft"
                      ? "مسودة"
                      : "منشور"}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {selectedTemplate && (
          <section style={styles.card}>
            <h2 style={styles.sectionTitle}>
              3. تخصيص الإعلان
            </h2>

            {schema.headline === true && (
              <label style={styles.label}>
                عنوان الإعلان

                <input
                  value={form.headline}
                  disabled={generating}
                  maxLength={160}
                  placeholder="عنوان الإعلان"
                  style={styles.input}
                  onChange={(event) =>
                    updateField(
                      "headline",
                      event.target.value
                    )
                  }
                />
              </label>
            )}

            {schema.call_to_action === true && (
              <label style={styles.label}>
                نص زر الإعلان

                <input
                  value={form.call_to_action}
                  disabled={generating}
                  maxLength={80}
                  style={styles.input}
                  onChange={(event) =>
                    updateField(
                      "call_to_action",
                      event.target.value
                    )
                  }
                />
              </label>
            )}

            {schema.language === true && (
              <label style={styles.label}>
                لغة النص

                <select
                  value={form.language}
                  disabled={generating}
                  style={styles.input}
                  onChange={(event) =>
                    updateField(
                      "language",
                      event.target.value
                    )
                  }
                >
                  <option value="ar">
                    العربية
                  </option>

                  <option value="en">
                    الإنجليزية
                  </option>
                </select>
              </label>
            )}

            {schema.primary_color === true && (
              <div style={styles.label}>
                اللون الرئيسي

                <div style={styles.colors}>
                  {COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      aria-label={color}
                      aria-pressed={
                        form.primary_color === color
                      }
                      disabled={generating}
                      onClick={() =>
                        updateField(
                          "primary_color",
                          color
                        )
                      }
                      style={{
                        ...styles.colorButton,

                        background: color,

                        outline:
                          form.primary_color === color
                            ? "2px solid #111827"
                            : "none",
                      }}
                    />
                  ))}
                </div>

                <input
                  type="color"
                  value={form.primary_color}
                  disabled={generating}
                  style={styles.colorInput}
                  onChange={(event) =>
                    updateField(
                      "primary_color",
                      event.target.value
                    )
                  }
                />
              </div>
            )}

            {schema.background_color === true && (
              <label style={styles.label}>
                لون الخلفية

                <input
                  type="color"
                  value={form.background_color}
                  disabled={generating}
                  style={styles.colorInput}
                  onChange={(event) =>
                    updateField(
                      "background_color",
                      event.target.value
                    )
                  }
                />
              </label>
            )}
          </section>
        )}

        <button
          type="button"
          disabled={
            generating ||
            !selectedProduct ||
            !selectedTemplate
          }
          onClick={generatePreview}
          style={{
            ...styles.generateButton,

            opacity:
              generating ||
              !selectedProduct ||
              !selectedTemplate
                ? 0.55
                : 1,
          }}
        >
          {generating
            ? "جاري إنتاج الإعلان..."
            : "إنتاج المعاينة"}
        </button>

        {generating && (
          <div style={styles.notice}>
            جاري تركيب صورة المنتج
            والنصوص والألوان. يرجى الانتظار.
          </div>
        )}

        {error && (
          <section
            role="alert"
            style={styles.errorBox}
          >
            <strong>
              تعذر إكمال العملية
            </strong>

            <p>{error}</p>

            {errorCode && (
              <div style={styles.errorDetail}>
                Code: {errorCode}
              </div>
            )}

            {errorStage && (
              <div style={styles.errorDetail}>
                Stage: {errorStage}
              </div>
            )}

            {errorCode ===
              "RESPONSIBILITY_ACCEPTANCE_REQUIRED" && (
              <Link
                href={`/marketing/${productId}`}
                style={styles.backLink}
              >
                فتح صفحة المنتج وإقرار المسؤولية
              </Link>
            )}
          </section>
        )}

        <section style={styles.card}>
          <h2 style={styles.sectionTitle}>
            4. الإعلان الناتج
          </h2>

          {!result && (
            <div style={styles.placeholder}>
              سيظهر الإعلان الناتج هنا
              بعد إنتاج المعاينة.
            </div>
          )}

          {result && (
            <>
              <div style={styles.successBox}>
                تم إنتاج المعاينة بنجاح
              </div>

              {remaining > 0 ? (
                <>
                  <img
                    src={result.preview_url}
                    alt="معاينة الإعلان الناتج"
                    referrerPolicy="no-referrer"
                    style={styles.previewImage}
                    onError={() => {
                      setError(
                        "تعذر عرض صورة المعاينة"
                      );
                    }}
                  />

                  <a
                    href={result.preview_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={styles.openButton}
                  >
                    فتح الصورة بالحجم الكامل
                  </a>

                  <p style={styles.muted}>
                    صلاحية الرابط المتبقية:{" "}
                    {Math.floor(remaining / 60)}
                    :
                    {String(
                      remaining % 60
                    ).padStart(2, "0")}
                  </p>
                </>
              ) : (
                <div style={styles.notice}>
                  انتهت صلاحية رابط المعاينة.
                  يمكنك إنتاج معاينة جديدة
                  عند الحاجة.
                </div>
              )}

              <div style={styles.resultGrid}>
                <Stat
                  title="الأبعاد"
                  value={
                    `${result.image?.width || 0} × ${result.image?.height || 0}`
                  }
                />

                <Stat
                  title="الطبقات"
                  value={
                    result.metadata?.layers_count ??
                    0
                  }
                />

                <Stat
                  title="مدة الإنتاج"
                  value={
                    `${(
                      (
                        result.metadata
                          ?.processing_time_ms ||
                        0
                      ) / 1000
                    ).toFixed(2)} ث`
                  }
                />

                <Stat
                  title="حجم الصورة"
                  value={
                    `${(
                      (
                        result.image
                          ?.file_size_bytes ||
                        0
                      ) / 1024
                    ).toFixed(1)} KB`
                  }
                />

                <Stat
                  title="تكلفة محركات AI"
                  value={
                    `$${result.metadata?.ai_provider_cost_usd ?? "—"}`
                  }
                />

                <Stat
                  title="النقاط المخصومة"
                  value={
                    result.metadata
                      ?.points_charged ??
                    "—"
                  }
                />
              </div>

              <details style={styles.details}>
                <summary>
                  تفاصيل المحرك والطبقات
                </summary>

                <pre style={styles.json}>
                  {JSON.stringify(
                    result.metadata,
                    null,
                    2
                  )}
                </pre>
              </details>
            </>
          )}
        </section>

        <footer style={styles.footer}>
          زهلة AI — مختبر القوالب التجريبي
          <br />
          لا يتم نشر الإعلانات أو خصم النقاط
          من هذه الصفحة.
        </footer>
      </div>
    </main>
  );
}

// ============================================
// Statistics component
// ============================================

function Stat({ title, value }) {
  return (
    <div style={styles.stat}>
      <span style={styles.small}>
        {title}
      </span>

      <strong style={styles.statValue}>
        {value}
      </strong>
    </div>
  );
}

// ============================================
// Styles
// ============================================

const styles = {
  page: {
    minHeight: "100vh",
    background: "#F8FAFC",
    color: "#111827",
    padding: "20px 12px",
    fontFamily: "Arial, sans-serif",
    boxSizing: "border-box",
  },

  container: {
    maxWidth: 900,
    margin: "0 auto",
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },

  loading: {
    padding: 40,
    textAlign: "center",
  },

  header: {
    background: "#FFFFFF",
    border: "1px solid #E5E7EB",
    borderRadius: 18,
    padding: 20,
  },

  backLink: {
    color: GREEN,
    fontSize: 14,
    textDecoration: "none",
    fontWeight: 700,
  },

  badge: {
    display: "table",
    marginTop: 18,
    padding: "7px 12px",
    borderRadius: 20,
    background: "#DCFCE7",
    color: "#166534",
    fontSize: 12,
  },

  title: {
    fontSize: 26,
    margin: "14px 0 8px",
    lineHeight: 1.5,
  },

  subtitle: {
    color: "#64748B",
    lineHeight: 1.8,
    fontSize: 14,
    margin: 0,
  },

  card: {
    background: "#FFFFFF",
    border: "1px solid #E5E7EB",
    borderRadius: 16,
    padding: 16,
    display: "flex",
    flexDirection: "column",
    gap: 14,
    minWidth: 0,
  },

  sectionTitle: {
    fontSize: 18,
    margin: 0,
    lineHeight: 1.6,
  },

  statsGrid: {
    display: "grid",
    gridTemplateColumns:
      "repeat(3, minmax(0, 1fr))",
    gap: 8,
  },

  resultGrid: {
    display: "grid",
    gridTemplateColumns:
      "repeat(2, minmax(0, 1fr))",
    gap: 10,
  },

  stat: {
    background: "#FFFFFF",
    border: "1px solid #E5E7EB",
    borderRadius: 12,
    padding: "14px 8px",
    display: "flex",
    flexDirection: "column",
    gap: 8,
    textAlign: "center",
    minWidth: 0,
  },

  statValue: {
    color: GREEN,
    fontSize: 19,
    overflowWrap: "anywhere",
  },

  small: {
    fontSize: 12,
    color: "#64748B",
    lineHeight: 1.6,
  },

  muted: {
    color: "#64748B",
    fontSize: 13,
    lineHeight: 1.7,
  },

  input: {
    width: "100%",
    minHeight: 46,
    border: "1px solid #D1D5DB",
    borderRadius: 10,
    padding: 12,
    background: "#FFFFFF",
    color: "#111827",
    fontSize: 16,
    boxSizing: "border-box",
  },

  label: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    fontSize: 14,
    fontWeight: 700,
  },

  productBox: {
    background: "#F8FAFC",
    padding: 14,
    borderRadius: 10,
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },

  templatesGrid: {
    display: "grid",
    gridTemplateColumns:
      "repeat(auto-fit, minmax(125px, 1fr))",
    gap: 10,
  },

  templateButton: {
    padding: 10,
    borderRadius: 12,
    color: "#111827",
    cursor: "pointer",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 8,
    fontSize: 13,
    lineHeight: 1.6,
    minWidth: 0,
  },

  templateArt: {
    width: "100%",
    height: 115,
    borderRadius: 8,
    border: "1px solid #E5E7EB",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },

  colors: {
    display: "flex",
    flexWrap: "wrap",
    gap: 12,
    padding: 4,
  },

  colorButton: {
    width: 38,
    height: 38,
    borderRadius: "50%",
    border: "2px solid #FFFFFF",
    cursor: "pointer",
  },

  colorInput: {
    width: 65,
    height: 42,
    padding: 3,
    border: "1px solid #D1D5DB",
    borderRadius: 8,
    background: "#FFFFFF",
  },

  generateButton: {
    width: "100%",
    background: GREEN,
    color: "#FFFFFF",
    border: 0,
    borderRadius: 12,
    minHeight: 54,
    padding: 14,
    fontSize: 17,
    fontWeight: 700,
    cursor: "pointer",
  },

  notice: {
    padding: 15,
    background: "#EFF6FF",
    border: "1px solid #BFDBFE",
    borderRadius: 12,
    color: "#1E40AF",
    fontSize: 14,
    lineHeight: 1.8,
  },

  errorBox: {
    background: "#FEF2F2",
    color: "#991B1B",
    border: "1px solid #FECACA",
    borderRadius: 12,
    padding: 16,
    lineHeight: 1.8,
    overflowWrap: "anywhere",
  },

  errorDetail: {
    direction: "ltr",
    textAlign: "left",
    fontSize: 12,
    marginTop: 8,
    fontFamily: "monospace",
  },

  successBox: {
    background: "#F0FDF4",
    color: "#166534",
    border: "1px solid #BBF7D0",
    borderRadius: 10,
    padding: 14,
    textAlign: "center",
    fontWeight: 700,
  },

  placeholder: {
    minHeight: 220,
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    background: "#F8FAFC",
    border: "2px dashed #CBD5E1",
    borderRadius: 12,
    color: "#64748B",
    textAlign: "center",
    padding: 16,
    lineHeight: 1.8,
  },

  previewImage: {
    display: "block",
    width: "100%",
    maxHeight: 800,
    objectFit: "contain",
    background: "#F3F4F6",
    borderRadius: 12,
  },

  openButton: {
    display: "block",
    textAlign: "center",
    border: `1px solid ${GREEN}`,
    borderRadius: 10,
    padding: 12,
    color: GREEN,
    fontWeight: 700,
    textDecoration: "none",
  },

  details: {
    border: "1px solid #E5E7EB",
    borderRadius: 10,
    padding: 12,
    fontSize: 13,
    cursor: "pointer",
  },

  json: {
    direction: "ltr",
    textAlign: "left",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    background: "#111827",
    color: "#E5E7EB",
    borderRadius: 8,
    padding: 12,
    fontSize: 11,
    maxHeight: 400,
    overflow: "auto",
  },

  footer: {
    textAlign: "center",
    color: "#94A3B8",
    fontSize: 12,
    lineHeight: 2,
    padding: 16,
  },
};
