import { paidProviderBlockResponse } from "../../../lib/security/paid-providers";
import { NextResponse } from "next/server";
import OpenAI from "openai";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { logAIUsage } from "../../../lib/ai-usage";
import { rateLimit, tooManyRequests } from "../../../lib/security/rate-limit";
import { assertSafeImageUrl } from "../../../lib/security/safe-url";
import { lazyClient } from "../../../lib/security/lazy-client";

const openai = lazyClient(() => new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
}));

const supabaseAdmin = lazyClient(() => createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
));

export const runtime = "nodejs";

export async function POST(request) {
  const __paidBlock = paidProviderBlockResponse();
  if (__paidBlock) return __paidBlock;
  let userId = null, shopId = null, productId = null;
  let response = null, attempted = false, logged = false;
  const operationReferenceId = randomUUID();
  async function recordUsage(status, reason, metadata = {}) {
    if (!attempted || logged) return;
    logged = true;
    const usage = response?.usage;
    const calls = Array.isArray(response?.output)
      ? response.output.filter(item => item.type === "web_search_call").length : null;
    await logAIUsage({
      userId, shopId, productId, operation: "product_analysis",
      provider: "openai", model: "gpt-5-mini", status,
      inputTokens: usage?.input_tokens ?? null,
      outputTokens: usage?.output_tokens ?? null,
      totalTokens: usage?.total_tokens ?? null,
      metadata: {
        ...metadata, source: "analyze-product", reason,
        operation_reference_id: operationReferenceId,
        response_id: response?.id ?? null,
        response_model: response?.model ?? null,
        cached_input_tokens: usage?.input_tokens_details?.cached_tokens ?? null,
        web_search_calls: calls, web_search_cost_usd: null,
        total_provider_cost_complete: false,
        cost_scope: "token_estimate_only_excludes_search_fees",
      },
    });
  }
  try {
    const cookieStore = await cookies();
    const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
        cookies: { getAll: () => cookieStore.getAll(), setAll() {} },
      });
    const { data: { user }, error: authError } = await auth.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "يجب تسجيل الدخول أولاً" }, { status: 401 });
    userId = user.id;

    const __rl = rateLimit(`analyze-product:${user.id}`, { limit: 10, windowMs: 60000 });
    if (!__rl.ok) {
      return tooManyRequests(NextResponse, __rl.retryAfter);
    }

    const body = await request.json();

    const {
      productId: requestedProductId = null,
      name = "",
      brand = "",
      category = "",
      barcode = "",
      image_url = null,
      imageUrl = null,
    } = body;

    let finalImageUrl = image_url || imageUrl || null;
    if (finalImageUrl) {
      try {
        finalImageUrl = assertSafeImageUrl(finalImageUrl);
      } catch (urlError) {
        return NextResponse.json({ error: urlError.message }, { status: 400 });
      }
    }

    if (!name && !brand && !barcode && !finalImageUrl) {
      return NextResponse.json(
        {
          error: "لا توجد معلومات كافية لتحليل المنتج",
        },
        { status: 400 }
      );
    }

    /*
     * -----------------------------------------
     * 1. الحصول على بيانات المنتج والمحل
     * -----------------------------------------
     */

    if (requestedProductId) {
      const { data: product, error } = await supabaseAdmin.from("products")
        .select("id, shop_id, shops(id, owner_id)").eq("id", requestedProductId).maybeSingle();
      if (error) return NextResponse.json({ error: "تعذر التحقق من المنتج" }, { status: 500 });
      if (!product || product.shops?.owner_id !== userId) {
        return NextResponse.json({ error: "غير مصرح بتحليل هذا المنتج" }, { status: 403 });
      }
      productId = product.id;
      shopId = product.shop_id;
    }

    /*
     * -----------------------------------------
     * 2. تجهيز معلومات المنتج للذكاء الاصطناعي
     * -----------------------------------------
     */

    const productInformation = `
اسم المنتج الذي أدخله المستخدم:
${name || "غير محدد"}

العلامة التجارية:
${brand || "غير محددة"}

الفئة:
${category || "غير محددة"}

الباركود:
${barcode || "غير موجود"}

يجب التعرف على المنتج الحقيقي من المعلومات والصورة والبحث في المصادر الموثوقة.
لا تخترع أي معلومة غير مؤكدة.
`;

    /*
     * -----------------------------------------
     * 3. تجهيز محتوى الطلب
     * -----------------------------------------
     */

    const content = [
      {
        type: "input_text",
        text: productInformation,
      },
    ];

    if (finalImageUrl) {
      content.push({
        type: "input_image",
        image_url: finalImageUrl,
        detail: "high",
      });
    }

    /*
     * -----------------------------------------
     * 4. تحليل المنتج بواسطة OpenAI
     * -----------------------------------------
     */

    attempted = true;
    response = await openai.responses.create({
      model: "gpt-5-mini",

      tools: [
        {
          type: "web_search_preview",
        },
      ],

      input: [
        {
          role: "system",
          content: [
            {
              type: "input_text",
              text: `
أنت نظام Product Intelligence لمنصة زهلة AI.

مهمتك التعرف على المنتج الحقيقي والتحقق من معلوماته قبل استخدامه في التسويق.

القواعد:

1. لا تخترع أي معلومة.
2. إذا كانت المعلومة غير مؤكدة اذكر أنها غير مؤكدة.
3. استخدم الصورة والاسم والبراند والباركود معًا.
4. ابحث في المصادر الموثوقة.
5. أعط الأولوية للمصدر الرسمي للشركة المصنعة.
6. إذا وجد رقم موديل، استخدمه للتحقق من المنتج.
7. لا تعتبر مجرد تشابه الصورة دليلاً كافيًا.
8. لا تضف مواصفات لم تجد لها مصدرًا موثوقًا.
9. إذا اختلفت المصادر، اذكر الاختلاف في verification_notes.
10. معلومات الضمان تختلف حسب الدولة، فلا تفترض ضمانًا محددًا.
11. بلد المنشأ لا يُذكر إلا إذا كان موثوقًا.
12. لا تكتب معلومات تسويقية مبالغًا فيها.
13. جميع النتائج يجب أن تكون باللغة العربية.
14. احتفظ بأسماء المنتجات والعلامات التجارية الرسمية كما هي عند الحاجة.
15. confidence يجب أن يكون:
   - high
   - medium
   - low

أنت لا تكتب إعلانًا.
أنت تبني ملفًا موثوقًا للمنتج لاستخدامه لاحقًا في التسويق.
`,
            },
          ],
        },
        {
          role: "user",
          content,
        },
      ],

      text: {
        format: {
          type: "json_schema",
          name: "product_intelligence",
          strict: true,

          schema: {
            type: "object",

            properties: {
              product_name: {
                type: "string",
              },

              brand: {
                type: "string",
              },

              product_type: {
                type: "string",
              },

              category: {
                type: "string",
              },

              short_description: {
                type: "string",
              },

              full_description: {
                type: "string",
              },

              specifications: {
                type: "string",
              },

              features: {
                type: "string",
              },

              uses: {
                type: "string",
              },

              target_audience: {
                type: "string",
              },

              manufacturer: {
                type: "string",
              },

              country_of_origin: {
                type: "string",
              },

              size_or_volume: {
                type: "string",
              },

              ingredients: {
                type: "string",
              },

              warnings: {
                type: "string",
              },

              storage: {
                type: "string",
              },

              warranty: {
                type: "string",
              },

              verification_notes: {
                type: "string",
              },

              confidence: {
                type: "string",
                enum: ["high", "medium", "low"],
              },

              sources: {
                type: "array",
                items: {
                  type: "string",
                },
              },
            },

            required: [
              "product_name",
              "brand",
              "product_type",
              "category",
              "short_description",
              "full_description",
              "specifications",
              "features",
              "uses",
              "target_audience",
              "manufacturer",
              "country_of_origin",
              "size_or_volume",
              "ingredients",
              "warnings",
              "storage",
              "warranty",
              "verification_notes",
              "confidence",
              "sources",
            ],

            additionalProperties: false,
          },
        },
      },
    });

    /*
     * -----------------------------------------
     * 5. استخراج نتيجة التحليل
     * -----------------------------------------
     */

    const resultText = response.output_text;

    if (!resultText) {
      await recordUsage("failed", "empty_output");

      return NextResponse.json(
        {
          error: "لم يتم الحصول على نتيجة من الذكاء الاصطناعي",
        },
        { status: 500 }
      );
    }

    let result;

    try {
      result = JSON.parse(resultText);
    } catch (parseError) {
      await recordUsage("failed", "invalid_json");

      return NextResponse.json(
        {
          error: "تعذر قراءة نتيجة تحليل المنتج",
        },
        { status: 500 }
      );
    }

    /*
     * -----------------------------------------
     * 6. تسجيل استخدام الذكاء الاصطناعي
     * -----------------------------------------
     */

    await recordUsage("success", null, { image_used: Boolean(finalImageUrl), confidence: result.confidence || null });

    /*
     * -----------------------------------------
     * 7. إرجاع النتيجة للتطبيق
     * -----------------------------------------
     */

    return NextResponse.json(result);
  } catch (error) {
    console.error("Analyze product error");
    await recordUsage("failed", "unexpected_error");

    return NextResponse.json(
      {
        error:
          "حدث خطأ أثناء تحليل المنتج",
      },
      { status: 500 }
    );
  }
}
