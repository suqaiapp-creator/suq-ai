/* تسجيل خطوط الوصفات (كلها OFL-1.1 مضمّنة في public/fonts/templates). يُستدعى مرة واحدة في Node (napi-canvas) أو يُكافئه FontFace في المتصفح. */
import path from "node:path";
import { TPL_FONT_FILES } from "../scene/fontstack.js";
export function registerRecipeFonts(GlobalFonts, root = process.cwd()) {
  const T = path.join(root, "public/fonts/templates"), A = path.join(root, "assets/fonts"), ok = [];
  const reg = (dir, f, fam) => { try { GlobalFonts.registerFromPath(path.join(dir, f), fam); ok.push(fam); } catch {} };
  for (const [f, fam] of TPL_FONT_FILES) reg(T, f, fam);
  reg(T, "Lalezar-Regular.ttf", "ZLalezar"); reg(T, "CormorantItalic.ttf", "ZahlaCormorantI"); reg(T, "Cormorant.ttf", "ZahlaCormorant");
  for (const [f, fam] of [["NotoSansArabic-Regular.ttf", "ZahlaArabicRegular"], ["NotoSansArabic-Bold.ttf", "ZahlaArabicBold"], ["NotoSans-Regular.ttf", "ZahlaEnglishRegular"], ["NotoSans-Bold.ttf", "ZahlaEnglishBold"]]) reg(A, f, fam);
  return ok;
}
