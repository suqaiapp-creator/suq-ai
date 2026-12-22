"use client";
import { useTx } from "../../../lib/admin/tx";
import { Card } from "../ui";
import Icon from "../../Icon";
export default function Future() {
  const tx = useTx();
  const Item = ({ icon, title, body }) => <Card title={<><Icon name={icon} size={18} /> {title}</>} action={<span className="z-badge z-badge-warn">{tx("قريباً", "Soon")}</span>}><p style={{ margin: 0, fontSize: 14, lineHeight: 1.9, color: "#3C5A48" }}>{body}</p></Card>;
  return (
    <div className="zp-grid zp-2">
      <Item icon="chart" title={tx("الإيرادات والأرباح", "Revenue & profit")} body={tx("غير مفعّلة: لا توجد بيانات مدفوعات نقدية مرتبطة، ولن تُعرض أي أرقام. النقاط المجانية أو الإدارية ليست مبيعات، ورصيد النقاط ليس إيراداً. حين يتوفر مصدر مدفوعات موثوق تُحسب الأرباح = الإيرادات الفعلية − التكاليف المعروفة.", "Not active: no linked cash-payment data, so no figures are shown. Free or administrative points are not sales, and a points balance is not revenue. Once a trusted payments source exists, profit = actual revenue − known costs.")} />
      <Item icon="grid" title={tx("الباقات والاشتراكات", "Plans & subscriptions")} body={tx("مكان محجوز فقط. لا أسعار باقات معتمدة، ولا بوابة دفع، ولا عمليات شراء. التنفيذ المالي الفعلي يتم في مرحلة مخصصة بعد موافقتك.", "Reserved placeholder only. No approved plan prices, no payment gateway, no purchases. Actual billing is built in a dedicated phase after your approval.")} />
    </div>
  );
}
