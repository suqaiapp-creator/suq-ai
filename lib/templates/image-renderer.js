import "server-only";
import sharp from "sharp";
import { renderTemplateText, TEXT_RENDERER_VERSION } from "./text-renderer";

export const IMAGE_RENDERER_VERSION = "1.3.0";
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_INPUT_PIXELS = 25000000;
const MAX_OUTPUT_PIXELS = 8294400;
const MAX_TOTAL_LAYER_PIXELS = 25000000;
const SUPPORTED_FORMATS = new Set(["jpeg", "png", "webp"]);
const SUPPORTED_RATIOS = { "1:1": [1,1], "4:5": [4,5], "9:16": [9,16], "16:9": [16,9] };
const STUDIO_TYPES = new Set(["studio_background", "studio_light", "contact_shadow", "pedestal"]);

function validateInteger(value, name, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`قيمة ${name} غير صالحة`);
  return value;
}
function validateColor(value, fallback = "#FFFFFF") {
  const color = value ?? fallback;
  if (typeof color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(color)) throw new Error("لون غير صالح");
  return color;
}
function number(value, min, max) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) throw new Error("قيمة تأثير بصري غير صالحة");
  return value;
}
function object(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("إعداد تأثير غير صالح");
  return value;
}
function validateCanvas(width, height, format) {
  validateInteger(width, "العرض", 1, 4096);
  validateInteger(height, "الارتفاع", 1, 4096);
  if (width * height > MAX_OUTPUT_PIXELS) throw new Error("مساحة التصميم أكبر من الحد المسموح");
  if (typeof format !== "string" || !Object.prototype.hasOwnProperty.call(SUPPORTED_RATIOS, format)) throw new Error("مقاس التصميم غير مدعوم");
  const ratio = SUPPORTED_RATIOS[format];
  if (width * ratio[1] !== height * ratio[0]) throw new Error("أبعاد التصميم لا تطابق المقاس");
}
async function validateImage(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_IMAGE_BYTES) throw new Error("ملف الصورة غير صالح أو كبير الحجم");
  const metadata = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" }).metadata();
  if (!SUPPORTED_FORMATS.has(metadata.format)) throw new Error("نوع الصورة غير مدعوم");
  if (!metadata.width || !metadata.height || metadata.width * metadata.height > MAX_INPUT_PIXELS) throw new Error("أبعاد الصورة غير صالحة");
  if ((metadata.pages || 1) > 1) throw new Error("الصور المتحركة غير مدعومة");
}
async function prepareImage(buffer, width, height, fit) {
  await validateImage(buffer);
  return sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" }).rotate().resize({ width, height, fit, position: "centre", background: { r:0,g:0,b:0,alpha:0 } }).ensureAlpha().png().toBuffer();
}
function validateLayer(layer, width, height) {
  object(layer);
  const left = validateInteger(layer.left, "موضع الطبقة الأفقي", 0, width-1);
  const top = validateInteger(layer.top, "موضع الطبقة العمودي", 0, height-1);
  const w = validateInteger(layer.width, "عرض الطبقة", 1, width);
  const h = validateInteger(layer.height, "ارتفاع الطبقة", 1, height);
  if (left+w > width || top+h > height) throw new Error("الطبقة خارج حدود التصميم");
  return {left,top,width:w,height:h};
}
// Only internally constructed SVG with validated numeric and color values.
function svg(w,h,body) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`);
}
function radiusFor(layer,w,h) {
  return number(layer.radius ?? 0,0,Math.min(w,h)/2);
}
function shapeMarkup(shape,w,h,r,fill,stroke="none",sw=0) {
  const inset=sw/2;
  const attrs=`fill="${fill}" stroke="${stroke}" stroke-width="${sw}"`;
  if(shape==="ellipse") return `<ellipse cx="${w/2}" cy="${h/2}" rx="${w/2-inset}" ry="${h/2-inset}" ${attrs}/>`;
  if(shape!=="rectangle") throw new Error("شكل غير مدعوم");
  return `<rect x="${inset}" y="${inset}" width="${w-sw}" height="${h-sw}" rx="${Math.max(0,r-inset)}" ${attrs}/>`;
}
function gradientMarkup(config) {
  object(config);
  const type=config.type ?? "linear";
  if(!["linear","radial"].includes(type)) throw new Error("تدرج غير مدعوم");
  if(!Array.isArray(config.stops)||config.stops.length<2||config.stops.length>8) throw new Error("نقاط التدرج غير صالحة");
  let previous=-1;
  const stops=config.stops.map(s=>{
    object(s); const offset=number(s.offset,0,1);
    if(offset<previous) throw new Error("ترتيب التدرج غير صالح"); previous=offset;
    return `<stop offset="${offset*100}%" stop-color="${validateColor(s.color)}" stop-opacity="${number(s.opacity??1,0,1)}"/>`;
  }).join("");
  if(type==="radial") return `<radialGradient id="g" cx="${number(config.cx??0.5,0,1)*100}%" cy="${number(config.cy??0.5,0,1)*100}%" r="${number(config.radius??0.5,0.01,2)*100}%">${stops}</radialGradient>`;
  return `<linearGradient id="g" x1="${number(config.x1??0,0,1)*100}%" y1="${number(config.y1??0,0,1)*100}%" x2="${number(config.x2??1,0,1)*100}%" y2="${number(config.y2??1,0,1)*100}%">${stops}</linearGradient>`;
}
async function shapeLayer(layer,w,h) {
  const shape=layer.type==="ellipse"?"ellipse":(layer.shape??"rectangle");
  const radius=radiusFor(layer,w,h);
  const gradient=layer.gradient;
  if(layer.type==="gradient" && !gradient) throw new Error("إعداد التدرج مطلوب");
  const fill=gradient?"url(#g)":validateColor(layer.color);
  const defs=gradient?`<defs>${gradientMarkup(gradient)}</defs>`:"";
  const strokeWidth=number(layer.strokeWidth??0,0,Math.min(32,Math.min(w,h)/2));
  const stroke=strokeWidth?validateColor(layer.strokeColor,"#FFFFFF"):"none";
  return sharp(svg(w,h,defs+shapeMarkup(shape,w,h,radius,fill,stroke,strokeWidth))).png().toBuffer();
}
async function opacityBuffer(buffer,opacity) {
  if(opacity===1) return buffer;
  const {data,info}=await sharp(buffer).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  for(let i=3;i<data.length;i+=info.channels) data[i]=Math.round(data[i]*opacity);
  return sharp(data,{raw:{width:info.width,height:info.height,channels:info.channels}}).png().toBuffer();
}
async function roundedImage(buffer,w,h,radius) {
  if(!radius) return buffer;
  const mask=svg(w,h,shapeMarkup("rectangle",w,h,radius,"#FFFFFF"));
  return sharp(buffer).composite([{input:mask,blend:"dest-in"}]).png().toBuffer();
}
// Shadow is clipped to its declared layer box; reserve padding in the layout.
async function shadowBuffer(buffer,w,h,config) {
  object(config);
  const blur=number(config.blur??12,0,40);
  const dx=validateInteger(config.offsetX??0,"إزاحة الظل",-128,128);
  const dy=validateInteger(config.offsetY??8,"إزاحة الظل",-128,128);
  const opacity=number(config.opacity??0.3,0,1);
  const color=validateColor(config.color,"#000000");
  const {data,info}=await sharp(buffer).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  if(info.width!==w||info.height!==h||info.channels!==4) throw new Error("أبعاد الظل غير صالحة");
  const raw=Buffer.alloc(w*h*4);
  const r=parseInt(color.slice(1,3),16),g=parseInt(color.slice(3,5),16),b=parseInt(color.slice(5,7),16);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const sx=x-dx,sy=y-dy,i=(y*w+x)*4;
    raw[i]=r;raw[i+1]=g;raw[i+2]=b;
    if(sx>=0&&sx<w&&sy>=0&&sy<h) raw[i+3]=Math.round(data[(sy*w+sx)*4+3]*opacity);
  }
  let p=sharp(raw,{raw:{width:w,height:h,channels:4}});
  if(blur>=0.3) p=p.blur(blur);
  const shadow=await p.png().toBuffer();
  return sharp(shadow).composite([{input:buffer,left:0,top:0}]).png().toBuffer();
}

// =========================================================
// ZAHLA PROFESSIONAL STUDIO LAYERS — opt-in, layout driven.
// No changes to existing V1–V3 layer behavior or product RGB.
// All effect inputs are bounded numbers, hex colors or fixed enums.
// =========================================================
function mixColor(a,b,t) {
  const channel=i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,"0");
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}
function studioOptions(layer) {
  return object(layer.studio ?? {});
}
// Seamless wall-to-floor shading derived from the selected color.
function studioBackgroundMarkup(layer,w,h,background) {
  const c=studioOptions(layer);
  const base=validateColor(layer.color,background);
  const floor=number(c.floorPosition??0.72,0.45,0.95);
  const depth=number(c.depth??0.18,0,0.45);
  const light=number(c.lightStrength??0.18,0,0.55);
  const cx=number(c.lightX??0.45,0,1);
  const cy=number(c.lightY??0.32,0,1);
  const wallTop=mixColor(base,"#000000",depth*0.55);
  const floorColor=mixColor(base,"#000000",depth*0.35);
  const bottom=mixColor(base,"#FFFFFF",light*0.35);
  return `<defs><linearGradient id="wall" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
    <stop offset="0" stop-color="${wallTop}"/><stop offset="${Math.max(0,floor-0.17)}" stop-color="${base}"/>
    <stop offset="${floor}" stop-color="${floorColor}"/><stop offset="1" stop-color="${bottom}"/>
    </linearGradient><radialGradient id="glow" cx="${cx}" cy="${cy}" r="0.76"><stop offset="0" stop-color="#FFFFFF" stop-opacity="${light}"/><stop offset="0.55" stop-color="#FFFFFF" stop-opacity="${light*0.32}"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></radialGradient></defs>
    <rect width="${w}" height="${h}" fill="url(#wall)"/><rect width="${w}" height="${h}" fill="url(#glow)"/>`;
}
// Light overlay: place before the product layer, never over product artwork by default.
function studioLightMarkup(layer,w,h) {
  const c=studioOptions(layer);
  const color=validateColor(layer.color,"#FFFFFF");
  const strength=number(c.strength??0.24,0,1);
  const cx=number(c.cx??0.5,0,1),cy=number(c.cy??0.5,0,1);
  const radius=number(c.radius??0.5,0.05,1.5);
  return `<defs><radialGradient id="light" cx="${cx}" cy="${cy}" r="${radius}"><stop offset="0" stop-color="${color}" stop-opacity="${strength}"/><stop offset="0.45" stop-color="${color}" stop-opacity="${strength*0.45}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs><rect width="${w}" height="${h}" fill="url(#light)"/>`;
}
// Two soft elliptical gradients. Layout positions the shadow at the product base.
// Not a physically calculated shadow or a product silhouette.
function contactShadowMarkup(layer,w,h) {
  const c=studioOptions(layer);
  const color=validateColor(layer.color,"#000000");
  const ambient=number(c.ambientOpacity??0.18,0,0.75);
  const contact=number(c.contactOpacity??0.30,0,0.85);
  const cx=number(c.cx??0.5,0.25,0.75)*w;
  const cy=number(c.cy??0.5,0.25,0.75)*h;
  const rx=Math.min(cx,w-cx)*number(c.spread??0.96,0.1,1);
  const ry=Math.min(cy,h-cy)*0.96;
  const narrow=number(c.contactWidth??0.65,0.15,1);
  const thin=number(c.contactHeight??0.40,0.12,0.8);
  return `<defs><radialGradient id="ambient"><stop offset="0" stop-color="${color}" stop-opacity="${ambient}"/><stop offset="0.5" stop-color="${color}" stop-opacity="${ambient*0.5}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient><radialGradient id="contact"><stop offset="0" stop-color="${color}" stop-opacity="${contact}"/><stop offset="0.55" stop-color="${color}" stop-opacity="${contact*0.38}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs>
    <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#ambient)"/><ellipse cx="${cx}" cy="${cy}" rx="${rx*narrow}" ry="${ry*thin}" fill="url(#contact)"/>`;
}
// Cylindrical or rectangular presentation stand, built from shaded geometry.
// Product and stand positions are controlled by the template, not inferred.
function pedestalMarkup(layer,w,h,background) {
  const c=studioOptions(layer);
  const kind=c.kind??"cylinder";
  if(!["cylinder","block"].includes(kind)) throw new Error("نوع منصة العرض غير مدعوم");
  const base=validateColor(layer.color,background);
  const depth=number(c.depth??0.24,0,0.55);
  const topLight=number(c.topLight??0.22,0,0.6);
  const surface=number(c.surfaceHeight??0.32,0.15,0.55);
  const left=w*0.035,right=w*0.965,mid=w/2,rx=(right-left)/2;
  const top=h*0.035,ry=h*surface/2,cy=top+ry,bottom=h*0.965-ry;
  const topColor=mixColor(base,"#FFFFFF",topLight);
  const lightColor=mixColor(base,"#FFFFFF",topLight*0.5);
  const darkColor=mixColor(base,"#000000",depth);
  const defs=`<defs><linearGradient id="face" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${darkColor}"/><stop offset="0.30" stop-color="${lightColor}"/><stop offset="0.65" stop-color="${base}"/><stop offset="1" stop-color="${darkColor}"/></linearGradient><linearGradient id="surface" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${topColor}"/><stop offset="1" stop-color="${lightColor}"/></linearGradient></defs>`;
  if(kind==="cylinder") return defs+`<path d="M ${left} ${cy} L ${left} ${bottom} A ${rx} ${ry} 0 0 0 ${right} ${bottom} L ${right} ${cy} Z" fill="url(#face)"/><ellipse cx="${mid}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#surface)"/>`;
  const inset=w*0.10,yFront=top+2*ry,x1=left+inset,x2=right-inset,yBottom=h*0.965;
  return defs+`<path d="M ${left} ${yFront} H ${right} V ${yBottom} H ${left} Z" fill="url(#face)"/><path d="M ${x1} ${top} H ${x2} L ${right} ${yFront} H ${left} Z" fill="url(#surface)"/>`;
}
async function studioLayer(layer,w,h,background) {
  let markup;
  switch(layer.type) {
    case "studio_background": markup=studioBackgroundMarkup(layer,w,h,background); break;
    case "studio_light": markup=studioLightMarkup(layer,w,h); break;
    case "contact_shadow": markup=contactShadowMarkup(layer,w,h); break;
    case "pedestal": markup=pedestalMarkup(layer,w,h,background); break;
    default: throw new Error("نوع تأثير الاستوديو غير مدعوم");
  }
  return sharp(svg(w,h,markup)).png().toBuffer();
}

export async function renderTemplateImage({width=1080,height=1080,format="1:1",backgroundColor="#FFFFFF",layers=[],outputFormat="png",quality=90,maxLayers=20}={}) {
  const startedAt=Date.now();
  validateCanvas(width,height,format);
  const background=validateColor(backgroundColor);
  if(!Number.isInteger(maxLayers)||maxLayers<1||maxLayers>40) throw new Error("حد الطبقات غير صالح");
  if(!Array.isArray(layers)||layers.length>maxLayers) throw new Error("عدد طبقات التصميم غير صالح");
  if(!SUPPORTED_FORMATS.has(outputFormat)) throw new Error("صيغة الإخراج غير مدعومة");
  validateInteger(quality,"جودة الصورة",1,100);
  const composites=[],textLayersMetadata=[],studioLayersMetadata=[];
  const layerStatistics={image:0,rectangle:0,text:0};
  let totalLayerPixels=0;
  for(const layer of layers) {
    const p=validateLayer(layer,width,height);
    totalLayerPixels+=p.width*p.height;
    if(totalLayerPixels>MAX_TOTAL_LAYER_PIXELS) throw new Error("إجمالي مساحة الطبقات أكبر من الحد المسموح");
    const opacity=number(layer.opacity??1,0,1);
    let buffer;
    if(layer.type==="image") {
      const fit=layer.fit??"contain";
      if(!["contain","cover"].includes(fit)) throw new Error("طريقة تركيب الصورة غير مدعومة");
      buffer=await prepareImage(layer.buffer,p.width,p.height,fit);
      buffer=await roundedImage(buffer,p.width,p.height,radiusFor(layer,p.width,p.height));
    } else if(["rectangle","ellipse","gradient"].includes(layer.type)) {
      // Preserve the original plain rectangle path for existing templates.
      if(layer.type==="rectangle"&&!layer.gradient&&layer.radius===undefined&&layer.shape===undefined&&layer.strokeWidth===undefined) {
        buffer=await sharp({create:{width:p.width,height:p.height,channels:4,background:validateColor(layer.color)}}).png().toBuffer();
      } else buffer=await shapeLayer(layer,p.width,p.height);
    } else if(STUDIO_TYPES.has(layer.type)) {
      buffer=await studioLayer(layer,p.width,p.height,background);
      studioLayersMetadata.push({layer_index:composites.length,type:layer.type,...p});
    } else if(layer.type==="text") {
      const result=await renderTemplateText({text:layer.text,width:p.width,height:p.height,fontSize:layer.fontSize??48,color:validateColor(layer.color,"#111827"),fontWeight:layer.fontWeight??"normal",language:layer.language??"ar",align:layer.align??"auto",verticalAlign:layer.verticalAlign??"centre"});
      if(!Buffer.isBuffer(result.buffer)||!result.buffer.length) throw new Error("تعذر إنتاج طبقة النص");
      buffer=result.buffer;
      const m=result.metadata;
      textLayersMetadata.push({layer_index:composites.length,language:m.language,font_family:m.font_family,font_weight:m.font_weight,font_source:m.font_source,requested_font_size:m.requested_font_size,rendered_font_size:m.rendered_font_size,font_size_adjusted:m.font_size_adjusted,alignment:m.alignment,vertical_alignment:m.vertical_alignment});
    } else throw new Error(`نوع طبقة غير مدعوم: ${String(layer.type)}`);
    buffer=await opacityBuffer(buffer,opacity);
    if(layer.shadow!==undefined) buffer=await shadowBuffer(buffer,p.width,p.height,layer.shadow);
    composites.push({input:buffer,left:p.left,top:p.top});
    layerStatistics[layer.type]=(layerStatistics[layer.type]??0)+1;
  }
  let pipeline=sharp({create:{width,height,channels:4,background}});
  if(composites.length) pipeline=pipeline.composite(composites);
  if(outputFormat==="jpeg") pipeline=pipeline.flatten({background}).jpeg({quality});
  else if(outputFormat==="webp") pipeline=pipeline.webp({quality});
  else pipeline=pipeline.png({compressionLevel:6});
  const {data,info}=await pipeline.toBuffer({resolveWithObject:true});
  return {buffer:data,metadata:{renderer:"zahla-image-renderer",renderer_version:IMAGE_RENDERER_VERSION,text_renderer_version:TEXT_RENDERER_VERSION,width:info.width,height:info.height,format,output_format:outputFormat,mime_type:`image/${outputFormat}`,file_size_bytes:data.length,layers_count:composites.length,layer_statistics:layerStatistics,total_layer_pixels:totalLayerPixels,text_layers:textLayersMetadata,studio_layers:studioLayersMetadata,studio_layers_count:studioLayersMetadata.length,processing_time_ms:Date.now()-startedAt,generation_mode:"template",openai_used:false,runway_used:false}};
}
