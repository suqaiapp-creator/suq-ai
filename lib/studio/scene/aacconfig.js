// Safari/iOS AudioEncoder قد يُسلّم decoderConfig.description كـ ES_Descriptor كامل (tag 3 → 4 → 5)
// بدل AudioSpecificConfig الخام. mp4-muxer يضع description كما هي داخل tag 5 فيصير الوصف متداخلاً
// ويفشل فك الترميز ("Audio object type 0 is not implemented"). هنا نستخرج ASC الخام بفحص صارم للحدود.
// أي بيانات ناقصة أو تالفة ترفع AacConfigError (لا تخمين ولا تمرير صامت).
export class AacConfigError extends Error { constructor(msg) { super(`aac_config_invalid:${msg}`); this.name = "AacConfigError"; } }

const SR_TABLE = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
const MAX_DEPTH = 4;

// طول MPEG-4 descriptor: 1..4 بايت، 7 بتات لكل بايت والبت العالي = متابعة
function readTagLen(b, p, end) {
  if (p >= end) throw new AacConfigError("truncated_tag");
  let len = 0, n = 0, more = true;
  while (more) {
    if (n >= 4) throw new AacConfigError("length_too_long");
    if (p + 1 + n >= end) throw new AacConfigError("truncated_length");
    const v = b[p + 1 + n]; len = (len << 7) | (v & 0x7f); more = !!(v & 0x80); n++;
  }
  return { tag: b[p], len, body: p + 1 + n };
}

function walk(b, start, end, depth) {
  if (depth > MAX_DEPTH) throw new AacConfigError("too_deep");
  let p = start;
  while (p < end) {
    const { tag, len, body } = readTagLen(b, p, end), stop = body + len;
    if (stop > end) throw new AacConfigError("descriptor_overruns_parent");
    if (tag === 0x05) return b.subarray(body, stop);
    if (tag === 0x03) { // ES_ID(2) + flags(1) [+ dependsOn(2)] [+ URL(1+n)] [+ OCR(2)]
      if (len < 3) throw new AacConfigError("es_descr_short");
      let q = body + 3; const fl = b[body + 2];
      if (fl & 0x80) q += 2;
      if (fl & 0x40) { if (q >= stop) throw new AacConfigError("url_overruns"); q += 1 + b[q]; }
      if (fl & 0x20) q += 2;
      if (q > stop) throw new AacConfigError("es_descr_flags_overrun");
      const r = walk(b, q, stop, depth + 1); if (r) return r;
    } else if (tag === 0x04) { // objectType(1)+streamType(1)+bufferSize(3)+maxBitrate(4)+avgBitrate(4)
      if (len < 13) throw new AacConfigError("dec_config_short");
      const r = walk(b, body + 13, stop, depth + 1); if (r) return r;
    }
    p = stop; // 0x06 SLConfig وغيره: يُتخطى بحدوده
  }
  return null;
}

/** يحلل AudioSpecificConfig الخام ويتحقق من صحته. يرفع AacConfigError إن كان ناقصاً/غير صالح. */
export function parseAudioSpecificConfig(asc) {
  if (!asc || asc.length < 2) throw new AacConfigError("asc_too_short");
  let bit = 0;
  const read = (n) => { let v = 0; for (let i = 0; i < n; i++, bit++) { const byte = asc[bit >> 3]; if (byte === undefined) throw new AacConfigError("asc_truncated"); v = (v << 1) | ((byte >> (7 - (bit & 7))) & 1); } return v; };
  let objectType = read(5); if (objectType === 31) objectType = 32 + read(6);
  const srIdx = read(4); let sampleRate;
  if (srIdx === 15) sampleRate = read(24); else if (srIdx < SR_TABLE.length) sampleRate = SR_TABLE[srIdx]; else throw new AacConfigError("bad_sampling_index");
  const channelConfig = read(4);
  if (objectType === 0) throw new AacConfigError("object_type_0");
  if (channelConfig === 0 || channelConfig > 7) throw new AacConfigError("bad_channel_config");
  return { objectType, sampleRate, channels: channelConfig === 7 ? 8 : channelConfig };
}

/** يتحقق أن ASC متوافق مع الإعدادات المطلوبة (AAC-LC افتراضياً) */
export function assertAscMatches(asc, { sampleRate, channels, objectType = 2 } = {}) {
  const c = parseAudioSpecificConfig(asc);
  if (c.objectType !== objectType) throw new AacConfigError(`object_type:${c.objectType}!=${objectType}`);
  if (sampleRate && c.sampleRate !== sampleRate) throw new AacConfigError(`sample_rate:${c.sampleRate}!=${sampleRate}`);
  if (channels && c.channels !== channels) throw new AacConfigError(`channels:${c.channels}!=${channels}`);
  return c;
}

/** يعيد AudioSpecificConfig الخام (Uint8Array)؛ إن كان الوصف خاماً أصلاً يعيده كما هو بعد التحقق. */
export function extractAudioSpecificConfig(description) {
  const b = description instanceof ArrayBuffer ? new Uint8Array(description)
    : ArrayBuffer.isView(description) ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength) : null;
  if (!b || b.length < 2) throw new AacConfigError("empty_description");
  // ASC خام يبدأ بـ audioObjectType (5 بتات) → البايت الأول 3/4/5 يعني نوعاً 0 (غير صالح) أي وصف ملفوف
  let asc = b;
  if (b[0] === 0x03 || b[0] === 0x04 || b[0] === 0x05) {
    const found = walk(b, 0, b.length, 0);
    if (!found) throw new AacConfigError("no_decoder_specific_info");
    asc = new Uint8Array(found);
  }
  parseAudioSpecificConfig(asc); // صالح؟
  return asc;
}

/** يُصحّح meta الخاصة بـ EncodedAudioChunk ويتحقق من توافقها مع إعداد الترميز المطلوب. */
export function fixAudioMeta(meta, expect) {
  const d = meta?.decoderConfig?.description;
  if (!d) return meta;
  const asc = extractAudioSpecificConfig(d);
  if (expect) assertAscMatches(asc, expect);
  return { ...meta, decoderConfig: { ...meta.decoderConfig, description: asc } };
}
