import { NextResponse } from "next/server";
import { paidProvidersBlocked } from "../../../lib/security/paid-providers";

/* ما المتاح للتاجر في هذه البيئة؟ الواجهة تخفي غير المتاح بدل عرض أزرار لا تعمل. لا بيانات حساسة. */
export const dynamic = "force-dynamic";
export async function GET() {
  const paid = !paidProvidersBlocked();
  return NextResponse.json({ free_studio: true, paid_ai: paid }, { headers: { "Cache-Control": "no-store" } });
}
