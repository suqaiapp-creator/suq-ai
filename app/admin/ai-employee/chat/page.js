"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import Link from "next/link";

import {
  createClient,
} from "../../../../lib/supabase/client";

const COMMAND_LINKING_READY = true;
const MEMORY_API = "/api/admin/ai-employee/memory";

const GREEN = "#16a34a";

const API =
  "/api/admin/ai-employee/chat";

const EXECUTE_API =
  "/api/admin/ai-employee/execute";

const ANALYSIS_API = "/api/admin/ai-employee/analyze-result";

const suggestions = [
  "استكشف ملفات المشروع",
  "ابنِ خريطة المشروع",
  "حلل تبعيات مجلد lib/ai-employee",
  "حلل تأثير تعديل lib/ai-employee/tools.js ضمن مجلد lib/ai-employee",
  "كيف نطور مشروع زهلة AI؟",
  "اقترح خطة لتطوير المشروع",
  "كيف نراجع أمان المشروع؟",
  "شو أولويات العمل القادمة؟",
];

const commandLabels = {
  list_project_files: "استكشاف ملفات المشروع",
  map_project: "بناء خريطة المشروع",
  analyze_dependencies: "تحليل تبعيات المشروع",
  read_project_files:
    "قراءة ملفات المشروع",

  analyze_code:
    "تحليل الكود",

  suggest_changes:
    "اقتراح تعديلات",

  edit_files:
    "تعديل الملفات",

  run_build:
    "تشغيل Build",

  rollback:
    "استعادة الملفات",
};

const riskLabels = {
  low: "منخفضة",
  medium: "متوسطة",
  high: "مرتفعة",
  critical: "حرجة",
};

const statusLabels = {
  pending: "بانتظار التنفيذ",
  running: "قيد التنفيذ",
  completed: "مكتمل",
  failed: "فشل التنفيذ",
  cancelled: "ملغى",
  rejected: "مرفوض",
};

const approvalLabels = {
  pending: "بانتظار الاعتماد",
  approved: "معتمد",
  rejected: "مرفوض",
  not_required: "غير مطلوبة",
};

const analysisTypes = [
  "read_project_files",
  "analyze_code",
  "suggest_changes",
  "run_build",
];

const executableTypes = [...analysisTypes, "list_project_files", "map_project", "analyze_dependencies"];

const terminalStatuses = [
  "completed",
  "failed",
  "cancelled",
  "rejected",
];

const COMMAND_FIELDS = [
  "id",
  "ai_employee_id",
  "command",
  "command_type",
  "status",
  "risk_level",
  "requires_approval",
  "approval_status",
  "input_data",
  "output_data",
  "result",
  "error_message",
  "started_at",
  "completed_at",
  "duration_seconds",
  "points_cost",
  "actual_cost",
  "created_at",
].join(",");

function sleep(ms) {
  return new Promise(
    (resolve) =>
      setTimeout(resolve, ms)
  );
}

function isUUID(value) {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

function canExecute(command) {
  if (!command) return false;

  if (
    command.status !== "pending"
  ) {
    return false;
  }

  if (
    !executableTypes.includes(
      command.command_type
    )
  ) {
    return false;
  }

  if (command.command_type === "analyze_dependencies") {
    return command.requires_approval === true && command.approval_status === "approved";
  }

  if (
    command.approval_status ===
    "rejected"
  ) {
    return false;
  }

  if (
    command.requires_approval ===
    true
  ) {
    return (
      command.approval_status ===
      "approved"
    );
  }

  return (
    command.requires_approval ===
      false &&
    [
      "not_required",
      "approved",
    ].includes(
      command.approval_status
    )
  );
}

async function loadCommand(
  commandId
) {
  if (!isUUID(commandId)) {
    throw new Error(
      "معرف الأمر غير صالح."
    );
  }

  const supabase =
    createClient();

  const {
    data,
    error,
  } = await supabase
    .from("ai_employee_commands")
    .select(COMMAND_FIELDS)
    .eq("id", commandId)
    .single();

  if (error || !data) {
    throw new Error(
      error?.message ||
      "تعذر العثور على الأمر."
    );
  }

  return data;
}

export default function WalmChatPage() {
  const [conversations, setConversations] = useState([]);
  const [conversationId, setConversationId] = useState("");
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [memoryReady, setMemoryReady] = useState(false);
  const [pendingRequests, setPendingRequests] = useState([]);
  const [unconfirmed, setUnconfirmed] = useState(null);
  const [nextBefore, setNextBefore] = useState(null);
  const [nextOffset, setNextOffset] = useState(null);
  const [messages, setMessages] =
    useState([]);

  const [message, setMessage] =
    useState("");

  const [brain, setBrain] =
    useState(null);

  const [checking, setChecking] =
    useState(true);

  const [sending, setSending] =
    useState(false);

  const [error, setError] =
    useState("");

  const [employees, setEmployees] =
    useState([]);

  const [employeeId, setEmployeeId] =
    useState("");

  const [
    employeeError,
    setEmployeeError,
  ] = useState("");

  const [
    creatingCommand,
    setCreatingCommand,
  ] = useState(false);

  const [
    executingCommandId,
    setExecutingCommandId,
  ] = useState(null);

  const [
    refreshingCommandId,
    setRefreshingCommandId,
  ] = useState(null);

  const [
    recoveringCommand,
    setRecoveringCommand,
  ] = useState(false);

  const [
    recoveryId,
    setRecoveryId,
  ] = useState("");

  const [analyzingCommandId, setAnalyzingCommandId] = useState(null);

  const [usage, setUsage] =
    useState({
      input_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
    });

  const bottomRef =
    useRef(null);

  const countedChatRequestsRef = useRef(new Set());

  const busyRef =
    useRef(false);

  const commandBusyRef =
    useRef(false);

  const mountedRef =
    useRef(true);

  const submittedProposalsRef =
    useRef(new Set());

  const executionAttemptsRef =
    useRef(new Set());

  const actionBusy =
    memoryBusy ||
    sending ||
    creatingCommand ||
    Boolean(executingCommandId) ||
    Boolean(refreshingCommandId) ||
    recoveringCommand ||
    Boolean(analyzingCommandId);

  /*
   * COMPONENT LIFECYCLE
   */

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  /*
   * CHECK BRAIN STATUS
   */

  useEffect(() => {
    const controller =
      new AbortController();

    async function checkBrain() {
      try {
        const response =
          await fetch(API, {
            method: "GET",
            credentials:
              "same-origin",
            cache: "no-store",
            signal:
              controller.signal,
          });

        const data =
          await response.json();

        if (
          !response.ok ||
          !data.success
        ) {
          throw new Error(
            data.error ||
            "تعذر الاتصال بعقل والم."
          );
        }

        setBrain(data.brain);
      } catch (err) {
        if (
          err.name !== "AbortError"
        ) {
          setError(err.message);
        }
      } finally {
        if (
          !controller.signal.aborted
        ) {
          setChecking(false);
        }
      }
    }

    checkBrain();

    return () =>
      controller.abort();
  }, []);

  /*
   * LOAD ACTIVE AI EMPLOYEES
   */

  useEffect(() => {
    if (!brain?.configured) {
      return;
    }

    let cancelled = false;

    async function loadEmployees() {
      try {
        const supabase =
          createClient();

        const {
          data,
          error: loadError,
        } = await supabase
          .from("ai_employees")
          .select("id, name, status")
          .eq("status", "active")
          .order("name");

        if (loadError) {
          throw loadError;
        }

        if (cancelled) {
          return;
        }

        const activeEmployees =
          data || [];

        setEmployees(
          activeEmployees
        );

        const walmEmployees =
          activeEmployees.filter(
            (employee) =>
              employee.name?.trim() ===
              "والم"
          );

        if (
          walmEmployees.length === 1
        ) {
          setEmployeeId(
            walmEmployees[0].id
          );
        }

        if (
          activeEmployees.length === 0
        ) {
          setEmployeeError(
            "لا يوجد موظف ذكاء اصطناعي نشط."
          );
        } else {
          setEmployeeError("");
        }
      } catch (err) {
        if (!cancelled) {
          setEmployeeError(
            err.message ||
            "تعذر تحميل الموظفين."
          );
        }
      }
    }

    loadEmployees();

    return () => {
      cancelled = true;
    };
  }, [brain?.configured]);

  async function memoryCall(action, params = {}, write = false) {
    const response = await fetch(write ? MEMORY_API : `${MEMORY_API}?${new URLSearchParams({ action, ...params })}`, {
      method: write ? "POST" : "GET", credentials: "same-origin", cache: "no-store",
      ...(write ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...params }) } : {}),
    });
    const data = await response.json();
    if (!response.ok || data.success !== true) throw new Error(data.error || "تعذر الوصول إلى الذاكرة.");
    return data;
  }

  async function restoreRows(rows, selectedEmployee) {
    return Promise.all(rows.map(async row => {
      const item = { ...row, proposal_id: row.id, model: row.metadata?.model,
        usage: row.metadata?.usage, duration_ms: row.metadata?.duration_ms };
      if (row.command_id) {
        try {
          const command = await loadCommand(row.command_id);
          if (command.ai_employee_id !== selectedEmployee) throw new Error("Employee mismatch");
          Object.assign(item, { command_data: command, command_status: command.status,
            command_requires_approval: command.requires_approval, command_approval_status: command.approval_status,
            command_risk_level: command.risk_level, command_result: command.result, command_output: command.output_data,
            command_execution_error: command.error_message, command_duration: command.duration_seconds });
        } catch { item.command_error = "تعذر تحميل الأمر المرتبط. استخدم تحديث الحالة."; }
      }
      return item;
    }));
  }

  async function readConversation(id, selectedEmployee) {
    await memoryCall("recover", { conversation_id: id }, true);
    const data = await memoryCall("get", { conversation_id: id });
    if (data.conversation?.ai_employee_id !== selectedEmployee) throw new Error("المحادثة لا تخص الموظف المحدد.");
    const pending = await memoryCall("pending", { conversation_id: id });
    const restored = await restoreRows(data.messages, selectedEmployee);
    setConversationId(id); setMessages(restored); setNextBefore(data.next_before);
    setPendingRequests(pending.requests); setMemoryReady(true);
  }

  useEffect(() => {
    if (!employeeId) { setMemoryReady(false); return; }
    let cancelled = false;
    setMemoryBusy(true); setMemoryReady(false); setConversationId(""); setMessages([]); setPendingRequests([]); setUnconfirmed(null);
    (async () => {
      try {
        const data = await memoryCall("list", { employee_id: employeeId });
        if (cancelled) return;
        setConversations(data.conversations); setNextOffset(data.next_offset);
        if (data.conversations.length) await readConversation(data.conversations[0].id, employeeId);
        else setMemoryReady(true);
      } catch (err) { if (!cancelled) setError(err.message); }
      finally { if (!cancelled) setMemoryBusy(false); }
    })();
    return () => { cancelled = true; };
  }, [employeeId]);

  async function memoryAction(task) {
    if (busyRef.current || commandBusyRef.current || memoryBusy) return;
    commandBusyRef.current = true; setMemoryBusy(true); setError("");
    try { await task(); } catch (err) { setError(err.message); }
    finally { commandBusyRef.current = false; setMemoryBusy(false); }
  }

  async function newConversation() {
    const data = await memoryCall("create", { employee_id: employeeId }, true);
    setConversations(previous => [data.conversation, ...previous]);
    await readConversation(data.conversation.id, employeeId);
    return data.conversation.id;
  }

  function countChatUsage(requestId, tokens) {
    if (countedChatRequestsRef.current.has(requestId)) return;
    countedChatRequestsRef.current.add(requestId);
    setUsage(previous => ({ input_tokens: previous.input_tokens + (Number(tokens?.input_tokens) || 0), output_tokens: previous.output_tokens + (Number(tokens?.output_tokens) || 0), total_tokens: previous.total_tokens + (Number(tokens?.total_tokens) || 0) }));
  }

  async function reconcileChatRequest(id, requestId) {
    const data = await memoryCall("request", { conversation_id: id, request_id: requestId });
    if (!["completed", "failed"].includes(data.request?.status)) return false;
    await readConversation(id, employeeId);
    if (data.request.status === "completed") {
      const reply = data.messages?.find(row => row.role === "assistant");
      if (reply) countChatUsage(requestId, reply.metadata?.usage);
      setMessage(previous => previous === data.messages?.find(row => row.role === "user")?.content ? "" : previous);
      setError("");
    } else {
      setError("تم تأكيد فشل الطلب السابق. يمكنك إرسال رسالة جديدة يدوياً.");
    }
    setUnconfirmed(null);
    return true;
  }

  async function checkMemory() {
    if (!conversationId) return;
    if (unconfirmed && await reconcileChatRequest(conversationId, unconfirmed)) return;
    await readConversation(conversationId, employeeId);
  }

  /*
   * AUTO SCROLL
   */

  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [
    messages.length,
    sending,
  ]);

  /*
   * UPDATE PROPOSAL STATE
   */

  function updateProposal(
    proposalId,
    changes
  ) {
    if (!mountedRef.current) {
      return;
    }

    setMessages((previous) =>
      previous.map((item) =>
        item.proposal_id === proposalId
          ? {
              ...item,
              ...changes,
            }
          : item
      )
    );
  }

  /*
   * UPDATE COMMAND FROM DATABASE
   */

  function applyCommand(command) {
    if (
      !command?.id ||
      !mountedRef.current
    ) {
      return;
    }

    setMessages((previous) =>
      previous.map((item) =>
        item.command_id === command.id
          ? {
              ...item,

              command_data:
                command,

              command_status:
                command.status,

              command_requires_approval:
                command.requires_approval,

              command_approval_status:
                command.approval_status,

              command_risk_level:
                command.risk_level,

              command_result:
                command.result,

              command_output:
                command.output_data,

              command_execution_error:
                command.error_message,

              command_duration:
                command.duration_seconds,

              command_uncertain:
                false,
            }
          : item
      )
    );
  }

  /*
   * CREATE COMMAND
   */

  async function createCommand(item) {
    if (commandBusyRef.current || busyRef.current || actionBusy ||
        !COMMAND_LINKING_READY || !memoryReady || !employeeId ||
        !isUUID(item?.id) || item.role !== "assistant" || item.recovered ||
        item.conversation_id !== conversationId || !item.proposal ||
        !executableTypes.includes(item.proposal.command_type) ||
        item.command_id || item.proposal_consumed_at || item.proposal_command_id ||
        item.command_uncertain || submittedProposalsRef.current.has(item.id)) return;

    commandBusyRef.current = true;
    submittedProposalsRef.current.add(item.id);
    setCreatingCommand(true);
    updateProposal(item.proposal_id, { command_creating: true, command_error: "" });
    try {
      const supabase = createClient();
      const { data, error: rpcError } = await supabase.rpc(
        "create_ai_employee_command_from_message", { p_message_id: item.id }
      );
      if (rpcError) throw rpcError;
      if (data?.message_id !== item.id) throw new Error("تعذر تأكيد مصدر الأمر.");
      if (data.success === false && data.command_deleted === true &&
          data.consumed === true && isUUID(data.original_command_id)) {
        updateProposal(item.proposal_id, { proposal_command_id: data.original_command_id,
          command_creating: false, command_uncertain: false });
        return;
      }
      if (data.success !== true || data.consumed !== true ||
          data.conversation_id !== conversationId || !isUUID(data.command_id) ||
          typeof data.requires_approval !== "boolean" ||
          typeof data.duplicate !== "boolean" || data.command_created !== !data.duplicate) {
        throw new Error("تعذر تأكيد ربط الأمر.");
      }
      updateProposal(item.proposal_id, { command_id: data.command_id,
        proposal_command_id: data.command_id, approval_id: data.approval_id || null,
        command_status: data.status, command_requires_approval: data.requires_approval,
        command_approval_status: data.approval_status, command_risk_level: data.risk_level,
        command_creating: false, command_uncertain: false, command_error: "" });
      try {
        const command = await loadCommand(data.command_id);
        if (command.ai_employee_id !== employeeId) throw new Error("Employee mismatch");
        applyCommand(command);
      } catch {
        updateProposal(item.proposal_id, { command_error: "الأمر مرتبط. استخدم تحديث الذاكرة لتأكيد حالته." });
      }
    } catch {
      updateProposal(item.proposal_id, { command_creating: false, command_uncertain: true,
        command_error: "تعذر تأكيد الربط. حدّث الذاكرة للتحقق من الحالة؛ لن يعاد الطلب تلقائياً." });
    } finally {
      submittedProposalsRef.current.delete(item.id);
      commandBusyRef.current = false;
      setCreatingCommand(false);
    }
  }

  /*
   * REFRESH COMMAND STATUS
   */

  async function refreshCommand(item) {
    if (
      !item?.command_id ||
      busyRef.current ||
      commandBusyRef.current
    ) {
      return;
    }

    commandBusyRef.current = true;

    setRefreshingCommandId(
      item.command_id
    );

    updateProposal(
      item.proposal_id,
      {
        command_error: "",
      }
    );

    try {
      const command =
        await loadCommand(
          item.command_id
        );

      applyCommand(command);

      if (
        terminalStatuses.includes(
          command.status
        )
      ) {
        updateProposal(
          item.proposal_id,
          {
            execution_uncertain:
              false,

            command_error: "",
          }
        );
      }

      if (
        command.status === "running"
      ) {
        updateProposal(
          item.proposal_id,
          {
            command_error:
              "الأمر مسجل قيد التنفيذ. لن تتم إعادة إرساله تلقائياً.",
          }
        );
      }
    } catch (err) {
      updateProposal(
        item.proposal_id,
        {
          command_error:
            err.message ||
            "تعذر تحديث حالة الأمر.",
        }
      );
    } finally {
      commandBusyRef.current =
        false;

      setRefreshingCommandId(null);
    }
  }

  /*
   * POLL DATABASE
   *
   * Read-only recovery.
   * Never resends execution.
   */

  async function waitForCommand(
    commandId
  ) {
    let lastCommand = null;

    for (
      let attempt = 0;
      attempt < 45;
      attempt += 1
    ) {
      if (!mountedRef.current) {
        return lastCommand;
      }

      try {
        const command =
          await loadCommand(
            commandId
          );

        lastCommand =
          command;

        applyCommand(command);

        if (
          terminalStatuses.includes(
            command.status
          )
        ) {
          return command;
        }
      } catch {
        /*
         * Temporary network failure.
         * Continue reading only.
         */
      }

      if (attempt < 44) {
        await sleep(2000);
      }
    }

    return lastCommand;
  }

  /*
   * EXECUTE COMMAND
   *
   * 1. Read current database state.
   * 2. Validate allowed command type.
   * 3. Start using the secure RPC.
   * 4. Call the existing execute API.
   * 5. Recover status from database.
   *
   * No direct database updates.
   * No automatic approval.
   * No automatic retry.
   */

  async function executeCommand(item) {
    if (
      !item?.command_id ||
      !item?.proposal_id ||
      busyRef.current ||
      commandBusyRef.current ||
      executionAttemptsRef.current.has(
        item.command_id
      ) ||
      item.execution_uncertain
    ) {
      return;
    }

    const commandId =
      item.command_id;

    commandBusyRef.current = true;

    setExecutingCommandId(
      commandId
    );

    updateProposal(
      item.proposal_id,
      {
        command_error: "",
        execution_message:
          "جاري التحقق من حالة الأمر والصلاحيات...",
      }
    );

    let startRequested = false;

    let executionError = "";

    let controller = null;

    let timeout = null;

    try {
      /*
       * Never trust the proposal
       * as execution authorization.
       */

      const current =
        await loadCommand(
          commandId
        );

      applyCommand(current);

      if (!canExecute(current)) {
        updateProposal(
          item.proposal_id,
          {
            command_error:
              "الأمر غير جاهز للتنفيذ من المحادثة.",

            execution_message:
              "",
          }
        );

        return;
      }

      if (
        !executableTypes.includes(
          current.command_type
        )
      ) {
        throw new Error(
          "هذا الأمر يحتاج صفحة الإدارة."
        );
      }

      const supabase =
        createClient();

      /*
       * Block repeated requests
       * inside the current page.
       */

      executionAttemptsRef.current.add(
        commandId
      );

      startRequested = true;

      updateProposal(
        item.proposal_id,
        {
          execution_message:
            "جاري بدء الأمر عبر محرك الصلاحيات...",
        }
      );

      const {
        data: startData,
        error: startError,
      } = await supabase.rpc(
        "start_ai_employee_command",
        {
          p_command_id:
            commandId,
        }
      );

      if (startError) {
        throw startError;
      }

      if (
        startData?.success !== true ||
        startData?.started !== true
      ) {
        /*
         * The database did not
         * confirm a successful start.
         */

        const latest =
          await loadCommand(
            commandId
          );

        applyCommand(latest);

        if (
          latest.status ===
          "pending"
        ) {
          executionAttemptsRef.current.delete(
            commandId
          );

          startRequested = false;

          updateProposal(
            item.proposal_id,
            {
              execution_uncertain:
                false,

              command_error:
                "محرك الصلاحيات لم يسمح ببدء الأمر. راجع الصلاحيات والموافقات.",

              execution_message:
                "",
            }
          );

          return;
        }

        throw new Error(
          "لم يتم تأكيد بدء الأمر. سيتم التحقق من حالته."
        );
      }

      updateProposal(
        item.proposal_id,
        {
          command_status:
            "running",

          execution_message:
            "والم ينفذ الأمر عبر المحرك الآمن...",
        }
      );

      controller =
        new AbortController();

      timeout = setTimeout(
        () => controller.abort(),
        60000
      );

      /*
       * Send execution once only.
       */

      const response =
        await fetch(
          EXECUTE_API,
          {
            method: "POST",

            credentials:
              "same-origin",

            cache:
              "no-store",

            headers: {
              "Content-Type":
                "application/json",

              "Cache-Control":
                "no-cache",
            },

            body: JSON.stringify({
              command_id:
                commandId,
            }),

            signal:
              controller.signal,
          }
        );

      const raw =
        await response.text();

      let data = null;

      try {
        data = JSON.parse(raw);
      } catch {
        data = null;
      }

      if (
        !response.ok ||
        data?.success !== true
      ) {
        throw new Error(
          data?.error ||
          "لم يصل تأكيد التنفيذ من الخادم."
        );
      }

      /*
       * Database remains the
       * authoritative result.
       */

      updateProposal(
        item.proposal_id,
        {
          execution_message:
            "وصل رد المحرك. جاري تأكيد النتيجة من قاعدة البيانات...",
        }
      );
    } catch (err) {
      executionError =
        err.name === "AbortError"
          ? "انتهت مهلة الاتصال بمحرك التنفيذ."
          : err.message ||
            "تعذر تأكيد التنفيذ.";

      updateProposal(
        item.proposal_id,
        {
          command_error:
            executionError,

          execution_message:
            startRequested
              ? "جاري استرجاع حالة الأمر دون إعادة التنفيذ..."
              : "",
        }
      );
    } finally {
      if (timeout) {
        clearTimeout(timeout);
      }

      try {
        if (startRequested) {
          const finalCommand =
            await waitForCommand(
              commandId
            );

          if (
            finalCommand &&
            terminalStatuses.includes(
              finalCommand.status
            )
          ) {
            applyCommand(
              finalCommand
            );

            updateProposal(
              item.proposal_id,
              {
                execution_uncertain:
                  false,

                execution_message:
                  "",

                command_error:
                  "",
              }
            );
          } else {
            updateProposal(
              item.proposal_id,
              {
                execution_uncertain:
                  true,

                execution_message:
                  "",

                command_error:
                  (
                    executionError ||
                    "لم تظهر نتيجة نهائية للأمر."
                  ) +
                  " لن تتم إعادة التنفيذ تلقائياً. استخدم تحديث الحالة أو صفحة الإدارة.",
              }
            );
          }
        }
      } finally {
        commandBusyRef.current =
          false;

        if (
          mountedRef.current
        ) {
          setExecutingCommandId(
            null
          );
        }
      }
    }
  }

  /*
   * RECOVER EXISTING COMMAND
   *
   * Restore an existing command
   * using its database ID.
   *
   * Does not create a new command.
   */

  async function recoverCommand() {
    const commandId =
      recoveryId.trim();

    if (
      busyRef.current ||
      commandBusyRef.current
    ) {
      return;
    }

    if (!isUUID(commandId)) {
      setError(
        "أدخل معرف أمر صحيح."
      );

      return;
    }

    commandBusyRef.current = true;

    setRecoveringCommand(true);

    setError("");

    try {
      const command =
        await loadCommand(
          commandId
        );

      const existing =
        messages.find(
          (item) =>
            item.command_id ===
            commandId
        );

      if (existing) {
        applyCommand(command);

        setRecoveryId("");

        return;
      }

      const recoveredMessage = {
        role:
          "assistant",

        content:
          "تم استرجاع الأمر الموجود من قاعدة البيانات، دون إنشاء أمر جديد.",

        proposal_id:
          crypto.randomUUID(),

        proposal: {
          success: true,

          mode:
            "command_proposal",

          command:
            command.command,

          command_type:
            command.command_type,

          risk_level:
            command.risk_level,

          requires_approval:
            command.requires_approval,

          input_data:
            command.input_data ||
            {},
        },

        command_id:
          command.id,

        command_data:
          command,

        command_status:
          command.status,

        command_requires_approval:
          command.requires_approval,

        command_approval_status:
          command.approval_status,

        command_risk_level:
          command.risk_level,

        command_result:
          command.result,

        command_output:
          command.output_data,

        command_execution_error:
          command.error_message,

        command_duration:
          command.duration_seconds,

        command_error:
          "",

        command_uncertain:
          false,

        execution_uncertain:
          false,

        recovered:
          true,

        created_at:
          new Date().toISOString(),
      };

      setMessages((previous) => [
        ...previous,
        recoveredMessage,
      ]);

      setRecoveryId("");
    } catch (err) {
      setError(
        err.message ||
        "تعذر استرجاع الأمر."
      );
    } finally {
      commandBusyRef.current =
        false;

      setRecoveringCommand(false);
    }
  }

  /*
   * SEND MESSAGE
   */

  async function sendMessage(text) {
    const content = String(text || "").trim();
    if (!content || actionBusy || busyRef.current || commandBusyRef.current || !memoryReady || !employeeId || !brain?.configured || pendingRequests.length || unconfirmed) return;
    if (content.length > 8000) return setError("الرسالة طويلة جداً.");
    busyRef.current = true; setSending(true); setError("");
    let id = conversationId;
    let requestId = null;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 65000);
    try {
      if (!id) id = await newConversation();
      requestId = crypto.randomUUID();
      setUnconfirmed(requestId);
      const response = await fetch(API, { method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ message: content, conversation_id: id, request_id: requestId }) });
      const data = await response.json();
      if (response.status === 400 && data.sensitive_content_rejected === true && data.openai_used === false && data.database_write_used === false) {
        setUnconfirmed(null);
        setMessage("");
        setError(data.error || "تم رفض الرسالة لوجود بيانات حساسة محتملة.");
        return;
      }
      if (!response.ok || data.success !== true || data.memory?.saved !== true || data.memory.conversation_id !== id || data.memory.request_id !== requestId) throw new Error(data.error || "لم يتم تأكيد حفظ الرد.");
      setMessage("");
      countChatUsage(requestId, data.original_usage || data.usage);
      await readConversation(id, employeeId);
      setUnconfirmed(null);
    } catch (err) {
      setError((err.name === "AbortError" ? "انتهت مهلة الاتصال." : err.message) + " تحقق من حالة الطلب قبل إرسال رسالة أخرى؛ لن يعاد تلقائياً.");
      if (id && requestId) {
        try {
          if (!await reconcileChatRequest(id, requestId)) await readConversation(id, employeeId);
        } catch { /* Keep the request blocked until authoritative confirmation. */ }
      }
    } finally { clearTimeout(timeout); busyRef.current = false; setSending(false); }
  }

  function clearConversation() {
    if (!employeeId || !memoryReady || unconfirmed) return;
    memoryAction(async () => { await newConversation(); setMessage(""); setRecoveryId(""); });
  }

  /*
   * EXECUTION RESULT
   */

  async function analyzeResult(item) {
    if (busyRef.current || commandBusyRef.current ||
        !isUUID(item.command_id) || item.command_status !== "completed" ||
        !analysisTypes.includes(item.command_data?.command_type) ||
        item.analysis_consent !== true) return;

    const question = (item.analysis_question || "").trim();
    if (question.length > 2000) return;
    commandBusyRef.current = true;
    setAnalyzingCommandId(item.command_id);
    updateProposal(item.proposal_id, {
      analysis_consent: false,
      analysis_error: "",
      analysis_result: null,
    });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60000);
    try {
      const response = await fetch(ANALYSIS_API, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command_id: item.command_id, question, consent: true }),
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok || data.success !== true) {
        throw new Error(data.error || "تعذر تحليل النتيجة.");
      }
      if (data.source?.command_id !== item.command_id) {
        throw new Error("تعذر تأكيد مصدر التحليل.");
      }
      const answer = [data.analysis, data.reply, data.analysis_text].find(
        (value) => typeof value === "string" && value.trim()
      );
      if (mountedRef.current) {
        setUsage((previous) => ({
          input_tokens: previous.input_tokens + (Number(data.usage?.input_tokens) || 0),
          output_tokens: previous.output_tokens + (Number(data.usage?.output_tokens) || 0),
          total_tokens: previous.total_tokens + (Number(data.usage?.total_tokens) || 0),
        }));
      }
      if (!answer) throw new Error("وصل رد التحليل لكن تعذر عرض نصه.");
      updateProposal(item.proposal_id, {
        analysis_result: { text: answer, model: data.model, usage: data.usage, duration_ms: data.duration_ms },
      });
    } catch (err) {
      updateProposal(item.proposal_id, {
        analysis_error: (err.name === "AbortError" ? "انتهت مهلة التحليل." : err.message || "تعذر التحليل.") +
          " لن تتم إعادة الطلب تلقائياً؛ قد يكون الطلب استهلك توكنات.",
      });
    } finally {
      clearTimeout(timeout);
      commandBusyRef.current = false;
      if (mountedRef.current) setAnalyzingCommandId(null);
    }
  }

  function renderResultAnalysis(item) {
    if (item.command_status !== "completed" || !isUUID(item.command_id) ||
        !analysisTypes.includes(item.command_data?.command_type)) return null;
    const analyzing = analyzingCommandId === item.command_id;
    const result = item.analysis_result;
    return (
      <div style={{ marginTop: 14, padding: 14, border: "1px solid #bbf7d0", borderRadius: 12, background: "#ffffff" }}>
        <strong style={{ color: GREEN, fontSize: 14 }}>🧠 تحليل النتيجة بواسطة والم</strong>
        <p style={{ fontSize: 12, lineHeight: 1.8, color: "#4b5563" }}>
          سيتم إرسال نتيجة الأمر المحفوظة إلى OpenAI بعد موافقتك. التحليل يستهلك توكنات وقد يترتب عليه تكلفة. لا تعدل الملفات ولا تنفذ أوامر جديدة. لا توافق إذا كانت النتيجة تحتوي على معلومات سرية.
        </p>
        <textarea
          aria-label="سؤال التحليل"
          placeholder="سؤال اختياري: اشرح النتيجة واقترح التحسينات"
          value={item.analysis_question || ""}
          maxLength={2000}
          disabled={actionBusy}
          onChange={(event) => updateProposal(item.proposal_id, { analysis_question: event.target.value, analysis_consent: false })}
          style={{ width: "100%", boxSizing: "border-box", minHeight: 75, padding: 10, border: "1px solid #d1d5db", borderRadius: 8, fontFamily: "inherit", fontSize: 13 }}
        />
        <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12, lineHeight: 1.8, marginTop: 10 }}>
          <input type="checkbox" checked={item.analysis_consent === true} disabled={actionBusy}
            onChange={(event) => updateProposal(item.proposal_id, { analysis_consent: event.target.checked })} />
          أوافق على إرسال نتيجة الأمر وسؤالي إلى OpenAI لهذا التحليل.
        </label>
        <button type="button" disabled={actionBusy || item.analysis_consent !== true}
          onClick={() => analyzeResult(item)}
          style={{ ...primaryButton, opacity: actionBusy || item.analysis_consent !== true ? 0.5 : 1 }}>
          {analyzing ? "جاري تحليل النتيجة..." : "تحليل النتيجة بواسطة والم"}
        </button>
        {item.analysis_error && <p role="alert" style={{ color: "#b91c1c", fontSize: 12, lineHeight: 1.8 }}>{item.analysis_error}</p>}
        {result && (
          <div style={{ marginTop: 14, padding: 12, borderRadius: 10, background: "#f0fdf4" }}>
            <strong style={{ color: GREEN }}>نتيجة التحليل الذكي</strong>
            <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 13, lineHeight: 1.9, marginTop: 8 }}>{result.text}</div>
            <div style={{ fontSize: 11, color: "#4b5563", marginTop: 10 }}>
              {result.model || ""} · {result.usage?.total_tokens ?? "غير محدد"} توكن
              {typeof result.duration_ms === "number" ? ` · ${(result.duration_ms / 1000).toFixed(1)} ثانية` : ""}
            </div>
          </div>
        )}
      </div>
    );
  }

  function renderProjectMap(output) {
    const map = output?.project_map;
    if (!map?.tree) return <p style={{ color: "#92400e" }}>لم تصل خريطة قابلة للعرض. راجع تفاصيل التنفيذ.</p>;
    const coverageLabels = {
      listed: "تم عرض المجلد", not_scanned: "لم يُستكشف", depth_limit: "حد العمق",
      entry_limit: "حد العناصر", listing_failed: "تعذر الاستكشاف",
      truncated_or_unknown: "عرض جزئي أو غير مؤكد",
    };
    const limitLabels = {
      request_limit: "حد الطلبات", entry_limit: "حد العناصر", time_budget: "حد الوقت",
      depth_limit: "حد العمق", directory_truncated_or_unknown: "قائمة مجلد جزئية أو غير مؤكدة",
    };
    function renderNode(node, depth = 0) {
      if (!node || typeof node.path !== "string" || depth > 6) return null;
      const name = typeof node.name === "string" ? node.name : node.path;
      if (node.type === "dir") return (
        <details key={node.path} open={depth === 0} style={{ margin: "5px 0", paddingInlineStart: 8 }}>
          <summary style={{ cursor: "pointer", overflowWrap: "anywhere" }}>📁 {name} · {coverageLabels[node.coverage] || "تغطية غير مؤكدة"}</summary>
          {Array.isArray(node.children) && node.children.map(child => renderNode(child, depth + 1))}
        </details>
      );
      return <div key={node.path} style={{ paddingInlineStart: 16, overflowWrap: "anywhere" }}>📄 {name}</div>;
    }
    function renderRoutes(title, routes) {
      if (!Array.isArray(routes)) return null;
      return <details style={{ marginTop: 10 }}><summary style={{ cursor: "pointer" }}>{title} ({routes.length})</summary>
        {routes.map((route, index) => <div key={index} style={{ padding: "6px 0", overflowWrap: "anywhere" }}>
          <div dir="ltr">{route?.route}</div><div dir="ltr" style={{ color: "#6b7280", fontSize: 11 }}>{route?.path}</div>
        </div>)}
      </details>;
    }
    return (
      <div style={{ marginTop: 14, padding: 12, background: "#ffffff", border: "1px solid #bbf7d0", borderRadius: 10, fontSize: 12, lineHeight: 1.8 }}>
        <strong style={{ color: GREEN, fontSize: 15 }}>خريطة المشروع</strong>
        <p style={{ color: output.complete === true ? GREEN : "#92400e" }}>{output.complete === true ? "اكتمل الاستكشاف ضمن النطاق المسموح" : "الخريطة جزئية أو اكتمالها غير مؤكد"}</p>
        <div>الملفات: {output.files ?? "—"} · المجلدات: {output.directories ?? "—"} · الطلبات: {output.requests ?? "—"}</div>
        {typeof output.commit_sha === "string" && <div style={{ overflowWrap: "anywhere" }}>Commit: <code dir="ltr">{output.commit_sha}</code></div>}
        {Array.isArray(output.limits) && output.limits.length > 0 && <p>حدود الاستكشاف: {output.limits.map(value => limitLabels[value] || value).join("، ")}</p>}
        <p>الخريطة مبنية على أسماء ومسارات الملفات فقط. المسارات المعروضة مرشحة وليست اختباراً للتوجيه الفعلي. لم يُحلل محتوى الملفات أو التبعيات في هذه المرحلة.</p>
        <div dir="ltr" style={{ maxHeight: 400, overflow: "auto", textAlign: "left", background: "#f9fafb", padding: 8 }}>{renderNode(map.tree)}</div>
        {map.sections && typeof map.sections === "object" && <details style={{ marginTop: 10 }}><summary>تصنيف الأقسام</summary>
          {Object.entries(map.sections).map(([area, counts]) => <div key={area}>{area}: {counts?.files ?? "—"} ملف، {counts?.directories ?? "—"} مجلد</div>)}
        </details>}
        {renderRoutes("صفحات التطبيق", map.pages)}
        {renderRoutes("مسارات API", map.api_routes)}
        {renderRoutes("معالجات المسارات", map.route_handlers)}
        {Array.isArray(map.unresolved_routes) && <div>مسارات تحتاج تحققاً إضافياً: {map.unresolved_routes.length}</div>}
        {Array.isArray(map.incomplete_directories) && map.incomplete_directories.length > 0 && <details style={{ marginTop: 10 }}><summary>مجلدات غير مكتملة ({map.incomplete_directories.length})</summary>
          {map.incomplete_directories.map((entry, index) => <div key={index} style={{ overflowWrap: "anywhere" }}>{entry.path || "جذر المشروع"}: {coverageLabels[entry.reason] || entry.reason}</div>)}
        </details>}
      </div>
    );
  }

  function renderDependencies(output) {
    if (!Array.isArray(output?.scanned) || !Array.isArray(output?.edges)) {
      return <p style={{ color: "#92400e" }}>لم تصل بيانات تبعيات قابلة للعرض. راجع تفاصيل التنفيذ.</p>;
    }
    const array = value => Array.isArray(value) ? value : null;
    const text = value => typeof value === "string" ? value : "—";
    const count = value => array(value)?.length ?? "غير متاح";
    const rowStyle = { padding: "6px 0", borderBottom: "1px solid #e5e7eb", overflowWrap: "anywhere" };
    function section(title, values, render) {
      if (!Array.isArray(values)) return null;
      return <details style={{ marginTop: 10 }}><summary style={{ cursor: "pointer" }}>{title} ({values.length})</summary>
        <div style={{ maxHeight: 320, overflow: "auto" }}>
          {values.length === 0 && <p>لا توجد عناصر في النتيجة المستلمة.</p>}
          {values.map((value, index) => <div key={index} style={rowStyle}>{render(value)}</div>)}
        </div>
      </details>;
    }
    const target = typeof output.target_path === "string" && output.target_path ? output.target_path : null;
    const detail = target && output.target_impact?.target === target ? output.target_impact : null;
    const coverage = output.impact_coverage;
    const pathRow = value => <code dir="ltr">{text(value)}</code>;
    const cycleRow = group => Array.isArray(group) ? <div dir="ltr">{group.map((path, i) => <div key={i}>{text(path)}</div>)}</div> : "بيانات مجموعة غير متاحة";
    const impact = output.impact && typeof output.impact === "object" && !Array.isArray(output.impact) ? Object.entries(output.impact) : null;
    return (
      <div style={{ marginTop: 14, padding: 12, background: "#ffffff", border: "1px solid #bbf7d0", borderRadius: 10, fontSize: 12, lineHeight: 1.8 }}>
        <strong style={{ color: GREEN, fontSize: 15 }}>تحليل تبعيات المشروع</strong>
        <p style={{ color: "#92400e" }}>النتائج تقريبية ومحدودة بالملفات المقروءة، وليست خريطة كاملة أو اختباراً لتأثير التعديل أثناء التشغيل.</p>
        <div>الملفات المحللة: {output.scanned.length} من {Number.isInteger(output.candidate_count) ? output.candidate_count : "—"}</div>
        <div>العلاقات الداخلية: {output.edges.length} · الاستيرادات الخارجية: {count(output.external)} · غير المحسومة: {count(output.unresolved)}</div>
        <div>طلبات GitHub: {Number.isInteger(output.requests) ? output.requests : "—"}</div>
        <div>{output.scan_finished === true ? "انتهى فحص الملفات المرشحة ضمن النطاق" : "فحص الملفات المرشحة جزئي أو غير مؤكد"}</div>
        <div>خريطة المشروع: {output.map_complete === true ? "مكتملة ضمن حدود الخريطة" : "جزئية أو غير مؤكدة"}</div>
        <div>خريطة النطاق: {output.scope_map_complete === true ? "مكتملة ضمن حدود الخريطة" : "جزئية أو غير مؤكدة"}</div>
        {output.root_alias_enabled === false && <p>لم يتم تفعيل حل اختصارات المسارات @/ في هذا الفحص.</p>}
        {typeof output.commit_sha === "string" && <div style={{ overflowWrap: "anywhere" }}>Commit: <code dir="ltr">{output.commit_sha}</code></div>}
        {target && (
          <div style={{ marginTop: 12, padding: 12, border: "1px solid #bbf7d0", borderRadius: 10, background: "#f0fdf4" }}>
            <strong style={{ color: GREEN }}>تحليل تأثير تعديل الملف</strong>
            <div dir="ltr" style={{ overflowWrap: "anywhere" }}>{target}</div>
            {detail ? <>
              <div>قراءة الملف المستهدف: {detail.target_scanned === true ? "تمت" : "غير مؤكدة"}</div>
              <div>التأثير المباشر: {count(detail.direct)} · غير المباشر: {count(detail.indirect)}</div>
              {section("الملفات المتأثرة مباشرة", detail.direct, pathRow)}
              {section("الملفات المتأثرة غير مباشرة", detail.indirect, pathRow)}
              {section("تبعيات الملف المستهدف", detail.dependencies, pathRow)}
              {section("المجموعات الدائرية المرتبطة بالملف", detail.circular_groups, cycleRow)}
              {section("ملفات مرشحة للمراجعة", detail.review_plan?.review_files, pathRow)}
              {section("ملفات مرشحة للاختبار", detail.review_plan?.test_candidates, pathRow)}
              <p>هذه ترشيحات مبنية على العلاقات المرصودة، وليست ملفات اختبارات مكتشفة أو نتائج اختبارات منفذة.</p>
            </> : <p>لم تصل تفاصيل تأثير مطابقة للملف المستهدف.</p>}
          </div>
        )}
        {section("مجموعات التبعيات الدائرية المرصودة", output.circular_dependencies, cycleRow)}
        {coverage && typeof coverage === "object" && !Array.isArray(coverage) && (
          <div style={{ marginTop: 12 }}>
            <strong>تغطية تحليل التأثير</strong>
            <div>ملفات المصدر المعروفة: {coverage.known_source_files ?? "—"}</div>
            <div>الملفات المرشحة: {coverage.candidate_files ?? "—"} · المقروءة: {coverage.scanned_files ?? "—"}</div>
            <div>ملفات مصدر معروفة لم تُقرأ: {coverage.unscanned_known_source_files ?? "—"}</div>
            <div>علاقات غير محسومة: {coverage.unresolved_count ?? "—"} · أخطاء القراءة: {coverage.read_error_count ?? "—"}</div>
            {section("قيود تغطية التأثير", coverage.scan_limits, value => text(value))}
            <p style={{ color: "#92400e" }}>عدم ظهور ملفات متأثرة أو مجموعات دائرية لا يثبت عدم وجودها خارج العلاقات المرصودة.</p>
          </div>
        )}
        {section("الملفات المحللة", output.scanned, value => <code dir="ltr">{text(value)}</code>)}
        {section("العلاقات الداخلية (من ← إلى)", output.edges, edge => <><div dir="ltr">{text(edge?.from)} → {text(edge?.to)}</div><div>علاقة مرشحة من المسار</div></>)}
        {section("الاستيرادات الخارجية", output.external, entry => <><div dir="ltr">{text(entry?.from)} → {text(entry?.specifier)}</div><div>{entry?.kind === "node_builtin" ? "وحدة Node.js" : "اسم استيراد غير متحقق من تثبيته"}</div></>)}
        {section("العلاقات غير المحسومة", output.unresolved, entry => <><code dir="ltr">{text(entry?.from)}</code><div>{text(entry?.reason)}</div></>)}
        {section("الملفات المتأثرة المحتملة حسب العلاقات المرصودة", impact, ([target, value]) => <><strong dir="ltr">{target}</strong><div>مباشرة: {count(value?.direct)}</div>{array(value?.direct)?.map((path, i) => <div key={i} dir="ltr">{text(path)}</div>)}<div>إجمالي التأثير المحتمل (يشمل المباشر): {count(value?.potential)}</div>{array(value?.potential)?.map((path, i) => <div key={i} dir="ltr">{text(path)}</div>)}</>)}
        {section("حدود الفحص", output.limits, value => text(value))}
        {section("أخطاء القراءة", output.errors, entry => <><code dir="ltr">{text(entry?.path)}</code><div>{text(entry?.reason)}</div></>)}
      </div>
    );
  }

  function renderExecutionResult(item) {
    const status =
      item.command_status;

    const output =
      item.command_output;

    const completed =
      status === "completed";

    const failed =
      status === "failed";

    if (
      !completed &&
      !failed &&
      !terminalStatuses.includes(
        status
      )
    ) {
      return null;
    }

    const resultColor =
      completed
        ? GREEN
        : failed
        ? "#dc2626"
        : "#6b7280";

    const buildNotPassed =
      item.proposal?.command_type ===
        "run_build" &&
      output?.passed === false;

    return (
      <div
        style={{
          marginTop: 14,
          padding: 14,
          borderRadius: 12,
          border:
            "1px solid #e5e7eb",
          background:
            "#f9fafb",
        }}
      >
        <h3
          style={{
            margin:
              "0 0 12px",

            fontSize: 15,

            color:
              buildNotPassed
                ? "#d97706"
                : resultColor,
          }}
        >
          {completed
            ? buildNotPassed
              ? "⚠ اكتمل الفحص ولم يثبت نجاح Build"
              : "✓ اكتمل تنفيذ الأمر"
            : failed
            ? "✕ فشل تنفيذ الأمر"
            : statusLabels[status] ||
              status}
        </h3>

        {item.command_result && (
          <div
            style={{
              fontSize: 13,
              lineHeight: 1.9,
              whiteSpace:
                "pre-wrap",
              overflowWrap:
                "anywhere",
            }}
          >
            {item.command_result}
          </div>
        )}

        {item.command_execution_error && (
          <div
            style={{
              marginTop: 10,
              padding: 10,
              borderRadius: 8,
              background:
                "#fef2f2",
              color:
                "#b91c1c",
              fontSize: 13,
              lineHeight: 1.8,
              overflowWrap:
                "anywhere",
            }}
          >
            {
              item.command_execution_error
            }
          </div>
        )}

        {item.command_duration != null && (
          <div style={proposalRow}>
            <strong>
              مدة التنفيذ
            </strong>

            <span>
              {Number(
                item.command_duration
              ).toFixed(2)}
              {" ثانية"}
            </span>
          </div>
        )}

        {(output?.path || (completed && ["list_project_files", "map_project", "analyze_dependencies"].includes(item.proposal?.command_type) && output?.path === "")) && (
          <div style={proposalRow}>
            <strong>
              {["list_project_files", "map_project", "analyze_dependencies"].includes(item.proposal?.command_type) ? "المجلد" : "الملف"}
            </strong>

            <code dir="ltr">
              {output.path || "جذر المشروع"}
            </code>
          </div>
        )}

        {completed && item.proposal?.command_type === "list_project_files" && (
          <div style={{ marginTop: 14, padding: 12, background: "#ffffff", border: "1px solid #e5e7eb", borderRadius: 10 }}>
            <strong style={{ color: GREEN }}>ملفات ومجلدات المشروع</strong>
            <p style={{ fontSize: 12, lineHeight: 1.8 }}>
              عرض مستوى واحد فقط، دون قراءة محتويات الملفات أو تعديلها.
            </p>
            {Array.isArray(output?.entries) ? (
              <>
                <div style={{ fontSize: 12, marginBottom: 8 }}>
                  العناصر المعروضة: {output.entries.length}
                </div>
                {output.truncated === true && <p style={{ color: "#92400e", fontSize: 12 }}>القائمة غير مكتملة بسبب حدود العرض أو GitHub.</p>}
                {output.entries.length === 0 && <p style={{ fontSize: 12 }}>لم يرجع المحرك عناصر مسموحة للعرض.</p>}
                <div style={{ maxHeight: 400, overflowY: "auto" }}>
                  {output.entries.map((entry, index) => (
                    <div key={index} style={{ padding: "8px 0", borderBottom: "1px solid #e5e7eb", fontSize: 13, overflowWrap: "anywhere" }}>
                      <span>{entry?.type === "dir" ? "📁 مجلد" : entry?.type === "file" ? "📄 ملف" : "عنصر"}</span>
                      <div dir="ltr" style={{ textAlign: "left", fontFamily: "monospace" }}>{typeof entry?.path === "string" ? entry.path : typeof entry?.name === "string" ? entry.name : "—"}</div>
                    </div>
                  ))}
                </div>
              </>
            ) : <p style={{ fontSize: 12, color: "#92400e" }}>لم تصل قائمة عناصر قابلة للعرض. راجع تفاصيل نتيجة التنفيذ.</p>}
          </div>
        )}

        {completed && item.command_data?.command_type === "map_project" && renderProjectMap(output)}
        {completed && item.command_data?.command_type === "analyze_dependencies" && renderDependencies(output)}

        {output?.size != null && (
          <div style={proposalRow}>
            <strong>
              حجم الملف
            </strong>

            <span>
              {Number(
                output.size
              ).toLocaleString()}
              {" bytes"}
            </span>
          </div>
        )}

        {output?.lines != null && (
          <div style={proposalRow}>
            <strong>
              عدد الأسطر
            </strong>

            <span>
              {output.lines}
            </span>
          </div>
        )}

        {output?.sha && (
          <div style={proposalRow}>
            <strong>
              Git SHA
            </strong>

            <code
              dir="ltr"
              style={{
                fontSize: 11,
                overflowWrap:
                  "anywhere",
              }}
            >
              {output.sha}
            </code>
          </div>
        )}

        {typeof output?.github_write_used ===
          "boolean" && (
          <div style={proposalRow}>
            <strong>
              الكتابة إلى GitHub
            </strong>

            <span>
              {output.github_write_used
                ? "نعم"
                : "لا"}
            </span>
          </div>
        )}

        {typeof output?.openai_used ===
          "boolean" && (
          <div style={proposalRow}>
            <strong>
              استخدام OpenAI في التنفيذ
            </strong>

            <span>
              {output.openai_used
                ? "نعم"
                : "لا"}
            </span>
          </div>
        )}

        {output?.points_charged != null && (
          <div style={proposalRow}>
            <strong>
              النقاط المخصومة
            </strong>

            <span>
              {output.points_charged}
            </span>
          </div>
        )}

        {typeof output?.content ===
          "string" && (
          <details
            style={{
              marginTop: 14,
            }}
          >
            <summary
              style={{
                cursor:
                  "pointer",

                color:
                  GREEN,

                fontWeight:
                  700,

                fontSize:
                  13,
              }}
            >
              عرض محتوى الملف
            </summary>

            <pre
              dir="ltr"
              style={codeStyle}
            >
              {output.content}
            </pre>

            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    output.content
                  );

                  updateProposal(
                    item.proposal_id,
                    {
                      copy_message:
                        "تم نسخ محتوى الملف.",
                    }
                  );
                } catch {
                  updateProposal(
                    item.proposal_id,
                    {
                      copy_message:
                        "تعذر النسخ التلقائي. يمكنك تحديد النص ونسخه.",
                    }
                  );
                }
              }}
              style={{
                ...secondaryButton,
                width: "100%",
                marginTop: 8,
              }}
            >
              نسخ محتوى الملف
            </button>

            {item.copy_message && (
              <div
                style={{
                  marginTop: 8,
                  fontSize: 12,
                  color: "#374151",
                }}
              >
                {item.copy_message}
              </div>
            )}
          </details>
        )}

        {Array.isArray(
          output?.suggestions
        ) && (
          <div
            style={{
              marginTop: 12,
              fontSize: 13,
              lineHeight: 1.9,
            }}
          >
            <strong>
              الاقتراحات
            </strong>

            {output.suggestions.length ===
            0 ? (
              <p>
                لم يرجع المحرك اقتراحات إضافية.
              </p>
            ) : (
              <ul
                style={{
                  paddingRight: 20,
                }}
              >
                {output.suggestions.map(
                  (suggestion, index) => (
                    <li key={index}>
                      {typeof suggestion ===
                      "string"
                        ? suggestion
                        : JSON.stringify(
                            suggestion
                          )}
                    </li>
                  )
                )}
              </ul>
            )}
          </div>
        )}

        {output &&
          typeof output ===
            "object" && (
            <details
              style={{
                marginTop: 14,
              }}
            >
              <summary
                style={{
                  cursor:
                    "pointer",

                  fontSize:
                    13,

                  fontWeight:
                    700,
                }}
              >
                عرض تفاصيل نتيجة التنفيذ
              </summary>

              <pre
                dir="ltr"
                style={codeStyle}
              >
                {JSON.stringify(
                  output,
                  null,
                  2
                )}
              </pre>
            </details>
          )}
      </div>
    );
  }

  /*
   * COMMAND PROPOSAL CARD
   */

  function renderProposal(item) {
    const proposal =
      item.proposal;

    if (!proposal) {
      return null;
    }

    const command =
      item.command_data;

    const inputData =
      command?.input_data ||
      proposal.input_data ||
      {};

    const requiresApproval =
      item.command_id
        ? item.command_requires_approval
        : proposal.requires_approval;

    const riskLevel =
      item.command_risk_level ||
      proposal.risk_level;

    const commandType =
      command?.command_type ||
      proposal.command_type;

    const status =
      item.command_status;

    const approvalStatus =
      item.command_approval_status;

    const disabled =
      actionBusy ||
      !COMMAND_LINKING_READY ||
      !employeeId ||
      Boolean(item.command_id) ||
      Boolean(item.proposal_consumed_at || item.proposal_command_id) ||
      !isUUID(item.id) || item.recovered || item.conversation_id !== conversationId ||
      !executableTypes.includes(commandType) || !memoryReady ||
      Boolean(item.command_uncertain);

    const executing =
      executingCommandId ===
      item.command_id;

    const refreshing =
      refreshingCommandId ===
      item.command_id;

    const executionAllowed =
      Boolean(item.command_id) &&
      canExecute(command) &&
      !item.execution_uncertain &&
      !executionAttemptsRef.current.has(
        item.command_id
      );

    return (
      <div
        style={{
          marginTop: 12,
          padding: 15,
          background: "#ffffff",
          border:
            "1px solid #bbf7d0",
          borderRadius: 14,
          overflowWrap:
            "anywhere",
        }}
      >
        <h3
          style={{
            color: GREEN,
            fontSize: 15,
            margin:
              "0 0 12px",
          }}
        >
          {item.recovered
            ? "📋 أمر مسترجع"
            : "📋 مقترح أمر من والم"}
        </h3>

        <div style={proposalRow}>
          <strong>
            اسم الأمر
          </strong>

          <span>
            {command?.command ||
              proposal.command}
          </span>
        </div>

        <div style={proposalRow}>
          <strong>
            نوع الأمر
          </strong>

          <span>
            {commandLabels[
              commandType
            ] || commandType}
          </span>
        </div>

        {(inputData.path || ["list_project_files", "map_project", "analyze_dependencies"].includes(commandType)) && (
          <div style={proposalRow}>
            <strong>
              المسار
            </strong>

            <code dir="ltr">
              {inputData.path || "جذر المشروع"}
            </code>
          </div>
        )}

        {commandType === "analyze_dependencies" && typeof inputData.target_path === "string" && inputData.target_path && (
          <div style={proposalRow}>
            <strong>الملف المستهدف لتحليل التأثير</strong>
            <code dir="ltr">{inputData.target_path}</code>
            <div style={{ width: "100%", color: "#92400e" }}>تحليل فقط، يحتاج اعتماداً رسمياً ولا يسمح بتعديل الملف.</div>
          </div>
        )}

        {inputData.target_command_id && (
          <div style={proposalRow}>
            <strong>
              الأمر المستهدف
            </strong>

            <code dir="ltr">
              {
                inputData.target_command_id
              }
            </code>
          </div>
        )}

        <div style={proposalRow}>
          <strong>
            {item.command_id
              ? "الخطورة"
              : "الخطورة المبدئية"}
          </strong>

          <span
            style={{
              color:
                riskLevel === "low"
                  ? GREEN
                  : riskLevel ===
                    "medium"
                  ? "#d97706"
                  : "#dc2626",

              fontWeight: 700,
            }}
          >
            {riskLabels[riskLevel] ||
              riskLevel}
          </span>
        </div>

        <div style={proposalRow}>
          <strong>
            {item.command_id
              ? "الموافقة"
              : "الموافقة المتوقعة"}
          </strong>

          <span>
            {item.command_id
              ? approvalLabels[
                  approvalStatus
                ] ||
                approvalStatus ||
                "غير محددة"
              : requiresApproval
              ? "مطلوبة"
              : "لا تحتاج عادةً"}
          </span>
        </div>

        {item.command_id && (
          <div style={proposalRow}>
            <strong>
              حالة الأمر
            </strong>

            <span
              style={{
                fontWeight: 700,

                color:
                  status ===
                  "completed"
                    ? GREEN
                    : status ===
                      "failed"
                    ? "#dc2626"
                    : status ===
                      "running"
                    ? "#2563eb"
                    : "#d97706",
              }}
            >
              {statusLabels[status] ||
                status ||
                "غير محددة"}
            </span>
          </div>
        )}

        {command?.ai_employee_id && (
          <div style={proposalRow}>
            <strong>
              الموظف المسؤول
            </strong>

            <span>
              {employees.find(
                (employee) =>
                  employee.id ===
                  command.ai_employee_id
              )?.name ||
                command.ai_employee_id}
            </span>
          </div>
        )}

        {inputData.notes && (
          <div
            style={{
              background:
                "#f9fafb",

              padding: 10,

              borderRadius: 8,

              marginTop: 10,

              fontSize: 12,

              whiteSpace:
                "pre-wrap",

              lineHeight: 1.8,
            }}
          >
            <strong>
              الملاحظات:
            </strong>

            {"\n"}

            {inputData.notes}
          </div>
        )}

        {typeof inputData.new_content ===
          "string" && (
          <details
            style={{
              marginTop: 12,
              fontSize: 12,
            }}
          >
            <summary
              style={{
                cursor:
                  "pointer",

                fontWeight:
                  700,
              }}
            >
              عرض محتوى التعديل المقترح
            </summary>

            <pre
              dir="ltr"
              style={codeStyle}
            >
              {inputData.new_content}
            </pre>
          </details>
        )}

        {!item.command_id && (
          <div
            style={{
              marginTop: 12,
              fontSize: 12,
              color: "#6b7280",
              lineHeight: 1.8,
            }}
          >
            إنشاء الأمر لا يعني اعتماده
            أو تنفيذه. يتم تحديد الصلاحيات
            النهائية داخل قاعدة البيانات.
          </div>
        )}

        {!item.command_id && (item.proposal_consumed_at || item.proposal_command_id) && (
          <p style={{ color: "#92400e", fontSize: 12 }}>سبق إنشاء أمر من هذا المقترح ولم يعد الأمر مرتبطاً. لا يمكن إنشاء أمر آخر منه.</p>
        )}
        {!item.command_id && !executableTypes.includes(commandType) && (
          <p style={{ color: "#92400e", fontSize: 12 }}>هذا النوع يحتاج صفحة الإدارة.</p>
        )}
        {!item.command_id && item.command_uncertain && (
          <button type="button" disabled={actionBusy} style={secondaryButton}
            onClick={() => memoryAction(checkMemory)}>تحديث الذاكرة للتحقق من الربط</button>
        )}
        {!item.command_id && !item.proposal_consumed_at && !item.proposal_command_id &&
          !item.recovered && executableTypes.includes(commandType) &&
          !item.command_uncertain && (
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                createCommand(item)
              }
              style={{
                ...primaryButton,

                opacity:
                  disabled
                    ? 0.5
                    : 1,

                cursor:
                  disabled
                    ? "not-allowed"
                    : "pointer",
              }}
            >
              {item.command_creating
                ? "جاري إنشاء الأمر..."
                : "إنشاء الأمر"}
            </button>
          )}

        {item.command_id && (
          <div
            style={{
              marginTop: 12,
              padding: 12,
              background:
                "#f0fdf4",
              borderRadius: 10,
              color:
                "#15803d",
              fontSize: 13,
              lineHeight: 1.9,
            }}
          >
            <strong>
              ✓ الأمر موجود في قاعدة البيانات
            </strong>

            <div>
              {status === "pending"
                ? requiresApproval &&
                  approvalStatus !==
                    "approved"
                  ? "بانتظار الاعتماد الرسمي."
                  : "الأمر بانتظار التنفيذ."
                : statusLabels[status] ||
                  status}
            </div>

            <div
              style={{
                marginTop: 6,
                fontSize: 11,
              }}
            >
              معرف الأمر:
            </div>

            <code
              dir="ltr"
              style={{
                fontSize: 11,
                overflowWrap:
                  "anywhere",
              }}
            >
              {item.command_id}
            </code>
          </div>
        )}

        {item.command_id &&
          status === "pending" &&
          !executableTypes.includes(
            commandType
          ) && (
            <div
              style={{
                marginTop: 12,
                padding: 12,
                borderRadius: 10,
                background:
                  "#fffbeb",
                color:
                  "#92400e",
                fontSize: 12,
                lineHeight: 1.8,
              }}
            >
              تعديل الملفات والاستعادة
              يحتاجان إلى إجراءات التأكيد
              والموافقة من صفحة إدارة والم.
            </div>
          )}

        {item.command_id &&
          status === "pending" &&
          requiresApproval &&
          approvalStatus !==
            "approved" && (
            <div
              style={{
                marginTop: 12,
                padding: 12,
                background:
                  "#fffbeb",
                color:
                  "#92400e",
                borderRadius: 10,
                fontSize: 12,
                lineHeight: 1.8,
              }}
            >
              يجب اعتماد الأمر رسمياً
              من صفحة الإدارة، ثم تحديث
              حالته هنا.
            </div>
          )}

        {executionAllowed && (
          <button
            type="button"
            disabled={actionBusy}
            onClick={() =>
              executeCommand(item)
            }
            style={{
              ...primaryButton,

              opacity:
                actionBusy
                  ? 0.5
                  : 1,
            }}
          >
            ▶ تنفيذ الأمر
          </button>
        )}

        {item.command_id &&
          executing && (
            <div
              style={{
                marginTop: 12,
                padding: 12,
                background:
                  "#eff6ff",
                color:
                  "#1d4ed8",
                borderRadius: 10,
                fontSize: 13,
                lineHeight: 1.8,
              }}
            >
              ⏳
              {" "}
              {item.execution_message ||
                "جاري متابعة التنفيذ..."}
            </div>
          )}

        {item.command_id && (
          <button
            type="button"
            disabled={actionBusy}
            onClick={() =>
              refreshCommand(item)
            }
            style={{
              ...secondaryButton,

              width:
                "100%",

              marginTop:
                10,

              opacity:
                actionBusy
                  ? 0.5
                  : 1,
            }}
          >
            {refreshing
              ? "جاري تحديث الحالة..."
              : "↻ تحديث حالة الأمر"}
          </button>
        )}

        {item.command_error && (
          <div
            role="alert"
            style={{
              marginTop: 10,
              padding: 10,
              background:
                "#fef2f2",
              color:
                "#b91c1c",
              borderRadius: 8,
              fontSize: 12,
              lineHeight: 1.8,
            }}
          >
            {item.command_error}
          </div>
        )}

        {item.command_id &&
          renderExecutionResult(item)}

        {renderResultAnalysis(item)}

        {(item.command_id ||
          item.command_uncertain) && (
          <Link
            href="/admin/ai-employee"
            style={{
              display: "block",
              marginTop: 12,
              textAlign: "center",
              padding: 11,
              border:
                "1px solid #16a34a",
              borderRadius: 10,
              color: GREEN,
              textDecoration:
                "none",
              fontWeight: 700,
              fontSize: 13,
            }}
          >
            فتح إدارة الأوامر
          </Link>
        )}
      </div>
    );
  }

  /*
   * INTERFACE
   */

  return (
    <main
      dir="rtl"
      style={{
        maxWidth: 1000,
        margin: "0 auto",
        padding: 16,
        color: "#111827",
        fontFamily: "inherit",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent:
            "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: 20,
        }}
      >
        <Link
          href="/admin/ai-employee"
          style={{
            color: GREEN,
            fontWeight: 700,
            textDecoration:
              "none",
          }}
        >
          → العودة إلى إدارة والم
        </Link>

        <button
          type="button"
          disabled={actionBusy || !memoryReady || !employeeId || Boolean(unconfirmed)}
          onClick={clearConversation}
          style={{
            ...secondaryButton,

            opacity:
              actionBusy
                ? 0.5
                : 1,
          }}
        >
          محادثة جديدة
        </button>
      </div>

      {/* WALM HEADER */}

      <section
        style={{
          background: "#ffffff",
          border:
            "1px solid #e5e7eb",
          borderRadius: 20,
          padding: 20,
          marginBottom: 16,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
          }}
        >
          <div
            style={{
              width: 60,
              height: 60,
              borderRadius: 18,
              background: GREEN,
              color: "#ffffff",
              display: "grid",
              placeItems: "center",
              fontSize: 30,
              flexShrink: 0,
            }}
          >
            🧠
          </div>

          <div>
            <h1
              style={{
                fontSize: 25,
                margin:
                  "0 0 5px",
              }}
            >
              والم | WALM AI
            </h1>

            <div
              style={{
                fontSize: 13,
                color: "#6b7280",
              }}
            >
              مساعد إدارة وتشغيل زهلة AI
            </div>

            <div
              style={{
                marginTop: 8,
                fontSize: 12,

                color:
                  checking
                    ? "#d97706"
                    : brain?.configured
                    ? GREEN
                    : "#dc2626",

                fontWeight: 700,
              }}
            >
              {checking
                ? "● جاري التحقق"
                : brain?.configured
                ? "● مهيأ للمحادثة"
                : "● غير متاح"}
            </div>
          </div>
        </div>

        {brain && (
          <div
            style={{
              marginTop: 15,
              display: "flex",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <span style={tagStyle}>
              {brain.model}
            </span>

            <span style={tagStyle}>
              Super Admin
            </span>

            <span style={tagStyle}>
              محادثة آمنة
            </span>

            <span style={tagStyle}>
              تنفيذ بإذن المستخدم
            </span>

            <span style={tagStyle}>
              الإصدار {brain.version}
            </span>

            {brain.capabilities
              ?.command_proposals && (
              <span style={tagStyle}>
                الأدوات الذكية
              </span>
            )}

            <span style={tagStyle}>
              متابعة الأوامر
            </span>
          </div>
        )}

        {/* EMPLOYEE SELECTION */}

        {brain?.configured && (
          <div
            style={{
              marginTop: 16,
              paddingTop: 14,
              borderTop:
                "1px solid #e5e7eb",
            }}
          >
            <label
              htmlFor="walm-employee"
              style={{
                display: "block",
                fontSize: 12,
                fontWeight: 700,
                marginBottom: 7,
              }}
            >
              الموظف المسؤول عن الأمر
            </label>

            <select
              id="walm-employee"
              value={employeeId}
              disabled={actionBusy || Boolean(unconfirmed)}
              onChange={(event) =>
                setEmployeeId(
                  event.target.value
                )
              }
              style={{
                width: "100%",
                padding: 11,
                border:
                  "1px solid #d1d5db",
                borderRadius: 10,
                background: "#ffffff",
                color: "#111827",
                fontSize: 14,
                fontFamily: "inherit",
              }}
            >
              <option value="">
                اختر الموظف
              </option>

              {employees.map(
                (employee) => (
                  <option
                    key={employee.id}
                    value={employee.id}
                  >
                    {employee.name}
                  </option>
                )
              )}
            </select>

            {employeeError && (
              <div
                style={{
                  color: "#b91c1c",
                  fontSize: 12,
                  marginTop: 8,
                }}
              >
                {employeeError}
              </div>
            )}
          </div>
        )}

        {/* RECOVER EXISTING COMMAND */}

        {brain && (
          <details
            style={{
              marginTop: 16,
              paddingTop: 14,
              borderTop:
                "1px solid #e5e7eb",
            }}
          >
            <summary
              style={{
                color: GREEN,
                cursor: "pointer",
                fontWeight: 700,
                fontSize: 13,
              }}
            >
              استرجاع أمر سابق
            </summary>

            <p
              style={{
                fontSize: 12,
                color: "#6b7280",
                lineHeight: 1.8,
              }}
            >
              أدخل معرف الأمر لاسترجاع
              حالته ونتيجته دون إنشاء
              أمر جديد.
            </p>

            <form
              onSubmit={(event) => {
                event.preventDefault();

                recoverCommand();
              }}
            >
              <input
                dir="ltr"
                type="text"
                value={recoveryId}
                maxLength={36}
                disabled={actionBusy}
                placeholder="Command UUID"
                onChange={(event) =>
                  setRecoveryId(
                    event.target.value
                  )
                }
                style={{
                  width: "100%",
                  boxSizing:
                    "border-box",
                  padding: 12,
                  border:
                    "1px solid #d1d5db",
                  borderRadius: 10,
                  fontSize: 13,
                  background:
                    "#ffffff",
                  color:
                    "#111827",
                }}
              />

              <button
                type="submit"
                disabled={
                  actionBusy ||
                  !recoveryId.trim()
                }
                style={{
                  ...primaryButton,

                  opacity:
                    actionBusy ||
                    !recoveryId.trim()
                      ? 0.5
                      : 1,
                }}
              >
                {recoveringCommand
                  ? "جاري استرجاع الأمر..."
                  : "استرجاع الأمر"}
              </button>
            </form>
          </details>
        )}
      </section>

      <section style={{ padding: 16, border: "1px solid #e5e7eb", borderRadius: 14, marginBottom: 16 }}>
        <strong style={{ color: GREEN }}>ذاكرة والم — المحادثات المحفوظة</strong>
        <p style={{ fontSize: 12 }}>يتم حفظ الرسائل في قاعدة البيانات. استرجاعها لا يستدعي OpenAI.</p>
        <select aria-label="المحادثات المحفوظة" value={conversationId} disabled={actionBusy || Boolean(unconfirmed)} onChange={event => { const id = event.target.value; if (id) memoryAction(() => readConversation(id, employeeId)); }} style={{ width: "100%", padding: 10 }}>
          <option value="">اختر محادثة</option>
          {conversations.map(c => <option key={c.id} value={c.id}>{c.title} — {new Date(c.created_at).toLocaleString("ar-AE")}</option>)}
        </select>
        {nextOffset != null && <button disabled={actionBusy} style={secondaryButton} onClick={() => memoryAction(async () => { const d = await memoryCall("list", { employee_id: employeeId, offset: nextOffset }); setConversations(p => [...p, ...d.conversations.filter(c => !p.some(x => x.id === c.id))]); setNextOffset(d.next_offset); })}>محادثات أقدم</button>}
        {conversationId && <button disabled={actionBusy} style={secondaryButton} onClick={() => memoryAction(checkMemory)}>تحديث الذاكرة وحالة الطلب</button>}
        {nextBefore != null && <button disabled={actionBusy} style={secondaryButton} onClick={() => memoryAction(async () => { const d = await memoryCall("get", { conversation_id: conversationId, before: nextBefore }); const rows = await restoreRows(d.messages, employeeId); setMessages(p => [...rows.filter(r => !p.some(x => x.id === r.id)), ...p]); setNextBefore(d.next_before); })}>رسائل أقدم</button>}
        {memoryBusy && <p>جاري تحميل الذاكرة...</p>}
        {unconfirmed && <p role="alert">طلب غير مؤكد: {unconfirmed}. تحقق من الحالة؛ قد تكون هناك تكلفة سابقة.</p>}
        {pendingRequests.map(r => <div key={r.request_id} style={{ padding: 10, background: "#fffbeb", marginTop: 8 }}>
          {r.status === "processing" ? "طلب قيد المعالجة" : "طلب غير مؤكد"} · {r.request_id}
          {r.status === "uncertain" && <button disabled={actionBusy} style={secondaryButton} onClick={() => { if (window.confirm("قد يكون الطلب السابق استهلك تكلفة. هل تؤكد تسويته دون إعادة إرساله؟")) memoryAction(async () => { await memoryCall("resolve", { conversation_id: conversationId, request_id: r.request_id, confirm: true }, true); if (unconfirmed === r.request_id) setUnconfirmed(null); await readConversation(conversationId, employeeId); }); }}>تسوية الطلب يدوياً</button>}
        </div>)}
      </section>
      {/* CHAT */}

      <section
        style={{
          background: "#ffffff",
          border:
            "1px solid #e5e7eb",
          borderRadius: 20,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            minHeight: 350,
            height: "50vh",
            overflowY: "auto",
            padding: 18,
          }}
        >
          {messages.length === 0 && (
            <div
              style={{
                textAlign: "center",
                padding:
                  "30px 5px",
              }}
            >
              <div
                style={{
                  fontSize: 42,
                }}
              >
                👋
              </div>

              <h2>
                مرحباً، أنا والم
              </h2>

              <p
                style={{
                  color: "#6b7280",
                  lineHeight: 1.8,
                }}
              >
                حاضر وياك، شو تباني
                أجهز لك اليوم؟
              </p>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns:
                    "repeat(2, minmax(0, 1fr))",
                  gap: 10,
                  marginTop: 24,
                }}
              >
                {suggestions.map(
                  (item) => (
                    <button
                      key={item}
                      type="button"
                      disabled={
                        checking ||
                        !memoryReady || Boolean(unconfirmed) || pendingRequests.length > 0 ||
                        actionBusy ||
                        !brain?.configured
                      }
                      onClick={() =>
                        sendMessage(item)
                      }
                      style={{
                        ...secondaryButton,
                        padding: 14,
                        lineHeight: 1.6,

                        opacity:
                          checking ||
                          actionBusy ||
                          !brain?.configured
                            ? 0.5
                            : 1,
                      }}
                    >
                      {item}
                    </button>
                  )
                )}
              </div>
            </div>
          )}

          {messages.map(
            (item, index) => {
              const isUser =
                item.role === "user";

              return (
                <div
                  key={
                    item.id || item.proposal_id ||
                    index
                  }
                  style={{
                    display: "flex",

                    justifyContent:
                      isUser
                        ? "flex-start"
                        : "flex-end",

                    marginBottom: 18,
                  }}
                >
                  <div
                    style={{
                      maxWidth: "90%",
                      minWidth: 80,

                      width:
                        item.proposal
                          ? "90%"
                          : "auto",
                    }}
                  >
                    <div
                      style={{
                        fontSize: 12,
                        color: "#6b7280",
                        marginBottom: 5,
                      }}
                    >
                      {isUser
                        ? "أنت"
                        : "والم"}
                    </div>

                    <div
                      style={{
                        background:
                          isUser
                            ? GREEN
                            : "#f3f4f6",

                        color:
                          isUser
                            ? "#ffffff"
                            : "#111827",

                        padding:
                          "13px 16px",

                        borderRadius: 16,

                        whiteSpace:
                          "pre-wrap",

                        overflowWrap:
                          "anywhere",

                        lineHeight: 1.9,

                        fontSize: 15,
                      }}
                    >
                      {item.content}
                    </div>

                    {!isUser &&
                      !item.recovered && (
                        <div
                          style={{
                            marginTop: 6,
                            fontSize: 11,
                            color:
                              "#6b7280",
                          }}
                        >
                          {(
                            (item.duration_ms ||
                              0) / 1000
                          ).toFixed(1)}
                          {" ث · "}
                          {item.usage
                            ?.total_tokens ||
                            0}
                          {" tokens"}
                        </div>
                      )}

                    {!isUser &&
                      renderProposal(item)}
                  </div>
                </div>
              );
            }
          )}

          {sending && (
            <div
              style={{
                color: GREEN,
                padding: 12,
                fontSize: 14,
              }}
            >
              والم يفكر ويجهز الرد...
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* ERROR */}

        {error && (
          <div
            role="alert"
            style={{
              margin: 12,
              padding: 12,
              borderRadius: 10,
              background:
                "#fef2f2",
              color:
                "#b91c1c",
              fontSize: 13,
            }}
          >
            {error}
          </div>
        )}

        {/* MESSAGE INPUT */}

        <form
          onSubmit={(event) => {
            event.preventDefault();

            sendMessage(message);
          }}
          style={{
            borderTop:
              "1px solid #e5e7eb",
            padding: 14,
          }}
        >
          <textarea
            value={message}
            onChange={(event) =>
              setMessage(
                event.target.value
              )
            }
            placeholder="اكتب رسالتك إلى والم..."
            maxLength={8000}
            rows={3}
            disabled={
              actionBusy || !memoryReady ||
              checking ||
              !brain?.configured
            }
            style={{
              width: "100%",
              boxSizing:
                "border-box",
              resize: "vertical",
              padding: 14,
              border:
                "1px solid #d1d5db",
              borderRadius: 12,
              fontSize: 16,
              fontFamily: "inherit",
              color: "#111827",
              background:
                "#ffffff",
              outlineColor: GREEN,
            }}
          />

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent:
                "space-between",
              marginTop: 10,
              gap: 10,
            }}
          >
            <span
              style={{
                fontSize: 11,
                color: "#6b7280",
              }}
            >
              {message.length} / 8000
            </span>

            <button
              type="submit"
              disabled={
                actionBusy || !memoryReady || Boolean(unconfirmed) || pendingRequests.length > 0 ||
                checking ||
                !message.trim() ||
                !brain?.configured
              }
              style={{
                background: GREEN,
                color: "#ffffff",
                border: "none",
                borderRadius: 12,
                padding:
                  "12px 24px",
                fontWeight: 700,
                fontSize: 14,
                cursor: "pointer",

                opacity:
                  actionBusy ||
                  checking ||
                  !message.trim() ||
                  !brain?.configured
                    ? 0.5
                    : 1,
              }}
            >
              {sending
                ? "جاري الإرسال..."
                : "إرسال"}
            </button>
          </div>
        </form>
      </section>

      {/* SESSION USAGE */}

      <section
        style={{
          background: "#ffffff",
          border:
            "1px solid #e5e7eb",
          borderRadius: 16,
          padding: 16,
          marginTop: 16,
        }}
      >
        <h3
          style={{
            margin:
              "0 0 14px",
            fontSize: 15,
          }}
        >
          استهلاك جلسة الصفحة
        </h3>

        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              "repeat(3, minmax(0, 1fr))",
            gap: 8,
          }}
        >
          {[
            [
              "الإدخال",
              usage.input_tokens,
            ],
            [
              "الإخراج",
              usage.output_tokens,
            ],
            [
              "الإجمالي",
              usage.total_tokens,
            ],
          ].map(([label, value]) => (
            <div
              key={label}
              style={{
                background:
                  "#f9fafb",
                padding: 12,
                borderRadius: 10,
                textAlign: "center",
              }}
            >
              <div
                style={{
                  fontSize: 20,
                  color: GREEN,
                  fontWeight: 700,
                }}
              >
                {value.toLocaleString()}
              </div>

              <div
                style={{
                  fontSize: 12,
                  color: "#6b7280",
                  marginTop: 5,
                }}
              >
                {label}
              </div>
            </div>
          ))}
        </div>

        <p
          style={{
            fontSize: 12,
            color: "#6b7280",
            lineHeight: 1.8,
            marginBottom: 0,
          }}
        >
          المحادثة للتخطيط والاستشارة
          وتجهيز الأوامر ومتابعة تنفيذها.
          التنفيذ يحتاج إذناً صريحاً
          من المستخدم، والعمليات الحساسة
          تحتاج إلى موافقة رسمية عبر
          محرك التنفيذ.
          نتائج الملفات لا ترسل تلقائياً
          إلى OpenAI إلا بطلب تحليل صريح وموافقة المستخدم.
        </p>
      </section>
    </main>
  );
}

const secondaryButton = {
  background: "#ffffff",
  border:
    "1px solid #e5e7eb",
  borderRadius: 10,
  padding:
    "10px 14px",
  color: "#374151",
  fontSize: 13,
  fontWeight: 600,
  fontFamily: "inherit",
  cursor: "pointer",
};

const primaryButton = {
  width: "100%",
  background: GREEN,
  color: "#ffffff",
  border: "none",
  borderRadius: 10,
  padding: 13,
  marginTop: 12,
  fontWeight: 700,
  fontSize: 14,
  fontFamily: "inherit",
  cursor: "pointer",
};

const tagStyle = {
  background: "#f0fdf4",
  color: "#15803d",
  borderRadius: 8,
  padding:
    "6px 10px",
  fontSize: 11,
  fontWeight: 600,
};

const proposalRow = {
  display: "flex",
  flexWrap: "wrap",
  justifyContent:
    "space-between",
  alignItems: "center",
  gap: 8,
  padding: "8px 0",
  borderBottom:
    "1px solid #f3f4f6",
  fontSize: 12,
  lineHeight: 1.7,
};

const codeStyle = {
  maxHeight: 350,
  overflow: "auto",
  background: "#f3f4f6",
  color: "#111827",
  padding: 12,
  borderRadius: 8,
  whiteSpace: "pre-wrap",
  overflowWrap: "anywhere",
  fontSize: 12,
  lineHeight: 1.7,
  textAlign: "left",
};
