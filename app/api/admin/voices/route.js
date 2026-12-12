import { NextResponse } from "next/server";
import { currentUser } from "../../../../lib/supabase/server-user";
import { validateVoiceInput, validateEngineInput, validateSlug } from "../../../../lib/studio/voice/admin-validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_BYTES = 64000;
const json = (data, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store, private" } });

async function guard() {
  let c; try { c = await currentUser(); } catch { return { res: json({ error: "server_not_configured" }, 503) }; }
  if (!c.user) return { res: json({ error: "unauthorized" }, 401) };
  if (!c.isSuperAdmin) return { res: json({ error: "forbidden" }, 403) };
  return { c };
}
async function body(req) {
  const text = await req.text(); if (text.length > MAX_BYTES) return { error: "payload_too_large" };
  try { return { value: JSON.parse(text) }; } catch { return { error: "invalid_json" }; }
}
const dbErr = (e) => {
  const code = e?.code || "";
  if (code === "42P01" || code === "PGRST205" || /relation .* does not exist|schema cache/i.test(e?.message || "")) return json({ error: "migration_not_applied", message: "voice_catalog tables are not installed on this database yet." }, 503);
  if (code === "23514") return json({ error: "approval_rules", message: "لا يمكن الاعتماد: أكمل حقول الترخيص والدليل والعينة والملفات والاعتمادات الثلاثة. / Publish rules not satisfied." }, 422);
  if (code === "23505") return json({ error: "duplicate_slug" }, 409);
  if (code === "42501") return json({ error: "forbidden" }, 403);
  return json({ error: "db_error", message: String(e?.message || "").slice(0, 200) }, 500);
};

// القراءة: المحركات + كل الأصوات (كل الأعمدة) + آخر سجل التدقيق (أو سجل صوت محدد ?audit=slug)
export async function GET(req) {
  const g = await guard(); if (g.res) return g.res;
  const sb = g.c.supabase, slug = new URL(req.url).searchParams.get("audit");
  const [eng, voi] = await Promise.all([sb.from("voice_engines").select("*").order("id"), sb.from("voice_catalog").select("*").order("sort_order")]);
  if (eng.error) return dbErr(eng.error); if (voi.error) return dbErr(voi.error);
  let q = sb.from("voice_catalog_audit").select("id,slug,action,actor,changes,created_at").order("id", { ascending: false }).limit(100);
  if (slug) q = q.eq("slug", slug);
  const aud = await q;
  return json({ engines: eng.data, voices: voi.data, audit: aud.error ? [] : aud.data });
}

// إضافة صوت جديد: يدخل دائماً كمسودة غير معتمدة (يفرضه الـ trigger في قاعدة البيانات أيضاً)
export async function POST(req) {
  const g = await guard(); if (g.res) return g.res;
  const b = await body(req); if (b.error) return json({ error: b.error }, 400);
  const slug = validateSlug(b.value?.slug); if (!slug) return json({ error: "slug invalid (a-z 0-9 -)" }, 400);
  const v = validateVoiceInput(b.value); if (v.error) return json({ error: v.error }, 400);
  for (const k of ["license_verified", "quality_approved", "tech_approved", "is_active", "status"]) delete v.value[k];
  const { data, error } = await g.c.supabase.from("voice_catalog").insert({ slug, ...v.value }).select("*").single();
  if (error) return dbErr(error);
  return json({ voice: data }, 201);
}

// تعديل صوت أو محرك. الاعتمادات والتفعيل تمرّ من هنا وتُفحص بقيود قاعدة البيانات (voice_publish_guard) قبل أن تُقبل.
export async function PATCH(req) {
  const g = await guard(); if (g.res) return g.res;
  const b = await body(req); if (b.error) return json({ error: b.error }, 400);
  if (b.value?.kind === "engine") {
    const id = String(b.value.id || ""); if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(id)) return json({ error: "engine id invalid" }, 400);
    const v = validateEngineInput(b.value.changes); if (v.error) return json({ error: v.error }, 400);
    const { data, error } = await g.c.supabase.from("voice_engines").update(v.value).eq("id", id).select("*").single();
    if (error) return dbErr(error); return json({ engine: data });
  }
  const slug = validateSlug(b.value?.slug); if (!slug) return json({ error: "slug invalid" }, 400);
  const v = validateVoiceInput(b.value?.changes, { partial: true }); if (v.error) return json({ error: v.error }, 400);
  if (!Object.keys(v.value).length) return json({ error: "no_changes" }, 400);
  const { data, error } = await g.c.supabase.from("voice_catalog").update(v.value).eq("slug", slug).select("*").single();
  if (error) return dbErr(error);
  return json({ voice: data });
}
