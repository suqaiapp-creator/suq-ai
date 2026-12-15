"use client";
import Icon from "./Icon";

/* يحوّل رموز الحالة القديمة (إيموجي) إلى أيقونات موحدة؛ الرموز النصية البسيطة (✓ ✕ • —) تبقى كما هي. */
const MAP = {
  "📦": "box", "🛍️": "box", "🏪": "store", "🎨": "image", "🎬": "video", "📝": "file", "📋": "file", "🔐": "lock", "🔒": "lock",
  "⚡": "bolt", "💰": "bolt", "🔥": "bolt", "➕": "plus", "🆕": "plus", "✨": "spark", "⭐": "spark", "📢": "spark", "🎯": "spark", "🧠": "spark",
  "🖤": "spark", "🧊": "spark", "🌑": "spark", "✅": "check", "🟢": "check", "✓": "check", "⚠️": "alert", "🟡": "alert", "🔴": "alert", "❌": "x", "✕": "x",
  "📣": "spark", "📸": "camera", "💬": "info", "🔎": "info", "✏️": "edit", "⏳": "refresh", "⚙️": "sliders", "📱": "electronics", "💎": "jewelry",
};
export default function Glyph({ value, size = 18 }) {
  if (value == null) return null;
  const v = String(value);
  if (MAP[v]) return <Icon name={MAP[v]} size={size} />;
  return <>{v}</>;
}
