// محمّل ESM للاختبارات المحلية: يحلّ الاستيرادات بلا امتداد كما يفعل Next.js، ويتجاوز server-only
import { existsSync, statSync } from "node:fs"; import { fileURLToPath, pathToFileURL } from "node:url"; import path from "node:path";
export async function resolve(spec, ctx, next) {
  if (spec === "server-only") return { url: "data:text/javascript,export{}", shortCircuit: true };
  if ((spec.startsWith(".") || spec.startsWith("/")) && ctx.parentURL?.startsWith("file:")) {
    const base = path.resolve(path.dirname(fileURLToPath(ctx.parentURL)), spec);
    for (const c of [base, base + ".js", base + ".mjs", path.join(base, "index.js")]) if (existsSync(c) && statSync(c).isFile()) return { url: pathToFileURL(c).href, shortCircuit: true };
  }
  return next(spec, ctx);
}
