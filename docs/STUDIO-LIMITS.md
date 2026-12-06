# Studio (studio-photography engine) — real limits & tests

## What it is
Programmatic product-photography simulation (Canvas only): seamless/surface/low-key sets, perspective floors with
procedural marble/wood/concrete/metal/gloss, key light + rim light, contact + cast shadow, reflections, depth of field,
film grain, real pedestals, three compositions (hero / title-behind / side), multi-shot video (5/10/15 s) with
macro camera moves and light/whip/zoom/wipe transitions. No OpenAI/Runway/FLUX/any external generator is called.

## Tested here
- 10 products x 3 designs x (1:1, 4:5, 9:16) Arabic and 1:1/4:5 English (server render, ~0.4-0.9 s each, ~225 MB RSS per render).
- Video recorded in a real headless Chrome (MediaRecorder): 1080x1080 H.264 MP4 at 5/10/15 s. Server-side ffmpeg frames for 9:16 and 4:5.
- Cutout rim completion: geometric test on a cup silhouette with a flat-cut top; no false positives on the 10 test cutouts.

## Not tested / limits
- Real iPhone Safari recording (no device here). The engine avoids ctx.filter and shadowOffset tricks; resolution/duration auto-downgrade on slow devices.
- The user's original cup photo was not available: rim completion restores the cut geometrically using the original pixels, but its colour result on that photo is unverified.
- `next build` not runnable (no npm network). package-lock.json must be generated locally: `npm install --package-lock-only`.
- Cutout quality still depends on the photo (white-on-white, glass, busy cloth can leave specks); `cut_uncertain` is returned.
- Zoom depth is capped by the source photo resolution (low-res photos zoom less).
