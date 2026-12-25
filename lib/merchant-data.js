/* مصادر بيانات التاجر المشتركة (قراءة فقط). كل رقم هنا يأتي من جدول فعلي، ولا شيء يُحسب بالتخمين.
   تعريفات منفصلة حتى لا تختلط الأرقام:
   - مشاريع مكتملة: صفوف status=completed في ad_images / ad_videos (وكل صفوف marketing_contents)
   - عمليات الإنشاء: كل الصفوف مهما كانت حالتها
   - محلي/مدفوع: يُقرأ من حقل mode أو provider أو من سجل النشاط إن وُجد، وإلا "غير محدد" */
export async function loadCounts(supabase, shopId) {
  const head = (tb, f) => { let q = supabase.from(tb).select("id", { count: "exact", head: true }).eq("shop_id", shopId); if (f) q = q.eq(f[0], f[1]); return q; };
  const [p, i, v, m] = await Promise.all([head("products"), head("ad_images", ["status", "completed"]), head("ad_videos", ["status", "completed"]), head("marketing_contents")]);
  return { products: p.count || 0, designs: i.count || 0, videos: v.count || 0, marketing: m.count || 0 };
}

export const OP_LABEL = { image: { ar: "إنشاء تصميم", en: "Design created" }, video: { ar: "إنشاء فيديو", en: "Video created" }, marketing: { ar: "محتوى تسويقي", en: "Marketing content" } };

export function statusOf(raw) {
  const s = String(raw || "").toLowerCase();
  if (s === "completed" || s === "success" || s === "done") return "ok";
  if (s === "failed" || s === "error") return "bad";
  return "run";
}

/* محرك التنفيذ: local = الاستوديو المحلي المجاني، paid = مزوّد مدفوع، unknown = غير محدد (لا نخمّن) */
export function engineOf(kind, row, log) {
  const mode = String(row?.mode || log?.metadata?.mode || "").toLowerCase();
  const charged = Number(log?.metadata?.points_charged);
  if (mode === "studio" || log?.metadata?.openai_used === false) return "local";
  if (Number.isFinite(charged) && charged > 0) return "paid";
  if (kind === "video" && row?.provider && !/studio|local|browser/i.test(String(row.provider))) return "paid";
  if (kind === "video" && row?.provider) return "local";
  return "unknown";
}

/* يبني سجل العمليات من الجداول الفعلية. logs اختياري (قد تمنعه الصلاحيات): يضيف النقاط والمحرك فقط. */
export function buildFeed({ images = [], videos = [], marketing = [], names = {}, thumbs = {}, logs = [] }) {
  const logBy = new Map();
  for (const l of logs) if (l?.entity_id) logBy.set(String(l.entity_id), l);
  const mk = (kind, x, href, media) => {
    const log = logBy.get(String(x.id));
    const charged = Number(log?.metadata?.points_charged);
    return { key: `${kind}-${x.id}`, kind, id: x.id, pid: x.product_id, name: names[x.product_id] || "", at: x.created_at, status: statusOf(x.status || (kind === "marketing" ? "completed" : "")), engine: engineOf(kind, x, log), studio: String(x.mode || log?.metadata?.mode || "").toLowerCase() === "studio", points: Number.isFinite(charged) ? charged : null, href, media: media || thumbs[x.product_id] || null };
  };
  return [
    ...images.map((x) => mk("image", x, `/designs/${x.id}`, x.image_url)),
    ...videos.filter((x) => x.mode !== "studio_recipes").map((x) => mk("video", x, `/videos/${x.id}`, x.thumbnail_url)),
    ...marketing.map((x) => mk("marketing", x, `/marketing/${x.product_id}`, null)),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
