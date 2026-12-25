import { clamp, lerp, rng, noise1, mix, rgba } from "./util";

/*
 * ستوديو التصوير البرمجي: يحاكي مجموعة تصوير حقيقية (خلفية + سطح بمنظور + إضاءة رئيسية + ظلال ضوء النافذة + حبيبات فيلم).
 * لا دوائر ولا أشكال هندسية زخرفية: الجودة تأتي من الخامة والإضاءة والمنظور والعمق.
 * يعمل في السيرفر (@napi-rs/canvas) والمتصفح بنفس الكود. لا ctx.filter ولا حيل خاصة بمتصفح.
 */

export function roundRectPath(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r);
  c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r);
  c.lineTo(x + r, y + h); c.arcTo(x, y + h, x, y + h - r, r);
  c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r);
  c.closePath();
}

/* ============ الخامات (نسيج مسطّح يُسقَط بمنظور على الأرضية) ============ */
const TEX = 1024;

function texMarble(mk, tone, vein, seed) {
  const cv = mk(TEX, TEX), c = cv.getContext("2d"), r = rng(seed);
  c.fillStyle = tone; c.fillRect(0, 0, TEX, TEX);
  for (let i = 0; i < 70; i++) {
    const x = r() * TEX, y = r() * TEX, rad = 70 + r() * 220;
    const g = c.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, rgba(r() > 0.5 ? "#FFFFFF" : vein, 0.09)); g.addColorStop(1, rgba(vein, 0));
    c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  const n = noise1(seed + 3), n2 = noise1(seed + 9);
  const vein1 = (x0, slope, width, alpha, amp) => {
    c.beginPath();
    for (let t = -40; t <= TEX + 40; t += 5) {
      const x = x0 + t * slope + (n(t * 0.011 + x0) - 0.5) * amp + (n2(t * 0.045 + x0 * 3) - 0.5) * amp * 0.22;
      if (t === -40) c.moveTo(x, t); else c.lineTo(x, t);
    }
    c.lineWidth = width; c.strokeStyle = rgba(vein, alpha); c.lineJoin = "round"; c.stroke();
  };
  for (let k = 0; k < 7; k++) vein1(r() * TEX, 0.25 + r() * 0.5, 1.4 + r() * 2.6, 0.22 + r() * 0.22, 150 + r() * 120);
  for (let k = 0; k < 16; k++) vein1(r() * TEX, 0.1 + r() * 0.8, 0.5 + r() * 0.9, 0.08 + r() * 0.12, 120 + r() * 200);
  return cv;
}

function texWood(mk, tone, seed) {
  const cv = mk(TEX, TEX), c = cv.getContext("2d"), r = rng(seed);
  const pw = TEX / 6;
  const n = noise1(seed + 5);
  for (let p = 0; p < 6; p++) {
    const shift = (r() - 0.5) * 0.18;
    const base = mix(tone, shift > 0 ? "#FFFFFF" : "#000000", Math.abs(shift));
    c.fillStyle = base; c.fillRect(p * pw, 0, pw, TEX);
    for (let g = 0; g < 46; g++) {
      const gx = p * pw + 4 + r() * (pw - 8), dark = r() > 0.45;
      c.beginPath();
      for (let y = 0; y <= TEX; y += 8) {
        const x = gx + (n(y * 0.006 + g * 7 + p * 31) - 0.5) * 14 + Math.sin(y * 0.02 + g) * 1.5;
        if (!y) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.lineWidth = 0.6 + r() * 1.8; c.strokeStyle = rgba(dark ? "#000000" : "#FFFFFF", dark ? 0.05 + r() * 0.1 : 0.04 + r() * 0.06); c.stroke();
    }
    if (r() > 0.55) { // عقدة خشب
      const kx = p * pw + pw * (0.25 + r() * 0.5), ky = r() * TEX;
      for (let ring = 5; ring > 0; ring--) { c.beginPath(); c.ellipse(kx, ky, 4 + ring * 5, 12 + ring * 14, 0, 0, Math.PI * 2); c.strokeStyle = rgba("#000000", 0.07 + ring * 0.015); c.lineWidth = 1.2; c.stroke(); }
    }
    c.fillStyle = rgba("#000000", 0.45); c.fillRect(p * pw - 1, 0, 2.5, TEX);
    c.fillStyle = rgba("#FFFFFF", 0.1); c.fillRect(p * pw + 1.5, 0, 1.5, TEX);
  }
  return cv;
}

function texConcrete(mk, tone, seed) {
  const cv = mk(TEX, TEX), c = cv.getContext("2d"), r = rng(seed);
  c.fillStyle = tone; c.fillRect(0, 0, TEX, TEX);
  for (let i = 0; i < 90; i++) {
    const x = r() * TEX, y = r() * TEX, rad = 40 + r() * 200;
    const g = c.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, rgba(r() > 0.5 ? "#FFFFFF" : "#000000", 0.05 + r() * 0.05)); g.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 5200; i++) {
    c.fillStyle = rgba(r() > 0.5 ? "#000000" : "#FFFFFF", 0.04 + r() * 0.1);
    const s = r() > 0.9 ? 3 : 1.5; c.fillRect(r() * TEX, r() * TEX, s, s);
  }
  return cv;
}

function texMetal(mk, tone, seed) {
  const cv = mk(TEX, TEX), c = cv.getContext("2d"), r = rng(seed);
  c.fillStyle = tone; c.fillRect(0, 0, TEX, TEX);
  for (let i = 0; i < 1700; i++) {
    const y = r() * TEX, light = r() > 0.5;
    c.fillStyle = rgba(light ? "#FFFFFF" : "#000000", 0.02 + r() * 0.06);
    c.fillRect(0, y, TEX, 0.6 + r() * 1.6);
  }
  const g = c.createLinearGradient(0, 0, TEX, 0);
  g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.3, "rgba(255,255,255,0.10)"); g.addColorStop(0.55, "rgba(0,0,0,0.12)"); g.addColorStop(0.8, "rgba(255,255,255,0.08)"); g.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = g; c.fillRect(0, 0, TEX, TEX);
  return cv;
}

function texGloss(mk, tone, seed) {
  const cv = mk(TEX, TEX), c = cv.getContext("2d"), r = rng(seed);
  c.fillStyle = tone; c.fillRect(0, 0, TEX, TEX);
  for (let i = 0; i < 24; i++) {
    const x = r() * TEX, y = r() * TEX, rad = 120 + r() * 260;
    const g = c.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, rgba("#FFFFFF", 0.035)); g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  return cv;
}

function texPaper(mk, tone, seed) {
  const cv = mk(256, 256), c = cv.getContext("2d"), r = rng(seed);
  c.fillStyle = tone; c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1500; i++) { c.fillStyle = rgba(r() > 0.5 ? "#FFFFFF" : "#000000", 0.02 + r() * 0.03); c.fillRect(r() * 256, r() * 256, 1.5, 1.5); }
  return cv;
}

function buildTexture(mk, set) {
  switch (set.material) {
    case "marble": return texMarble(mk, set.tone, set.vein || "#6b6f78", set.seed);
    case "wood": return texWood(mk, set.tone, set.seed);
    case "concrete": return texConcrete(mk, set.tone, set.seed);
    case "metal": return texMetal(mk, set.tone, set.seed);
    case "gloss": return texGloss(mk, set.tone, set.seed);
    default: return texPaper(mk, set.tone, set.seed);
  }
}

/* ============ الأرضية بمنظور حقيقي ============ */
function paintFloorPerspective(c, W, H, hor, tex) {
  // تحويل منظوري بحساب البكسلات مباشرة (ImageData): أخف على الذاكرة بكثير من مئات drawImage ولا يختلف بين السيرفر والمتصفح
  const TW = tex.width, TH = tex.height;
  const src = tex.getContext("2d").getImageData(0, 0, TW, TH).data;
  const fh = H - hor, k = 0.32, z0 = 1 / k, z1 = 1 / (1 + k);
  const out = c.createImageData(W, fh), od = out.data;
  const vAt = (t) => (z0 - 1 / (clamp(t, 0, 1) + k)) / (z0 - z1);
  for (let y = 0; y < fh; y++) {
    const t = y / fh;
    const m = lerp(1, 2.6, Math.pow(t, 0.9));
    const sw = (TW * 0.78) / m, x0 = (TW - sw) / 2;
    const ya = clamp(vAt(t) * (TH - 4) * 0.97, 0, TH - 2), yb = clamp(vAt(t + 1 / fh) * (TH - 4) * 0.97, 0, TH - 2);
    const rows = [Math.floor(ya), Math.floor((ya + yb) / 2), Math.floor(yb)];
    const o0 = y * W * 4;
    for (let x = 0; x < W; x++) {
      const u = x0 + (x / W) * sw, ui = Math.floor(u), uf = u - ui, u2 = Math.min(TW - 1, ui + 1);
      let r = 0, g = 0, b = 0;
      for (let q = 0; q < 3; q++) {
        const ro = rows[q] * TW * 4, a = ro + ui * 4, bb = ro + u2 * 4;
        r += src[a] * (1 - uf) + src[bb] * uf; g += src[a + 1] * (1 - uf) + src[bb + 1] * uf; b += src[a + 2] * (1 - uf) + src[bb + 2] * uf;
      }
      const o = o0 + x * 4; od[o] = r / 3; od[o + 1] = g / 3; od[o + 2] = b / 3; od[o + 3] = 255;
    }
  }
  c.putImageData(out, 0, hor);
}

/* ============ المشهد الثابت (الخلفية + الأرضية + الإضاءة) ============ */
export function paintSet(c, W, H, set, P, mk, focus) {
  const hor = Math.round(set.horizon);
  const kx = set.light.x; // موضع الإضاءة الرئيسية (0 يسار … 1 يمين)
  const dark = !!set.dark;
  const rnd = rng(set.seed + 77);

  // ---- الجدار / الخلفية ----
  const wg = c.createLinearGradient(0, 0, 0, hor + (set.kind === "sweep" ? (H - hor) * 0.55 : 0));
  wg.addColorStop(0, set.wall[0]); wg.addColorStop(1, set.wall[1]);
  c.fillStyle = wg; c.fillRect(0, 0, W, H);

  // ---- الأرضية ----
  if (set.kind === "sweep") {
    // ورق خلفية متصل (cyc): لا خط أفق — الجدار ينحني ليصبح الأرض
    const fg = c.createLinearGradient(0, hor * 0.7, 0, H);
    fg.addColorStop(0, rgba(set.wall[1], 0)); fg.addColorStop(0.35, rgba(set.floor[0], 0.95)); fg.addColorStop(1, set.floor[1]);
    c.fillStyle = fg; c.fillRect(0, hor * 0.7, W, H - hor * 0.7);
    const tx = buildTexture(mk, { ...set, tone: set.floor[0] });
    c.globalAlpha = 0.5; c.fillStyle = c.createPattern(tx, "repeat"); c.fillRect(0, 0, W, H); c.globalAlpha = 1;
  } else {
    const tex = buildTexture(mk, set);
    c.save(); c.beginPath(); c.rect(0, hor, W, H - hor); c.clip();
    paintFloorPerspective(c, W, H, hor, tex);
    // ضباب جوي: الأبعد يمتزج بلون الجدار فلا يظهر خط أفق حاد
    const far = c.createLinearGradient(0, hor, 0, hor + (H - hor) * 0.5);
    far.addColorStop(0, rgba(set.wall[1], set.kind === "lowkey" ? 0.85 : 0.6)); far.addColorStop(1, rgba(set.wall[1], 0));
    c.fillStyle = far; c.fillRect(0, hor, W, (H - hor) * 0.5);
    // تظليل الأرضية: أقرب = أغمق قليلاً (انحدار الإضاءة)
    const near = c.createLinearGradient(0, hor + (H - hor) * 0.45, 0, H);
    near.addColorStop(0, "rgba(0,0,0,0)"); near.addColorStop(1, `rgba(0,0,0,${dark ? 0.5 : 0.2})`);
    c.fillStyle = near; c.fillRect(0, hor, W, H - hor);
    // لمعة سطح لامع: انعكاس لون الجدار على الأرض
    if (set.glossy) {
      const gl = c.createLinearGradient(0, hor, 0, hor + (H - hor) * 0.55);
      gl.addColorStop(0, rgba(set.wall[1], 0.38)); gl.addColorStop(1, rgba(set.wall[1], 0));
      c.fillStyle = gl; c.fillRect(0, hor, W, (H - hor) * 0.55);
    }
    c.restore();
    // حافة التقاء الجدار بالأرضية: خط ظل دقيق + ضوء صغير
    if (set.kind === "surface") {
      const e = c.createLinearGradient(0, hor - 5, 0, hor + 14);
      e.addColorStop(0, "rgba(0,0,0,0)"); e.addColorStop(0.35, `rgba(0,0,0,${dark ? 0.35 : 0.14})`); e.addColorStop(0.6, "rgba(255,255,255,0.07)"); e.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = e; c.fillRect(0, hor - 5, W, 19);
    }
  }

  // ---- الإضاءة الرئيسية على الجدار (softbox) ----
  const hx = kx * W, hy = Math.max(H * 0.18, hor * 0.42);
  const hot = c.createRadialGradient(hx, hy, 0, hx, hy, W * 0.95);
  const keyCol = set.keyColor || (dark ? mix(set.accent || "#8899ff", "#FFFFFF", 0.55) : "#FFFFFF");
  hot.addColorStop(0, rgba(keyCol, dark ? 0.34 : 0.36)); hot.addColorStop(0.5, rgba(keyCol, dark ? 0.1 : 0.1)); hot.addColorStop(1, rgba(keyCol, 0));
  c.fillStyle = hot; c.fillRect(0, 0, W, H);

  // ---- غسيل ضوء ناعم على الجدار خلف المنتج (بديل الحزمة المثلثة): بيضاوي بتدرج طويل بلا حواف ----
  if (set.kind === "lowkey") {
    const wx = lerp(W * 0.5, hx, 0.35), wy = hor * 0.62;
    c.save(); c.translate(wx, wy); c.scale(1, 1.35);
    const wash = c.createRadialGradient(0, 0, 0, 0, 0, W * 0.62);
    wash.addColorStop(0, rgba(keyCol, 0.26)); wash.addColorStop(0.35, rgba(keyCol, 0.12)); wash.addColorStop(0.7, rgba(keyCol, 0.035)); wash.addColorStop(1, rgba(keyCol, 0));
    c.fillStyle = wash; c.fillRect(-W, -H, W * 2, H * 2); c.restore();
  }

  // ---- بقعة ضوء على الأرض تحت المنتج ----
  const fy = Math.min(H * 0.98, focus.baseY + (H - focus.baseY) * 0.02);
  c.save(); c.translate(focus.cx + (0.5 - kx) * W * 0.06, fy); c.scale(1, 0.30);
  const pool = c.createRadialGradient(0, 0, 0, 0, 0, W * 0.62);
  pool.addColorStop(0, rgba(keyCol, dark ? 0.32 : 0.45)); pool.addColorStop(0.55, rgba(keyCol, dark ? 0.1 : 0.14)); pool.addColorStop(1, rgba(keyCol, 0));
  c.fillStyle = pool; c.beginPath(); c.arc(0, 0, W * 0.62, 0, Math.PI * 2); c.fill();
  c.restore();

  // ---- ضوء نافذة ناعم: غسيل قطري واحد عريض (بدل أشرطة حادة) + ظل خفيف في الطرف المقابل ----
  if (set.gobo) {
    const sgn = kx < 0.5 ? 1 : -1, x0 = kx < 0.5 ? 0 : W;
    const wl = c.createLinearGradient(x0, H * 0.05, x0 + sgn * W * 0.95, H * 0.75);
    wl.addColorStop(0, rgba(keyCol, 0.2 * set.gobo)); wl.addColorStop(0.45, rgba(keyCol, 0.06 * set.gobo)); wl.addColorStop(1, rgba(keyCol, 0));
    c.fillStyle = wl; c.fillRect(0, 0, W, H);
    const sd = c.createLinearGradient(W - x0, 0, W - x0 - sgn * W * 0.6, 0);
    sd.addColorStop(0, `rgba(10,8,6,${0.12 * set.gobo})`); sd.addColorStop(1, "rgba(10,8,6,0)");
    c.fillStyle = sd; c.fillRect(0, 0, W, H);
  }

  // ---- عمق الخامة: تموّجات لونية منخفضة التردد (جص/ورق استوديو) + بوكيه ناعم للمشاهد الداكنة ----
  softClouds(c, W, H, mk, rnd, dark);
  if (dark) softBokeh(c, W, H, rnd, mix(keyCol, set.accent || keyCol, 0.4), focus);

  // ---- تدرج لوني سينمائي (دفء الإضاءة / برودة الظل) ----
  c.save();
  c.globalCompositeOperation = "soft-light";
  const grade = c.createLinearGradient(0, 0, 0, H);
  grade.addColorStop(0, rgba(set.grade?.[0] || "#fff1dd", 0.32)); grade.addColorStop(1, rgba(set.grade?.[1] || "#c9d6ff", 0.28));
  c.fillStyle = grade; c.fillRect(0, 0, W, H);
  c.restore();

  // ---- فينييت ----
  const vg = c.createRadialGradient(W / 2, H * 0.46, W * 0.28, W / 2, H * 0.5, W * 0.95);
  vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, `rgba(0,0,0,${dark ? 0.55 : 0.26})`);
  c.fillStyle = vg; c.fillRect(0, 0, W, H);
  ditherCanvas(c, W, H, set.seed + 5);
}


/* ============ مساعدات الجودة (M1) — تُنفَّذ مرة واحدة لكل تصميم (البيئة مخزّنة) ============ */
/* تموّجات رمادية ناعمة بطبقتين (soft-light): تكسر تسطّح التدرجات وتعطي إحساس جص/ورق استوديو */
function softClouds(c, W, H, mk, rnd, dark) {
  for (const [n, a] of [[7, 0.2], [16, 0.12]]) {
    const w = n, h = Math.max(4, Math.round(n * H / W)), cv = mk(w, h), x = cv.getContext("2d");
    if (!x.createImageData) return;
    const id = x.createImageData(w, h);
    for (let i = 0; i < w * h; i++) { const v = 128 + (rnd() - 0.5) * 150; id.data[i * 4] = v; id.data[i * 4 + 1] = v; id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
    x.putImageData(id, 0, 0);
    c.save(); c.globalCompositeOperation = "soft-light"; c.globalAlpha = a * (dark ? 0.8 : 1); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high";
    c.drawImage(cv, 0, 0, W, H); c.restore();
  }
}

/* دوائر بوكيه ضبابية في المشاهد الداكنة: عمق فاخر دون أي حواف حادة */
function softBokeh(c, W, H, rnd, col, focus) {
  c.save(); c.globalCompositeOperation = "lighter";
  for (let i = 0; i < 9; i++) {
    const r = W * (0.035 + rnd() * 0.07), x = rnd() * W, y = H * (0.05 + rnd() * 0.5);
    if (Math.abs(x - focus.cx) < W * 0.14 && y > H * 0.2) continue; // لا بوكيه خلف المنتج مباشرة
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(col, 0.07)); g.addColorStop(0.65, rgba(col, 0.03)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

/* ديذرينغ بتوزيع مثلثي ±1.5 درجة: يزيل banding من التدرجات 8-بت؛ مرة واحدة على البيئة المخزّنة */
export function ditherCanvas(c, W, H, seed) {
  if (!c.getImageData) return;
  let img; try { img = c.getImageData(0, 0, W, H); } catch { return; }
  const d = img.data; let s = (seed >>> 0) || 1;
  const nx = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  for (let i = 0; i < d.length; i += 4) {
    const n = (nx() + nx() - 1) * 3; // ±3 → بعد التقريب ≈ ±1.5
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  c.putImageData(img, 0, 0);
}

/* ============ حبيبات الفيلم (تُرسم فوق كل شيء بإزاحة عشوائية في الفيديو) ============ */
export function makeGrain(mk, seed = 7) {
  const cv = mk(256, 256), c = cv.getContext("2d"), r = rng(seed);
  const id = c.createImageData ? c.createImageData(256, 256) : null;
  if (id) {
    for (let i = 0; i < 256 * 256; i++) { const v = r() > 0.5 ? 255 : 0; id.data[i * 4] = v; id.data[i * 4 + 1] = v; id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 9 + r() * 14; }
    c.putImageData(id, 0, 0);
  } else {
    for (let i = 0; i < 4000; i++) { c.fillStyle = rgba(r() > 0.5 ? "#FFFFFF" : "#000000", 0.05); c.fillRect(r() * 256, r() * 256, 1.5, 1.5); }
  }
  return cv;
}

/* ============ المنصة (Pedestal) بهندسة متسقة: المنتج يقف على وجهها العلوي ============ */
export function pedestalGeometry(ped) {
  const rx = ped.w / 2, ry = ped.kind === "cyl" ? rx * 0.17 : ped.w * 0.085;
  return { rx, ry, topY: ped.topY, baseY: ped.topY + ry * 0.08 };
}

export function paintPedestal(c, ped, set, kx = 0.3, shade = 1) {
  const { rx, ry, topY } = pedestalGeometry(ped);
  const cx = ped.cx, h = ped.h, tone = ped.tone;
  const dk = (a) => mix(tone, "#000000", a), lt = (a) => mix(tone, "#FFFFFF", a);
  c.save();
  // ظل الأرضية تحت المنصة
  c.save(); c.translate(cx + (kx < 0.5 ? 1 : -1) * rx * 0.12, topY + h + ry * 0.2); c.scale(1, 0.2);
  const sg = c.createRadialGradient(0, 0, 0, 0, 0, rx * 1.5);
  sg.addColorStop(0, "rgba(0,0,0,0.55)"); sg.addColorStop(0.6, "rgba(0,0,0,0.2)"); sg.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = sg; c.beginPath(); c.arc(0, 0, rx * 1.5, 0, Math.PI * 2); c.fill(); c.restore();

  if (ped.kind === "cyl") {
    // الجسم: تظليل أسطواني
    const lg = c.createLinearGradient(cx - rx, 0, cx + rx, 0);
    const kp = clamp(kx, 0.15, 0.85);
    lg.addColorStop(0, dk(0.5)); lg.addColorStop(Math.max(0.05, kp - 0.12), lt(0.1)); lg.addColorStop(kp, lt(0.28)); lg.addColorStop(Math.min(0.95, kp + 0.25), dk(0.2)); lg.addColorStop(1, dk(0.62));
    c.fillStyle = lg;
    c.beginPath(); c.moveTo(cx - rx, topY); c.lineTo(cx - rx, topY + h); c.ellipse(cx, topY + h, rx, ry, 0, Math.PI, 0, true); c.lineTo(cx + rx, topY); c.closePath(); c.fill();
    // ظل الأعلى على الجسم (ambient)
    const ag = c.createLinearGradient(0, topY, 0, topY + h);
    ag.addColorStop(0, "rgba(0,0,0,0.28)"); ag.addColorStop(0.25, "rgba(0,0,0,0)"); ag.addColorStop(1, "rgba(0,0,0,0.3)");
    c.fillStyle = ag;
    c.beginPath(); c.moveTo(cx - rx, topY); c.lineTo(cx - rx, topY + h); c.ellipse(cx, topY + h, rx, ry, 0, Math.PI, 0, true); c.lineTo(cx + rx, topY); c.closePath(); c.fill();
    // الوجه العلوي
    const tg = c.createRadialGradient(cx + (kp - 0.5) * rx, topY - ry * 0.2, 0, cx, topY, rx);
    tg.addColorStop(0, lt(0.5)); tg.addColorStop(1, lt(0.08));
    c.fillStyle = tg; c.beginPath(); c.ellipse(cx, topY, rx, ry, 0, 0, Math.PI * 2); c.fill();
    c.lineWidth = Math.max(1.5, rx * 0.012); c.strokeStyle = "rgba(255,255,255,0.55)";
    c.beginPath(); c.ellipse(cx, topY, rx, ry, 0, 0.05, Math.PI - 0.05); c.stroke();
  } else {
    const x0 = cx - rx, x1 = cx + rx, kp = clamp(kx, 0.15, 0.85);
    // الوجه الأمامي
    const fg = c.createLinearGradient(x0, 0, x1, 0);
    fg.addColorStop(0, dk(0.25)); fg.addColorStop(kp, lt(0.12)); fg.addColorStop(1, dk(0.4));
    c.fillStyle = fg; c.fillRect(x0, topY + ry, rx * 2, h - ry);
    const ag = c.createLinearGradient(0, topY + ry, 0, topY + h);
    ag.addColorStop(0, "rgba(0,0,0,0.3)"); ag.addColorStop(0.22, "rgba(0,0,0,0)"); ag.addColorStop(1, "rgba(0,0,0,0.32)");
    c.fillStyle = ag; c.fillRect(x0, topY + ry, rx * 2, h - ry);
    // الوجه العلوي (منظور خفيف)
    const inset = rx * 0.07;
    const tg = c.createLinearGradient(0, topY - ry, 0, topY + ry);
    tg.addColorStop(0, lt(0.22)); tg.addColorStop(1, lt(0.5));
    c.fillStyle = tg; c.beginPath(); c.moveTo(x0 + inset, topY - ry); c.lineTo(x1 - inset, topY - ry); c.lineTo(x1, topY + ry); c.lineTo(x0, topY + ry); c.closePath(); c.fill();
    c.lineWidth = Math.max(1.5, rx * 0.01); c.strokeStyle = "rgba(255,255,255,0.6)";
    c.beginPath(); c.moveTo(x0, topY + ry); c.lineTo(x1, topY + ry); c.stroke();
    c.strokeStyle = "rgba(0,0,0,0.25)"; c.beginPath(); c.moveTo(x0 + 1, topY + ry + 2); c.lineTo(x1 - 1, topY + ry + 2); c.stroke();
  }
  c.restore();
}

/* مسار الوجه العلوي للمنصة (لقصّ الظل والانعكاس داخله) */
export function pedestalTopPath(c, ped) {
  const { rx, ry, topY } = pedestalGeometry(ped);
  c.beginPath();
  if (ped.kind === "cyl") c.ellipse(ped.cx, topY, rx * 0.98, ry * 0.96, 0, 0, Math.PI * 2);
  else { const x0 = ped.cx - rx, x1 = ped.cx + rx; c.moveTo(x0 + rx * 0.07, topY - ry); c.lineTo(x1 - rx * 0.07, topY - ry); c.lineTo(x1, topY + ry); c.lineTo(x0, topY + ry); c.closePath(); }
}

/* ============ جسيمات الغبار في حزمة الضوء (فيديو/لقطات الإضاءة المنخفضة فقط) ============ */
export function paintDust(c, W, H, set, t) {
  if (set.kind !== "lowkey") return;
  const r = rng(set.seed + 501);
  c.save();
  for (let i = 0; i < 26; i++) {
    const bx = r() * W, by = r() * H * 0.8, sp = 8 + r() * 22, ph = r() * 6.28;
    const x = bx + Math.sin(t * 0.3 + ph) * W * 0.02, y = (by + t * sp) % (H * 0.85);
    const a = (0.12 + 0.2 * r()) * (0.6 + 0.4 * Math.sin(t * 1.3 + ph));
    c.fillStyle = `rgba(255,255,255,${Math.max(0, a).toFixed(3)})`;
    c.beginPath(); c.arc(x, y, 1.2 + r() * 2.2, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}
