// م0: فيديو 15 ثانية لكل هوية (إطارات من المحرك المستقل → ffmpeg). node scripts/identity-video.mjs <id> <product> <out.mp4> [fmt] [lang] [fps]
import { pathToFileURL } from "node:url"; import path from "node:path"; import { spawn } from "node:child_process"; import fs from "node:fs";
const [, , id, name, OUT, fmt = "9:16", lang = "ar", fps = "30"] = process.argv; process.argv[1] = "x";
const M = await import("./identity-m0.mjs"); const core = await import("../lib/studio/identity/core.js");
const prod = await M.loadProduct(path.join(process.env.IN || "/tmp/real_in", name + ".jpg")); const detail = core.bestDetail(M.mk, prod.P, { frac: 0.5, aspect: 1 });
const S = M.scene(id, prod, fmt, lang, name, detail); const [W, H] = core.FORMATS[fmt]; const FPS = +fps;
const bounds = []; let acc = 0; for (const s of S.scenes) { acc += s.dur; bounds.push(acc); } const total = acc, td = S.transDur;
fs.writeFileSync(OUT.replace(/\.mp4$/, ".json"), JSON.stringify({ id, total, bounds, bpm: S.bpm, mood: S.mood, music: S.music }));
const cv = M.mk(W, H), c = cv.getContext("2d");
function frame(t) {
  let i = S.scenes.findIndex((s, k) => t < bounds[k]); if (i < 0) i = S.scenes.length - 1;
  const start = i ? bounds[i - 1] : 0; let drawn = false;
  for (let b = 0; b < S.trans.length; b++) { const k = (t - (bounds[b] - td / 2)) / td; if (k >= 0 && k <= 1) { const A = S.scenes[b], B = S.scenes[b + 1]; if (k < 0.5) A.draw(c, 1, A.dur + (t - bounds[b])); else B.draw(c, 0, t - bounds[b]); S.trans[b](c, k); drawn = true; break; } }
  if (!drawn) { const s = S.scenes[i], tt = t - start; s.draw(c, core.clamp(tt / s.dur), tt); }
}
const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart", OUT], { stdio: ["pipe", "inherit", "inherit"] });
const n = Math.round(total * FPS), t0 = Date.now();
for (let f = 0; f < n; f++) { frame(f / FPS); const ok = ff.stdin.write(cv.data()); if (!ok) await new Promise((r) => ff.stdin.once("drain", r)); if (f % 60 === 0) console.log(id, f + "/" + n, ((Date.now() - t0) / 1000).toFixed(0) + "s"); }
ff.stdin.end(); await new Promise((r) => ff.on("close", r)); console.log("done", OUT, ((Date.now() - t0) / 1000).toFixed(0) + "s");
