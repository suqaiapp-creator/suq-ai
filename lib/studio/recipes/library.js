/*
 * محمِّل مكتبة الخامات في Node فقط (fs). يقرأ public/studio-lib إن وُجدت (تقييم محلي، غير مُرخَّصة تجارياً) وإلا يرجع للخامات الإجرائية.
 * دوال الرسم (texturedFloor/texturedPlinth) والخامات الإجرائية في library-core.js (آمنة للمتصفح).
 */
import fs from "node:fs";
import path from "node:path";
import { loadProceduralLib, mkLib } from "./library-core.js";
export { texturedFloor, texturedPlinth, loadProceduralLib } from "./library-core.js";
export async function loadLib(loadImage, root, mkCanvas) {
  const dir = path.join(root, "public/studio-lib"), tex = {}; let manifest;
  try { manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8")); for (const a of manifest.assets) if (a.kind === "texture") tex[a.id] = { ...a, img: await loadImage(fs.readFileSync(path.join(dir, a.file))) }; }
  catch { return loadProceduralLib(mkCanvas); }
  return mkLib(manifest, tex);
}
