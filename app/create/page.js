"use client";
import { productStatus } from "../../lib/product-status";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";
import Icon from "../../components/Icon";
import useLang from "../../components/useLang";
import BarcodeField from "../../components/BarcodeField";
import { messageFor, isOnline, uploadErrorKind, ensureUploaded } from "../../lib/products/net";
import { runCreate } from "../../lib/products/flow";
import useCreateOp from "../../lib/products/use-create-op";
import PendingBanner from "../../components/PendingBanner";
import Stepper from "../../components/Stepper";
import { ACTIVITIES, activityOf, activityById } from "../../lib/activities";
import { SCENES, SCENE_BY_GROUP } from "../../lib/studio/scene/scenes";

const T = {
  ar: {
    title: "إنشاء إعلان", steps: ["المنتج", "النوع", "القالب", "التخصيص", "المعاينة", "الحفظ"],
    s1: "اختر المنتج أو صوّره", s1sub: "اضغط على منتج موجود، أو أضف منتجاً جديداً بصورته.",
    newProduct: "منتج جديد", loading: "جاري التحميل...", loadErr: "تعذر تحميل المنتجات. حاول مرة أخرى.",
    descL: "وصف المنتج (اختياري)", descH: "مثال: بن عربي محمص طازج، نكهة الهيل، عبوة 250 جم. يُستخدم لتحليل المنتج واقتراح المميزات.", shot: "تصوير", gallery: "من الصور", name: "اسم المنتج", price: "السعر بالدرهم (اختياري)", activity: "نشاط المنتج",
    photoReq: "أضف صورة للمنتج.", nameReq: "اكتب اسم المنتج.", priceBad: "السعر غير صحيح.", imgType: "الملف يجب أن يكون صورة.", imgBig: "حجم الصورة يجب ألا يتجاوز 10MB.",
    save: "حفظ ومتابعة", saving: "جاري الحفظ...", cancel: "إلغاء", saveErr: "تعذر حفظ المنتج. حاول مرة أخرى.",
    s2: "ماذا تريد أن تنشئ؟", img: "صورة إعلانية", imgD: "تصميم جاهز للنشر على إنستقرام وواتساب", vid: "فيديو إعلاني", vidD: "فيديو قصير يُنشأ على جهازك",
    ai: "حملة تسويقية بالذكاء الاصطناعي", aiD: "نصوص وحملة كاملة (بنقاط)",
    free: "مجاني · بدون خصم نقاط",
    s3: "اختر القالب", s3sub: "قوالب مناسبة لنشاط", auto: "تلقائي", autoD: "نختار الأنسب لمنتجك", size: "المقاس", f11: "مربع", f45: "بوست", f916: "ستوري",
    next: "التالي", back: "رجوع", go: "متابعة إلى التخصيص", change: "تغيير",
    noProducts: "ما عندك منتجات بعد. أضف أول منتج لتبدأ.",
  },
  en: {
    title: "Create an ad", steps: ["Product", "Type", "Template", "Customize", "Preview", "Save"],
    s1: "Choose or photograph a product", s1sub: "Tap an existing product, or add a new one with its photo.",
    newProduct: "New product", loading: "Loading...", loadErr: "Could not load products. Please try again.",
    descL: "Product description (optional)", descH: "e.g. Freshly roasted Arabic coffee, cardamom flavor, 250 g pack. Used to analyze the product and suggest features.", shot: "Camera", gallery: "Photos", name: "Product name", price: "Price in AED (optional)", activity: "Product activity",
    photoReq: "Add a product photo.", nameReq: "Enter the product name.", priceBad: "Invalid price.", imgType: "The file must be an image.", imgBig: "Image must be 10MB or less.",
    save: "Save & continue", saving: "Saving...", cancel: "Cancel", saveErr: "Could not save the product. Please try again.",
    s2: "What do you want to create?", img: "Ad image", imgD: "Ready to post on Instagram and WhatsApp", vid: "Ad video", vidD: "A short video made on your device",
    ai: "AI marketing campaign", aiD: "Copy and a full campaign (uses points)",
    free: "Free · no points deducted",
    s3: "Choose a template", s3sub: "Templates for", auto: "Auto", autoD: "We pick the best fit", size: "Size", f11: "Square", f45: "Post", f916: "Story",
    next: "Next", back: "Back", go: "Continue to customize", change: "Change",
    noProducts: "You have no products yet. Add your first one to start.",
  },
};

// تصغير صور الجوال الكبيرة قبل الرفع (أسرع وأخف)، مع الإبقاء على الجودة
async function shrink(file, max = 2400) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.size < 3 * 1024 * 1024) return file;
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
    return blob ? new File([blob], "product.jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}

export default function CreatePage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { lang, dir, isEn } = useLang();
  const t = T[lang];
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [user, setUser] = useState(null);
  const [shop, setShop] = useState(null);
  const [products, setProducts] = useState([]);
  const [caps, setCaps] = useState({ paid_ai: false });
  const [step, setStep] = useState(0);
  const capsRef = useRef(null);
  // IM-4: مع تفعيل المفتاح يذهب التاجر مباشرةً من اختيار/إضافة المنتج إلى محرك الوصفات (تجهيز + تحليل مجاني + تصاميم مقترحة)؛ وإلا يبقى المسار الحالي
  async function proceed(id) {
    let c = capsRef.current;
    if (!c) { try { const r = await fetch("/api/capabilities", { cache: "no-store" }); c = r.ok ? await r.json() : {}; } catch { c = {}; } capsRef.current = c; setCaps((p) => ({ ...p, ...c })); }
    if (c.merchant_recipes) { router.push(`/studio?product=${encodeURIComponent(id)}`); return; }
    setStep(1);
  }
  const [productId, setProductId] = useState("");
  const [type, setType] = useState("image");
  const [scene, setScene] = useState("auto");
  const [format, setFormat] = useState("1:1");
  // منتج جديد
  const [adding, setAdding] = useState(false);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [nName, setNName] = useState("");
  const [nPrice, setNPrice] = useState("");
  const [nBar, setNBar] = useState(""), [nDesc, setNDesc] = useState("");
  const [nAct, setNAct] = useState("general");
  const [saving, setSaving] = useState(false);
  const upRef = useRef(null);    // الصورة المرفوعة (لإعادة استعمالها)
  const busy = useRef(false);
  // عملية الإنشاء: request_id ثابت حتى النجاح المؤكد + استعادة بعد إعادة التحميل (sessionStorage) دون إرسال تلقائي
  const op = useCreateOp(user?.id, shop?.id, "create_flow");
  const [formErr, setFormErr] = useState("");
  const camRef = useRef(null), galRef = useRef(null);

  useEffect(() => { (async () => {
    try {
      const { data: { user: u } } = await supabase.auth.getUser();
      if (!u) return router.replace("/login");
      setUser(u);
      const { data: s } = await supabase.from("shops").select("id, currency").eq("owner_id", u.id).order("created_at", { ascending: true }).limit(1).maybeSingle();
      if (!s) return router.replace("/setup-shop");
      setShop(s);
      const { data, error: e } = await supabase.from("products").select("id, name, price, category, image_url, verification_status, safety_status, safety_level").eq("shop_id", s.id).order("created_at", { ascending: false });
      if (e) throw e;
      setProducts((data || []).filter((p) => productStatus(p, false) !== "locked"));
      try { if (new URLSearchParams(window.location.search).get("new") === "1") setAdding(true); } catch {}
      try { const wanted = new URLSearchParams(window.location.search).get("product"); if (wanted && (data || []).some((p) => p.id === wanted)) { setProductId(wanted); proceed(wanted); } } catch {}
    } catch { setError(t.loadErr); } finally { setLoading(false); }
    try { const r = await fetch("/api/capabilities", { cache: "no-store" }); if (r.ok) { const c = await r.json(); capsRef.current = c; setCaps(c); } } catch {}
  })(); }, []);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const product = products.find((p) => p.id === productId);
  const group = product ? activityOf(product) : "general";

  function pickFile(e) {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return; setFormErr("");
    if (!f.type.startsWith("image/")) return setFormErr(t.imgType);
    if (f.size > 10 * 1024 * 1024) return setFormErr(t.imgBig);
    upRef.current = null; setFile(f); setPreview(URL.createObjectURL(f));
    shrink(f).then((g) => { if (g && g !== f) { upRef.current = null; setFile(g); } }).catch(() => {});
  }
  // تصغير صور الكاميرا الكبيرة قبل الرفع (أقصى ضلع 1600px) لتخفيف معالجة القص على الخادم؛ عند أي فشل تبقى الصورة الأصلية
  async function shrink(f) {
    if (f.size < 900 * 1024) return f;
    const bmp = await createImageBitmap(f, { imageOrientation: "from-image" });
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)); if (k === 1 && f.size < 2.5 * 1024 * 1024) { bmp.close?.(); return f; }
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
    const b = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
    return b && b.size < f.size ? new File([b], (f.name || "photo").replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : f;
  }

  async function saveProduct() {
    if (busy.current) return;   // يمنع الضغط المتكرر قبل تحديث الحالة
    setFormErr("");
    if (!file) return setFormErr(t.photoReq);
    if (!nName.trim()) return setFormErr(t.nameReq);
    let priceNum = null;
    if (nPrice.trim() !== "") { priceNum = Number(nPrice.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))); if (!Number.isFinite(priceNum) || priceNum < 0) return setFormErr(t.priceBad); }
    if (!isOnline()) return setFormErr(messageFor("offline", lang));
    if (op.isBlocked()) return setFormErr(messageFor("choosePrev", lang));   // عملية مستعادة: يلزم قرار المستخدم أولاً
    busy.current = true; setSaving(true);
    try {
      let imageUrl;
      op.restoreUpload(upRef, file);
      try {
        imageUrl = await ensureUploaded(upRef, file, {
          userId: user.id, timeoutMs: 60000,
          prepare: async (f) => { const up = await shrink(f); return { body: up, ext: up.type === "image/png" ? "png" : up.type === "image/webp" ? "webp" : "jpg", type: up.type }; },
          upload: (path, up) => supabase.storage.from("products").upload(path, up.body, { cacheControl: "3600", upsert: false, contentType: up.type }),
          publicUrl: (path) => supabase.storage.from("products").getPublicUrl(path).data.publicUrl,
        });
      } catch (e) { setFormErr(messageFor(uploadErrorKind(e), lang)); return; }
      op.rememberUpload(file, imageUrl);
      const fields = { name: nName.trim(), category: activityById(nAct).category, price: priceNum, currency: shop.currency || "AED", product_type: "local", ...(nBar.trim() ? { barcode: nBar.trim() } : {}), ...(nDesc.trim() ? { description: nDesc.trim().slice(0, 400) } : {}) };
      const r = await runCreate(op.getOp(), { fields, imageUrl, source: "create_flow" }, { onState: (o) => op.persist(o) });
      op.settle(r);
      if (r.status !== "done") { setFormErr(messageFor(r.phase === "update" ? "updateFail" : r.kind, lang)); return; }
      const row = { name: fields.name, price: fields.price, description: fields.description || null, category: fields.category, image_url: imageUrl, ...r.product };
      if (r.imageKept) setError(messageFor("imageKept", lang));
      upRef.current = null;
      setProducts((p) => [row, ...p]); setProductId(row.id);
      setAdding(false); setFile(null); setPreview(""); setNName(""); setNPrice(""); setNBar(""); setNDesc(""); setNAct("general");
      proceed(row.id);
    } catch { setFormErr(t.saveErr); } finally { busy.current = false; setSaving(false); }
  }

  const sceneIds = useMemo(() => {
    const first = SCENE_BY_GROUP[group] || SCENE_BY_GROUP.general;
    return [...first, ...Object.keys(SCENES).filter((s) => !first.includes(s))];
  }, [group]);

  function go() {
    const q = new URLSearchParams({ product: productId, type, format, autogen: "1" });
    if (scene !== "auto") q.set("scene", scene);
    router.push(`/studio?${q.toString()}`);
  }

  const back = <button type="button" className="z-btn z-btn-ghost" style={{ marginTop: 10 }} onClick={() => setStep((s) => Math.max(0, s - 1))}>{t.back}</button>;

  if (loading) return <main dir={dir} style={{ padding: 20 }}>{t.loading}</main>;

  return (
    <main dir={dir} lang={lang} style={{ minHeight: "100dvh", padding: "calc(16px + env(safe-area-inset-top)) 16px 16px", maxWidth: 560, margin: "0 auto" }}>
      <h1 className="z-title">{t.title}</h1>
      <div style={{ height: 12 }} />
      <Stepper steps={caps.merchant_recipes ? (lang === "en" ? ["Product", "Analyze & design", "Save"] : ["المنتج", "التحليل والتصميم", "الحفظ"]) : t.steps} current={step} />
      {error && <div className="z-notice" role="alert" style={{ background: "#fef2f2", color: "#991b1b", marginBottom: 12 }}>{error}</div>}

      {step === 0 && !adding && (
        <section>
          <h2 style={{ fontSize: 18, margin: "0 0 4px" }}>{t.s1}</h2>
          <p className="z-sub" style={{ marginBottom: 12 }}>{products.length ? t.s1sub : t.noProducts}</p>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <button type="button" onClick={() => setAdding(true)} className="z-card" style={{ minHeight: 150, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, borderStyle: "dashed", borderColor: "var(--z-primary)", color: "var(--z-primary)", cursor: "pointer", font: "700 15px var(--z-font)" }}>
              <Icon name="camera" size={34} /> {t.newProduct}
            </button>
            {products.map((p) => (
              <button key={p.id} type="button" onClick={() => { setProductId(p.id); proceed(p.id); }} aria-pressed={p.id === productId} className="z-card" style={{ padding: 0, overflow: "hidden", cursor: "pointer", textAlign: "start", borderColor: p.id === productId ? "var(--z-primary)" : "var(--z-line)", borderWidth: p.id === productId ? 2 : 1 }}>
                <div style={{ aspectRatio: "1/1", background: "var(--z-soft)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  {p.image_url ? <img src={p.image_url} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Icon name="image" size={30} style={{ color: "var(--z-muted)" }} />}
                </div>
                <div style={{ padding: "8px 10px", fontWeight: 700, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      {step === 0 && adding && (
        <section className="z-card">
          <h2 style={{ fontSize: 18, margin: "0 0 10px" }}>{t.newProduct}</h2>
          {op.pend && <PendingBanner restored={op.pend.restored} onContinue={op.continuePrevious} onNew={() => { op.startNew(upRef); setFormErr(""); }} />}
          <div style={{ aspectRatio: "4/3", borderRadius: 14, background: "var(--z-soft)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
            {preview ? <img src={preview} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} /> : <Icon name="camera" size={44} style={{ color: "var(--z-muted)" }} />}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 10 }}>
            <button type="button" className="z-btn z-btn-soft" onClick={() => camRef.current?.click()}><Icon name="camera" size={20} />{t.shot}</button>
            <button type="button" className="z-btn z-btn-soft" onClick={() => galRef.current?.click()}><Icon name="image" size={20} />{t.gallery}</button>
          </div>
          <input ref={camRef} type="file" accept="image/*" capture="environment" onChange={pickFile} hidden />
          <input ref={galRef} type="file" accept="image/*" onChange={pickFile} hidden />
          <label className="z-label" htmlFor="np-name">{t.name}</label>
          <input id="np-name" className="z-input" value={nName} onChange={(e) => setNName(e.target.value)} maxLength={80} />
          <label className="z-label" htmlFor="np-price">{t.price}</label>
          <input id="np-price" className="z-input" inputMode="decimal" value={nPrice} onChange={(e) => setNPrice(e.target.value)} maxLength={10} />
          <BarcodeField id="np-bar" value={nBar} onChange={setNBar} />
          <label className="z-label" htmlFor="np-desc">{t.descL}</label>
          <textarea id="np-desc" className="z-input" rows={3} value={nDesc} onChange={(e) => setNDesc(e.target.value)} maxLength={400} placeholder={t.descH} style={{ minHeight: 84, paddingTop: 10, resize: "vertical" }} />
          <div style={{ fontSize: 12, color: "var(--z-muted)", textAlign: "end" }} dir="ltr">{nDesc.length}/400</div>
          <div className="z-label">{t.activity}</div>
          <div className="z-scroll-x">
            {ACTIVITIES.map((a) => <button key={a.id} type="button" className="z-chip" aria-pressed={nAct === a.id} onClick={() => setNAct(a.id)}><Icon name={a.icon} size={16} />{isEn ? a.en : a.ar}</button>)}
          </div>
          {formErr && <div className="z-notice" role="alert" style={{ background: "#fef2f2", color: "#991b1b", marginTop: 10 }}>{formErr}</div>}
          <button type="button" className="z-btn" style={{ marginTop: 14 }} disabled={saving} onClick={saveProduct}>{saving ? t.saving : t.save}</button>
          <button type="button" className="z-btn z-btn-ghost" style={{ marginTop: 8 }} disabled={saving} onClick={() => { setAdding(false); setFormErr(""); }}>{t.cancel}</button>
        </section>
      )}

      {step >= 1 && product && (
        <div className="z-card" style={{ display: "flex", alignItems: "center", gap: 10, padding: 10, marginBottom: 14 }}>
          {product.image_url ? <img src={product.image_url} alt="" style={{ width: 52, height: 52, borderRadius: 10, objectFit: "cover" }} /> : <Icon name="image" size={28} />}
          <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{product.name}</div>
            <div className="z-sub" style={{ margin: 0, display: "flex", alignItems: "center", gap: 4 }}><Icon name={activityById(group).icon} size={14} />{isEn ? activityById(group).en : activityById(group).ar}</div></div>
          <button type="button" className="z-chip" onClick={() => setStep(0)}>{t.change}</button>
        </div>
      )}

      {step === 1 && (
        <section>
          <h2 style={{ fontSize: 18, margin: "0 0 10px" }}>{t.s2}</h2>
          {[["image", "image", t.img, t.imgD], ["video", "video", t.vid, t.vidD]].map(([id, icon, title, desc]) => (
            <button key={id} type="button" aria-pressed={type === id} onClick={() => { setType(id); setStep(2); }} className="z-card" style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", marginBottom: 10, cursor: "pointer", textAlign: "start", borderColor: type === id ? "var(--z-primary)" : "var(--z-line)", borderWidth: type === id ? 2 : 1 }}>
              <span style={{ width: 48, height: 48, borderRadius: 14, background: "var(--z-soft)", color: "var(--z-primary)", display: "flex", alignItems: "center", justifyContent: "center" }}><Icon name={icon} size={26} /></span>
              <span style={{ flex: 1 }}><span style={{ display: "block", fontWeight: 800, fontSize: 16 }}>{title}</span><span className="z-sub" style={{ display: "block" }}>{desc}</span><span style={{ display: "block", fontSize: 12, color: "var(--z-primary)", fontWeight: 700, marginTop: 2 }}>{t.free}</span></span>
              <Icon name={isEn ? "chevR" : "chevL"} size={20} style={{ color: "var(--z-muted)" }} />
            </button>
          ))}
          {caps.paid_ai && (
            <Link href={`/marketing?product=${productId}`} className="z-card" style={{ display: "flex", alignItems: "center", gap: 12, textDecoration: "none", color: "inherit", marginBottom: 10 }}>
              <span style={{ width: 48, height: 48, borderRadius: 14, background: "var(--z-soft)", color: "var(--z-primary)", display: "flex", alignItems: "center", justifyContent: "center" }}><Icon name="spark" size={26} /></span>
              <span style={{ flex: 1 }}><span style={{ display: "block", fontWeight: 800, fontSize: 16 }}>{t.ai}</span><span className="z-sub" style={{ display: "block" }}>{t.aiD}</span></span>
            </Link>
          )}
          {back}
        </section>
      )}

      {step === 2 && (
        <section>
          <h2 style={{ fontSize: 18, margin: "0 0 2px" }}>{t.s3}</h2>
          <p className="z-sub" style={{ marginBottom: 10 }}>{t.s3sub} {isEn ? activityById(group).en : activityById(group).ar}</p>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            {["auto", ...sceneIds].map((id) => {
              const sc = SCENES[id]; const on = scene === id;
              const bg = sc ? `linear-gradient(160deg, ${sc.colors.wall[0]}, ${sc.colors.wall[1]} 60%, ${sc.colors.floor[0]})` : "linear-gradient(160deg,#0E5A3F,#D9AE45)";
              return (
                <button key={id} type="button" aria-pressed={on} onClick={() => setScene(id)} style={{ padding: 0, border: on ? "3px solid var(--z-primary)" : "1px solid var(--z-line)", borderRadius: 16, overflow: "hidden", background: "#fff", cursor: "pointer", textAlign: "start" }}>
                  <div style={{ height: 92, background: bg, display: "flex", alignItems: "center", justifyContent: "center", color: sc ? sc.colors.accent : "#fff", position: "relative" }}>
                    <Icon name={id === "auto" ? "spark" : activityById(group).icon} size={34} />
                    {id === sceneIds[0] && <span style={{ position: "absolute", top: 6, insetInlineStart: 6, background: "var(--z-accent)", color: "#0C2A1E", fontSize: 10.5, fontWeight: 800, padding: "2px 8px", borderRadius: 999 }}>{isEn ? "Best match" : "الأنسب"}</span>}
                  </div>
                  <div style={{ padding: "8px 10px" }}><div style={{ fontWeight: 800, fontSize: 13.5 }}>{id === "auto" ? t.auto : isEn ? sc.en : sc.ar}</div><div className="z-sub" style={{ margin: 0, fontSize: 12 }}>{id === "auto" ? t.autoD : sc.family}</div></div>
                </button>
              );
            })}
          </div>
          <div className="z-label">{t.size}</div>
          <div style={{ display: "flex", gap: 8 }}>
            {[["1:1", t.f11, 22, 22], ["4:5", t.f45, 20, 25], ["9:16", t.f916, 16, 28]].map(([k, l, w, h]) => (
              <button key={k} type="button" className="z-chip" aria-pressed={format === k} onClick={() => setFormat(k)} style={{ flex: 1, justifyContent: "center", minHeight: 52, flexDirection: "column", gap: 2, padding: "6px 4px" }}>
                <span style={{ width: w, height: h, border: "2px solid currentColor", borderRadius: 3, display: "block" }} />
                <span style={{ fontSize: 12 }}>{k} · {l}</span>
              </button>
            ))}
          </div>
          <button type="button" className="z-btn" style={{ marginTop: 16 }} onClick={go}>{t.go}<Icon name={isEn ? "arrowR" : "arrowL"} size={20} /></button>
          {back}
        </section>
      )}
    </main>
  );
}
