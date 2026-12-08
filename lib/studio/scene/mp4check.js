/*
 * فحص ملف MP4 الناتج قبل إظهار نجاح التصدير: الأبعاد الفعلية، وجود مسار صوت، المدة، وتزامن مسار الصوت مع الفيديو.
 * يقرأ بنية الصناديق (moov/trak/mdia/mdhd/hdlr/stsd/stsz) فقط — لا يفك الترميز، ويعمل في المتصفح وفي Node (للاختبارات).
 */
import { parseAudioSpecificConfig } from "./aacconfig.js";
const u32 = (d, o) => d.getUint32(o);
const fourcc = (d, o) => String.fromCharCode(d.getUint8(o), d.getUint8(o + 1), d.getUint8(o + 2), d.getUint8(o + 3));

function* boxes(d, start, end) {
  let o = start;
  while (o + 8 <= end) {
    let size = u32(d, o); const type = fourcc(d, o + 4); let hdr = 8;
    if (size === 1) { size = Number(d.getBigUint64(o + 8)); hdr = 16; } else if (size === 0) size = end - o;
    if (size < hdr || o + size > end) return;
    yield { type, start: o + hdr, end: o + size };
    o += size;
  }
}
// فحص esds الصوتي بحدود صارمة: يعيد "ok" | "wrapped" (ASC ملفوف بوصف آخر) | "invalid:<سبب>" (ناقص/تالف/غير AAC-LC صالح).
// لا يقرأ خارج [start,end) أبداً؛ أي تجاوز يُعدّ تالفاً.
function checkEsds(d, start, end) {
  const lim = Math.min(end, d.byteLength);
  let i = -1;
  for (let k = start; k + 4 <= lim; k++) if (d.getUint8(k) === 0x65 && d.getUint8(k + 1) === 0x73 && d.getUint8(k + 2) === 0x64 && d.getUint8(k + 3) === 0x73) { i = k; break; } // "esds"
  if (i < 0) return "invalid:no_esds";
  let p = i + 8; // fourcc + version/flags
  const need = (n) => { if (p + n > lim) throw new RangeError("overrun"); };
  const tag = () => { need(1); return d.getUint8(p++); };
  const len = () => { let l = 0; for (let n = 0; n < 4; n++) { need(1); const v = d.getUint8(p++); l = (l << 7) | (v & 0x7f); if (!(v & 0x80)) return l; } throw new RangeError("len"); };
  try {
    if (tag() !== 0x03) return "invalid:no_es_descr"; const l3 = len(); const end3 = p + l3; need(l3); p += 3;
    if (tag() !== 0x04) return "invalid:no_dec_config"; const l4 = len(); if (p + l4 > end3) return "invalid:dec_config_overrun"; p += 13;
    if (tag() !== 0x05) return "invalid:no_dsi"; const l5 = len(); need(l5); if (p + l5 > end3) return "invalid:dsi_overrun";
    if (l5 < 2) return "invalid:dsi_short";
    const f = d.getUint8(p); if (f === 0x03 || f === 0x04 || f === 0x05) return "wrapped";
    const asc = new Uint8Array(l5); for (let k = 0; k < l5; k++) asc[k] = d.getUint8(p + k);
    const c = parseAudioSpecificConfig(asc); if (c.objectType !== 2) return `invalid:object_type_${c.objectType}`;
    return "ok";
  } catch (e) { return `invalid:${e?.message || e}`; }
}
const child = (d, box, type) => { for (const b of boxes(d, box.start, box.end)) if (b.type === type) return b; return null; };

export function parseMp4(buffer) {
  const d = new DataView(buffer instanceof ArrayBuffer ? buffer : buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
  const out = { tracks: [], movieDuration: null, brands: null, fragmented: false };
  for (const top of boxes(d, 0, d.byteLength)) {
    if (top.type === "ftyp") out.brands = fourcc(d, top.start);
    if (top.type === "moof") out.fragmented = true;
    if (top.type !== "moov") continue;
    const mvhd = child(d, top, "mvhd");
    if (mvhd) { const v = d.getUint8(mvhd.start); const ts = v === 1 ? u32(d, mvhd.start + 20) : u32(d, mvhd.start + 12); const dur = v === 1 ? Number(d.getBigUint64(mvhd.start + 24)) : u32(d, mvhd.start + 16); out.movieDuration = dur / ts; }
    for (const trak of boxes(d, top.start, top.end)) {
      if (trak.type !== "trak") continue;
      const t = { type: null, codec: null, width: 0, height: 0, duration: null, samples: 0 };
      const tkhd = child(d, trak, "tkhd");
      if (tkhd) { t.width = Math.round(d.getUint32(tkhd.end - 8) / 65536); t.height = Math.round(d.getUint32(tkhd.end - 4) / 65536); }
      const mdia = child(d, trak, "mdia");
      if (mdia) {
        const mdhd = child(d, mdia, "mdhd");
        if (mdhd) { const v = d.getUint8(mdhd.start); const ts = v === 1 ? u32(d, mdhd.start + 20) : u32(d, mdhd.start + 12); const dur = v === 1 ? Number(d.getBigUint64(mdhd.start + 24)) : u32(d, mdhd.start + 16); t.duration = dur / ts; }
        const hdlr = child(d, mdia, "hdlr"); if (hdlr) t.type = fourcc(d, hdlr.start + 8);
        const minf = child(d, mdia, "minf"), stbl = minf && child(d, minf, "stbl");
        if (stbl) {
          const stsd = child(d, stbl, "stsd"); if (stsd) t.codec = fourcc(d, stsd.start + 12);
          if (stsd && t.codec === "mp4a") t.esds = checkEsds(d, stsd.start, stsd.end);
          const stsz = child(d, stbl, "stsz"); if (stsz) t.samples = u32(d, stsz.start + 8);
          if (t.type === "vide" && stsd) { // الأبعاد من مدخل العينة (أدق من tkhd عند وجود تحويل)
            const w = d.getUint16(stsd.start + 8 + 8 + 24), h = d.getUint16(stsd.start + 8 + 8 + 26); if (w && h) { t.codedWidth = w; t.codedHeight = h; }
          }
        }
      }
      out.tracks.push(t);
    }
  }
  return out;
}

/** يرجع { ok, issues[], info } — issues قائمة أسباب صريحة (لا تُخفض الدقة ولا يُعلن النجاح مع أي منها) */
export function validateExport(buffer, { width, height, seconds, wantAudio, tolerance = 0.35, probedDuration = null }) {
  const issues = []; let info;
  try { info = parseMp4(buffer); } catch (e) { return { ok: false, issues: ["mp4_unparseable"], info: null }; }
  const v = info.tracks.find((t) => t.type === "vide"), a = info.tracks.find((t) => t.type === "soun");
  if (!v) issues.push("no_video_track");
  else {
    const w = v.codedWidth || v.width, h = v.codedHeight || v.height;
    if (w !== width || h !== height) issues.push(`size_mismatch:${w}x${h}!=${width}x${height}`);
    const vdur = info.fragmented ? probedDuration : v.duration; // ملفات MediaRecorder مجزّأة (fMP4): المدة من عنصر الفيديو لا من moov
    if (!info.fragmented && !v.samples) issues.push("video_no_samples");
    if (vdur != null && Number.isFinite(vdur) && Math.abs(vdur - seconds) > Math.max(tolerance, seconds * 0.08)) issues.push(`video_duration:${vdur.toFixed(2)}!=${seconds}`);
  }
  if (wantAudio) {
    if (!a) issues.push("no_audio_track");
    else {
      if (!info.fragmented && !a.samples) issues.push("audio_no_samples");
      if (a.esds === "wrapped") issues.push("audio_config_wrapped"); else if (a.esds && a.esds !== "ok") issues.push(`audio_config_${a.esds}`);
      if (!info.fragmented && a.duration != null && v?.duration != null && Math.abs(a.duration - v.duration) > tolerance) issues.push(`av_desync:${(a.duration - v.duration).toFixed(2)}s`);
    }
  } else if (a) issues.push("unexpected_audio_track");
  return { ok: !issues.length, issues, info: { video: v && { w: v.codedWidth || v.width, h: v.codedHeight || v.height, dur: v.duration, frames: v.samples, codec: v.codec }, audio: a && { dur: a.duration, samples: a.samples, codec: a.codec }, movieDuration: info.movieDuration } };
}
