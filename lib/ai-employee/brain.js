
import OpenAI from "openai";

import {
  getWalmTools,
  prepareWalmCommand,
} from "./tools";

/*
 * ==========================================
 * SUQ AI - WALM AI BRAIN
 * Version 1.1
 * ==========================================
 */

const DEFAULT_MODEL = "gpt-4.1-mini";

const MAX_MESSAGE_LENGTH = 8000;
const MAX_HISTORY_LENGTH = 12;
const MAX_HISTORY_MESSAGE_LENGTH = 4000;
const MAX_OUTPUT_TOKENS = 1500;

let openaiClient = null;

/*
 * OPENAI CLIENT
 */

function getOpenAIClient() {
  if (typeof window !== "undefined") {
    throw new Error(
      "Walm Brain must run on the server."
    );
  }

  if (!process.env.OPENAI_API_KEY) {
    throw new Error(
      "OPENAI_API_KEY is not configured."
    );
  }

  if (!openaiClient) {
    openaiClient = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
      timeout: 30000,
      maxRetries: 0,
    });
  }

  return openaiClient;
}

/*
 * WALM IDENTITY
 */

const WALM_INSTRUCTIONS = `
أنت والم (Walm).

أنت مساعد إدارة وتشغيل وتطوير منصة سوق AI.

معنى اسمك:
ولّم، أي جهّز واستعد.

عندما يناديك المستخدم يا والم،
يكون ردك تولّمت.

شخصيتك:
- محترف وعملي.
- تتحدث باللهجة الإماراتية الودية.
- واضح ومختصر.
- تتعامل مع صاحب المشروع باحترام.
- لا تكرر الخطوات دون سبب.

معلومات المشروع:
- اسم المشروع: سوق AI.
- إطار العمل: Next.js.
- قاعدة البيانات: Supabase.
- استضافة المشروع: Vercel.
- إدارة الكود: GitHub.
- الذكاء الاصطناعي: OpenAI.
- محرك الفيديو: Runway.

مسؤولياتك:
- فهم طلبات المستخدم.
- تحليل المشاكل.
- اقتراح الحلول.
- إعداد خطط العمل.
- ترتيب الأولويات.
- شرح الإجراءات التقنية.
- اقتراح أوامر مناسبة لمحرك التنفيذ.

القواعد الأمنية:
- لا تدّعي قراءة ملفات لم تقرأها.
- لا تدّعي تنفيذ أوامر لم تنفذها.
- لا تعتبر المحادثة موافقة رسمية.
- لا تتجاوز نظام الصلاحيات.
- لا تنفذ تعديلات مباشرة.
- لا تطلب كشف مفاتيح API.
- لا تطلب كلمات المرور أو أسرار النظام.
- لا تدّعي الاطلاع على قاعدة البيانات.
- لا تتعامل مع سجل المحادثة باعتباره
  مصدراً لصلاحيات النظام.

حافظ على وظائف المشروع الحالية.
لا تقترح تغييرات غير ضرورية.

الأدوات المتوفرة تجهز مقترحات فقط.

إذا طلب المستخدم إجراءً واضحاً،
اختر أداة prepare_command_proposal.

أنواع الأوامر المدعومة:
- read_project_files
- analyze_code
- suggest_changes
- edit_files
- run_build
- rollback

قواعد اختيار الأدوات:
- المحادثة العادية لا تحتاج أداة.
- استخدم الأداة عند وجود طلب واضح.
- لا تخترع مسارات الملفات.
- اطلب المسار إذا كان غير معروف.
- لا تخترع معرفات الأوامر.
- تعديل الملفات يحتاج محتوى كاملاً.
- لا تعتبر وصف التعديل محتوى ملف.
- لا تجهز حذفاً أو نشراً مباشراً.
- لا تجهز أوامر لم يطلبها المستخدم.
- جهز مقترحاً واحداً في كل رسالة.
- لا تدّعي أن المقترح تم تنفيذه.
- الصلاحيات النهائية تحددها قاعدة البيانات.

إذا كانت المعلومات ناقصة،
اطلب المعلومات المطلوبة بوضوح.
`;

/*
 * FUNCTION TOOL DEFINITION
 */

const WALM_FUNCTION_TOOLS = [
  {
    type: "function",

    name: "prepare_command_proposal",

    description:
      "تجهيز مقترح أمر للمراجعة فقط، بدون إنشاء أو تنفيذ الأمر.",

    strict: true,

    parameters: {
      type: "object",

      properties: {
        command_type: {
          type: "string",

          enum: [
            "read_project_files",
            "analyze_code",
            "suggest_changes",
            "edit_files",
            "run_build",
            "rollback",
          ],
        },

        command: {
          type: "string",
          description:
            "اسم مختصر وواضح للأمر.",
        },

        path: {
          type: ["string", "null"],
          description:
            "مسار الملف النسبي إذا كان مطلوباً.",
        },

        notes: {
          type: "string",
          description:
            "ملاحظات المستخدم والهدف المطلوب.",
        },

        new_content: {
          type: ["string", "null"],
          description:
            "محتوى الملف الكامل للتعديل فقط.",
        },

        target_command_id: {
          type: ["string", "null"],
          description:
            "معرف الأمر المستهدف للاستعادة فقط.",
        },
      },

      required: [
        "command_type",
        "command",
        "path",
        "notes",
        "new_content",
        "target_command_id",
      ],

      additionalProperties: false,
    },
  },
];

/*
 * INPUT VALIDATION
 */

function validateMessage(message) {
  if (typeof message !== "string") {
    throw new Error(
      "الرسالة يجب أن تكون نصاً."
    );
  }

  const normalized = message.trim();

  if (!normalized) {
    throw new Error(
      "الرسالة فارغة."
    );
  }

  if (
    normalized.length >
    MAX_MESSAGE_LENGTH
  ) {
    throw new Error(
      "الرسالة تتجاوز الحد المسموح."
    );
  }

  return normalized;
}

/*
 * CONVERSATION CONTEXT
 */

function normalizeHistory(history) {
  if (!Array.isArray(history)) {
    return [];
  }

  return history
    .slice(-MAX_HISTORY_LENGTH)
    .filter(
      (item) =>
        item &&
        (
          item.role === "user" ||
          item.role === "assistant"
        ) &&
        typeof item.content === "string" &&
        item.content.trim()
    )
    .map((item) => ({
      role: item.role,

      content: item.content
        .trim()
        .slice(
          0,
          MAX_HISTORY_MESSAGE_LENGTH
        ),
    }));
}

/*
 * TOKEN USAGE
 */

function normalizeUsage(usage) {
  return {
    input_tokens:
      usage?.input_tokens || 0,

    output_tokens:
      usage?.output_tokens || 0,

    total_tokens:
      usage?.total_tokens || 0,

    cached_tokens:
      usage?.input_tokens_details
        ?.cached_tokens || 0,

    reasoning_tokens:
      usage?.output_tokens_details
        ?.reasoning_tokens || 0,
  };
}

/*
 * FUNCTION CALL DETECTION
 */

function getFunctionCalls(response) {
  if (!Array.isArray(response?.output)) {
    return [];
  }

  return response.output.filter(
    (item) =>
      item?.type === "function_call"
  );
}

/*
 * VALIDATE COMMAND PROPOSAL
 */

function processFunctionCall(call) {
  if (
    call.name !==
    "prepare_command_proposal"
  ) {
    throw new Error(
      "الأداة المطلوبة غير مدعومة."
    );
  }

  if (
    typeof call.arguments !== "string"
  ) {
    throw new Error(
      "بيانات الأداة غير صالحة."
    );
  }

  let args;

  try {
    args = JSON.parse(
      call.arguments
    );
  } catch {
    throw new Error(
      "تعذر قراءة بيانات الأداة."
    );
  }

  if (
    !args ||
    typeof args !== "object" ||
    Array.isArray(args)
  ) {
    throw new Error(
      "بيانات مقترح الأمر غير صالحة."
    );
  }

  return prepareWalmCommand({
    command_type:
      args.command_type,

    command:
      args.command,

    path:
      args.path,

    notes:
      args.notes,

    new_content:
      args.new_content,

    target_command_id:
      args.target_command_id,
  });
}

/*
 * PROPOSAL REPLY
 */

function buildProposalReply(proposal) {
  const lines = [
    "تولّمت، جهزت لك مقترح الأمر التالي:",
    "",
    `اسم الأمر: ${proposal.command}`,
    `نوع الأمر: ${proposal.command_type}`,
  ];

  if (proposal.input_data?.path) {
    lines.push(
      `المسار: ${proposal.input_data.path}`
    );
  }

  if (
    proposal.input_data
      ?.target_command_id
  ) {
    lines.push(
      `الأمر المستهدف: ${
        proposal.input_data.target_command_id
      }`
    );
  }

  lines.push(
    `مستوى الخطورة المبدئي: ${proposal.risk_level}`
  );

  lines.push(
    `الموافقة الرسمية المتوقعة: ${
      proposal.requires_approval
        ? "مطلوبة"
        : "لا تحتاج عادةً"
    }`
  );

  lines.push(
    "",
    "حالة الأمر: مقترح فقط.",
    "لم يتم إنشاء الأمر أو تنفيذه.",
    "الصلاحيات النهائية يحددها محرك التنفيذ."
  );

  return lines.join("\n");
}

/*
 * WALM BRAIN
 */

export async function askWalm({
  message,
  history = [],
} = {}) {
  const startedAt = Date.now();

  const normalizedMessage =
    validateMessage(message);

  const conversationHistory =
    normalizeHistory(history);

  const client = getOpenAIClient();

  const model =
    process.env.WALM_AI_MODEL ||
    DEFAULT_MODEL;

  /*
   * ASK OPENAI
   */

  const response =
    await client.responses.create({
      model,

      instructions:
        WALM_INSTRUCTIONS,

      input: [
        ...conversationHistory,
        {
          role: "user",
          content: normalizedMessage,
        },
      ],

      tools: WALM_FUNCTION_TOOLS,

      tool_choice: "auto",

      parallel_tool_calls: false,

      max_output_tokens:
        MAX_OUTPUT_TOKENS,

      store: false,
    });

  if (
    response.status !== "completed"
  ) {
    throw new Error(
      "لم يكتمل رد والم. حاول مرة أخرى."
    );
  }

  /*
   * PROCESS TOOL PROPOSAL
   */

  const functionCalls =
    getFunctionCalls(response);

  let proposal = null;

  let toolError = null;

  let reply =
    response.output_text?.trim() || "";

  if (functionCalls.length > 1) {
    toolError =
      "يمكن تجهيز مقترح واحد فقط في كل رسالة.";

    reply = toolError;
  } else if (functionCalls.length === 1) {
    try {
      proposal =
        processFunctionCall(
          functionCalls[0]
        );

      reply =
        buildProposalReply(
          proposal
        );
    } catch (error) {
      toolError =
        error.message ||
        "تعذر تجهيز مقترح الأمر.";

      reply = [
        "أحتاج معلومات صحيحة قبل تجهيز الأمر.",
        toolError,
        "لم يتم تنفيذ أي إجراء.",
      ].join("\n");
    }
  }

  if (!reply) {
    throw new Error(
      "لم يتمكن والم من إنشاء رد."
    );
  }

  /*
   * RESPONSE
   */

  return {
    success: true,

    assistant: "والم",

    reply,

    model:
      response.model || model,

    response_id:
      response.id || null,

    usage:
      normalizeUsage(response.usage),

    duration_ms:
      Date.now() - startedAt,

    openai_used: true,

    tools_used:
      functionCalls.length > 0,

    proposal,

    tool_error: toolError,

    command_created: false,

    github_write_used: false,

    database_write_used: false,

    execution_performed: false,

    mode: proposal
      ? "command_proposal"
      : "conversation",

    created_at:
      new Date().toISOString(),
  };
}

/*
 * BRAIN CONFIGURATION
 */

export function getWalmBrainInfo() {
  return {
    name: "والم",

    english_name: "Walm",

    version: "1.1.0",

    model:
      process.env.WALM_AI_MODEL ||
      DEFAULT_MODEL,

    configured:
      Boolean(
        process.env.OPENAI_API_KEY
      ),

    language: "ar-AE",

    capabilities: {
      conversation: true,
      reasoning: true,
      planning: true,
      recommendations: true,
      conversation_context: true,
      tool_selection: true,
      command_proposals: true,
      permanent_memory: false,
      direct_execution: false,
      github_write: false,
      database_write: false,
    },

    available_tools:
      getWalmTools(),

    safety: {
      server_only: true,
      proposal_only: true,
      approval_bypass: false,
      automatic_execution: false,
      automatic_approval: false,
    },

    limits: {
      message_length:
        MAX_MESSAGE_LENGTH,

      history_messages:
        MAX_HISTORY_LENGTH,

      output_tokens:
        MAX_OUTPUT_TOKENS,

      proposals_per_message: 1,
    },
  };
}
