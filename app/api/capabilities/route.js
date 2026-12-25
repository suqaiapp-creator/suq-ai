import { NextResponse } from "next/server";
import { paidProvidersBlocked } from "../../../lib/security/paid-providers";
import { currentUser } from "../../../lib/supabase/server-user";
import { merchantRecipesEnabled } from "../../../lib/studio/flags";

/* ما المتاح للتاجر في هذه البيئة؟ الواجهة تخفي غير المتاح بدل عرض أزرار لا تعمل. لا بيانات حساسة.
 * recipes_experimental: محرك الوصفات التجريبي يظهر للسوبر أدمن فقط (حماية على مستوى الواجهة؛ الشيفرة نفسها لا تضر ولا تمسّ بيانات). */
export const dynamic = "force-dynamic";
export async function GET() {
  const paid = !paidProvidersBlocked();
  let recipes = false;
  try { const u = await currentUser(); recipes = !!(u && u.isSuperAdmin); } catch { recipes = false; }
  return NextResponse.json({ free_studio: true, paid_ai: paid, recipes_experimental: recipes, merchant_recipes: merchantRecipesEnabled() }, { headers: { "Cache-Control": "no-store" } });
}
