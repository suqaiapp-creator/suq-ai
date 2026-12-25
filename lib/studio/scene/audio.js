/*
 * موسيقى وتأثيرات صوتية اختيارية — مولَّدة برمجياً بالكامل داخل المتصفح (WebAudio) بدون أي ملف صوتي خارجي،
 * لذلك لا توجد حقوق نشر ولا ترخيص ولا تكلفة: الاستخدام التجاري حر. الصوت يُسجَّل في الفيديو فقط ولا يُسمَع أثناء التسجيل.
 */
export function createAudioContext() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC(); if (ctx.resume) ctx.resume();
    return ctx;
  } catch { return null; }
}

const noiseBuf = (ctx, sec) => { const n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return b; };

export function buildSoundtrack(ctx, D, shots, { music = true, sfx = true, mood = "warm", voice = null, defer = false, destination = null, lead = 0.04, level = 1, style = null } = {}) {
  const dest = destination || ctx.createMediaStreamDestination(); // destination: عقدة جاهزة (OfflineAudioContext.destination) للتصدير بلا زمن حقيقي
  // ليميتر نهائي (يمنع التشبع ويسمح برفع المستوى الكلي) بدل ضاغط عام يسحق الكلام مع الموسيقى
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -4; comp.knee.value = 0; comp.ratio.value = 20; comp.attack.value = 0.002; comp.release.value = 0.12; comp.connect(dest);
  const master = ctx.createGain(); master.gain.value = 0.0; master.connect(comp);
  // مع وجود تعليق صوتي نخفض الموسيقى والمؤثرات أصلاً (هي خلفية لا بطل) ثم تُخفض أكثر أثناء الكلام
  // موسيقى فقط: أعلى لتبلغ جهارة المنصات (سقف القمة يحميها عند التصدير)؛ مع التعليق: خلفية بنصف المستوى
  const bedBase = ctx.createGain(); bedBase.gain.value = (voice?.clips?.length ? (voice.bed ?? 0.5) : 1.8) * Math.max(0, Math.min(1.5, level)); bedBase.connect(master);
  const musicBus = ctx.createGain(), sfxBus = ctx.createGain(); musicBus.connect(bedBase); sfxBus.connect(bedBase);
  const duck = (clips, T0d) => { // خفض الموسيقى والمؤثرات تلقائياً أثناء التعليق ثم إرجاعها بنعومة
    musicBus.gain.setValueAtTime(1, T0d); sfxBus.gain.setValueAtTime(1, T0d);
    // ندمج المقاطع المتقاربة (فجوة < 0.6ث) في فترة خفض واحدة؛ وإلا يسبق إرجاعُ مقطعٍ سابق خفضَ اللاحق فتعلو الموسيقى فوق الكلام
    const spans = [];
    for (const c of [...clips].sort((a, b) => a.start - b.start)) { const last = spans[spans.length - 1]; if (last && c.start - last.end < 0.6) last.end = Math.max(last.end, c.end); else spans.push({ start: c.start, end: c.end }); }
    for (const c of spans) {
      const s = T0d + c.start, e = T0d + c.end;
      musicBus.gain.setTargetAtTime(voice?.duckGain ?? 0.2, Math.max(T0d, s - 0.12), 0.08); musicBus.gain.setTargetAtTime(1, e + (voice?.duckHold ?? 0.05), voice?.duckRelease ?? 0.25); // الخيارات الاختيارية: duckGain/duckRelease/duckHold/bed (الاستوديو المتكامل: خفض ألطف)
      sfxBus.gain.setTargetAtTime(0.28, Math.max(T0d, s - 0.1), 0.06); sfxBus.gain.setTargetAtTime(1, e + 0.05, 0.2);
    }
  };
  let started = null;
  const begin = () => {
  const T0 = ctx.currentTime + lead; // يُستدعى لحظة بدء التسجيل (انظر defer) فلا يتأخر الصوت عن الصورة
  master.gain.setValueAtTime(0, T0); master.gain.linearRampToValueAtTime(0.95, T0 + 0.5); master.gain.setValueAtTime(0.95, T0 + D - 1.0); master.gain.linearRampToValueAtTime(0, T0 + D);
  const bpm = style?.bpm || (mood === "bright" ? 112 : 96), beat = 60 / bpm;
  const env = (g, t, a, d, peak) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
  if (music) {
    const chords = style?.chords || [[220, 261.63, 329.63], [174.61, 220, 261.63], [261.63, 329.63, 392], [196, 246.94, 293.66]];
    const bar = beat * 4;
    for (let b = 0, t = 0; t < D; b++, t += bar) {
      const ch = chords[b % 4];
      for (const f of ch) { const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter(); o.type = "triangle"; o.frequency.value = f; lp.type = "lowpass"; lp.frequency.value = 1400; o.connect(lp); lp.connect(g); g.connect(musicBus); env(g, T0 + t, 0.25, bar * 0.95, 0.06); o.start(T0 + t); o.stop(T0 + t + bar + 0.1); }
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = "sine"; o.frequency.value = ch[0] / 2; o.connect(g); g.connect(musicBus); env(g, T0 + t, 0.05, bar * 0.9, 0.16); o.start(T0 + t); o.stop(T0 + t + bar + 0.1);
    }
    const nb = noiseBuf(ctx, 0.2);
    if (style?.drums !== false) for (let t = 0, i = 0; t < D; t += beat / 2, i++) {
      if (i % 2 === 0 && (i / 2) % 1 === 0) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = "sine"; o.frequency.setValueAtTime(150, T0 + t); o.frequency.exponentialRampToValueAtTime(46, T0 + t + 0.14); o.connect(g); g.connect(musicBus); env(g, T0 + t, 0.004, 0.18, 0.5); o.start(T0 + t); o.stop(T0 + t + 0.25); }
      else { const s = ctx.createBufferSource(), g = ctx.createGain(), hp = ctx.createBiquadFilter(); s.buffer = nb; hp.type = "highpass"; hp.frequency.value = 7000; s.connect(hp); hp.connect(g); g.connect(musicBus); env(g, T0 + t, 0.002, 0.05, 0.07); s.start(T0 + t); s.stop(T0 + t + 0.1); }
    }
  }
  if (sfx) {
    const nb = noiseBuf(ctx, 1.0);
    (shots || []).forEach((s, i) => {
      if (!i) return;
      const t = Math.max(T0, T0 + s.start - 0.12), src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = nb; bp.type = "bandpass"; bp.Q.value = 1.2; bp.frequency.setValueAtTime(500, t); bp.frequency.exponentialRampToValueAtTime(5200, t + 0.34);
      src.connect(bp); bp.connect(g); g.connect(sfxBus); env(g, t, 0.18, 0.2, 0.4); src.start(t); src.stop(t + 0.5);
    });
    const hero = (shots || []).find((s) => s.buy >= 1);
    if (hero) for (const [f, dt] of [[880, 0.5], [1318.5, 0.62]]) { const t = T0 + hero.start + dt, o = ctx.createOscillator(), g = ctx.createGain(); o.type = "sine"; o.frequency.value = f; o.connect(g); g.connect(sfxBus); env(g, t, 0.01, 0.5, 0.22); o.start(t); o.stop(t + 0.7); }
  }
  if (voice?.clips?.length) {
    // سلسلة الصوت: قصّ الدمدمة (<90Hz) ← تخفيف الاحتقان (300Hz) ← إبراز الوضوح (3kHz) ← ضغط لطيف ← تطبيع تلقائي للمستوى
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 90; hp.Q.value = 0.7;
    const mud = ctx.createBiquadFilter(); mud.type = "peaking"; mud.frequency.value = 300; mud.Q.value = 0.9; mud.gain.value = -2.5;
    const pres = ctx.createBiquadFilter(); pres.type = "peaking"; pres.frequency.value = 3200; pres.Q.value = 0.8; pres.gain.value = 4;
    const air = ctx.createBiquadFilter(); air.type = "highshelf"; air.frequency.value = 7000; air.gain.value = 1.5;
    const vcomp = ctx.createDynamicsCompressor(); vcomp.threshold.value = -26; vcomp.knee.value = 12; vcomp.ratio.value = 3.5; vcomp.attack.value = 0.01; vcomp.release.value = 0.15;
    // مستوى الكلام الفعلي (RMS على الأجزاء غير الصامتة) ← نرفعه إلى هدف ثابت بغض النظر عن الصوت المختار
    let sum = 0, cnt = 0;
    for (const c of voice.clips) { const d = c.buffer.getChannelData(0); for (let i = 0; i < d.length; i += 2) { const a = d[i]; if (Math.abs(a) > 0.01) { sum += a * a; cnt++; } } }
    const rmsDb = cnt ? 10 * Math.log10(sum / cnt) : -24;
    const norm = Math.min(8, Math.max(0.5, Math.pow(10, (-21.5 - rmsDb) / 20)));
    const vbus = ctx.createGain(); vbus.gain.value = norm * Math.max(0, Math.min(1.5, voice.volume ?? 1));
    // الصوت لا يمر عبر تدرج المستوى العام (fade in/out): لا يُقتطع أول الكلام ولا آخره؛ الموسيقى والمؤثرات فقط هي التي تُدرَّج
    hp.connect(mud); mud.connect(pres); pres.connect(air); air.connect(vcomp); vcomp.connect(vbus); vbus.connect(comp);
    for (const c of voice.clips) { const src = ctx.createBufferSource(); src.buffer = c.buffer; src.playbackRate.value = c.rate || 1; src.connect(hp); src.start(Math.max(T0, T0 + c.start)); }
    duck(voice.clips.map((c) => ({ start: c.start, end: c.end })), T0);
  }
    started = T0;
    return T0;
  };
  if (!defer) begin();
  return { stream: dest.stream, get start() { return started; }, begin, dispose() { try { ctx.close(); } catch {} } };
}
