// ZAHLA Voice CLI (تجريبي).  node scripts/voice-render.mjs <product> <lang en|ar-ae|ar-gulf> <dur> <style> <gender> <outDir> [opt] [--set shot="نص"]...
// ينتج: manifest.json + مقاطع منفصلة + voiceover_full.wav (صوت فقط) + script.txt؛ ثم يُدمج في الفيديو عبر ZAHLA_AUDIO=voice ZAHLA_VOICE=manifest.json
import fs from "node:fs"; import path from "node:path";
const { buildAuto, PRODUCTS } = await import("./recipes-render.mjs"); const V = await import("../lib/studio/voice/index.js");
const args = process.argv.slice(2), ov = {}; for (let i = args.length - 1; i >= 0; i--) if (args[i] === "--set") { const [k, ...v] = args[i + 1].split("="); ov[k] = v.join("="); args.splice(i, 2); }
const bi = args.indexOf("--brief"); const brief = bi >= 0 ? JSON.parse(fs.readFileSync(args.splice(bi, 2)[1], "utf8")) : {}; // --brief brief.json: {goal,audience,claims:{ar:[],en:[]},offer,store,description}
const [product, lang, dur, style, gender, outDir, opt = "0"] = args;
const vis = lang === "en" ? "en" : "ar", { ad, plan } = await buildAuto(product, "9:16", vis, +opt, +dur), p = PRODUCTS[product];
const kind = plan.kit.foodish ? "food" : plan.kit.id === "furniture_decor" ? "home" : "default";
const m = V.renderVoice({ name: p.name[vis], sub: p.sub?.[vis] || "", lang, gender, style, kind, slots: ad.voiceSlots, total: ad.total, outDir, overrides: ov, brief });
fs.mkdirSync(outDir, { recursive: true }); m.product = product; m.total = ad.total; m.slots = ad.voiceSlots;
if (m.status === "ok") fs.writeFileSync(path.join(outDir, "voiceover_full.wav"), V.toWav16(V.voiceTrack(m, ad.total)));
fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(m, null, 1));
fs.writeFileSync(path.join(outDir, "script.txt"), m.lines.map((l) => `[${l.start}s ${l.shot}] ${l.text}  →  ${l.spokenText ?? ""}`).join("\n") + "\n");
console.log(JSON.stringify({ status: m.status, engine: m.engine, voice: m.voice, style: m.style, lines: m.lines.map((l) => ({ shot: l.shot, t: l.start, text: l.text, sec: l.sec, tempo: l.tempo, overflow: l.overflow, cached: l.cached, gen_s: l.gen_s })), why: m.why, copy: m.copyReport }));
