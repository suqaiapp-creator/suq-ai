/*
 * تهيئة متأخرة للعملاء (OpenAI / Supabase service role): لا تُنشأ إلا عند أول استخدام فعلي،
 * فلا يحتاج `next build` إلى أي مفاتيح، ولا يفشل استيراد الملف إن كان المفتاح غير موجود.
 */
export function lazyClient(factory) {
  let instance = null;
  const get = () => (instance ??= factory());
  return new Proxy(
    {},
    {
      get(_t, prop) {
        const target = get();
        const value = target[prop];
        return typeof value === "function" ? value.bind(target) : value;
      },
      has(_t, prop) {
        return prop in get();
      },
    }
  );
}
