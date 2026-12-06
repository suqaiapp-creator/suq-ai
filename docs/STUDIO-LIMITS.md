# Studio (scene engine) — real limits
- No generator: all designs are drawn with Canvas from the cutout; no OpenAI/Runway/FLUX call in the Studio path.
- Cutout: local ONNX model; very poor photos (white-on-white, glass) may keep specks or lose thin edges. A "cut_uncertain" ratio is returned.
- Video: recorded in the browser (MediaRecorder; MP4 on iOS). Not tested on a real iPhone/browser here; server-side frames were encoded with ffmpeg for review only.
- Browser fonts load from /fonts; if blocked, system fonts are used (small mismatch vs server image).
- Not run here: real `next build` (no npm network), Vercel Preview, iPhone video, package-lock.json (run `npm install --package-lock-only`).
