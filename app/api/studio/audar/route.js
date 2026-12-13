import { NextResponse } from "next/server";
import { currentUser } from "../../../../lib/supabase/server-user";
import { labAllowed } from "../../../../lib/studio/voice/lab";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/*
 * وسيط Audar (تجريبي): يمرّر النص إلى خدمة Audar المستضافة ذاتياً على جهازك (tools/audar-cpu/service.py) ويعيد WAV.
 * - لا يعمل إلا في وضع المختبر (سوبر أدمن + VOICE_LAB=1 في Preview) — لا استخدام تجاري قبل حسم التراخيص.
 * - لا يلمس قاعدة البيانات ولا النقاط ولا أي خدمة مدفوعة. AUDAR_URL / AUDAR_TOKEN من بيئة Vercel (لا تُعرض ولا تُسجَّل).
 * - أي فشل يُرجَع بسبب صريح؛ لا رجوع تلقائياً إلى صوت آخر.
 */
const VOICES = new Set(["female_1", "female_2", "female_3", "male_1", "male_2", "male_3"]);
const err = (error, status) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store, private" } });

/* حالة الخدمة للواجهة: unconfigured | online | offline (لا يُكشف العنوان ولا المفتاح). يتطلب تسجيل دخول فقط؛ لا يولّد صوتاً. */
export async function GET() {
  try {
    const { user } = await currentUser();
    if (!user) return err("unauthorized", 401);
    const base = (process.env.AUDAR_URL || "").replace(/\/+$/, "");
    if (!/^https?:\/\//.test(base)) return NextResponse.json({ status: "unconfigured" }, { headers: { "Cache-Control": "no-store, private" } });
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 4000);
    try {
      const r = await fetch(base + "/health", { signal: ctl.signal, cache: "no-store" });
      return NextResponse.json({ status: r.ok ? "online" : "offline" }, { headers: { "Cache-Control": "no-store, private" } });
    } catch { return NextResponse.json({ status: "offline" }, { headers: { "Cache-Control": "no-store, private" } }); } finally { clearTimeout(timer); }
  } catch { return NextResponse.json({ status: "offline" }, { status: 200 }); }
}

export async function POST(req) {
  try {
    const { user, isSuperAdmin } = await currentUser();
    if (!user) return err("unauthorized", 401);
    if (!labAllowed({ voiceLab: process.env.VOICE_LAB, vercelEnv: process.env.VERCEL_ENV, isSuperAdmin })) return err("lab_only", 403);
    const base = (process.env.AUDAR_URL || "").replace(/\/+$/, "");
    if (!/^https?:\/\//.test(base)) return err("audar_unconfigured", 503);

    let body; try { body = await req.json(); } catch { return err("bad_request", 400); }
    const voice = String(body?.voice || ""), lang = body?.lang === "en" ? "en" : "ar", text = String(body?.text || "").replace(/\s+/g, " ").trim();
    if (!VOICES.has(voice)) return err("bad_voice", 400);
    if (!text || text.length > 240) return err("bad_text", 400);

    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 110_000);
    let r;
    try {
      r = await fetch(base + "/synth", { method: "POST", signal: ctl.signal, headers: { "Content-Type": "application/json", ...(process.env.AUDAR_TOKEN ? { Authorization: "Bearer " + process.env.AUDAR_TOKEN } : {}) }, body: JSON.stringify({ voice, lang, text }) });
    } catch (e) { return err(e?.name === "AbortError" ? "audar_timeout" : "audar_unreachable", 504); } finally { clearTimeout(timer); }
    if (!r.ok) return err(r.status === 401 || r.status === 403 ? "audar_auth" : "audar_failed", 502);
    const buf = await r.arrayBuffer();
    return new NextResponse(buf, { status: 200, headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store, private", "x-audar-ms": r.headers.get("x-audar-ms") || "" } });
  } catch (e) {
    console.error("audar api error:", e?.name || "Error");
    return err("audar_failed", 500);
  }
}
