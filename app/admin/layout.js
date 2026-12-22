import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { currentUser } from "../../lib/supabase/server-user";
import { AdminLangProvider } from "../../lib/admin/i18n";
import AdminShell from "../../components/admin/AdminShell";

export const dynamic = "force-dynamic";

/* حارس الخادم لكل صفحات الإدارة: لا يصل المحتوى إلا لمدير عام نشط (يُتحقق منه من الجلسة في الخادم، لا من المتصفح). */
export default async function AdminLayout({ children }) {
  const { user, isSuperAdmin } = await currentUser();
  if (!user) redirect("/login");
  if (!isSuperAdmin) redirect("/dashboard");
  const store = await cookies();
  const lang = store.get("suq-lang")?.value === "en" ? "en" : "ar";
  return (
    <div className="z-admin">
      <AdminLangProvider initialLang={lang}>
        <AdminShell email={user.email || ""}>{children}</AdminShell>
      </AdminLangProvider>
    </div>
  );
}
