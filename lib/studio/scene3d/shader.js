/*
 * مشهد استوديو ثلاثي الأبعاد حقيقي في shader واحد (WebGL2) — بدون مكتبات وبدون GPU سحابي: يعمل على بطاقة جهاز المستخدم نفسه.
 * - كاميرا منظورية حقيقية (عدسة بورتريه)، أرضية/جدار/منصة بإحداثيات عالمية، خامات إجرائية (رخام/خشب/خرسانة/معدن/لامع/ورق).
 * - المنتج لوح (billboard) واقف على السطح: الظل مسقط حقيقي من ضوء مساحي (penumbra تتسع مع البعد، وتتلاشى عند التلامس)،
 *   مع انسداد محيطي عند نقطة التلامس، وانعكاس فريزنل على الأسطح اللامعة، وإضاءة حواف، وتأثير ارتداد لون الأرضية على المنتج.
 * pass 0: البيئة فقط (مع ظل وانعكاس المنتج). pass 1: المنتج فقط بشفافية (ليُدرج بينهما نص «العنوان خلف المنتج» ثنائي الأبعاد).
 */
export const VERT = `#version 300 es
in vec2 aPos; out vec2 vUV;
void main(){ vUV = aPos*0.5+0.5; gl_Position = vec4(aPos,0.0,1.0); }`;

export const FRAG = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
in vec2 vUV; out vec4 outColor;
uniform vec2 uRes;
uniform vec3 uCamPos, uCamF, uCamR, uCamU; uniform float uFocal; uniform vec2 uPP;
uniform float uSink; uniform sampler2D uProd; uniform vec2 uProdSize; uniform vec3 uPN; uniform vec2 uBase;
uniform int uPass, uKind, uMat, uPed, uWallStyle, uGoboType, uPedMat;
uniform vec3 uPedSize; uniform float uFloorY, uWallZ;
uniform vec3 uLightPos; uniform float uLightR; uniform vec3 uKeyCol; uniform vec3 uSpotDir; uniform float uSpot;
uniform vec3 uWallA, uWallB, uFloorCol, uTone, uVein, uPedCol, uAccent;
uniform int uKS; uniform vec3 uGradeTint; uniform float uGradeCon, uReflFadeY;
float gRefl = 1.0;
uniform float uDark, uReflect, uExposure, uGrain, uSeed, uGobo, uBlur, uGlint, uTexScale, uRimK, uTime;

const float PI = 3.14159265;
vec3 toLin(vec3 c){ return pow(max(c,0.0), vec3(2.2)); }
vec3 toSRGB(vec3 c){ return pow(max(c,0.0), vec3(1.0/2.2)); }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }

float hash21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p, int oct){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ if(i>=oct) break; s+=a*vnoise(p); p=p*2.03+17.1; a*=0.5; } return s; }

/* ظل «نافذة/أوراق/شرائح» يُسقَط على الأسطح: 1 = قطري ناعم، 2 = ظل أوراق، 3 = شرائح ستارة (إضاءة استوديو حقيقية الطابع) */
float goboMask(vec3 P){
  if(uGobo<=0.0) return 1.0;
  float m;
  if(uGoboType==2){
    vec2 q = P.xz*1.9 + vec2(P.y*0.9, 0.0) + uSeed;
    float n = fbm(q*1.5+vec2(3.1,1.7),4);
    float n2 = fbm(vec2(q.x*0.9-q.y*0.5, q.x*0.5+q.y*0.9)*2.4+9.0,3);
    m = max(smoothstep(0.47,0.6,n), smoothstep(0.52,0.66,n2)*0.8);
    return 1.0 - uGobo*0.62*m;
  } else if(uGoboType==3){
    float s = fract(P.y*2.2 + P.z*1.25 + P.x*0.35);
    float band = smoothstep(0.30,0.38,s)*(1.0-smoothstep(0.78,0.86,s));
    return 1.0 - uGobo*0.62*(1.0-band);
  }
  float st = sin(dot(P, normalize(vec3(0.8,0.5,0.3)))*5.5 + 1.2);
  return 1.0 - uGobo*0.55*smoothstep(0.1,0.7,st);
}

/* ---------- خامات إجرائية (إحداثيات xz بوحدات العالم) ---------- */
float detailFade(float dist){ return 1.0 - uBlur*smoothstep(1.5, 5.0, dist); }
vec3 materialAlbedo(vec3 P, float dist, out float rough, out float f0){
  vec2 q = P.xz / uTexScale + uSeed;
  float det = detailFade(dist);
  vec3 col; rough = 0.8; f0 = 0.04;
  if(uMat==1){ // رخام
    float w = fbm(q*1.3, 4);
    float vein = exp(-abs(sin((q.x*0.8 + q.y*0.55 + w*3.2)*PI))*16.0);
    float vein2 = exp(-abs(sin((q.x*-1.1 + q.y*0.9 + w*5.0)*PI))*30.0)*0.5;
    col = mix(uTone, uVein, clamp((vein*0.4 + vein2*0.28)*det,0.0,0.5)*(uDark>0.5?0.35:1.0));
    col *= 0.95 + 0.1*fbm(q*3.0,3);
    rough = 0.16; f0 = 0.05;
  } else if(uMat==2){ // خشب ألواح
    float pw = 0.5; float id = floor(q.x/pw); float lx = fract(q.x/pw);
    float tone = 0.86 + 0.22*hash21(vec2(id,3.0));
    float g = fbm(vec2(q.x*7.0 + id*11.0, q.y*0.55), 4);
    float lines = 0.5 + 0.5*sin(q.x*70.0 + g*9.0);
    col = uTone*tone*(0.82 + 0.3*g + 0.06*lines*det);
    float seam = smoothstep(0.0,0.012,lx)*smoothstep(0.0,0.012,1.0-lx);
    col *= mix(0.4,1.0,seam);
    float endj = floor(q.y/1.9 + hash21(vec2(id,7.0))*5.0); float ly = fract(q.y/1.9 + hash21(vec2(id,7.0))*5.0);
    col *= mix(0.55,1.0,smoothstep(0.0,0.008,ly)*smoothstep(0.0,0.008,1.0-ly));
    rough = 0.42; f0 = 0.04;
  } else if(uMat==3){ // خرسانة
    float n = fbm(q*2.2,5); float sp = hash21(floor(q*260.0));
    col = uTone*(0.8 + 0.4*n)*(0.96 + 0.08*sp*det);
    rough = 0.78; f0 = 0.03;
  } else if(uMat==4){ // معدن مفرّش
    float br = hash21(vec2(floor(q.y*520.0), 3.0));
    float n = fbm(vec2(q.x*0.6, q.y*40.0),3);
    col = uTone*(0.85 + 0.22*br*det + 0.12*n);
    rough = 0.3; f0 = 0.55;
  } else if(uMat==5){ // أسود لامع
    col = uTone*(0.9 + 0.2*fbm(q*1.5,3)); rough = 0.07; f0 = 0.06;
  } else if(uMat==6){ // تيرازو: رقائق ملونة على أرضية فاتحة
    vec2 g = q*6.5; vec2 id=floor(g); vec2 f=fract(g);
    float h = hash21(id); vec2 ctr = vec2(0.25+0.5*hash21(id+7.3), 0.25+0.5*hash21(id+3.1)); float rad = 0.1+0.17*hash21(id+1.7);
    float chip = step(0.55,h) * smoothstep(rad, rad-0.05, length(f-ctr));
    vec3 cc = mix(uVein, vec3(1.0,0.96,0.86), hash21(id+5.0)*0.7);
    col = uTone*(0.97+0.05*fbm(q*9.0,2)); col = mix(col, cc, chip*0.9*det); rough = 0.34; f0 = 0.05;
  } else if(uMat==7){ // حجر جيري/ترافرتين: طبقات أفقية ومسام
    float w = fbm(q*2.0,4); float st = sin(q.y*16.0 + w*6.0 + q.x*0.7);
    col = uTone*(0.93+0.07*st+0.08*(w-0.5)); float pr = smoothstep(0.74,0.8,vnoise(q*55.0));
    col *= 1.0-0.2*pr*det; rough = 0.55; f0 = 0.04;
  } else { // ورق/سطح مطفي
    col = uTone*(0.97 + 0.05*vnoise(q*60.0)*det); rough = 0.9; f0 = 0.03;
  }
  return col;
}

vec3 envColor(vec3 d){ // لون «الاستوديو» المحيط (للانعكاسات): تدرج جدار + صندوق ضوء
  float h = clamp(d.y*0.5+0.5,0.0,1.0);
  vec3 c = mix(uWallB, uWallA, smoothstep(0.35,0.95,h))*0.9;
  vec3 L = normalize(uLightPos);
  float s = pow(max(dot(d,L),0.0), 24.0);
  c += uKeyCol * s * (uDark>0.5? 1.4 : 1.0);
  return c;
}

/* ---------- تقاطعات ---------- */
bool rayPlaneProd(vec3 ro, vec3 rd, out float t, out vec2 uv){
  float dn = dot(rd,uPN); if(abs(dn)<1e-5) return false;
  t = dot(-ro,uPN)/dn; if(t<=0.0) return false;
  vec3 p = ro+rd*t; vec3 rp = normalize(cross(vec3(0,1,0),uPN));
  uv = vec2(dot(p,rp)/uProdSize.x + 0.5, (p.y+uSink)/uProdSize.y);
  return uv.x>=0.0 && uv.x<=1.0 && uv.y>=0.0 && uv.y<=1.0;
}
float rayBox(vec3 ro, vec3 rd, vec3 c, vec3 h, out vec3 n){
  vec3 m = 1.0/rd, k = abs(m)*h, t1 = (-m*(ro-c)) - k, t2 = (-m*(ro-c)) + k;
  float tn = max(max(t1.x,t1.y),t1.z), tf = min(min(t2.x,t2.y),t2.z);
  if(tn>tf || tf<0.0) return -1.0;
  n = -sign(rd)*step(t1.yzx,t1.xyz)*step(t1.zxy,t1.xyz);
  return tn>0.0? tn : -1.0;
}
float rayCylY(vec3 ro, vec3 rd, float rad, float y0, float y1, out vec3 n){
  float best=-1.0; n=vec3(0,1,0);
  float a = dot(rd.xz,rd.xz), b = dot(ro.xz,rd.xz), c = dot(ro.xz,ro.xz)-rad*rad;
  float disc = b*b - a*c;
  if(disc>0.0 && a>1e-6){ float t = (-b - sqrt(disc))/a; float y = ro.y+rd.y*t;
    if(t>0.0 && y>=y0 && y<=y1){ best=t; n=normalize(vec3(ro.x+rd.x*t,0.0,ro.z+rd.z*t)); } }
  if(abs(rd.y)>1e-5){ float t = (y1-ro.y)/rd.y; vec3 p=ro+rd*t;
    if(t>0.0 && dot(p.xz,p.xz)<=rad*rad && (best<0.0 || t<best)){ best=t; n=vec3(0,1,0);} }
  return best;
}
float rayPed(vec3 ro, vec3 rd, out vec3 n){
  n = vec3(0,1,0);
  if(uPed==1) return rayCylY(ro,rd,uPedSize.x,uFloorY,0.0,n);
  if(uPed==2) return rayBox(ro,rd,vec3(0.0,uFloorY*0.5,0.0),vec3(uPedSize.x,-uFloorY*0.5,uPedSize.z),n);
  return -1.0;
}

/* ---------- ظل مساحي لين: من المنتج (لوح شفاف) ومن المنصة ---------- */
vec2 diskS(int i){ float fi=float(i)+0.5; float r=sqrt(fi/float(uKS)); float a=fi*2.39996323; return r*vec2(cos(a),sin(a)); }
float softShadow(vec3 P, vec3 Nn){
  vec3 Lc = uLightPos - P; vec3 Ld = normalize(Lc);
  vec3 T1 = normalize(cross(Ld, vec3(0.0,1.0,0.0)+vec3(0.0,0.0,0.001))); vec3 T2 = cross(Ld,T1);
  float occ = 0.0;
  float jit = hash21(gl_FragCoord.xy + uSeed)*6.2831;
  float cj = cos(jit), sj = sin(jit);
  for(int i=0;i<24;i++){
    if(i>=uKS) break;
    vec2 d = diskS(i); d = vec2(d.x*cj - d.y*sj, d.x*sj + d.y*cj);
    vec3 S = uLightPos + (T1*d.x + T2*d.y)*uLightR;
    vec3 rd = S - P; float dist = length(rd); rd /= dist;
    vec3 ro = P + Nn*0.004;
    float t; vec2 uv; float o = 0.0;
    if(rayPlaneProd(ro, rd, t, uv) && t<dist){
      float a = textureLod(uProd, uv, 0.0).a; o = max(o, smoothstep(0.15,0.85,a));
    }
    vec3 pn; float tp = rayPed(ro, rd, pn); if(tp>0.0 && tp<dist) o = 1.0;
    occ += o;
  }
  return 1.0 - occ/float(uKS);
}

float contactAO(vec3 P){ // انسداد محيطي بيضاوي عند قاعدة المنتج — يجعل المنتج «يلمس» السطح فعلياً
  vec3 rp = normalize(cross(vec3(0,1,0),uPN));
  float bw = max(uBase.x, 0.2) * uProdSize.x;
  float dx = (dot(P,rp) - uBase.y*uProdSize.x) / (bw*0.62);
  float dz = dot(P,uPN) / (bw*0.34);
  float a = exp(-(dx*dx + dz*dz)*1.6);
  float b = exp(-(dx*dx*0.35 + dz*dz*0.5)*1.0)*0.45;
  float line = exp(-dz*dz*14.0) * exp(-dx*dx*0.55);
  return 1.0 - clamp(a*0.95 + b*0.4 + line*0.55, 0.0, 0.97);
}

/* ---------- إضاءة المنتج المنعكس/المباشر ---------- */
vec3 productColor(vec2 uv, float lod, bool rim, out float alpha){
  vec4 tx = textureLod(uProd, uv, lod);
  alpha = tx.a;
  vec3 col = toLin(tx.a>0.003 ? tx.rgb/tx.a : tx.rgb);
  float v = uv.y, u = uv.x;
  vec3 L = normalize(uLightPos - vec3(0.0, v*uProdSize.y*0.5, 0.0));
  vec3 rp = normalize(cross(vec3(0,1,0),uPN));
  float lx = dot(L, rp);
  float side = (u-0.5)*2.0;
  col *= 1.0 + 0.16*(-side*sign(lx))*clamp(abs(lx)*2.0,0.0,1.0);       // الجهة المواجهة للضوء أفتح
  col *= mix(0.66, 1.0, smoothstep(0.0, 0.2, v));                       // انسداد عند القاعدة
  col += uFloorCol*0.07*(1.0 - smoothstep(0.0,0.25,v))*(0.4+0.6*uKeyCol);  // ارتداد لون الأرضية
  col = mix(col, col*(uWallB*1.6+0.4), 0.08);                           // دمج مع لون البيئة
  if(rim){
    float rw = 0.007*uRimK;
    float s = -sign(lx);
    float a1 = textureLod(uProd, uv + vec2(s*rw, rw*0.4), 0.0).a;
    float r1 = clamp(tx.a - a1, 0.0, 1.0);
    col += uKeyCol*r1*(uDark>0.5? 0.5: 0.22)*uRimK;
    float a2 = textureLod(uProd, uv + vec2(-s*rw, 0.0), 0.0).a;
    col += uAccent*clamp(tx.a - a2,0.0,1.0)*(uDark>0.5? 0.3: 0.0)*uRimK;
  }
  if(uGlint>0.0){
    float band = exp(-pow((u + v*0.35 - (uGlint*1.8-0.4))*5.5, 2.0));
    col += vec3(1.0)*band*0.55;
  }
  return col;
}

vec3 shadeSurface(vec3 P, vec3 Nn, vec3 albedo, float rough, float f0, vec3 rd, float dist, bool isFloor){
  vec3 Lc = uLightPos - P; float ld = length(Lc); vec3 L = Lc/ld;
  float ndl = max(dot(Nn,L),0.0);
  float spot = 1.0;
  if(uSpot>0.5){ float cd = dot(-L, normalize(uSpotDir)); spot = smoothstep(0.55, 0.9, cd); }
  float gobo = goboMask(P);
  float sh = softShadow(P, Nn);
  float att = 1.0/(1.0+0.06*ld*ld);
  vec3 key = uKeyCol * ndl * sh * att * spot * gobo * 2.1;
  float hemi = Nn.y*0.5+0.5;
  vec3 amb = mix(uFloorCol*0.5, uWallA, hemi) * (uDark>0.5? 0.2: 0.6);
  float ao = isFloor? contactAO(P) : 1.0;
  vec3 diff = albedo*(key + amb*ao) * mix(1.0, ao, 0.8);
  // انعكاس فريزنل
  vec3 R = reflect(rd, Nn);
  float cosT = clamp(dot(-rd,Nn),0.0,1.0);
  float F = f0 + (1.0-f0)*pow(1.0-cosT, 5.0);
  float spec = pow(max(dot(R,L),0.0), mix(180.0, 8.0, rough)) * sh * spot;
  vec3 refl = envColor(R);
  float tp; vec2 uv;
  if(isFloor && uReflect>0.0){
    // انعكاس المنتج على الأرض: لوح في المرآة
    if(rayPlaneProd(P+Nn*0.002, R, tp, uv)){
      float lod = clamp(log2(1.0 + tp*rough*40.0), 0.0, 6.0);
      float al; vec3 pc = productColor(uv, lod, false, al);
      refl = mix(refl, pc, al);
    }
  }
  float rk = (isFloor? uReflect : 0.0) * (1.0 - rough*0.6) * gRefl;
  vec3 col = diff + (refl*F*(0.4+rk*1.6)*mix(0.15,1.0,uReflect) + uKeyCol*spec*F*2.0)*rk*mix(1.0,1.4,uDark);
  col = mix(diff, col, step(0.001,uReflect));
  if(uReflect<=0.001) col = diff + uKeyCol*spec*0.15*f0*8.0;
  return col;
}

void main(){
  vec2 frag = vec2(vUV.x, 1.0 - vUV.y)*uRes;      // بكسل من الأعلى
  vec3 ro = uCamPos;
  vec2 c = (frag - uPP)/uFocal;
  vec3 rd = normalize(uCamR*c.x - uCamU*c.y + uCamF);
  float dist0 = length(ro);
  gRefl = uReflFadeY > 0.0 ? 1.0 - smoothstep(uReflFadeY - uRes.y*0.09, uReflFadeY, frag.y) : 1.0;

  // ---- المنتج (pass 1 أو الحالة الكاملة) ----
  float tP; vec2 uvP; bool hitP = rayPlaneProd(ro, rd, tP, uvP);
  float aP = 0.0; vec3 prodCol = vec3(0.0);
  if(hitP){
    prodCol = productColor(uvP, 0.0, true, aP);
    if(aP < 0.004) hitP = false;
  }
  if(uPass==1){
    // المنتج لا يُلوَّن ولا يُمرَّر على tone-mapping ولا تباين المشهد: لونه من الصورة كما هو (إضاءة فقط، تعريض محدود 0.97–1.03)
    vec3 col = toSRGB(min(prodCol*clamp(uExposure, 0.97, 1.03), vec3(1.0)));
    float n = (hash21(gl_FragCoord.xy+uSeed)-0.5)*uGrain;
    outColor = vec4((col+n)*aP, aP);
    return;
  }

  // ---- البيئة ----
  float tFloor = rd.y<-1e-4 ? (uFloorY-ro.y)/rd.y : 1e9;
  float tWall = rd.z<-1e-4 ? (uWallZ-ro.z)/rd.z : 1e9;
  vec3 pn; float tPed = rayPed(ro, rd, pn);
  float tHit = tFloor; int kind = 0; // 0 أرضية، 1 جدار، 2 منصة
  if(tWall < tHit){ tHit = tWall; kind = 1; }
  if(tPed>0.0 && tPed<tHit){ tHit = tPed; kind = 2; }
  vec3 col;
  if(tHit>1e8){ col = envColor(rd); }
  else {
    vec3 P = ro + rd*tHit;
    if(kind==2){
      vec3 alb = uPedCol*(0.94+0.08*vnoise(P.xz*40.0+P.y*30.0));
      if(uPedMat==2){ float w2 = vnoise(P.xz*14.0+P.y*6.0); alb = uPedCol*(0.9+0.1*sin(P.y*70.0 + w2*6.0)); alb *= 1.0-0.18*smoothstep(0.74,0.8,vnoise(P.xz*60.0+P.y*50.0)); }
      col = shadeSurface(P, pn, alb, uPedMat==3?0.12:0.25, uPedMat==3?0.5:0.06, rd, tHit, false);
      float fr = 1.0-abs(dot(pn,-rd));
      if(uPedMat==1){ // زجاج داكن لامع: انعكاس بيئة + توهج حواف
        vec3 Rg = reflect(rd,pn); float Fg = 0.12+0.88*pow(fr,3.0);
        col = mix(col*0.22, envColor(Rg)*0.95 + uKeyCol*0.12, Fg) + uAccent*pow(fr,3.0)*0.9;
      } else if(uPedMat==3){ // معدن ذهبي مفرّش
        vec3 gold = uAccent*vec3(1.0,0.82,0.46); vec3 Rm = reflect(rd,pn);
        float band = 0.8+0.25*sin(atan(P.x,P.z)*4.0 + vnoise(P.xz*30.0));
        col = gold*(0.16+0.9*pow(max(dot(Rm,normalize(uLightPos-P)),0.0),10.0))*band + gold*envColor(Rm)*0.55 + col*0.25;
      }
      float rimE = pow(1.0-abs(dot(pn,-rd)),4.0); col += uKeyCol*rimE*0.18*step(0.5,uDark+0.5);
    } else if(kind==1){
      // جدار: تدرج + ضوء الصندوق
      float hgt = clamp((P.y - uFloorY)/3.2, 0.0, 1.0);
      vec3 base = mix(uWallB, uWallA, smoothstep(0.0,1.0,hgt));
      base *= 0.94 + 0.1*vnoise(P.xy*2.5);
      float wx = P.x, wy = P.y - uFloorY; vec3 emis = vec3(0.0);
      if(uWallStyle==1){ // أعمدة مضلّعة (Fluted) — ظلال عمودية ناعمة
        float fl = fract(wx*7.5); float prof = 0.5+0.5*cos(fl*2.0*PI);
        base *= 0.62+0.5*prof; base += uAccent*0.06*smoothstep(0.82,1.0,prof);
      } else if(uWallStyle==2){ // قوس/محراب مضاء خلف المنتج
        float aw = 1.05, ah = 1.7; float sd = wy<ah ? max(abs(wx)-aw, -wy) : length(vec2(wx,wy-ah))-aw;
        float inside = 1.0 - smoothstep(-0.03,0.03,sd);
        base = mix(base*0.8, base*1.14 + uKeyCol*0.1, inside);
        base *= 1.0 - 0.22*exp(-abs(sd)*16.0)*inside; base += uAccent*0.1*exp(-pow(sd*22.0,2.0));
      } else if(uWallStyle==3){ // لوح توهج + حلقة + شريط نيون عند قاعدة الجدار
        float gd = length(vec2(wx*0.85, wy-0.95));
        emis += uAccent*exp(-gd*gd*1.6)*0.42;
        emis += uAccent*exp(-pow((gd-1.35)*10.0,2.0))*0.85;
        emis += uAccent*exp(-pow((wy-0.05)*55.0,2.0))*1.0;
        base *= 0.85;
      } else if(uWallStyle==4){ // كتل لونية: قاعدة ملوّنة + قرص دائري
        vec3 lower = mix(uWallB, uAccent, 0.5);
        base = mix(lower, base, smoothstep(1.28,1.32,wy));
        float disc = 1.0 - smoothstep(0.0,0.015,length(vec2(wx-1.15, wy-2.2))-0.62);
        base = mix(base, mix(uAccent, vec3(1.0), 0.35), disc*0.92);
      } else if(uWallStyle==5){ // أشعة (Sunburst) من خلف المنتج
        vec2 rc = vec2(wx, wy-0.8); float a = atan(rc.x, rc.y);
        float rays = smoothstep(0.42,0.5,fract(a/(2.0*PI)*20.0))*(1.0-smoothstep(0.5,0.58,fract(a/(2.0*PI)*20.0)));
        float dd = length(rc);
        base = mix(uWallB*0.88, uWallA*1.1, rays);
        base += uKeyCol*0.16*exp(-dd*0.55); base *= 0.8+0.25*smoothstep(0.0,2.5,dd);
      } else if(uWallStyle==6){ // ألواح عريضة ناعمة بخطوط فاصلة رفيعة
        float pw = 1.5; float id = floor(wx/pw+0.5); float lx = fract(wx/pw+0.5);
        float seam = smoothstep(0.0,0.012,lx)*smoothstep(0.0,0.012,1.0-lx);
        base *= mix(0.8,1.0,seam)*(0.96+0.07*hash21(vec2(id,1.0)));
      }
      vec3 L = normalize(uLightPos-P); float ndl = max(L.z,0.0);
      float sh = softShadow(P, vec3(0,0,1));
      float gobo = goboMask(P);
      float spot = 1.0; if(uSpot>0.5){ spot = smoothstep(0.5,0.95, dot(-L, normalize(uSpotDir))); }
      vec3 lit = base*(0.45 + uKeyCol*ndl*sh*gobo*spot*1.1);
      col = lit + emis;
    } else {
      float rr, ff;
      vec3 alb = materialAlbedo(P, tHit, rr, ff);
      col = shadeSurface(P, vec3(0,1,0), alb, rr, ff, rd, tHit, true);
      // دمج سلس (ورق متصل): بالقرب من الجدار يمتزج لون الأرضية مع الجدار
      if(uKind==0){ float k = smoothstep(uWallZ+2.2, uWallZ+0.1, P.z); vec3 wl = mix(uWallB, uWallA, 0.1); col = mix(col, wl*(0.55+0.3*uKeyCol), k*0.85); }
      // ضباب جوي للأبعد
      float fog = smoothstep(4.0, 14.0, tHit);
      col = mix(col, mix(uWallB,uWallA,0.2), fog*0.6);
    }
  }
  if(uPass==2 && hitP && tP < tHit){ col = prodCol; }
  col *= uExposure;
  // فينييت عدسة خفيف + تحويل نغمي
  vec2 q = vUV-0.5; float vig = 1.0 - dot(q,q)*(uDark>0.5? 0.9: 0.45);
  col *= vig*uGradeTint;
  col = toSRGB(aces(col)); col = (col-0.5)*uGradeCon+0.5;
  float n = (hash21(gl_FragCoord.xy+uSeed)-0.5)*uGrain;
  outColor = vec4(col+n, 1.0);
}`;
