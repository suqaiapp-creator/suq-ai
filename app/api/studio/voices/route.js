import { NextResponse } from "next/server";
import { currentUser } from "../../../../lib/supabase/server-user";
import labVoices from "../../../../lib/studio/voice/lab-voices.json";
import { labAllowed } from "../../../../lib/studio/voice/lab";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (data, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store, private" } });
const PUBLIC_COLS = "slug,name_ar,name_en,lang,dialect,gender,engine_id,styles,default_speed,sample_rate,files,model_size_bytes,model_version,needs_tashkeel,sample_url,supported_devices,supported_browsers,min_ram_mb,sort_order";

/*
 * الأصوات المتاحة للتاجر = العرض voice_catalog_public فقط (معتمد ترخيصاً وجودةً وتوافقاً، ومفعّل).
 * وضع المختبر (VOICE_LAB=1 في بيئة Preview فقط) يُظهر الأصوات غير المعتمدة للسوبر أدمن وحده، وبعلامة lab، لاختبارها على الأجهزة.
 * في الإنتاج لا يوجد VOICE_LAB، فلا يرى أي تاجر صوتاً غير معتمد.
 */
export async function GET() {
  try {
    const { user, isSuperAdmin, supabase } = await currentUser();
    if (!user) return json({ error: "unauthorized" }, 401);

    let voices = [], catalog = "ok";
    const { data, error } = await supabase.from("voice_catalog_public").select(PUBLIC_COLS).order("sort_order");
    if (error) catalog = "unavailable"; else voices = data || [];

    let lab = false;
    if (labAllowed({ voiceLab: process.env.VOICE_LAB, vercelEnv: process.env.VERCEL_ENV, isSuperAdmin })) {
      lab = true;
      const have = new Set(voices.map((v) => v.slug));
      for (const v of labVoices) if (!have.has(v.slug)) voices.push({ ...v, lab: true });
      voices.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    }
    return json({ voices, catalog, lab });
  } catch (e) {
    console.error("voices api error:", e?.name || "Error");
    return json({ voices: [], catalog: "unavailable", lab: false }, 200);
  }
}
