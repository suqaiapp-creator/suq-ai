/*
 * رسم إطارات الفيديو الإعلاني على canvas في المتصفح (مجاني بالكامل، بدون سيرفر وبدون ذكاء اصطناعي).
 * يُستخدم مع MediaRecorder لتصدير الفيديو.
 */
import { PALETTES } from "./themes";
import { studioGeometry, priceButtonBoxes, contactRows } from "./layouts";

const FONT = "Tahoma, 'Noto Sans Arabic', 'Segoe UI', sans-serif";
export const VIDEO_SECONDS = 5;

const ease = (x) => { x = Math.max(0, Math.min(1, x)); return 1 - Math.pow(1 - x, 3); };

function rr(c, x, y, w, h, r) {
  c.beginPath();
  if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h);
}

function wrap(c, t, mw) {
  const words = String(t || "").split(/\s+/).filter(Boolean);
  let lines = [], cur = "";
  words.forEach((w) => {
    const n = cur ? cur + " " + w : w;
    if (c.measureText(n).width > mw && cur) { lines.push(cur); cur = w; } else cur = n;
  });
  if (cur) lines.push(cur);
  if (lines.length > 2) lines = [lines[0], lines.slice(1).join(" ")];
  return lines;
}

function wrapN(c, t, mw, max) {
  const words = String(t || "").split(/\s+/).filter(Boolean);
  const lines = []; let cur = "";
  words.forEach((w) => {
    const n = cur ? cur + " " + w : w;
    if (c.measureText(n).width > mw && cur) { lines.push(cur); cur = w; } else cur = n;
  });
  if (cur) lines.push(cur);
  return lines.length > max ? [...lines.slice(0, max - 1), lines.slice(max - 1).join(" ")] : lines;
}

function fit(c, t, mw, size, weight) {
  let s = size;
  c.font = `${weight} ${s}px ${FONT}`;
  while (c.measureText(t).width > mw && s > 9) { s--; c.font = `${weight} ${s}px ${FONT}`; }
}

export function drawAdFrame(c, W0, H0, t, { palette = "night", layout = "hero", format = "1:1", language = "ar", copy, image }) {
  const P = PALETTES[palette] || PALETTES.night;
  // نفس قياسات الصورة (مقاس 1080 عرض) ثم نكبّر/نصغّر للكانفس
  const productSize = image && image.width ? { width: image.width, height: image.height } : null;
  const G = studioGeometry({ format, layout, language, copy, productSize });
  const { W, H, rtl, B, fh, ft, btnH, features, chipH, chipCy, titleSize, lines, titleH, subH, titleTop, prodTop, areaH, dw, dh, cx, cy, safeTop } = G;
  const k = W0 / W;
  const x = W / 2;
  c.save();
  c.scale(k, k);
  c.direction = rtl ? "rtl" : "ltr"; c.textAlign = "center"; c.textBaseline = "middle";

  const g = c.createLinearGradient(0, 0, W * 0.4, H);
  g.addColorStop(0, P.bg[0]); g.addColorStop(1, P.bg[1]);
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  const gr = Math.max(dw, dh) * 1.05;
  const rg = c.createRadialGradient(cx, cy, 0, cx, cy, gr);
  rg.addColorStop(0, P.accent + "61"); rg.addColorStop(1, P.accent + "00");
  c.fillStyle = rg; c.fillRect(0, 0, W, H);
  if (B) { c.fillStyle = P.accent + "22"; rr(c, W * 0.05, prodTop, W * 0.9, areaH, W * 0.05); c.fill(); }
  if (G.SP) {
    const d = Math.min(W * 0.86, areaH * 0.98), pulse = 1 + 0.015 * Math.sin(t * 2);
    c.fillStyle = P.accent + "33"; c.beginPath(); c.arc(cx, cy, (d / 2) * pulse, 0, 7); c.fill();
    c.strokeStyle = P.accent + "55"; c.lineWidth = 3; c.fillStyle = P.accent + "1F";
    c.beginPath(); c.arc(cx, cy, (d * 0.42) * pulse, 0, 7); c.fill(); c.stroke();
  }

  // اسم المحل
  c.globalAlpha = ease((t - 0.1) / 0.5); c.fillStyle = P.ink;
  if (copy.shopName) { fit(c, copy.shopName, W * 0.5, W * 0.04, "700"); c.fillText(copy.shopName, x, safeTop + W * 0.058); }
  c.globalAlpha = 1;

  // المنتج
  const pIn = ease((t - 0.2) / 0.9), sc = 0.8 + 0.2 * pIn + (0.03 * t) / VIDEO_SECONDS, bob = Math.sin(t * 2) * H * 0.004;
  c.globalAlpha = 0.3 * pIn; c.fillStyle = "#000";
  c.beginPath(); c.ellipse(cx, cy + dh * 0.5 * sc, dw * 0.42 * sc, Math.max(8, dw * 0.04), 0, 0, 7); c.fill();
  if (image && image.width) {
    const iw = dw * sc, ih = dh * sc;
    c.globalAlpha = pIn; c.save();
    c.shadowColor = "rgba(0,0,0,.45)"; c.shadowBlur = W * 0.04; c.shadowOffsetY = W * 0.015;
    c.drawImage(image, cx - iw / 2, cy + bob - ih / 2, iw, ih);
    c.restore();
  }
  c.globalAlpha = 1;

  // شارة الخصم
  if (copy.discount) {
    const e = ease((t - 1.5) / 0.5);
    if (e > 0) {
      const d = W * 0.19, dx = (rtl ? W * 0.05 : W - W * 0.05 - d) + d / 2, dy = prodTop + W * 0.01 + d / 2;
      c.save(); c.translate(dx, dy); c.scale(e, e);
      c.beginPath(); c.arc(0, 0, d / 2, 0, 7); c.fillStyle = "#E53935"; c.fill();
      fit(c, copy.discount, d * 0.8, W * 0.036, "700"); c.fillStyle = "#fff"; c.fillText(copy.discount, 0, 0); c.restore();
    }
  }

  // العنوان والوصف
  if (G.SPLIT) {
    const sp = G.split, al = rtl ? "right" : "left", tx = rtl ? sp.textLeft + sp.textWidth : sp.textLeft;
    c.font = `800 ${W * 0.056}px ${FONT}`;
    const tl2 = wrapN(c, copy.title, sp.textWidth, 4);
    const lh2 = W * 0.056 * 1.3, startY = sp.titleTop + sp.titleH - tl2.length * lh2;
    tl2.forEach((l, i) => {
      const e = ease((t - 0.6 - i * 0.15) / 0.6);
      c.globalAlpha = e; c.fillStyle = P.ink; c.textAlign = al; c.font = `800 ${W * 0.056}px ${FONT}`;
      c.fillText(l, tx, startY + i * lh2 + lh2 / 2 + (1 - e) * 40);
    });
    if (copy.subtitle) {
      const e = ease((t - 1.1) / 0.6);
      c.globalAlpha = e; c.fillStyle = P.sub; c.textAlign = al; c.font = `400 ${W * 0.036}px ${FONT}`;
      wrapN(c, copy.subtitle, sp.textWidth, 3).forEach((l, i) => c.fillText(l, tx, sp.subTop + i * W * 0.05 + W * 0.025 + (1 - e) * 30));
    }
    c.textAlign = "center";
  } else {
    c.font = `800 ${titleSize}px ${FONT}`;
    const tl = lines === 2 ? wrap(c, copy.title, W * 0.88) : [copy.title];
    const lh = titleH / lines;
    tl.forEach((l, i) => {
      const e = ease((t - 0.6 - i * 0.15) / 0.6);
      c.globalAlpha = e; c.fillStyle = P.ink; fit(c, l, W * 0.88, titleSize, "800");
      c.fillText(l, x, titleTop + i * lh + lh / 2 + (1 - e) * 50);
    });
    if (subH) {
      const e = ease((t - 1.1) / 0.6);
      c.globalAlpha = e; c.fillStyle = P.sub; fit(c, copy.subtitle, W * 0.88, W * 0.038, "400");
      c.fillText(copy.subtitle, x, titleTop + titleH + subH / 2 + (1 - e) * 30);
    }
  }

  // الميزات
  const gap = W * 0.02, cw = (W * 0.9 - gap * (features.length - 1)) / (features.length || 1);
  features.forEach((s, i) => {
    const e = ease((t - 1.5 - i * 0.2) / 0.4); if (e <= 0) return;
    const cxx = (rtl ? W * 0.95 - cw / 2 - i * (cw + gap) : W * 0.05 + cw / 2 + i * (cw + gap));
    c.globalAlpha = e; rr(c, cxx - cw / 2, chipCy - chipH / 2 + (1 - e) * 20, cw, chipH, chipH / 2);
    c.fillStyle = P.accent + "47"; c.fill(); c.strokeStyle = P.accent; c.lineWidth = 1.5; c.stroke();
    c.fillStyle = P.ink; fit(c, s, cw * 0.86, W * 0.032, "700"); c.fillText(s, cxx, chipCy + (1 - e) * 20);
  });

  // السعر + الزر
  c.globalAlpha = 1;
  const boxes = priceButtonBoxes(G, copy);
  const e3 = ease((t - 2.1) / 0.5), pu = 1 + 0.03 * Math.sin(Math.max(0, t - 2.1) * 5);
  const drawBox = (box, fill, ink, label, size, pulse) => {
    if (!box || e3 <= 0) return;
    c.globalAlpha = e3; c.save(); c.translate(box.left + box.width / 2, box.top + box.height / 2); c.scale(pulse, pulse);
    rr(c, -box.width / 2, -box.height / 2, box.width, box.height, btnH / 2); c.fillStyle = fill; c.fill();
    c.fillStyle = ink; fit(c, label, box.width * 0.88, size, "700"); c.fillText(label, 0, 0); c.restore();
  };
  drawBox(boxes.price, P.accent, "#fff", copy.price, W * 0.045, 1);
  drawBox(boxes.cta, P.btnBg, P.btnText, copy.cta, W * 0.042, pu);

  // شريط التواصل
  const fa = ease((t - 0.8) / 0.5);
  c.globalAlpha = fa; c.save(); c.translate(0, (1 - fa) * fh);
  c.fillStyle = P.ink + "17"; c.fillRect(0, ft, W, H - ft);
  c.fillStyle = P.accent; c.fillRect(0, ft, W, W * 0.005);
  const { first, second } = contactRows(copy, language);
  const col = (rows, xx, al) => rows.slice(0, 2).forEach((txt, i) => {
    c.textAlign = al; c.fillStyle = P.ink; fit(c, txt, W * 0.45, W * (G.tall ? 0.036 : 0.034), "700");
    c.fillText(txt, xx, ft + fh * (rows.length > 1 ? 0.3 + i * 0.4 : 0.5));
  });
  col(first, rtl ? W * 0.95 : W * 0.05, rtl ? "right" : "left");
  col(second, rtl ? W * 0.05 : W * 0.95, rtl ? "left" : "right");
  c.restore();

  // لمعة
  c.globalAlpha = 1;
  const p = (t - 2.7) / 0.8;
  if (p > 0 && p < 1) {
    const x0 = -W * 0.3 + p * W * 1.6, sg = c.createLinearGradient(x0, 0, x0 + W * 0.3, H * 0.3);
    sg.addColorStop(0, "rgba(255,255,255,0)"); sg.addColorStop(0.5, "rgba(255,255,255,.16)"); sg.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = sg; c.fillRect(0, 0, W, H);
  }
  c.restore();
}

export function pickVideoMime() {
  if (typeof MediaRecorder === "undefined") return null;
  const list = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  return list.find((m) => MediaRecorder.isTypeSupported(m)) || null;
}

/* يسجل الحركة على الكانفس ويرجع Blob جاهز للتحميل */
export function recordAdVideo(canvas, drawAt, { seconds = VIDEO_SECONDS, fps = 30 } = {}) {
  return new Promise((resolve, reject) => {
    const mime = pickVideoMime();
    if (!mime || !canvas.captureStream) return reject(new Error("المتصفح ما يدعم تصدير الفيديو"));
    const chunks = [];
    const recorder = new MediaRecorder(canvas.captureStream(fps), { mimeType: mime, videoBitsPerSecond: 6_000_000 });
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.onerror = () => reject(new Error("فشل تسجيل الفيديو"));
    recorder.onstop = () => resolve({ blob: new Blob(chunks, { type: mime.split(";")[0] }), mime: mime.split(";")[0] });
    const start = performance.now();
    recorder.start();
    const tick = (now) => {
      const t = (now - start) / 1000;
      drawAt(Math.min(t, seconds));
      if (t >= seconds + 0.2) recorder.stop(); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
