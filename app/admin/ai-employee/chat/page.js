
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

const GREEN = "#16a34a";

const API =
  "/api/admin/ai-employee/chat";

const suggestions = [
  "كيف نطور مشروع سوق AI؟",
  "اقترح خطة لتطوير المشروع",
  "كيف نراجع أمان المشروع؟",
  "شو أولويات العمل القادمة؟",
];

const commandLabels = {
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

export default function WalmChatPage() {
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

  const [usage, setUsage] =
    useState({
      input_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
    });

  const bottomRef = useRef(null);
  const busyRef = useRef(false);

  const commandBusyRef =
    useRef(false);

  const submittedProposalsRef =
    useRef(new Set());

  /*
   * CHECK BRAIN STATUS
   */

  useEffect(() => {
    const controller =
      new AbortController();

    async function checkBrain() {
      try {
        const response = await fetch(
          API,
          {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
            signal: controller.signal,
          }
        );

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
        if (!controller.signal.aborted) {
          setChecking(false);
        }
      }
    }

    checkBrain();

    return () => controller.abort();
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

        setEmployees(activeEmployees);

        const walm =
          activeEmployees.find(
            (employee) =>
              employee.name?.trim() ===
              "والم"
          );

        if (walm) {
          setEmployeeId(walm.id);
        } else if (
          activeEmployees.length === 1
        ) {
          setEmployeeId(
            activeEmployees[0].id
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

  /*
   * AUTO SCROLL
   */

  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [messages, sending]);

  /*
   * UPDATE PROPOSAL STATE
   */

  function updateProposal(
    proposalId,
    changes
  ) {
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
   * CREATE COMMAND
   *
   * Uses the existing secure RPC.
   * No direct table insertion.
   * No automatic approval.
   * No automatic execution.
   */

  async function createCommand(item) {
    if (
      commandBusyRef.current ||
      busyRef.current ||
      !employeeId ||
      !item?.proposal ||
      !item?.proposal_id ||
      item.command_id ||
      submittedProposalsRef.current.has(
        item.proposal_id
      )
    ) {
      return;
    }

    const proposal = item.proposal;

    if (
      !Object.hasOwn(
        commandLabels,
        proposal.command_type
      )
    ) {
      updateProposal(
        item.proposal_id,
        {
          command_error:
            "نوع الأمر غير مدعوم.",
        }
      );

      return;
    }

    if (
      !proposal.input_data ||
      typeof proposal.input_data !==
        "object" ||
      Array.isArray(
        proposal.input_data
      )
    ) {
      updateProposal(
        item.proposal_id,
        {
          command_error:
            "بيانات الأمر غير صالحة.",
        }
      );

      return;
    }

    commandBusyRef.current = true;

    submittedProposalsRef.current.add(
      item.proposal_id
    );

    setCreatingCommand(true);

    updateProposal(
      item.proposal_id,
      {
        command_creating: true,
        command_error: "",
      }
    );

    try {
      const supabase =
        createClient();

      const {
        data,
        error: rpcError,
      } = await supabase.rpc(
        "create_ai_employee_command",
        {
          p_ai_employee_id:
            employeeId,

          p_command:
            proposal.command ||
            commandLabels[
              proposal.command_type
            ],

          p_command_type:
            proposal.command_type,

          p_input_data:
            proposal.input_data,
        }
      );

      if (rpcError) {
        throw rpcError;
      }

      if (
        !data?.success ||
        !data.command_id ||
        typeof data.requires_approval !==
          "boolean"
      ) {
        throw new Error(
          data?.error ||
          "تعذر تأكيد إنشاء الأمر."
        );
      }

      updateProposal(
        item.proposal_id,
        {
          command_id:
            data.command_id,

          approval_id:
            data.approval_id || null,

          command_status:
            data.status || "pending",

          command_requires_approval:
            data.requires_approval,

          command_approval_status:
            data.approval_status,

          command_risk_level:
            data.risk_level,

          command_creating: false,

          command_error: "",
        }
      );
    } catch (err) {
      /*
       * Do not automatically retry.
       * The server may have created
       * the command before a network
       * interruption.
       */

      updateProposal(
        item.proposal_id,
        {
          command_creating: false,

          command_uncertain: true,

          command_error:
            (
              err.message ||
              "تعذر تأكيد إنشاء الأمر."
            ) +
            " — راجع سجل الأوامر قبل إعادة المحاولة.",
        }
      );
    } finally {
      commandBusyRef.current = false;

      setCreatingCommand(false);
    }
  }

  /*
   * SEND MESSAGE
   */

  async function sendMessage(text) {
    const content =
      String(text || "").trim();

    if (
      !content ||
      busyRef.current ||
      commandBusyRef.current ||
      checking ||
      !brain?.configured
    ) {
      return;
    }

    if (content.length > 8000) {
      setError("الرسالة طويلة جداً.");
      return;
    }

    busyRef.current = true;
    setSending(true);
    setError("");
    setMessage("");

    const userMessage = {
      role: "user",
      content,
      created_at:
        new Date().toISOString(),
    };

    const history = messages
      .slice(-12)
      .map((item) => ({
        role: item.role,
        content: item.content,
      }));

    setMessages((previous) => [
      ...previous,
      userMessage,
    ]);

    const controller =
      new AbortController();

    const timeout = setTimeout(
      () => controller.abort(),
      60000
    );

    try {
      const response = await fetch(
        API,
        {
          method: "POST",

          credentials: "same-origin",

          cache: "no-store",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify({
            message: content,
            history,
          }),

          signal: controller.signal,
        }
      );

      const data =
        await response.json();

      if (
        !response.ok ||
        !data.success ||
        typeof data.reply !== "string"
      ) {
        throw new Error(
          data.error ||
          "تعذر الحصول على رد من والم."
        );
      }

      const proposal =
        data.proposal?.success === true &&
        data.proposal?.mode ===
          "command_proposal"
          ? data.proposal
          : null;

      setMessages((previous) => [
        ...previous,
        {
          role: "assistant",
          content: data.reply,
          model: data.model,
          usage: data.usage,
          duration_ms: data.duration_ms,

          proposal,

          proposal_id:
            proposal
              ? crypto.randomUUID()
              : null,

          command_id: null,

          command_creating: false,

          command_uncertain: false,

          command_error: "",

          created_at:
            data.created_at ||
            new Date().toISOString(),
        },
      ]);

      setUsage((previous) => ({
        input_tokens:
          previous.input_tokens +
          (data.usage?.input_tokens || 0),

        output_tokens:
          previous.output_tokens +
          (data.usage?.output_tokens || 0),

        total_tokens:
          previous.total_tokens +
          (data.usage?.total_tokens || 0),
      }));
    } catch (err) {
      setError(
        err.name === "AbortError"
          ? "تأخر رد والم. حاول مرة أخرى."
          : err.message
      );

      setMessage(content);

      setMessages((previous) =>
        previous.slice(0, -1)
      );
    } finally {
      clearTimeout(timeout);

      busyRef.current = false;
      setSending(false);
    }
  }

  /*
   * CLEAR CONVERSATION
   */

  function clearConversation() {
    if (
      busyRef.current ||
      commandBusyRef.current
    ) {
      return;
    }

    setMessages([]);
    setMessage("");
    setError("");

    submittedProposalsRef.current.clear();
  }

  /*
   * COMMAND PROPOSAL CARD
   */

  function renderProposal(item) {
    const proposal = item.proposal;

    if (!proposal) {
      return null;
    }

    const inputData =
      proposal.input_data || {};

    const requiresApproval =
      item.command_id
        ? item.command_requires_approval
        : proposal.requires_approval;

    const riskLevel =
      item.command_risk_level ||
      proposal.risk_level;

    const disabled =
      creatingCommand ||
      sending ||
      !employeeId ||
      Boolean(item.command_id) ||
      Boolean(item.command_uncertain);

    return (
      <div
        style={{
          marginTop: 12,
          padding: 15,
          background: "#ffffff",
          border: "1px solid #bbf7d0",
          borderRadius: 14,
          overflowWrap: "anywhere",
        }}
      >
        <h3
          style={{
            color: GREEN,
            fontSize: 15,
            margin: "0 0 12px",
          }}
        >
          📋 مقترح أمر من والم
        </h3>

        <div style={proposalRow}>
          <strong>اسم الأمر</strong>

          <span>
            {proposal.command}
          </span>
        </div>

        <div style={proposalRow}>
          <strong>نوع الأمر</strong>

          <span>
            {commandLabels[
              proposal.command_type
            ] || proposal.command_type}
          </span>
        </div>

        {inputData.path && (
          <div style={proposalRow}>
            <strong>المسار</strong>

            <code dir="ltr">
              {inputData.path}
            </code>
          </div>
        )}

        {inputData.target_command_id && (
          <div style={proposalRow}>
            <strong>الأمر المستهدف</strong>

            <code dir="ltr">
              {inputData.target_command_id}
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
                  : riskLevel === "medium"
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
            {requiresApproval
              ? "مطلوبة"
              : item.command_id
              ? "غير مطلوبة"
              : "لا تحتاج عادةً"}
          </span>
        </div>

        {inputData.notes && (
          <div
            style={{
              background: "#f9fafb",
              padding: 10,
              borderRadius: 8,
              marginTop: 10,
              fontSize: 12,
              whiteSpace: "pre-wrap",
              lineHeight: 1.8,
            }}
          >
            <strong>الملاحظات:</strong>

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
                cursor: "pointer",
                fontWeight: 700,
              }}
            >
              عرض محتوى التعديل المقترح
            </summary>

            <pre
              dir="ltr"
              style={{
                maxHeight: 250,
                overflow: "auto",
                background: "#f3f4f6",
                padding: 12,
                borderRadius: 8,
                whiteSpace: "pre-wrap",
                overflowWrap: "anywhere",
              }}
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

        {!item.command_id &&
          !item.command_uncertain && (
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                createCommand(item)
              }
              style={{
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
                cursor: disabled
                  ? "not-allowed"
                  : "pointer",
                opacity: disabled
                  ? 0.5
                  : 1,
              }}
            >
              {item.command_creating
                ? "جاري إنشاء الأمر..."
                : "إنشاء الأمر"}
            </button>
          )}

        {item.command_error && (
          <div
            role="alert"
            style={{
              marginTop: 10,
              padding: 10,
              background: "#fef2f2",
              color: "#b91c1c",
              borderRadius: 8,
              fontSize: 12,
              lineHeight: 1.8,
            }}
          >
            {item.command_error}
          </div>
        )}

        {item.command_id && (
          <div
            style={{
              marginTop: 12,
              padding: 12,
              background: "#f0fdf4",
              borderRadius: 10,
              color: "#15803d",
              fontSize: 13,
              lineHeight: 1.9,
            }}
          >
            <strong>
              ✓ تم إنشاء الأمر بنجاح
            </strong>

            <div>
              {item.command_requires_approval
                ? "بانتظار الاعتماد الرسمي."
                : "جاهز للتنفيذ من إدارة والم."}
            </div>

            <div>
              لم يتم تنفيذ الأمر بعد.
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
                overflowWrap: "anywhere",
              }}
            >
              {item.command_id}
            </code>
          </div>
        )}

        {(item.command_id ||
          item.command_uncertain) && (
          <Link
            href="/admin/ai-employee"
            style={{
              display: "block",
              marginTop: 12,
              textAlign: "center",
              padding: 11,
              border: "1px solid #16a34a",
              borderRadius: 10,
              color: GREEN,
              textDecoration: "none",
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
          justifyContent: "space-between",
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
            textDecoration: "none",
          }}
        >
          → العودة إلى إدارة والم
        </Link>

        <button
          type="button"
          disabled={
            sending || creatingCommand
          }
          onClick={clearConversation}
          style={{
            ...secondaryButton,
            opacity:
              sending || creatingCommand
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
          border: "1px solid #e5e7eb",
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
                margin: "0 0 5px",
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
              مساعد إدارة وتشغيل سوق AI
            </div>

            <div
              style={{
                marginTop: 8,
                fontSize: 12,
                color: checking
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
              بدون تنفيذ مباشر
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
              disabled={
                creatingCommand ||
                sending
              }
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
      </section>

      {/* CHAT */}

      <section
        style={{
          background: "#ffffff",
          border: "1px solid #e5e7eb",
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
                padding: "30px 5px",
              }}
            >
              <div
                style={{ fontSize: 42 }}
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
                        sending ||
                        creatingCommand ||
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
                          sending ||
                          creatingCommand ||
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
                  key={index}
                  style={{
                    display: "flex",
                    justifyContent: isUser
                      ? "flex-start"
                      : "flex-end",
                    marginBottom: 18,
                  }}
                >
                  <div
                    style={{
                      maxWidth: "90%",
                      minWidth: 80,
                      width: item.proposal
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
                        background: isUser
                          ? GREEN
                          : "#f3f4f6",

                        color: isUser
                          ? "#ffffff"
                          : "#111827",

                        padding: "13px 16px",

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

                    {!isUser && (
                      <div
                        style={{
                          marginTop: 6,
                          fontSize: 11,
                          color: "#6b7280",
                        }}
                      >
                        {(
                          (item.duration_ms ||
                            0) / 1000
                        ).toFixed(1)} ث
                        {" · "}
                        {item.usage
                          ?.total_tokens || 0}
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
              background: "#fef2f2",
              color: "#b91c1c",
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
              setMessage(event.target.value)
            }
            placeholder="اكتب رسالتك إلى والم..."
            maxLength={8000}
            rows={3}
            disabled={
              sending ||
              creatingCommand ||
              checking ||
              !brain?.configured
            }
            style={{
              width: "100%",
              boxSizing: "border-box",
              resize: "vertical",
              padding: 14,
              border:
                "1px solid #d1d5db",
              borderRadius: 12,
              fontSize: 16,
              fontFamily: "inherit",
              color: "#111827",
              background: "#ffffff",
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
                sending ||
                creatingCommand ||
                checking ||
                !message.trim() ||
                !brain?.configured
              }
              style={{
                background: GREEN,
                color: "#ffffff",
                border: "none",
                borderRadius: 12,
                padding: "12px 24px",
                fontWeight: 700,
                fontSize: 14,
                cursor: "pointer",
                opacity:
                  sending ||
                  creatingCommand ||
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
          border: "1px solid #e5e7eb",
          borderRadius: 16,
          padding: 16,
          marginTop: 16,
        }}
      >
        <h3
          style={{
            margin: "0 0 14px",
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
            ["الإدخال", usage.input_tokens],
            ["الإخراج", usage.output_tokens],
            ["الإجمالي", usage.total_tokens],
          ].map(([label, value]) => (
            <div
              key={label}
              style={{
                background: "#f9fafb",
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
          وتجهيز الأوامر.
          العمليات الحساسة تحتاج إلى
          موافقة رسمية عبر محرك التنفيذ.
        </p>
      </section>
    </main>
  );
}

const secondaryButton = {
  background: "#ffffff",
  border: "1px solid #e5e7eb",
  borderRadius: 10,
  padding: "10px 14px",
  color: "#374151",
  fontSize: 13,
  fontWeight: 600,
  fontFamily: "inherit",
  cursor: "pointer",
};

const tagStyle = {
  background: "#f0fdf4",
  color: "#15803d",
  borderRadius: 8,
  padding: "6px 10px",
  fontSize: 11,
  fontWeight: 600,
};

const proposalRow = {
  display: "flex",
  flexWrap: "wrap",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 8,
  padding: "8px 0",
  borderBottom: "1px solid #f3f4f6",
  fontSize: 12,
  lineHeight: 1.7,
};
