// تخزين الصوت: نفس (نص+محرك+صوت+أسلوب+سرعة+نسخة القاموس) → نفس الملف، فلا يُولَّد مرتين.
import crypto from "node:crypto"; import fs from "node:fs"; import path from "node:path";
export const cacheDir = () => { const d = process.env.ZAHLA_VOICE_CACHE || "/tmp/zahla-voice-cache"; fs.mkdirSync(d, { recursive: true }); return d; };
export const keyOf = (o) => crypto.createHash("sha1").update(JSON.stringify(o)).digest("hex").slice(0, 16);
export const pathFor = (o) => path.join(cacheDir(), `${o.engine}_${o.voice}_${keyOf(o)}.wav`);
export const has = (o) => fs.existsSync(pathFor(o));
