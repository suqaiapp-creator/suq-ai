import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { rateLimit, tooManyRequests } from "../../../../lib/security/rate-limit";
import { lazyClient } from "../../../../lib/security/lazy-client";
import { listProjects, initSave, finalizeSave, removeProject } from "../../../../lib/studio/projects/service";

/* مشاريع استوديو الوصفات في حساب التاجر. لا نقاط ولا مزودين مدفوعين ولا تغيير مخطط: ad_videos الموجود + حاوية خاصة studio-projects (تُنشأ بموافقة). */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const admin = lazyClient(() => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }));

async function auth() {
  const jar = await cookies();
  const client = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { cookies: { getAll: () => jar.getAll(), setAll() {} } });
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) return null;
  const { data: p } = await admin.from("profiles").select("account_status").eq("id", user.id).maybeSingle();
  return p && p.account_status === "active" ? user : null; // لا حساب نشط → لا وصول (الملف الشخصي يجب أن يوجد)
}
const reply = (r) => (r.ok ? NextResponse.json({ success: true, ...r, ok: undefined }, { headers: { "Cache-Control": "no-store" } }) : NextResponse.json({ success: false, code: r.code, max: r.max, used: r.used }, { status: r.status || 400 }));
async function guard() {
  const user = await auth(); if (!user) return { res: NextResponse.json({ success: false, code: "unauthorized" }, { status: 401 }) };
  const l = rateLimit(`studio-projects:${user.id}`, { limit: 30, windowMs: 60_000 }); if (!l.ok) return { res: tooManyRequests(NextResponse, l.retryAfter) };
  return { user };
}
export async function GET() { const g = await guard(); if (g.res) return g.res; try { return reply(await listProjects(admin, g.user.id)); } catch { return NextResponse.json({ success: false, code: "server_error" }, { status: 500 }); } }
export async function POST(request) {
  const g = await guard(); if (g.res) return g.res;
  let body; try { body = await request.json(); } catch { return NextResponse.json({ success: false, code: "bad_request" }, { status: 400 }); }
  try { return reply(body?.action === "finalize" ? await finalizeSave(admin, g.user.id, body) : body?.action === "init" ? await initSave(admin, g.user.id, body) : { ok: false, status: 400, code: "bad_action" }); }
  catch { return NextResponse.json({ success: false, code: "server_error" }, { status: 500 }); }
}
export async function DELETE(request) {
  const g = await guard(); if (g.res) return g.res;
  const id = new URL(request.url).searchParams.get("id");
  try { return reply(await removeProject(admin, g.user.id, id)); } catch { return NextResponse.json({ success: false, code: "server_error" }, { status: 500 }); }
}
