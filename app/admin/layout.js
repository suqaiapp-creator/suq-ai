import { redirect } from "next/navigation";
import Link from "next/link";
import { currentUser } from "../../lib/supabase/server-user";

export const dynamic = "force-dynamic";

/* حارس الخادم لكل صفحات الإدارة: لا يصل المحتوى إلا لمدير عام نشط (يُتحقق منه من الجلسة في الخادم، لا من المتصفح). */
export default async function AdminLayout({ children }) {
  const { user, isSuperAdmin } = await currentUser();
  if (!user) redirect("/login");
  if (!isSuperAdmin) redirect("/dashboard");
  return (
    <div className="z-admin">
      <div style={{ position: "sticky", top: 0, zIndex: 40, background: "var(--z-primary)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "calc(10px + env(safe-area-inset-top)) 16px 10px", fontFamily: "var(--z-font)" }}>
        <b style={{ fontSize: 16 }}>لوحة الإدارة · Admin</b>
        <span style={{ display: "flex", gap: 8 }}>
          <Link href="/admin" style={{ color: "#fff", textDecoration: "none", fontWeight: 700, fontSize: 14, padding: "6px 10px", borderRadius: 10, background: "rgba(255,255,255,.15)" }}>الرئيسية</Link>
          <Link href="/account" style={{ color: "#fff", textDecoration: "none", fontWeight: 700, fontSize: 14, padding: "6px 10px", borderRadius: 10, background: "rgba(255,255,255,.15)" }}>حسابي</Link>
        </span>
      </div>
      <div style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>{children}</div>
    </div>
  );
}
