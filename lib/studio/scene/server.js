import { TPL_FONT_FILES, FACE_STACKS } from "./fontstack.js";
import "server-only";
import path from "node:path";
import { createCanvas, loadImage, GlobalFonts } from "@napi-rs/canvas";
import { drawScene } from "./draw";

/* رسم الصورة النهائية على السيرفر بمحرك Canvas المحلي (بدون أي خدمة خارجية). */
const FONT_ROOT = path.join(process.cwd(), "assets", "fonts");
const FILES = [
  ["NotoSansArabic-Regular.ttf", "ZahlaArabicRegular"],
  ["NotoSansArabic-Bold.ttf", "ZahlaArabicBold"],
  ["NotoSans-Regular.ttf", "ZahlaEnglishRegular"],
  ["NotoSans-Bold.ttf", "ZahlaEnglishBold"],
];
const TPL_ROOT = path.join(process.cwd(), "public", "fonts", "templates");
const TPL_FILES = TPL_FONT_FILES; // خطوط الهويات (OFL، محلية) من fontstack.js — غيابها لا يكسر التصيير
let ready = null;
function ensureFonts() {
  if (!ready) {
    ready = (() => {
      for (const [file, family] of TPL_FILES) { try { if (!GlobalFonts.has(family)) GlobalFonts.registerFromPath(path.join(TPL_ROOT, file), family); } catch {} }
      for (const [file, family] of FILES) {
        if (!GlobalFonts.has(family) && !GlobalFonts.registerFromPath(path.join(FONT_ROOT, file), family)) throw new Error(`FONT_REGISTRATION_FAILED: ${file}`);
      }
    })();
  }
  return ready;
}

export const SERVER_FONTS = {
  bold: '"ZahlaArabicBold","ZahlaEnglishBold",sans-serif',
  regular: '"ZahlaArabicRegular","ZahlaEnglishRegular",sans-serif',
  faces: FACE_STACKS,
};

export async function makeSceneAssets({ productBuffer, logoBuffer = null }) {
  ensureFonts();
  const product = await loadImage(productBuffer);
  const logo = logoBuffer ? await loadImage(logoBuffer).catch(() => null) : null;
  return { product, logo, fonts: SERVER_FONTS, makeCanvas: (w, h) => createCanvas(w, h) };
}

export async function renderSceneImage(plan, assets) {
  const canvas = createCanvas(plan.W, plan.H);
  const c = canvas.getContext("2d");
  drawScene(c, plan, assets, null);
  return canvas.toBuffer("image/png");
}

export { createCanvas };
