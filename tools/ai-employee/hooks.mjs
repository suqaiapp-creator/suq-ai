/* hooks لاختبار مسار rollback خارج Next: تبديل الوحدات الخارجية بقوالب، وحل الاستيراد النسبي بلا امتداد. لا شبكة ولا Supabase حقيقي. */
const stubs = {
  "next/server": new URL("./stubs/next-server.mjs", import.meta.url).href,
  "next/headers": new URL("./stubs/next-headers.mjs", import.meta.url).href,
  "@supabase/ssr": new URL("./stubs/supabase-ssr.mjs", import.meta.url).href,
  "@supabase/supabase-js": new URL("./stubs/supabase-js.mjs", import.meta.url).href,
};
export async function resolve(specifier, context, nextResolve) {
  if (stubs[specifier]) return { url: stubs[specifier], shortCircuit: true };
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) {
    return nextResolve(specifier + ".js", context);
  }
  return nextResolve(specifier, context);
}
