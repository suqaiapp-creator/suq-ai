import "server-only";
import "server-only";
export const TEMPLATE_RESOLVER_VERSION = "1.2.0";
const MAX_LAYERS = 20;
const TEXT_SOURCES = new Set("product_name headline price_display discount_label call_to_action product_brand product_category product_description product_features product_specifications feature_1 feature_2 feature_3 manufacturer model_number country_of_origin size_or_volume warranty shop_name shop_phone shop_whatsapp shop_email shop_instagram shop_tiktok shop_snapchat shop_website shop_address shop_emirate shop_country shop_working_hours contact_display".split(" "));
const IMAGE_SOURCES = new Set(["product_image", "shop_logo"]);
const VISIBILITY_KEYS = new Set("show_brand show_description show_features show_specifications show_manufacturer show_model show_origin show_size show_warranty show_price show_shop_name show_shop_logo show_phone show_whatsapp show_email show_instagram show_tiktok show_snapchat show_website show_address show_working_hours show_call_to_action".split(" "));
const CUSTOMIZATION_KEYS = new Set(["headline", "call_to_action", "primary_color", "background_color", "language", "discount_label", ...VISIBILITY_KEYS]);
const RATIOS = {"1:1":[1,1],"4:5":[4,5],"9:16":[9,16],"16:9":[16,9]};
const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
function isObject(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
function normalizeText(v,max=500) {
  if(v==null) return "";
  if(typeof v!=="string") throw new Error("قيمة النص غير صالحة");
  const t=v.normalize("NFC").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g,"").trim();
  if(Array.from(t).length>max) throw new Error("النص أكبر من الحد المسموح");
  return t;
}
function optionalText(v,max=160) {
  if(typeof v!=="string") return "";
  const t=v.normalize("NFC").replace(/[\u0000-\u001F\u007F]/g," ").replace(/\s+/g," ").trim();
  return !t || Array.from(t).length>max || /^(null|undefined|unknown|n\/a|غير معروف|غير متوفر|غير محدد|لا توجد معلومات|غير متاح)$/i.test(t) ? "" : t;
}
function normalizeList(value,maxItems=3,maxItemLength=100) {
  const items=[];
  const add=v=>{const t=optionalText(v,maxItemLength);if(t && items.length<maxItems && !items.includes(t))items.push(t);};
  const detail=v=>optionalText(typeof v==="number"&&Number.isFinite(v)?String(v):v,80);
  if(Array.isArray(value)) {
    for(const item of value.slice(0,30)) {
      if(typeof item==="string") add(item);
      else if(isObject(item)) {const l=optionalText(item.label??item.name,50),d=detail(item.value);add(l&&d?`${l}: ${d}`:d||optionalText(item.text,100)||l);}
      if(items.length>=maxItems)break;
    }
  } else if(isObject(value)) {
    for(const [k,v] of Object.entries(value).slice(0,30)){const l=optionalText(k,50),d=detail(v);if(l&&d)add(`${l}: ${d}`);if(items.length>=maxItems)break;}
  } else if(typeof value==="string" && value.length<=20000) {
    const t=value.trim();
    if(t.startsWith("[")||t.startsWith("{")){try{const p=JSON.parse(t);if(Array.isArray(p)||isObject(p))return normalizeList(p,maxItems,maxItemLength);}catch{return items;}}
    for(const p of t.split(/[\n\r;؛•]+/).slice(0,30)){add(p.replace(/^\s*[-–—]\s*/,""));if(items.length>=maxItems)break;}
  }
  return items;
}
function normalizePhone(v){if(typeof v!=="string")return "";const t=v.trim().replace(/[٠-٩]/g,d=>String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[۰-۹]/g,d=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[\s().-]/g,"");return /^\+?\d{7,15}$/.test(t)?t:"";}
function normalizeEmail(v){const t=optionalText(v,120);return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)?t:"";}
function normalizeWebsite(v){const t=optionalText(v,160);if(!t)return "";try{const u=new URL(/^https?:\/\//i.test(t)?t:`https://${t}`);if(!["http:","https:"].includes(u.protocol)||u.username||u.password||!u.hostname.includes("."))return "";return optionalText(u.hostname+(u.pathname==="/"?"":u.pathname),120);}catch{return "";}}
function normalizeSocial(v){return optionalText(v,100);}
function validateColor(v){if(typeof v!=="string"||!/^#[0-9a-fA-F]{6}$/.test(v))throw new Error("لون القالب غير صالح");return v;}
function validateDimensions(w,h,f){if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>4096||h>4096||w*h>8294400)throw new Error("أبعاد القالب غير صالحة");if(!own(RATIOS,f))throw new Error("مقاس القالب غير مدعوم");const r=RATIOS[f];if(w*r[1]!==h*r[0])throw new Error("أبعاد القالب لا تطابق المقاس");}
function validatePosition(e,w,h){const p={left:e.left,top:e.top,width:e.width,height:e.height};if(!Object.values(p).every(Number.isInteger)||p.left<0||p.top<0||p.width<1||p.height<1||p.left+p.width>w||p.top+p.height>h)throw new Error("إحداثيات طبقة القالب غير صالحة");return p;}
function resolvePrice(price,currency){if(price==null||price==="")return "";if(!["number","string"].includes(typeof price)||typeof price==="string"&&!/^\d+(\.\d+)?$/.test(price.trim()))throw new Error("سعر المنتج غير صالح");const n=Number(price);if(!Number.isFinite(n)||n<0||n>1000000000)throw new Error("سعر المنتج غير صالح");if(typeof currency!=="string"||!/^[A-Z]{3}$/.test(currency))throw new Error("عملة المنتج غير صالحة");return `${new Intl.NumberFormat("en-US",{minimumFractionDigits:0,maximumFractionDigits:2}).format(n)} ${currency}`;}
function resolveCustomization(schema,defaults,customization){if(!isObject(customization))throw new Error("تخصيصات القالب غير صالحة");const values={...defaults};for(const [k,v] of Object.entries(customization)){if(!CUSTOMIZATION_KEYS.has(k)||!own(schema,k)||schema[k]!==true)throw new Error(`تخصيص غير مسموح: ${k}`);if(VISIBILITY_KEYS.has(k)&&typeof v!=="boolean")throw new Error(`إعداد ظهور غير صالح: ${k}`);values[k]=v;}for(const k of VISIBILITY_KEYS)if(values[k]!==undefined&&typeof values[k]!=="boolean")throw new Error(`إعداد ظهور غير صالح: ${k}`);return values;}
function resolveImage(buffer,required,key){if(buffer==null){if(required)throw new Error(`صورة مطلوبة غير متوفرة: ${key}`);return null;}if(!Buffer.isBuffer(buffer)||!buffer.length||buffer.length>20*1024*1024)throw new Error(`ملف صورة غير صالح: ${key}`);return buffer;}
function prepareAdvertisingSources({product,shop,values,customization,currency,language}){
  const visible=k=>values[k]!==false;
  const contactAllowed=k=>own(customization,k)&&customization[k]===true;
  const features=visible("show_features")?normalizeList(product.features,3,100):[];
  const specifications=visible("show_specifications")?normalizeList(product.specifications,3,100):[];
  const phone=contactAllowed("show_phone")?normalizePhone(shop.phone):"";
  const whatsapp=contactAllowed("show_whatsapp")?normalizePhone(shop.whatsapp):"";
  const contactParts=[];
  if(phone)contactParts.push(language==="ar"?`للتواصل: ${phone}`:`Call: ${phone}`);
  if(whatsapp)contactParts.push(language==="ar"?`واتساب: ${whatsapp}`:`WhatsApp: ${whatsapp}`);
  const addressAllowed=contactAllowed("show_address");
  return {
    product_name:normalizeText(product.name),headline:normalizeText(values.headline,160),price_display:visible("show_price")?resolvePrice(product.price,currency):"",discount_label:normalizeText(values.discount_label,40),
    call_to_action:visible("show_call_to_action")?normalizeText(values.call_to_action??(language==="ar"?"اطلب الآن":"Order Now"),80):"",
    product_brand:visible("show_brand")?optionalText(product.brand,80):"",product_category:optionalText(product.category,80),product_description:visible("show_description")?optionalText(product.description,240):"",product_features:features.join("\n"),product_specifications:specifications.join("\n"),feature_1:features[0]??"",feature_2:features[1]??"",feature_3:features[2]??"",
    manufacturer:visible("show_manufacturer")?optionalText(product.manufacturer,100):"",model_number:visible("show_model")?optionalText(product.model_number,80):"",country_of_origin:visible("show_origin")?optionalText(product.country_of_origin,80):"",size_or_volume:visible("show_size")?optionalText(product.size_or_volume,80):"",warranty:visible("show_warranty")?optionalText(product.warranty,120):"",
    shop_name:visible("show_shop_name")?optionalText(shop.name,100):"",shop_phone:phone,shop_whatsapp:whatsapp,shop_email:contactAllowed("show_email")?normalizeEmail(shop.email):"",shop_instagram:contactAllowed("show_instagram")?normalizeSocial(shop.instagram):"",shop_tiktok:contactAllowed("show_tiktok")?normalizeSocial(shop.tiktok):"",shop_snapchat:contactAllowed("show_snapchat")?normalizeSocial(shop.snapchat):"",shop_website:contactAllowed("show_website")?normalizeWebsite(shop.website):"",shop_address:addressAllowed?optionalText(shop.address,160):"",shop_emirate:addressAllowed?optionalText(shop.emirate,80):"",shop_country:addressAllowed?optionalText(shop.country,80):"",shop_working_hours:contactAllowed("show_working_hours")?optionalText(shop.working_hours,120):"",contact_display:contactParts.join(" | ")
  };
}
// Visual options: explicit allowlist matching Image Renderer 1.2.0.
function bounded(v,min,max){if(typeof v!=="number"||!Number.isFinite(v)||v<min||v>max)throw new Error("قيمة تأثير بصري غير صالحة");return v;}
function visualOptions(e,p,color){const o={};const shape=["rectangle","ellipse","gradient"].includes(e.type);const limit=Math.min(p.width,p.height)/2;
  if(e.opacity!==undefined)o.opacity=bounded(e.opacity,0,1);
  if(e.radius!==undefined&&(shape||e.type==="image"))o.radius=bounded(e.radius,0,limit);
  if(e.shadow!==undefined){const s=e.shadow;if(!isObject(s))throw new Error("إعداد الظل غير صالح");o.shadow={color:color(s.color??"#000000"),blur:bounded(s.blur??12,0,40),opacity:bounded(s.opacity??0.3,0,1),offsetX:bounded(s.offsetX??0,-128,128),offsetY:bounded(s.offsetY??8,-128,128)};if(!Number.isInteger(o.shadow.offsetX)||!Number.isInteger(o.shadow.offsetY))throw new Error("إزاحة الظل غير صالحة");}
  if(shape){if(e.shape!==undefined){if(!["rectangle","ellipse"].includes(e.shape))throw new Error("شكل غير مدعوم");o.shape=e.shape;}
    if(e.strokeWidth!==undefined)o.strokeWidth=bounded(e.strokeWidth,0,Math.min(32,limit));if(e.strokeColor!==undefined)o.strokeColor=color(e.strokeColor);
    if(e.gradient!==undefined){const g=e.gradient;if(!isObject(g)||!["linear","radial"].includes(g.type??"linear")||!Array.isArray(g.stops)||g.stops.length<2||g.stops.length>8)throw new Error("إعداد التدرج غير صالح");let last=-1;const stops=g.stops.map(s=>{if(!isObject(s))throw new Error("نقطة تدرج غير صالحة");const offset=bounded(s.offset,0,1);if(offset<last)throw new Error("ترتيب التدرج غير صالح");last=offset;return {offset,color:color(s.color),opacity:bounded(s.opacity??1,0,1)};});o.gradient={type:g.type??"linear",stops};for(const k of ["x1","y1","x2","y2","cx","cy"])if(g[k]!==undefined)o.gradient[k]=bounded(g[k],0,1);if(g.radius!==undefined)o.gradient.radius=bounded(g.radius,0.01,2);}
    if(e.type==="gradient"&&!o.gradient)throw new Error("إعداد التدرج مطلوب");
  }return o;
}
export function resolveImageTemplate({template,version,product,shop={},customization={},productImageBuffer=null,shopLogoBuffer=null}={}){
  if(![template,version,product,shop].every(isObject))throw new Error("بيانات القالب أو المنتج أو المتجر غير صالحة");
  if(template.template_type!=="image"||version.renderer!=="image")throw new Error("القالب ليس قالب صور");
  if(!template.id||!version.id||version.template_id!==template.id)throw new Error("إصدار القالب غير مطابق");
  if(shop.id&&product.shop_id&&shop.id!==product.shop_id)throw new Error("بيانات المتجر لا تطابق المنتج");
  if(version.schema_version!==1)throw new Error("إصدار بنية القالب غير مدعوم");
  const {width,height}=version,format=template.format;validateDimensions(width,height,format);
  const layout=version.layout_config??{},schema=version.customization_schema??{},defaults=version.default_values??{},settings=version.render_settings??{};
  if(![layout,schema,defaults,settings].every(isObject))throw new Error("إعدادات القالب غير صالحة");
  if(!Array.isArray(version.elements)||!version.elements.length||version.elements.length>MAX_LAYERS)throw new Error("طبقات القالب غير صالحة");
  const values=resolveCustomization(schema,defaults,customization),language=values.language??"ar";
  if(!["ar","en"].includes(language))throw new Error("لغة القالب غير مدعومة");
  const backgroundColor=validateColor(values.background_color??layout.background_color??"#FFFFFF"),defaultPrimaryColor=validateColor(defaults.primary_color??"#16A34A"),primaryColor=validateColor(values.primary_color??defaultPrimaryColor),currency=product.currency??defaults.currency??"AED";
  const sources=prepareAdvertisingSources({product,shop,values,customization,currency,language});
  const imageSources={product_image:productImageBuffer,shop_logo:values.show_shop_logo===false?null:shopLogoBuffer};
  const layers=[],skippedLayers=[],usedKeys=new Set(),renderedTextSources=new Set();
  function resolveColor(c){const original=validateColor(c);return original.toUpperCase()===defaultPrimaryColor.toUpperCase()?primaryColor:original;}
  for(const element of version.elements){
    if(!isObject(element))throw new Error("طبقة قالب غير صالحة");const key=element.key;
    if(typeof key!=="string"||!/^[a-zA-Z0-9_-]{1,120}$/.test(key)||usedKeys.has(key))throw new Error("معرف طبقة غير صالح أو مكرر");usedKeys.add(key);
    const position=validatePosition(element,width,height);
    if(element.required!==undefined&&typeof element.required!=="boolean")throw new Error("إعداد الطبقة المطلوبة غير صالح");
    if(element.visible_when!==undefined){if(!TEXT_SOURCES.has(element.visible_when))throw new Error("شرط ظهور الطبقة غير مدعوم");if(!sources[element.visible_when]){skippedLayers.push(key);continue;}}
    const effects=visualOptions(element,position,resolveColor);
    if(["rectangle","ellipse","gradient"].includes(element.type)){layers.push({type:element.type,...position,color:resolveColor(element.color??"#FFFFFF"),...effects});continue;}
    if(element.type==="image"){if(!IMAGE_SOURCES.has(element.source))throw new Error("مصدر الصورة غير مدعوم");const buffer=resolveImage(imageSources[element.source],element.required===true,key);if(!buffer){skippedLayers.push(key);continue;}const fit=element.fit??"contain";if(!["contain","cover"].includes(fit))throw new Error("طريقة تركيب الصورة غير مدعومة");layers.push({type:"image",...position,buffer,fit,...effects});continue;}
    if(element.type==="text"){if(!TEXT_SOURCES.has(element.source))throw new Error("مصدر النص غير مدعوم");const text=sources[element.source];if(!text){if(element.required===true)throw new Error(`نص مطلوب غير متوفر: ${key}`);skippedLayers.push(key);continue;}layers.push({type:"text",...position,text,fontSize:element.fontSize??48,fontWeight:element.fontWeight??"normal",color:resolveColor(element.color??"#111827"),language,align:element.align??"auto",verticalAlign:element.verticalAlign??"centre",...effects});renderedTextSources.add(element.source);continue;}
    throw new Error("نوع طبقة القالب غير مدعوم");
  }
  if(!layers.length)throw new Error("لا توجد طبقات قابلة للإنتاج");const outputFormat=settings.output_format??"png";if(!["png","jpeg","webp"].includes(outputFormat))throw new Error("صيغة الإخراج غير مدعومة");
  return {renderOptions:{width,height,format,backgroundColor,layers,outputFormat,quality:90},metadata:{resolver:"zahla-template-resolver",resolver_version:TEMPLATE_RESOLVER_VERSION,template_id:template.id,template_version_id:version.id,version_number:version.version_number,schema_version:version.schema_version,language,currency,original_layers_count:version.elements.length,resolved_layers_count:layers.length,skipped_layers:skippedLayers,rendered_text_sources:Array.from(renderedTextSources),shop_data_available:Boolean(shop.id),generation_mode:"template",openai_used:false,runway_used:false}};
}

export const TEMPLATE_RESOLVER_VERSION = "1.1.0";

const MAX_LAYERS = 20;

const TEXT_SOURCES = new Set([
  "product_name",
  "headline",
  "price_display",
  "discount_label",
  "call_to_action",

  // Product information
  "product_brand",
  "product_category",
  "product_description",
  "product_features",
  "product_specifications",
  "feature_1",
  "feature_2",
  "feature_3",
  "manufacturer",
  "model_number",
  "country_of_origin",
  "size_or_volume",
  "warranty",

  // Shop information
  "shop_name",
  "shop_phone",
  "shop_whatsapp",
  "shop_email",
  "shop_instagram",
  "shop_tiktok",
  "shop_snapchat",
  "shop_website",
  "shop_address",
  "shop_emirate",
  "shop_country",
  "shop_working_hours",
  "contact_display",
]);

const IMAGE_SOURCES = new Set([
  "product_image",
  "shop_logo",
]);

const VISIBILITY_KEYS = new Set([
  "show_brand",
  "show_description",
  "show_features",
  "show_specifications",
  "show_manufacturer",
  "show_model",
  "show_origin",
  "show_size",
  "show_warranty",
  "show_price",
  "show_shop_name",
  "show_shop_logo",
  "show_phone",
  "show_whatsapp",
  "show_email",
  "show_instagram",
  "show_tiktok",
  "show_snapchat",
  "show_website",
  "show_address",
  "show_working_hours",
]);

const CUSTOMIZATION_KEYS = new Set([
  "headline",
  "call_to_action",
  "primary_color",
  "background_color",
  "language",
  "discount_label",
  ...VISIBILITY_KEYS,
]);

const RATIOS = {
  "1:1": [1, 1],
  "4:5": [4, 5],
  "9:16": [9, 16],
  "16:9": [16, 9],
};

// =========================================================
// Basic validation
// =========================================================

function isObject(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function normalizeText(value, max = 500) {
  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value !== "string") {
    throw new Error("قيمة النص غير صالحة");
  }

  const text = value
    .normalize("NFC")
    .replace(
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g,
      ""
    )
    .trim();

  if (Array.from(text).length > max) {
    throw new Error("النص أكبر من الحد المسموح");
  }

  return text;
}

// =========================================================
// Optional advertising information
// =========================================================

function optionalText(value, max = 160) {
  if (typeof value !== "string") {
    return "";
  }

  const text = value
    .normalize("NFC")
    .replace(
      /[\u0000-\u001F\u007F]/g,
      " "
    )
    .replace(/\s+/g, " ")
    .trim();

  if (
    !text ||
    Array.from(text).length > max
  ) {
    return "";
  }

  if (
    /^(null|undefined|unknown|n\/a|غير معروف|غير متوفر|غير محدد|لا توجد معلومات|غير متاح)$/i
      .test(text)
  ) {
    return "";
  }

  return text;
}

function normalizeList(
  value,
  maxItems = 3,
  maxItemLength = 100
) {
  const items = [];

  function add(item) {
    if (items.length >= maxItems) {
      return;
    }

    const text = optionalText(
      item,
      maxItemLength
    );

    if (
      text &&
      !items.includes(text)
    ) {
      items.push(text);
    }
  }

  if (Array.isArray(value)) {
    for (const item of value.slice(0, 30)) {
      if (typeof item === "string") {
        add(item);
      } else if (isObject(item)) {
        const label = optionalText(
          item.label ?? item.name,
          50
        );

        const rawValue = item.value;

        const detail = optionalText(
          typeof rawValue === "number" &&
          Number.isFinite(rawValue)
            ? String(rawValue)
            : rawValue,
          80
        );

        if (label && detail) {
          add(`${label}: ${detail}`);
        } else {
          add(
            detail ||
            optionalText(item.text, 100) ||
            label
          );
        }
      }

      if (items.length >= maxItems) {
        break;
      }
    }

    return items;
  }

  if (isObject(value)) {
    for (
      const [key, detail]
      of Object.entries(value).slice(0, 30)
    ) {
      const label = optionalText(key, 50);

      const text = optionalText(
        typeof detail === "number" &&
        Number.isFinite(detail)
          ? String(detail)
          : detail,
        80
      );

      if (label && text) {
        add(`${label}: ${text}`);
      }

      if (items.length >= maxItems) {
        break;
      }
    }

    return items;
  }

  if (typeof value === "string") {
    if (value.length > 20000) {
      return items;
    }

    const trimmed = value.trim();

    if (
      trimmed.startsWith("[") ||
      trimmed.startsWith("{")
    ) {
      try {
        const parsed = JSON.parse(trimmed);

        if (
          Array.isArray(parsed) ||
          isObject(parsed)
        ) {
          return normalizeList(
            parsed,
            maxItems,
            maxItemLength
          );
        }
      } catch {
        // Invalid structured data is omitted.
        return items;
      }
    }

    for (
      const part of
      trimmed.split(/[\n\r;؛•]+/).slice(0, 30)
    ) {
      add(
        part.replace(
          /^\s*[-–—]\s*/,
          ""
        )
      );

      if (items.length >= maxItems) {
        break;
      }
    }
  }

  return items;
}

// =========================================================
// Contact information
// =========================================================

function normalizePhone(value) {
  if (typeof value !== "string") {
    return "";
  }

  const text = value
    .trim()
    .replace(
      /[٠-٩]/g,
      (digit) =>
        String("٠١٢٣٤٥٦٧٨٩".indexOf(digit))
    )
    .replace(
      /[۰-۹]/g,
      (digit) =>
        String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit))
    )
    .replace(/[\s().-]/g, "");

  if (!/^\+?\d{7,15}$/.test(text)) {
    return "";
  }

  return text;
}

function normalizeEmail(value) {
  const email = optionalText(value, 120);

  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return "";
  }

  return email;
}

function normalizeWebsite(value) {
  const text = optionalText(value, 160);

  if (!text) {
    return "";
  }

  try {
    const url = new URL(
      /^https?:\/\//i.test(text)
        ? text
        : `https://${text}`
    );

    if (
      !["http:", "https:"].includes(
        url.protocol
      ) ||
      url.username ||
      url.password ||
      !url.hostname.includes(".")
    ) {
      return "";
    }

    return optionalText(
      url.hostname +
      (
        url.pathname === "/"
          ? ""
          : url.pathname
      ),
      120
    );
  } catch {
    return "";
  }
}

function normalizeSocial(value) {
  return optionalText(value, 100);
}

// =========================================================
// Color and dimensions
// =========================================================

function validateColor(value) {
  if (
    typeof value !== "string" ||
    !/^#[0-9a-fA-F]{6}$/.test(value)
  ) {
    throw new Error("لون القالب غير صالح");
  }

  return value;
}

function validateDimensions(width, height, format) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > 4096 ||
    height > 4096 ||
    width * height > 8294400
  ) {
    throw new Error("أبعاد القالب غير صالحة");
  }

  if (
    !Object.prototype.hasOwnProperty.call(
      RATIOS,
      format
    )
  ) {
    throw new Error("مقاس القالب غير مدعوم");
  }

  const ratio = RATIOS[format];

  if (width * ratio[1] !== height * ratio[0]) {
    throw new Error("أبعاد القالب لا تطابق المقاس");
  }
}

function validatePosition(element, width, height) {
  const position = {
    left: element.left,
    top: element.top,
    width: element.width,
    height: element.height,
  };

  if (
    !Object.values(position).every(Number.isInteger) ||
    position.left < 0 ||
    position.top < 0 ||
    position.width < 1 ||
    position.height < 1 ||
    position.left + position.width > width ||
    position.top + position.height > height
  ) {
    throw new Error("إحداثيات طبقة القالب غير صالحة");
  }

  return position;
}

// =========================================================
// Price
// =========================================================

function resolvePrice(price, currency) {
  if (
    price === null ||
    price === undefined ||
    price === ""
  ) {
    return "";
  }

  if (
    typeof price !== "number" &&
    typeof price !== "string"
  ) {
    throw new Error("سعر المنتج غير صالح");
  }

  if (
    typeof price === "string" &&
    !/^\d+(\.\d+)?$/.test(price.trim())
  ) {
    throw new Error("سعر المنتج غير صالح");
  }

  const amount = Number(price);

  if (
    !Number.isFinite(amount) ||
    amount < 0 ||
    amount > 1000000000
  ) {
    throw new Error("سعر المنتج غير صالح");
  }

  if (
    typeof currency !== "string" ||
    !/^[A-Z]{3}$/.test(currency)
  ) {
    throw new Error("عملة المنتج غير صالحة");
  }

  const formatted = new Intl.NumberFormat(
    "en-US",
    {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }
  ).format(amount);

  return `${formatted} ${currency}`;
}

// =========================================================
// Customization
// =========================================================

function resolveCustomization(
  schema,
  defaults,
  customization
) {
  if (!isObject(customization)) {
    throw new Error("تخصيصات القالب غير صالحة");
  }

  const values = {
    ...defaults,
  };

  for (
    const [key, value]
    of Object.entries(customization)
  ) {
    if (
      !CUSTOMIZATION_KEYS.has(key) ||
      schema[key] !== true
    ) {
      throw new Error(
        `تخصيص غير مسموح: ${key}`
      );
    }

    if (
      VISIBILITY_KEYS.has(key) &&
      typeof value !== "boolean"
    ) {
      throw new Error(
        `إعداد ظهور غير صالح: ${key}`
      );
    }

    values[key] = value;
  }

  for (const key of VISIBILITY_KEYS) {
    if (
      values[key] !== undefined &&
      typeof values[key] !== "boolean"
    ) {
      throw new Error(
        `إعداد ظهور غير صالح: ${key}`
      );
    }
  }

  return values;
}

// =========================================================
// Image buffers
// =========================================================

function resolveImage(buffer, required, key) {
  if (buffer === null || buffer === undefined) {
    if (required) {
      throw new Error(
        `صورة مطلوبة غير متوفرة: ${key}`
      );
    }

    return null;
  }

  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length === 0 ||
    buffer.length > 20 * 1024 * 1024
  ) {
    throw new Error(
      `ملف صورة غير صالح: ${key}`
    );
  }

  return buffer;
}

// =========================================================
// Prepare professional advertising data
// =========================================================

function prepareAdvertisingSources({
  product,
  shop,
  values,
  customization,
  currency,
  language,
}) {
  function visible(key) {
    return values[key] !== false;
  }

  // Contact information requires explicit selection.
  // Template defaults alone cannot publish contact data.
  function contactAllowed(key) {
    return (
      Object.prototype.hasOwnProperty.call(
        customization,
        key
      ) &&
      customization[key] === true
    );
  }

  const features = visible("show_features")
    ? normalizeList(product.features, 3, 100)
    : [];

  const specifications =
    visible("show_specifications")
      ? normalizeList(
          product.specifications,
          3,
          100
        )
      : [];

  const phone = contactAllowed("show_phone")
    ? normalizePhone(shop.phone)
    : "";

  const whatsapp =
    contactAllowed("show_whatsapp")
      ? normalizePhone(shop.whatsapp)
      : "";

  const contactParts = [];

  if (phone) {
    contactParts.push(
      language === "ar"
        ? `للتواصل: ${phone}`
        : `Call: ${phone}`
    );
  }

  if (whatsapp) {
    contactParts.push(
      language === "ar"
        ? `واتساب: ${whatsapp}`
        : `WhatsApp: ${whatsapp}`
    );
  }

  const addressAllowed =
    contactAllowed("show_address");

  return {
    // Existing template sources

    product_name: normalizeText(
      product.name
    ),

    headline: normalizeText(
      values.headline,
      160
    ),

    price_display: visible("show_price")
      ? resolvePrice(product.price, currency)
      : "",

    discount_label: normalizeText(
      values.discount_label,
      40
    ),

    call_to_action: normalizeText(
      values.call_to_action ??
      (
        language === "ar"
          ? "اطلب الآن"
          : "Order Now"
      ),
      80
    ),

    // Product details

    product_brand: visible("show_brand")
      ? optionalText(product.brand, 80)
      : "",

    product_category: optionalText(
      product.category,
      80
    ),

    product_description:
      visible("show_description")
        ? optionalText(
            product.description,
            240
          )
        : "",

    product_features:
      features.join("\n"),

    product_specifications:
      specifications.join("\n"),

    feature_1: features[0] ?? "",
    feature_2: features[1] ?? "",
    feature_3: features[2] ?? "",

    manufacturer:
      visible("show_manufacturer")
        ? optionalText(
            product.manufacturer,
            100
          )
        : "",

    model_number: visible("show_model")
      ? optionalText(
          product.model_number,
          80
        )
      : "",

    country_of_origin:
      visible("show_origin")
        ? optionalText(
            product.country_of_origin,
            80
          )
        : "",

    size_or_volume:
      visible("show_size")
        ? optionalText(
            product.size_or_volume,
            80
          )
        : "",

    warranty: visible("show_warranty")
      ? optionalText(
          product.warranty,
          120
        )
      : "",

    // Shop details

    shop_name: visible("show_shop_name")
      ? optionalText(shop.name, 100)
      : "",

    shop_phone: phone,

    shop_whatsapp: whatsapp,

    shop_email: contactAllowed("show_email")
      ? normalizeEmail(shop.email)
      : "",

    shop_instagram:
      contactAllowed("show_instagram")
        ? normalizeSocial(shop.instagram)
        : "",

    shop_tiktok:
      contactAllowed("show_tiktok")
        ? normalizeSocial(shop.tiktok)
        : "",

    shop_snapchat:
      contactAllowed("show_snapchat")
        ? normalizeSocial(shop.snapchat)
        : "",

    shop_website:
      contactAllowed("show_website")
        ? normalizeWebsite(shop.website)
        : "",

    shop_address: addressAllowed
      ? optionalText(shop.address, 160)
      : "",

    shop_emirate: addressAllowed
      ? optionalText(shop.emirate, 80)
      : "",

    shop_country: addressAllowed
      ? optionalText(shop.country, 80)
      : "",

    shop_working_hours:
      contactAllowed("show_working_hours")
        ? optionalText(
            shop.working_hours,
            120
          )
        : "",

    contact_display:
      contactParts.join(" | "),
  };
}

// =========================================================
// Main template resolver
// =========================================================

export function resolveImageTemplate({
  template,
  version,
  product,
  shop = {},
  customization = {},
  productImageBuffer = null,
  shopLogoBuffer = null,
} = {}) {
  if (
    !isObject(template) ||
    !isObject(version) ||
    !isObject(product) ||
    !isObject(shop)
  ) {
    throw new Error(
      "بيانات القالب أو المنتج أو المتجر غير صالحة"
    );
  }

  if (
    template.template_type !== "image" ||
    version.renderer !== "image"
  ) {
    throw new Error("القالب ليس قالب صور");
  }

  if (
    !template.id ||
    !version.id ||
    version.template_id !== template.id
  ) {
    throw new Error("إصدار القالب غير مطابق");
  }

  if (
    shop.id &&
    product.shop_id &&
    shop.id !== product.shop_id
  ) {
    throw new Error(
      "بيانات المتجر لا تطابق المنتج"
    );
  }

  if (version.schema_version !== 1) {
    throw new Error(
      "إصدار بنية القالب غير مدعوم"
    );
  }

  const width = version.width;
  const height = version.height;
  const format = template.format;

  validateDimensions(
    width,
    height,
    format
  );

  const layout =
    version.layout_config ?? {};

  const schema =
    version.customization_schema ?? {};

  const defaults =
    version.default_values ?? {};

  const settings =
    version.render_settings ?? {};

  if (
    ![layout, schema, defaults, settings]
      .every(isObject)
  ) {
    throw new Error(
      "إعدادات القالب غير صالحة"
    );
  }

  if (
    !Array.isArray(version.elements) ||
    version.elements.length === 0 ||
    version.elements.length > MAX_LAYERS
  ) {
    throw new Error(
      "طبقات القالب غير صالحة"
    );
  }

  const values = resolveCustomization(
    schema,
    defaults,
    customization
  );

  const language =
    values.language ?? "ar";

  if (!["ar", "en"].includes(language)) {
    throw new Error(
      "لغة القالب غير مدعومة"
    );
  }

  const backgroundColor = validateColor(
    values.background_color ??
    layout.background_color ??
    "#FFFFFF"
  );

  const defaultPrimaryColor = validateColor(
    defaults.primary_color ?? "#16A34A"
  );

  const primaryColor = validateColor(
    values.primary_color ??
    defaultPrimaryColor
  );

  const currency =
    product.currency ??
    defaults.currency ??
    "AED";

  // =======================================================
  // Resolve advertising information
  // =======================================================

  const sources = prepareAdvertisingSources({
    product,
    shop,
    values,
    customization,
    currency,
    language,
  });

  const imageSources = {
    product_image: productImageBuffer,

    shop_logo:
      values.show_shop_logo === false
        ? null
        : shopLogoBuffer,
  };

  const layers = [];

  const skippedLayers = [];

  const usedKeys = new Set();

  const renderedTextSources = new Set();

  function resolveColor(color) {
    const original = validateColor(color);

    if (
      original.toUpperCase() ===
      defaultPrimaryColor.toUpperCase()
    ) {
      return primaryColor;
    }

    return original;
  }

  // =======================================================
  // Resolve template layers
  // =======================================================

  for (const element of version.elements) {
    if (!isObject(element)) {
      throw new Error(
        "طبقة قالب غير صالحة"
      );
    }

    const key = element.key;

    if (
      typeof key !== "string" ||
      !/^[a-zA-Z0-9_-]{1,120}$/.test(key) ||
      usedKeys.has(key)
    ) {
      throw new Error(
        "معرف طبقة غير صالح أو مكرر"
      );
    }

    usedKeys.add(key);

    const position = validatePosition(
      element,
      width,
      height
    );

    if (
      element.required !== undefined &&
      typeof element.required !== "boolean"
    ) {
      throw new Error(
        "إعداد الطبقة المطلوبة غير صالح"
      );
    }

    // Conditional layer visibility

    if (
      element.visible_when !== undefined
    ) {
      if (
        !TEXT_SOURCES.has(
          element.visible_when
        )
      ) {
        throw new Error(
          "شرط ظهور الطبقة غير مدعوم"
        );
      }

      if (!sources[element.visible_when]) {
        skippedLayers.push(key);
        continue;
      }
    }

    // Rectangle layer

    if (element.type === "rectangle") {
      layers.push({
        type: "rectangle",
        ...position,

        color: resolveColor(
          element.color ?? "#FFFFFF"
        ),
      });

      continue;
    }

    // Image layer

    if (element.type === "image") {
      if (
        !IMAGE_SOURCES.has(element.source)
      ) {
        throw new Error(
          "مصدر الصورة غير مدعوم"
        );
      }

      const buffer = resolveImage(
        imageSources[element.source],
        element.required === true,
        key
      );

      if (!buffer) {
        skippedLayers.push(key);
        continue;
      }

      const fit =
        element.fit ?? "contain";

      if (
        !["contain", "cover"].includes(fit)
      ) {
        throw new Error(
          "طريقة تركيب الصورة غير مدعومة"
        );
      }

      layers.push({
        type: "image",
        ...position,
        buffer,
        fit,
      });

      continue;
    }

    // Text layer

    if (element.type === "text") {
      if (
        !TEXT_SOURCES.has(element.source)
      ) {
        throw new Error(
          "مصدر النص غير مدعوم"
        );
      }

      const text = sources[element.source];

      if (!text) {
        if (element.required === true) {
          throw new Error(
            `نص مطلوب غير متوفر: ${key}`
          );
        }

        skippedLayers.push(key);
        continue;
      }

      layers.push({
        type: "text",
        ...position,

        text,

        fontSize:
          element.fontSize ?? 48,

        fontWeight:
          element.fontWeight ?? "normal",

        color: resolveColor(
          element.color ?? "#111827"
        ),

        language,

        align:
          element.align ?? "auto",

        verticalAlign:
          element.verticalAlign ?? "centre",
      });

      renderedTextSources.add(
        element.source
      );

      continue;
    }

    throw new Error(
      "نوع طبقة القالب غير مدعوم"
    );
  }

  // =======================================================
  // Validate output
  // =======================================================

  if (layers.length === 0) {
    throw new Error(
      "لا توجد طبقات قابلة للإنتاج"
    );
  }

  const outputFormat =
    settings.output_format ?? "png";

  if (
    !["png", "jpeg", "webp"].includes(
      outputFormat
    )
  ) {
    throw new Error(
      "صيغة الإخراج غير مدعومة"
    );
  }

  // =======================================================
  // Final result
  // =======================================================

  return {
    renderOptions: {
      width,
      height,
      format,
      backgroundColor,
      layers,
      outputFormat,
      quality: 90,
    },

    metadata: {
      resolver:
        "zahla-template-resolver",

      resolver_version:
        TEMPLATE_RESOLVER_VERSION,

      template_id:
        template.id,

      template_version_id:
        version.id,

      version_number:
        version.version_number,

      schema_version:
        version.schema_version,

      language,
      currency,

      original_layers_count:
        version.elements.length,

      resolved_layers_count:
        layers.length,

      skipped_layers:
        skippedLayers,

      rendered_text_sources:
        Array.from(renderedTextSources),

      shop_data_available:
        Boolean(shop.id),

      generation_mode:
        "template",

      openai_used: false,

      runway_used: false,
    },
  };
}
