/*
 * مكتبة الأصول الإبداعية (نموذج أول): خامات CC0 حقيقية + دوال تركيب (أرضية بمنظور، منصة، جدار) يختارها المحرك حسب طبيعة المنتج.
 * public/studio-lib/manifest.json يوثّق كل أصل: المصدر والترخيص. لا رسوم لكل إعلان — الملفات محلية.
 */
import fs from "node:fs";
import path from "node:path";
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** خامات إجرائية مولَّدة بالكود (بلا أي أصل خارجي → ترخيص مملوك لنا): بديل آمن تجارياً حين لا توجد مكتبة موثّقة */
const PROC = { "marble-white": ["#e8e4de", 0.1, "vein", ["marble", "stone", "light"]], "wood-floor-dark": ["#3a2a1f", 0.22, "grain", ["wood", "dark"]], "wood-warm": ["#9a6a40", 0.2, "grain", ["wood", "warm"]], "metal-plate": ["#6d7580", 0.16, "brush", ["metal", "tech"]], "metal-dark": ["#2b3038", 0.14, "brush", ["metal", "dark", "tech"]], "leather-dark": ["#2a1a14", 0.2, "pebble", ["leather", "dark"]], "tiles-stone": ["#8f9aa3", 0.14, "tiles", ["stone", "tiles"]], "concrete-fine": ["#9a9792", 0.18, "speck", ["concrete", "stone"]] };
function procTexture(mk, id, [base, amp, kind]) {
  const S = 512, c = mk(S, S), x = c.getContext("2d"), im = x.createImageData(S, S), d = im.data; let seed = id.length * 7919; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const G = 64, g = Array.from({ length: G * G }, rnd), n2 = (u, v) => { const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0, a = g[((y0 % G) + G) % G * G + (((x0 % G) + G) % G)], b = g[((y0 % G) + G) % G * G + ((((x0 + 1) % G) + G) % G)], c2 = g[(((y0 + 1) % G) + G) % G * G + (((x0 % G) + G) % G)], d2 = g[(((y0 + 1) % G) + G) % G * G + ((((x0 + 1) % G) + G) % G)], sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy); return a + (b - a) * sx + (c2 - a) * sy + (a - b - c2 + d2) * sx * sy; };
  const fbm = (u, v) => n2(u, v) * 0.5 + n2(u * 2, v * 2) * 0.25 + n2(u * 4, v * 4) * 0.125 + n2(u * 8, v * 8) * 0.0625;
  const col = base.match(/\w\w/g).map((h) => parseInt(h, 16));
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = i / 32, v = j / 32; let t = fbm(u, v) - 0.45;
    if (kind === "vein") t += Math.sin((u + fbm(u * 0.6, v * 0.6) * 5) * 3) ** 12 * -0.35; else if (kind === "grain") t = fbm(u * 0.25, v * 3) - 0.45 + Math.sin(v * 3 + fbm(u * 0.3, v) * 6) * 0.08; else if (kind === "brush") t = fbm(u * 0.15, v * 6) - 0.45; else if (kind === "pebble") t = n2(u * 3, v * 3) - 0.5; else if (kind === "tiles") t += (i % 128 < 3 || j % 128 < 3) ? -0.4 : 0; else t += (rnd() - 0.5) * 0.25;
    const k = 1 + t * amp * 4, o = (j * S + i) * 4; d[o] = Math.max(0, Math.min(255, col[0] * k)); d[o + 1] = Math.max(0, Math.min(255, col[1] * k)); d[o + 2] = Math.max(0, Math.min(255, col[2] * k)); d[o + 3] = 255;
  }
  x.putImageData(im, 0, 0); return c;
}
export async function loadLib(loadImage, root, mkCanvas) {
  const dir = path.join(root, "public/studio-lib"), tex = {}; let manifest;
  try { manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8")); for (const a of manifest.assets) if (a.kind === "texture") tex[a.id] = { ...a, img: await loadImage(fs.readFileSync(path.join(dir, a.file))) }; }
  catch { manifest = { assets: [], note: "procedural textures generated in code (no external assets)" }; for (const [id, spec] of Object.entries(PROC)) tex[id] = { id, kind: "texture", tags: spec[3], license: "generated-in-code", img: procTexture(mkCanvas, id, spec) }; }
  return { manifest, tex, pick(tag, natureOrder = []) { const all = Object.values(tex); return all.find((t) => natureOrder.includes(t.id)) || all.find((t) => t.tags.includes(tag)) || all[0]; } };
}
/* أرضية بمنظور من خامة: صفوف أفقية تُعيَّن من الخامة، تُظلَّم بالبعد، وتُضاء ببقعة ضوء */
export function texturedFloor(mk, W, H, floorY, t, o = {}) {
  const c = mk(W, H), x = c.getContext("2d"), hz = floorY - H * (o.horizon ?? 0.3), img = t.img, k = o.scale ?? 1.0, step = 2;
  for (let y = Math.floor(floorY); y < H; y += step) {
    const d = y - hz, z = (H * 0.5) / d, sw = Math.min(img.width, (img.width * 0.5) / (k * (d / (H * 0.4)))), sx = (img.width - sw) / 2 + (o.shift || 0) * img.width, sy = ((z * img.height * 0.55 * k) % img.height + img.height) % img.height;
    x.drawImage(img, sx, Math.min(sy, img.height - 1.01), sw, 1, 0, y, W, step + 0.5);
  }
  const f = x.createLinearGradient(0, floorY, 0, H); f.addColorStop(0, `rgba(0,0,0,${o.fogTop ?? 0.78})`); f.addColorStop(0.35, `rgba(0,0,0,${o.fogMid ?? 0.45})`); f.addColorStop(1, `rgba(0,0,0,${o.fogBot ?? 0.25})`); x.fillStyle = f; x.fillRect(0, floorY, W, H - floorY);
  if (o.tint) { x.globalCompositeOperation = "multiply"; x.fillStyle = o.tint; x.fillRect(0, floorY, W, H - floorY); x.globalCompositeOperation = "source-over"; }
  if (o.lightX != null) { const g = x.createRadialGradient(o.lightX, floorY + H * 0.05, 0, o.lightX, floorY + H * 0.05, W * 0.7); g.addColorStop(0, `rgba(${o.light || "255,226,170"},${o.lightA ?? 0.4})`); g.addColorStop(1, "rgba(0,0,0,0)"); x.save(); x.globalCompositeOperation = "lighter"; x.translate(0, floorY); x.scale(1, 0.35); x.translate(0, -floorY); x.fillStyle = g; x.fillRect(0, floorY - H, W, H * 3); x.restore(); }
  const e = x.createLinearGradient(0, floorY - 2, 0, floorY + 4); e.addColorStop(0, "rgba(0,0,0,0)"); e.addColorStop(1, "rgba(0,0,0,0)");
  return c;
}
/* منصة أسطوانية: سطح بيضاوي من الخامة + جدار جانبي مظلل + حافة مضيئة */
export function texturedPlinth(mk, W, H, cx, baseY, w, t, o = {}) {
  const c = mk(W, H), x = c.getContext("2d"), rx = w / 2, ry = rx * 0.2, hgt = o.h ?? H * 0.11, img = t.img;
  x.save(); x.beginPath(); x.rect(cx - rx, baseY, w, hgt); x.ellipse(cx, baseY + hgt, rx, ry, 0, 0, Math.PI); x.clip();
  x.drawImage(img, img.width * 0.1, img.height * 0.2, img.width * 0.6, img.height * 0.12, cx - rx, baseY - ry, w, hgt + ry * 2);
  const sg = x.createLinearGradient(cx - rx, 0, cx + rx, 0); sg.addColorStop(0, "rgba(0,0,0,0.55)"); sg.addColorStop(0.3, "rgba(0,0,0,0.05)"); sg.addColorStop(0.7, "rgba(0,0,0,0.35)"); sg.addColorStop(1, "rgba(0,0,0,0.8)"); x.fillStyle = sg; x.fillRect(cx - rx, baseY, w, hgt + ry);
  const vg = x.createLinearGradient(0, baseY, 0, baseY + hgt + ry); vg.addColorStop(0, "rgba(0,0,0,0.1)"); vg.addColorStop(1, "rgba(0,0,0,0.5)"); x.fillStyle = vg; x.fillRect(cx - rx, baseY, w, hgt + ry); x.restore();
  x.save(); x.beginPath(); x.ellipse(cx, baseY, rx, ry, 0, 0, Math.PI * 2); x.clip(); x.drawImage(img, img.width * 0.25, img.height * 0.25, img.width * 0.5, img.width * 0.5 * (ry / rx), cx - rx, baseY - ry, w, ry * 2);
  const tg = x.createRadialGradient(cx - rx * 0.3, baseY - ry * 0.3, 0, cx, baseY, rx); tg.addColorStop(0, "rgba(255,240,210,0.28)"); tg.addColorStop(1, "rgba(0,0,0,0.35)"); x.fillStyle = tg; x.fillRect(cx - rx, baseY - ry, w, ry * 2); x.restore();
  x.strokeStyle = `rgba(${o.edge || "255,230,180"},0.6)`; x.lineWidth = Math.max(1.5, W * 0.0018); x.beginPath(); x.ellipse(cx, baseY, rx, ry, 0, 0, Math.PI * 2); x.stroke();
  return c;
}
