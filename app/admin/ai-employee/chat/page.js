
"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import Link from "next/link";

const GREEN = "#16a34a";

const API =
  "/api/admin/ai-employee/chat";

const suggestions = [
  "كيف نطور مشروع سوق AI؟",
  "اقترح خطة لتطوير المشروع",
  "كيف نراجع أمان المشروع؟",
  "شو أولويات العمل القادمة؟",
];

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

  const [usage, setUsage] =
    useState({
      input_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
    });

  const bottomRef = useRef(null);
  const busyRef = useRef(false);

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
   * AUTO SCROLL
   */

  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [messages, sending]);

  /*
   * SEND MESSAGE
   */

  async function sendMessage(text) {
    const content =
      String(text || "").trim();

    if (
      !content ||
      busyRef.current ||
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

      setMessages((previous) => [
        ...previous,
        {
          role: "assistant",
          content: data.reply,
          model: data.model,
          usage: data.usage,
          duration_ms: data.duration_ms,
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
    if (busyRef.current) return;

    setMessages([]);
    setMessage("");
    setError("");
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
          disabled={sending}
          onClick={clearConversation}
          style={{
            ...secondaryButton,
            opacity: sending ? 0.5 : 1,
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
          المحادثة للتخطيط والاستشارة.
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
