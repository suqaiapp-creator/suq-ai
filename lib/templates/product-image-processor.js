import "server-only";
import sharp from "sharp";

export const PRODUCT_IMAGE_PROCESSOR_VERSION = "1.3.0";
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_PIXELS = 25000000;
const WORK_SIZE = 1200;

// Conservative opt-in processing. Never writes to storage.
export async function processProductImage(buffer, { removeWhiteBackground = false } = {}) {
  if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_BYTES) {
    throw new Error("ملف صورة المنتج غير صالح");
  }
  if (typeof removeWhiteBackground !== "boolean") throw new Error("إعداد معالجة الصورة غير صالح");
  const input = sharp(buffer, { limitInputPixels: MAX_PIXELS, failOn: "error" });
  const meta = await input.metadata();
  if (!["jpeg", "png", "webp"].includes(meta.format) || !meta.width || !meta.height || meta.width * meta.height > MAX_PIXELS || (meta.pages ?? 1) > 1) {
    throw new Error("صيغة أو أبعاد صورة المنتج غير مدعومة");
  }
  const quality = { source_width: meta.width, source_height: meta.height, low_resolution: Math.min(meta.width, meta.height) < 600, quality_warning: Math.min(meta.width, meta.height) < 600 ? "low_resolution_source" : null };
  const fallback = (reason) => ({ buffer, metadata: { processor_version: PRODUCT_IMAGE_PROCESSOR_VERSION, processed: false, reason, ...quality, original_preserved: true, openai_used: false, runway_used: false } });
  const { data, info } = await input.rotate().resize({ width: WORK_SIZE, height: WORK_SIZE, fit: "inside", withoutEnlargement: true }).toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels } = info;
  if (channels !== 4 || w < 16 || h < 16) return fallback("unsupported_working_image");
  const n = w * h;
  let transparent = 0;
  for (let i = 0; i < n; i++) if (data[i * 4 + 3] < 16) transparent++;
  let removed = 0, noiseRemoved = 0, isolatedRemoved = 0, softened = 0;
  if (transparent < n * 0.01) {
    if (!removeWhiteBackground) return fallback("background_removal_disabled");
    const white = (i) => { const p = i * 4; const a = data[p], b = data[p+1], c = data[p+2]; return Math.min(a,b,c) >= 242 && Math.max(a,b,c)-Math.min(a,b,c) <= 12 && data[p+3] >= 250; };
    if (![0,w-1,(h-1)*w,n-1].every(white)) return fallback("non_white_corners");
    let border = 0, whiteBorder = 0;
    for (let y=0;y<h;y++) for(let x=0;x<w;x++) if(x===0||y===0||x===w-1||y===h-1){border++;if(white(y*w+x))whiteBorder++;}
    if (whiteBorder / border < 0.95) return fallback("complex_border");
    const seen = new Uint8Array(n), queue = new Int32Array(n);
    let head=0, tail=0;
    function add(i){if(!seen[i] && white(i)){seen[i]=1;queue[tail++]=i;}}
    for(let x=0;x<w;x++){add(x);add((h-1)*w+x);}
    for(let y=0;y<h;y++){add(y*w);add(y*w+w-1);}
    while(head<tail){const i=queue[head++],x=i%w,y=Math.floor(i/w);if(x>0)add(i-1);if(x<w-1)add(i+1);if(y>0)add(i-w);if(y<h-1)add(i+w);}
    if(tail/n<0.12 || tail/n>0.85) return fallback("uncertain_foreground_area");
    for(let i=0;i<tail;i++) data[queue[i]*4+3]=0;
    removed=tail;
    const visited = new Uint8Array(n);
    const maxDepth = Math.max(2, Math.min(8, Math.ceil(Math.min(w,h)*0.006)));
    const maxNoise = Math.max(4, Math.floor(n*0.0003));
    const maxSpan = Math.max(8, Math.ceil(Math.min(w,h)*0.02));
    function inspectEdge(seed) {
      if (visited[seed] || data[seed*4+3] <= 15) return true;
      let start=0,end=0,safe=true;
      let minX=w,maxX=-1,minY=h,maxY=-1;
      visited[seed]=1; queue[end++]=seed;
      function push(i) { if (!visited[i] && data[i*4+3]>15) {visited[i]=1;queue[end++]=i;} }
      while(start<end) {
        const i=queue[start++],x=i%w,y=Math.floor(i/w);
        minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
        if(maxX-minX+1>maxSpan || maxY-minY+1>maxSpan || Math.min(x,y,w-1-x,h-1-y)>maxDepth || end+noiseRemoved>maxNoise) {safe=false;break;}
        if(x>0)push(i-1);if(x<w-1)push(i+1);if(y>0)push(i-w);if(y<h-1)push(i+w);
      }
      if(!safe || end+noiseRemoved>maxNoise) return false;
      for(let j=0;j<end;j++)data[queue[j]*4+3]=0;
      noiseRemoved+=end;
      return true;
    }
    for(let x=0;x<w;x++) if(!inspectEdge(x)||!inspectEdge((h-1)*w+x)) return fallback("foreground_touches_border");
    for(let y=0;y<h;y++) if(!inspectEdge(y*w)||!inspectEdge(y*w+w-1)) return fallback("foreground_touches_border");
    removed+=noiseRemoved;
    // Only isolated, extremely small components; preserve diagonal connections.
    visited.fill(0);
    const tinyLimit = Math.max(2, Math.min(24, Math.floor(n*0.00002)));
    const totalLimit = Math.max(4, Math.min(96, Math.floor(n*0.00008)));
    for(let seed=0;seed<n;seed++) {
      if(visited[seed] || data[seed*4+3]<=15) continue;
      let start=0,end=1,minX=w,maxX=-1,minY=h,maxY=-1;
      queue[0]=seed;visited[seed]=1;
      while(start<end){
        const i=queue[start++],x=i%w,y=Math.floor(i/w);
        minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
          const xx=x+dx,yy=y+dy;if(xx<0||xx>=w||yy<0||yy>=h)continue;
          const j=yy*w+xx;if(!visited[j]&&data[j*4+3]>15){visited[j]=1;queue[end++]=j;}
        }
      }
      if(end<=tinyLimit && maxX-minX<=5 && maxY-minY<=5 && isolatedRemoved+end<=totalLimit){
        for(let j=0;j<end;j++)data[queue[j]*4+3]=0;
        isolatedRemoved+=end;
      }
    }
    removed+=isolatedRemoved;
    // One non-propagating pass on near-white pixels next to original exterior.
    // Do not flood enclosed holes or change RGB values of glass/white products.
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const i=y*w+x,p=i*4;
      if(data[p+3]<250)continue;
      const lo=Math.min(data[p],data[p+1],data[p+2]),hi=Math.max(data[p],data[p+1],data[p+2]);
      if(lo<220||hi-lo>15)continue;
      const adjacent=seen[i-1]+seen[i+1]+seen[i-w]+seen[i+w];
      if(adjacent<2)continue;
      // Keep at least 45% opacity; avoid erasing pale product edges entirely.
      const factor=Math.max(0.45,1-0.55*(lo-220)/35);
      const alpha=Math.round(data[p+3]*factor);
      if(alpha<data[p+3]){data[p+3]=alpha;softened++;}
    }
  }
  let left=w,top=h,right=-1,bottom=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]>15){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
  if(right<left||bottom<top) return fallback("empty_foreground");
  if(removed && (left===0||top===0||right===w-1||bottom===h-1)) return fallback("foreground_touches_border");
  const cw=right-left+1,ch=bottom-top+1;
  const pad=Math.max(2,Math.round(Math.max(cw,ch)*0.035));
  const cropped=await sharp(data,{raw:{width:w,height:h,channels:4}}).extract({left,top,width:cw,height:ch}).png().toBuffer();
  const output=await sharp(cropped).extend({top:pad,bottom:pad,left:pad,right:pad,background:{r:0,g:0,b:0,alpha:0}}).png().toBuffer();
  if(output.length>MAX_BYTES) return fallback("output_too_large");
  return {buffer:output,metadata:{processor_version:PRODUCT_IMAGE_PROCESSOR_VERSION,processed:true,reason:removed?"white_background_candidate":"transparent_image_trimmed",requires_visual_review:Boolean(removed),removed_pixels:removed,edge_noise_removed_pixels:noiseRemoved,isolated_noise_removed_pixels:isolatedRemoved,softened_edge_pixels:softened,working_width:w,working_height:h,...quality,original_preserved:true,openai_used:false,runway_used:false}};
}
