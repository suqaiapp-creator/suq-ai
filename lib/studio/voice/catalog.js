import { loadVoiceManifest } from "./tts";

/*
 * كتالوج الأصوات للتاجر: من الخادم (voice_catalog_public) + المحرك القديم sherpa (manifest.json، فقط ما licenseVerified=true).
 * لا صوت يظهر هنا ما لم يعتمده الخادم؛ لا رجوع تلقائياً إلى صوت آخر.
 */
export async function loadVoiceCatalog() {
  let server = { voices: [], catalog: "unavailable", lab: false };
  try { const r = await fetch("/api/studio/voices", { cache: "no-store" }); if (r.ok) server = await r.json(); } catch { /* بلا شبكة */ }
  const legacy = (await loadVoiceManifest()).voices.map((v) => ({
    slug: "legacy-" + v.id, name_ar: v.name || v.id, name_en: v.name || v.id, lang: v.lang, dialect: v.dialect || [], gender: v.gender || "female",
    engine_id: "sherpa", styles: [], default_speed: v.speed || 1, files: [], model_size_bytes: 0, needs_tashkeel: false, sample_url: null,
    supported_devices: {}, sort_order: 900, base: v.base, sid: v.sid, id: v.id,
  }));
  return { voices: [...(server.voices || []), ...legacy], catalog: server.catalog, lab: !!server.lab };
}

export const DIALECT_LABEL = { msa: ["فصحى", "Standard"], gulf: ["خليجي", "Gulf"], emirati: ["إماراتي", "Emirati"], "en-us": ["أمريكي", "US"], "en-gb": ["بريطاني", "UK"] };
/** اللهجة التي تُمرَّر إلى كاتب النص: الإماراتي/الخليجي → gulf، وغيرهما → msa */
export const scriptDialect = (voice) => (voice?.dialect || []).some((d) => d === "gulf" || d === "emirati") ? "gulf" : "msa";
