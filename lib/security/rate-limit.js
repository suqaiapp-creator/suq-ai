import "server-only";

/*
 * تحديد معدل الطلبات (في الذاكرة).
 * ملاحظة: على Vercel كل instance له ذاكرته، فهذا حماية من التكرار السريع
 * وليس بديلاً عن نظام النقاط. للحماية الصارمة استخدم Upstash/Redis لاحقاً.
 */
const buckets = new Map();

export function rateLimit(key, { limit = 6, windowMs = 60_000 } = {}) {
  const now = Date.now();
  const hits = (buckets.get(key) || []).filter((t) => now - t < windowMs);

  if (hits.length >= limit) {
    const retryAfter = Math.max(1, Math.ceil((windowMs - (now - hits[0])) / 1000));
    buckets.set(key, hits);
    return { ok: false, retryAfter };
  }

  hits.push(now);
  buckets.set(key, hits);

  if (buckets.size > 5000) {
    for (const [k, v] of buckets) {
      if (!v.some((t) => now - t < windowMs)) buckets.delete(k);
    }
  }

  return { ok: true, retryAfter: 0 };
}

export function tooManyRequests(NextResponse, retryAfter) {
  return NextResponse.json(
    {
      success: false,
      error: "طلبات كثيرة خلال وقت قصير. انتظر قليلاً ثم أعد المحاولة.",
    },
    { status: 429, headers: { "Retry-After": String(retryAfter) } }
  );
}
