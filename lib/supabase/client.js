import { createBrowserClient } from "@supabase/ssr";

export function createClient() {
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL;

  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    // لا نرمي خطأ يكسر الصفحة كلها (Application error). نسجّل تنبيهاً واضحاً ونرجع عميلاً
    // وهمياً فتفشل الطلبات بهدوء ويظهر للمستخدم تسجيل الدخول بدل شاشة بيضاء.
    if (typeof window !== "undefined") {
      console.error(
        "[suq-ai] Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Add them to the Vercel environment (Preview scope too) and redeploy."
      );
    }
    return createBrowserClient(
      "https://placeholder.supabase.co",
      "placeholder-key"
    );
  }

  return createBrowserClient(
    supabaseUrl,
    supabaseKey
  );
}
