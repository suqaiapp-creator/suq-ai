import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/** عميل Supabase بجلسة المستخدم الحالية (نفس نمط مسارات الأدمن الموجودة). RLS يُطبَّق بصلاحيات المستخدم. */
export async function userClient() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll() { return store.getAll(); },
      setAll(list) { try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch { /* قد لا يتوفر تحديث الكوكيز */ } },
    },
  });
}

/** يرجع { user, isSuperAdmin, supabase } أو user=null. */
export async function currentUser() {
  const supabase = await userClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { user: null, isSuperAdmin: false, supabase };
  const { data: p } = await supabase.from("profiles").select("id,is_super_admin,account_status").eq("id", user.id).maybeSingle();
  return { user, isSuperAdmin: p?.is_super_admin === true && p?.account_status === "active", supabase };
}
