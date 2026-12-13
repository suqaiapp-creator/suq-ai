# Voice decision record (test branch, not integrated)

Status 2026-12-13. Engine = one pipeline, one editable lexicon (`tools/voice-lexicon/lexicon.json`), per-language synth:
- English: Kokoro-82M ONNX (Apache-2.0), voice bf_emma. Intelligible; "Zahla" needs respelling "Zahl-uh".
- Arabic: Nabra-7M-Distill ONNX (Apache-2.0, MSA, auto-tashkeel via ichkil model). Numbers/prices clear; product & shop names mediocre (ASR-only check, needs human listening).
- Audar-TTS-V1-Flash: licence verified (AudarAI Open License v1.0: commercial use, no cap, outputs not claimed; redistribution requires licence copy + notices; no rights in training data; no warranty/indemnity on user). Codec NeuCodec Apache-2.0 (ONNX decoder Apache-2.0). CPU run NOT tested: building llama.cpp was blocked by the automatic safety check, and torch is unavailable here. NOT approved.
- Measured (2 vCPU, no GPU): Nabra ~0.15-0.3 s/line; Kokoro ~1.3-3.1 s/line (≈1x real time); peak RSS ≈ 740 MB with both loaded.
- Human recording: same `voice.clips` path in buildSoundtrack (ducking ≈ -10 dB with gentle release in the test copy of audio.js).

## Update — Audar CPU test (2026-12-13, 2 vCPU, no GPU)
- Works: llama.cpp (built from source) + Audar Q4_K_M + NeuCodec ONNX int8 decoder + distill encoder ONNX. Female and male built-in voices; Arabic (MSA + Emirati-dialect phrasing) and English.
- Speed: ~19.6 tok/s, 50 tok = 1 s audio → ≈3 s compute per 1 s audio (RTF ≈3; first line adds ~4.6 s ref encode). ≈25-30 s CPU for a 3-line ad. Not real-time on this CPU; fine for batch/self-hosted pre-render; not for on-device phones.
- Memory: llama-server RSS ≈736 MB; decoder ≈0.3 GB; encoder (optional, precompute refs) ≈0.5 GB; process peak with encoder 1.95 GB.
- Same-text comparison (whisper-small proxy, non-numeric WER, lower=better): Audar AR 0.29-0.36, Nabra AR 0.48; Audar EN 0.13-0.18, Kokoro EN 0.19. Nabra fastest (RTF 0.09), Kokoro RTF 0.9.
- Latin brand names inside Audar (e.g. Zahla) degrade with respelling; Arabic-script names are better than Nabra.
- Script writer fixed: gender/plural pronouns, numeral case after prepositions, discount no longer dropped.

## Close-out (voice phase)
- Voiceprints precomputed for 6 built-in Audar voices (tools/audar-cpu/voiceprints); encoder no longer loaded at run time: python RSS 1.95 GB → 0.65 GB; server 0.74 GB; RTF ≈2.7 on 2 vCPU.
- Licences: Audar/Qwen/llama.cpp/NeuCodec decoder cleared on paper (Apache-2.0/MIT/Audar Open v1.0). One open item for counsel: encoder/NeuCodec training data includes a CC BY-NC dataset (Emilia). Mirror decoder to be swapped for the official file.
- Pronunciation (Audar): Arabic names with light tashkeel (audar_ar); Latin non-English names are approximated ("Zahla" → "Zala"); lexicon editable. Kokoro/Nabra remain fallbacks only.
- Ads: ZAHLA4_cafe_espresso_{ar,en}_audar_1x1.mp4 (1080², 30 fps, 15 s), ducking −10 dB, voice 14-19 dB above music.
