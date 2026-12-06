# Voice-over engine — Phase 1 report (branch `zahla-final-test`)

## What was built
- **Engines (all run on the merchant's device, no paid API):** Nabra 7M (Arabic MSA, needs tashkeel), Piper Emirati female, Piper Kristin (EN female), Piper Joe (EN male). Kokoro stays in the catalog, disabled. The sherpa engine is untouched.
- **Catalog:** Supabase `voice_engines`, `voice_catalog`, `voice_catalog_audit`, view `voice_catalog_public`. Migration `supabase/migrations/20261206000000_voice_catalog.sql` — **NOT executed anywhere; awaiting review**.
- **Merchant UI:** `app/studio/VoicePanel.js` (none/AR/EN, dialect, voice cards + sample, script generate/edit/variant/style, auto tashkeel, speed, volume, preview, regenerate, delete model from device, progress).
- **Model store:** download only the chosen voice, SHA-256 + size check, Cache Storage, progress, delete, one loaded voice at a time, no silent fallback.
- **Super admin:** `/admin/voices` + `/api/admin/voices` (add/edit/enable, engines, licenses, 3 approvals, devices/browsers, sample, order, audit log). DB trigger rejects "approved" without license fields/evidence/sample/files and resets approvals when files or licenses change.
- **Visibility rule:** a merchant sees a voice only if license_verified + quality_approved + tech_approved + status=approved + active + engine enabled. All seed voices are drafts (`licenseVerified` false).
- **Preview-only lab mode:** env `VOICE_LAB=1` (Preview scope only, never Production) lets the super admin see draft voices flagged "experimental".

## Tests run
| Test | Result |
|---|---|
| Postgres (PGlite) `tools/db-test/voice_catalog.test.mjs` | 11 OK + 5 expected rejections |
| Admin validators `tools/voice-test/admin-validate.test.mjs` | 15/15 |
| Engines in real Chrome (module worker, ort-web WASM) | all 4 voices generate; ASR proxy: Emirati ~0.80, Nabra+tashkeel ~0.94, Kristin 1.0, Joe 0.96 |
| Model store | progress, cache hit with 0 network, bad hash rejected, delete, replaced-voice guard, unsupported device rejected |
| VoicePanel UI harness `tools/voice-test/ui/` (mock catalog) | 13/13 behaviours; 2 harness 404s (favicon/legacy manifest) |
| `npm run build` | passes; /studio 49.1 kB, /admin/voices 6.3 kB |

## Not verified (be honest)
- Real iPhone / Safari / Android; offline / Service Worker.
- End-to-end MP4 mix of the new voices with music in the real video pipeline (ducking code unchanged; only voice gain scaled).
- Licenses: training-data licenses of Piper Emirati, Nabra, Kristin/Joe and Kokoro's provenance are unresolved → nothing is approved.
- Admin page and API were build-checked and validator-tested, but not exercised against a live Supabase (migration not applied).

## Third-party notices
onnxruntime-web (MIT), @diffusionstudio/piper-wasm / piper_phonemize + espeak-ng (GPL-3.0 — review distribution implications), nabra-tts code (Apache-2.0), ichkil diacritizer (MIT), Piper voices (see per-voice licenses in the catalog).

## Pre-existing issue (not changed)
`X-Frame-Options: DENY` / `frame-ancestors 'none'` likely blocks the legacy sherpa iframe `/tts/frame.html`.

## To test on Preview
1. Review and run the migration on a **non-production** DB first.
2. Preview env: set `VOICE_LAB=1` (Preview only). Redeploy.
3. Sign in as super admin on iPhone, open /studio, pick a voice, watch download + verify, listen, make a video.
