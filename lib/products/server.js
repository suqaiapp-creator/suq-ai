import "server-only";
import { createClient } from "@supabase/supabase-js";
import { userClient } from "../supabase/server-user";
import { lazyClient } from "../security/lazy-client";
import { logProductEvent as auditLog, resolveDeduped as auditResolve } from "./audit";

/* مفتاح الخدمة يُستخدم هنا لكتابة سجل النشاط فقط، ولا يُستخدم أبداً لكتابة المنتجات (تُكتب بجلسة التاجر فتبقى RLS وTriggers الحماية سارية). */
export const admin = lazyClient(() => createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }
));

/** هوية التاجر من الجلسة + حالة الحساب + متجره بالملكية. لا يقبل أي هوية من العميل. */
export async function merchantCtx() {
  const supabase = await userClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { status: 401, error: "unauthorized" };
  const { data: prof } = await supabase.from("profiles").select("account_status").eq("id", user.id).maybeSingle();
  if (prof?.account_status && prof.account_status !== "active") return { status: 403, error: "forbidden" };
  const { data: shop } = await supabase.from("shops").select("id, currency").eq("owner_id", user.id).order("created_at", { ascending: true }).limit(1).maybeSingle();
  if (!shop) return { status: 400, error: "no_shop" };
  return { supabase, user, shop };
}

/** جلسة + حالة الحساب فقط (بلا اشتراط متجر). */
export async function merchantCtxLite() {
  const supabase = await userClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { status: 401 };
  const { data: prof } = await supabase.from("profiles").select("account_status").eq("id", user.id).maybeSingle();
  if (prof?.account_status && prof.account_status !== "active") return { status: 403 };
  return { user };
}

const SOURCES = new Set(["add_form", "create_flow", "edit_form"]);
export const cleanSource = (s) => (SOURCES.has(s) ? s : null);

/** يُستدعى فقط بعد نجاح عملية المنتج الفعلية في هذا الطلب نفسه (المنطق في audit.js، ويُحقن عميل الخدمة هنا). */
export const logProductEvent = (args) => auditLog({ db: admin, ...args });
export const resolveDedupedCreate = (args) => auditResolve({ db: admin, ...args });
