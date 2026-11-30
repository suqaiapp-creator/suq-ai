/*
 * ==========================================
 * SUQ AI - WALM AI TOOLS
 * Version 1.4
 * ==========================================
 */

const TOOL_REGISTRY = Object.freeze({
  read_project_files: {
    name: "قراءة ملفات المشروع",
    description:
      "قراءة محتوى ملف من المشروع.",
    risk_level: "low",
    requires_approval: false,
    requires_path: true,
  },

  list_project_files: {
    name: "استكشاف ملفات المشروع",
    description:
      "اقتراح عرض أسماء الملفات والمجلدات في جذر المشروع أو مجلد محدد دون قراءة محتوياتها.",
    risk_level: "low",
    requires_approval: false,
    requires_path: false,
  },

  map_project: {
    name: "بناء خريطة المشروع",
    description:
      "اقتراح استكشاف هيكل المشروع وتصنيف الملفات وبناء خريطة المجلدات والصفحات ومسارات API دون قراءة محتويات الملفات أو تعديلها.",
    risk_level: "low",
    requires_approval: false,
    requires_path: false,
  },

  analyze_dependencies: {
    name: "تحليل تبعيات المشروع",
    description:
      "اقتراح تحليل العلاقات بين ملفات المشروع وتأثير تعديل ملف مستهدف ضمن نطاق محدد بعد الموافقة، دون تعديل الملفات أو إرجاع محتوياتها.",
    risk_level: "medium",
    requires_approval: true,
    requires_path: false,
  },

  analyze_code: {
    name: "تحليل الكود",
    description:
      "تحليل ملف برمجي وتحديد الملاحظات.",
    risk_level: "low",
    requires_approval: false,
    requires_path: true,
  },

  suggest_changes: {
    name: "اقتراح تعديلات",
    description:
      "اقتراح تحسينات دون تعديل الملفات.",
    risk_level: "low",
    requires_approval: false,
    requires_path: true,
  },

  edit_files: {
    name: "تعديل الملفات",
    description:
      "تجهيز تعديل للمراجعة والاعتماد.",
    risk_level: "high",
    requires_approval: true,
    requires_path: true,
  },

  run_build: {
    name: "تشغيل Build",
    description:
      "طلب فحص جاهزية البناء والتحقق منه.",
    risk_level: "medium",
    requires_approval: true,
    requires_path: false,
  },

  rollback: {
    name: "استعادة الملفات",
    description:
      "طلب استعادة نسخة سابقة من ملف.",
    risk_level: "critical",
    requires_approval: true,
    requires_path: false,
  },
});

const MAX_PATH_LENGTH = 500;
const MAX_NOTES_LENGTH = 4000;
const MAX_CONTENT_BYTES = 500000;

function assertServer() {
  if (typeof window !== "undefined") {
    throw new Error(
      "Walm tools must run on the server."
    );
  }
}

/*
 * PATH VALIDATION
 */

function normalizePath(value) {
  if (typeof value !== "string") {
    throw new Error(
      "مسار الملف غير صالح."
    );
  }

  const path = value.trim();

  if (
    !path ||
    path.length > MAX_PATH_LENGTH ||
    path.startsWith("/") ||
    path.includes("\\") ||
    /[\x00-\x1f\x7f]/.test(path)
  ) {
    throw new Error(
      "مسار الملف غير صالح."
    );
  }

  const segments = path.split("/");

  const forbidden = segments.some(
    (segment) => {
      const name =
        segment.toLowerCase();

      return (
        !name ||
        name === "." ||
        name === ".." ||
        name === ".git" ||
        name === ".vercel" ||
        name === ".next" ||
        name === "node_modules" ||
        name === ".env" ||
        name.startsWith(".env.") ||
        name === ".npmrc" ||
        name === ".netrc" ||
        name.endsWith(".pem") ||
        name.endsWith(".key") ||
        name.endsWith(".p12") ||
        name.endsWith(".pfx")
      );
    }
  );

  if (forbidden) {
    throw new Error(
      "الوصول إلى هذا المسار غير مسموح."
    );
  }

  return path;
}

/*
 * UUID VALIDATION
 */

function isValidUUID(value) {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      .test(value)
  );
}

/*
 * AVAILABLE TOOLS
 */

export function getWalmTools() {
  assertServer();

  return Object.entries(
    TOOL_REGISTRY
  ).map(([key, tool]) => ({
    key,
    ...tool,

    automatic_execution: false,

    execution_engine:
      "secure_ai_employee_commands",
  }));
}

/*
 * TOOL LOOKUP
 */

export function getWalmTool(key) {
  assertServer();

  if (
    typeof key !== "string" ||
    !Object.hasOwn(
      TOOL_REGISTRY,
      key
    )
  ) {
    return null;
  }

  return {
    key,
    ...TOOL_REGISTRY[key],
  };
}

/*
 * PREPARE COMMAND PROPOSAL
 */

export function prepareWalmCommand({
  command_type,
  command,
  path,
  notes,
  new_content,
  target_command_id,
  target_path,
} = {}) {
  assertServer();

  const tool =
    getWalmTool(command_type);

  if (!tool) {
    throw new Error(
      "هذه الأداة غير مدعومة."
    );
  }

  if (target_path != null && command_type !== "analyze_dependencies") {
    throw new Error("الملف المستهدف متاح لتحليل التبعيات فقط.");
  }

  const inputData = {
    notes:
      typeof notes === "string"
        ? notes.trim().slice(
            0,
            MAX_NOTES_LENGTH
          )
        : "",
  };

  if (tool.requires_path) {
    inputData.path =
      normalizePath(path);
  }

  /*
   * LIST PROJECT FILES
   * Empty path represents the repository root.
   */

  if (command_type === "list_project_files") {
    if (path === undefined || path === "" || path === ".") {
      inputData.path = "";
    } else {
      inputData.path = normalizePath(path);
    }
  }

  /*
   * MAP PROJECT
   * Metadata only.
   * Execution limits are controlled by the server.
   */

  if (command_type === "map_project") {
    if (
      path === undefined ||
      path === null ||
      path === "" ||
      path === "."
    ) {
      inputData.path = "";
    } else {
      inputData.path =
        normalizePath(path);
    }

    inputData.mode = "map";
  }

  /*
   * ANALYZE DEPENDENCIES
   * Proposal only; approval required.
   */

  if (command_type === "analyze_dependencies") {
    if (
      path === undefined ||
      path === null ||
      path === "" ||
      path === "."
    ) {
      inputData.path = "";
    } else {
      inputData.path =
        normalizePath(path);
    }

    // Optional impact target; the scope remains a directory.
    if (target_path !== undefined && target_path !== null) {
      const target = normalizePath(target_path);
      if (!/\.(js|jsx|ts|tsx|mjs|cjs)$/.test(target)) {
        throw new Error("نوع الملف المستهدف غير مدعوم.");
      }
      if (inputData.path && !target.startsWith(inputData.path + "/")) {
        throw new Error("الملف المستهدف خارج نطاق التحليل.");
      }
      inputData.target_path = target;
    }

    inputData.mode = "dependencies";
  }

  /*
   * EDIT FILES
   * Preview only.
   */

  if (
    command_type === "edit_files"
  ) {
    if (
      typeof new_content !== "string" ||
      !new_content.trim()
    ) {
      throw new Error(
        "المحتوى الجديد مطلوب."
      );
    }

    if (
      Buffer.byteLength(
        new_content,
        "utf8"
      ) > MAX_CONTENT_BYTES
    ) {
      throw new Error(
        "حجم المحتوى أكبر من الحد المسموح."
      );
    }

    inputData.new_content =
      new_content;

    inputData.dry_run = true;

    inputData.edit_mode =
      "preview";

    inputData.confirm_write =
      false;
  }

  /*
   * BUILD
   */

  if (
    command_type === "run_build"
  ) {
    inputData.mode = "preflight";
  }

  /*
   * ROLLBACK
   */

  if (
    command_type === "rollback"
  ) {
    if (
      !isValidUUID(
        target_command_id
      )
    ) {
      throw new Error(
        "معرف الأمر المستهدف غير صالح."
      );
    }

    inputData.target_command_id =
      target_command_id;

    inputData.mode = "rollback";
  }

  const commandName =
    typeof command === "string" &&
    command.trim()
      ? command.trim().slice(0, 200)
      : tool.name;

  return {
    success: true,

    mode: "command_proposal",

    command: commandName,

    command_type,

    risk_level:
      tool.risk_level,

    requires_approval:
      tool.requires_approval,

    input_data: inputData,

    safety: {
      proposal_only: true,

      command_created: false,

      execution_performed: false,

      github_write_used: false,

      database_write_used: false,

      approval_bypass: false,
    },
  };
}

/*
 * TOOL SYSTEM INFORMATION
 */

export function getWalmToolsInfo() {
  assertServer();

  const tools = getWalmTools();

  return {
    version: "1.4.0",

    total_tools: tools.length,

    read_only_tools:
      tools.filter(
        (tool) =>
          !tool.requires_approval
      ).length,

    approval_required_tools:
      tools.filter(
        (tool) =>
          tool.requires_approval
      ).length,

    mode: "proposal_only",

    direct_execution: false,

    automatic_approval: false,

    github_write: false,

    database_write: false,

    tools,
  };
}
