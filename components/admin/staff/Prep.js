"use client";
import { useTx } from "../../../lib/admin/tx";
import { Card } from "../ui";

export default function Prep({ depts, roles }) {
  const tx = useTx();
  const steps = [
    [tx("السوبر أدمن يدخل البريد والاسم والقسم والدور", "Super Admin enters email, name, department and role"), tx("نموذج هنا، معطّل", "Form here, disabled")],
    [tx("مسار خادمي (مفتاح الخدمة على الخادم فقط) يستدعي دعوة Supabase Auth", "Server route (service key server-side only) calls Supabase Auth invite"), tx("غير مبني — يحتاج موافقتك", "Not built — needs your approval")],
    [tx("الموظف يستلم رابطاً ويضع كلمة مروره بنفسه", "Staff receives a link and sets their own password"), tx("لا تُخزَّن ولا تظهر لأحد", "Never stored, never shown")],
    [tx("صف في admins بحالة «مدعو» وتفعيل عند أول دخول، والتسجيل في التدقيق", "admins row as “invited”, activated at first sign-in, audited"), tx("دالة آمنة في B5.2", "Secure function in B5.2")],
  ];
  return (
    <div className="zp-grid zp-2">
      <Card title={tx("دعوة موظف بحساب دخول حقيقي", "Invite staff with a real login")}>
        <label className="z-label" style={{ marginTop: 0 }}>{tx("البريد الإلكتروني", "Email")}</label><input className="z-input" disabled placeholder="name@example.com" dir="ltr" />
        <label className="z-label">{tx("الاسم", "Name")}</label><input className="z-input" disabled />
        <label className="z-label">{tx("القسم", "Department")}</label><select className="z-input" disabled><option>{depts[0]?.name || "—"}</option></select>
        <label className="z-label">{tx("الدور", "Role")}</label><select className="z-input" disabled><option>{roles[0]?.name || "—"}</option></select>
        <button className="zp-btn" style={{ marginTop: 12 }} disabled>{tx("إرسال الدعوة (معطّل)", "Send invitation (disabled)")}</button>
        <p className="zs-note">{tx("الدخول بالبريد الآن، والجوال لاحقاً. لا دعوات فعلية قبل اعتماد المسار الخادمي.", "Email sign-in now, phone later. No real invitations before the server path is approved.")}</p>
      </Card>
      <Card title={tx("مسار الدعوة المقترح", "Proposed invitation flow")}>
        {steps.map(([a, b], i) => <div key={i} className="zp-row"><span className="ic" style={{ fontWeight: 800 }}>{i + 1}</span><span style={{ flex: 1 }}><b dir="auto">{a}</b><small style={{ display: "block" }}>{b}</small></span></div>)}
      </Card>
      <Card title={tx("صلاحيات الرسائل والعروض (مستقبلاً)", "Messages & offers permissions (future)")} >
        <p className="zs-note" style={{ marginTop: 0 }}>{tx("مفاتيح مُجهَّزة في الكتالوج: مسودات، شرائح مستهدفة، اعتماد، إرسال. كلها غير مفعّلة وتُحسب «ممنوعة» حتى تُفعَّل في مرحلة M. الإرسال معطّل بالكامل، وسيمرّ بالموافقة قبل أي إرسال حقيقي.", "Keys prepared in the catalog: drafts, audiences, approval, sending. All inactive and resolved as “denied” until enabled in phase M. Sending is fully disabled and will pass an approval step before any real send.")}</p>
      </Card>
    </div>
  );
}
