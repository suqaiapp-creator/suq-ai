/* التحقق من مدخلات إدارة الأصوات على الخادم (قبل RLS والقيود في قاعدة البيانات، لا بدلاً منها). */
const str = (v, max) => { if (v === null || v === undefined) return null; const s = String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f‪-‮⁦-⁩]/g, "").trim(); return s.slice(0, max); };
const arrStr = (v, max = 12, len = 32) => (Array.isArray(v) ? v.map((x) => str(x, len)).filter(Boolean).slice(0, max) : null);
const httpsUrl = (u) => { try { const x = new URL(u); return x.protocol === "https:" ? x.toString() : null; } catch { return null; } };
const relOrHttps = (u) => (typeof u === "string" && u.startsWith("/tts/samples/") && !u.includes("..") ? u : httpsUrl(u));
const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : null);
const STATUS = ["draft", "testing", "approved", "retired"];

export const VOICE_FIELDS = ["name_ar", "name_en", "lang", "dialect", "gender", "engine_id", "styles", "default_speed", "sample_rate", "files", "model_size_bytes", "needs_tashkeel", "sample_url",
  "source_url", "model_license", "training_data_license", "libs_license", "license_evidence", "notes", "supported_devices", "supported_browsers", "min_ram_mb", "engine_version", "runtime_components", "sort_order",
  "license_verified", "quality_approved", "tech_approved", "status", "is_active"];

export function validateFiles(files) {
  if (!Array.isArray(files) || files.length > 12) return { error: "files must be an array (max 12)" };
  const out = [];
  for (const f of files) {
    const role = str(f?.role, 24), url = httpsUrl(f?.url), bytes = Number(f?.bytes), sha = String(f?.sha256 || "").toLowerCase();
    if (!role || !/^[a-z_]+$/.test(role)) return { error: "file.role invalid" };
    if (!url) return { error: `file.url must be https (${role})` };
    if (!Number.isInteger(bytes) || bytes <= 0 || bytes > 2e9) return { error: `file.bytes invalid (${role})` };
    if (!/^[0-9a-f]{64}$/.test(sha)) return { error: `file.sha256 must be 64 hex chars (${role})` };
    out.push({ role, url, bytes, sha256: sha });
  }
  return { value: out };
}

/** @returns {{value?: object, error?: string}} — يقبل الحقول المسموحة فقط ويُسقط ما سواها. */
export function validateVoiceInput(input, { partial = false } = {}) {
  const v = {}, i = obj(input) || {};
  const set = (k, val) => { if (val !== undefined) v[k] = val; };
  for (const k of Object.keys(i)) if (!VOICE_FIELDS.includes(k)) continue;
  if ("name_ar" in i) set("name_ar", str(i.name_ar, 80));
  if ("name_en" in i) set("name_en", str(i.name_en, 80));
  if ("lang" in i) { if (!["ar", "en"].includes(i.lang)) return { error: "lang must be ar|en" }; set("lang", i.lang); }
  if ("gender" in i) { if (!["female", "male"].includes(i.gender)) return { error: "gender must be female|male" }; set("gender", i.gender); }
  if ("dialect" in i) set("dialect", arrStr(i.dialect) || []);
  if ("styles" in i) set("styles", arrStr(i.styles) || []);
  if ("engine_id" in i) { const e = str(i.engine_id, 40); if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(e || "")) return { error: "engine_id invalid" }; set("engine_id", e); }
  if ("default_speed" in i) { const n = Number(i.default_speed); if (!(n >= 0.5 && n <= 1.5)) return { error: "default_speed 0.5–1.5" }; set("default_speed", n); }
  if ("sample_rate" in i) { const n = i.sample_rate === null ? null : Number(i.sample_rate); if (n !== null && !(Number.isInteger(n) && n >= 8000 && n <= 48000)) return { error: "sample_rate invalid" }; set("sample_rate", n); }
  if ("files" in i) { const r = validateFiles(i.files); if (r.error) return r; set("files", r.value); set("model_size_bytes", r.value.reduce((a, f) => a + f.bytes, 0)); }
  if ("needs_tashkeel" in i) set("needs_tashkeel", i.needs_tashkeel === true);
  if ("sample_url" in i) { const u = i.sample_url ? relOrHttps(i.sample_url) : null; if (i.sample_url && !u) return { error: "sample_url must be https or /tts/samples/…" }; set("sample_url", u); }
  if ("source_url" in i) { const u = i.source_url ? httpsUrl(i.source_url) : null; if (i.source_url && !u) return { error: "source_url must be https" }; set("source_url", u); }
  for (const k of ["model_license", "training_data_license", "libs_license"]) if (k in i) set(k, str(i[k], 300) || null);
  if ("license_evidence" in i) set("license_evidence", str(i.license_evidence, 1000) || null);
  if ("notes" in i) set("notes", str(i.notes, 1000) || null);
  for (const k of ["supported_devices", "supported_browsers"]) if (k in i) {
    const o = obj(i[k]); if (!o) return { error: `${k} must be an object` };
    const clean = {}; for (const [a, b] of Object.entries(o).slice(0, 12)) { const kk = str(a, 24), vv = str(b, 16); if (kk && ["tested", "untested", "unsupported"].includes(vv)) clean[kk] = vv; else return { error: `${k}.${a} must be tested|untested|unsupported` }; }
    set(k, clean);
  }
  if ("engine_version" in i) set("engine_version", str(i.engine_version, 60) || null);
  if ("runtime_components" in i) { const o = obj(i.runtime_components); if (!o) return { error: "runtime_components must be an object" }; const c = {}; for (const [a, b] of Object.entries(o).slice(0, 12)) { const kk = str(a, 40), vv = str(b, 60); if (kk && vv) c[kk] = vv; } set("runtime_components", c); }
  if ("min_ram_mb" in i) { const n = i.min_ram_mb === null || i.min_ram_mb === "" ? null : Number(i.min_ram_mb); if (n !== null && !(Number.isInteger(n) && n >= 0 && n <= 64000)) return { error: "min_ram_mb invalid" }; set("min_ram_mb", n); }
  if ("sort_order" in i) { const n = Number(i.sort_order); if (!Number.isInteger(n) || n < 0 || n > 100000) return { error: "sort_order invalid" }; set("sort_order", n); }
  for (const k of ["license_verified", "quality_approved", "tech_approved", "is_active"]) if (k in i) set(k, i[k] === true);
  if ("status" in i) { if (!STATUS.includes(i.status)) return { error: "status invalid" }; set("status", i.status); }
  if (!partial) for (const k of ["name_ar", "name_en", "lang", "gender", "engine_id"]) if (!v[k]) return { error: `${k} is required` };
  return { value: v };
}
export const validateSlug = (s) => (/^[a-z0-9][a-z0-9-]{2,60}$/.test(String(s || "")) ? String(s) : null);

const ENGINE_FIELDS = ["name", "enabled", "min_ram_mb", "code_license", "libs_license", "notes", "supported_browsers", "runtime"];
export function validateEngineInput(input) {
  const i = obj(input) || {}, v = {};
  if ("name" in i) { const n = str(i.name, 100); if (!n) return { error: "name required" }; v.name = n; }
  if ("enabled" in i) v.enabled = i.enabled === true;
  if ("min_ram_mb" in i) { const n = i.min_ram_mb === null || i.min_ram_mb === "" ? null : Number(i.min_ram_mb); if (n !== null && !(Number.isInteger(n) && n >= 0)) return { error: "min_ram_mb invalid" }; v.min_ram_mb = n; }
  for (const k of ["code_license", "libs_license"]) if (k in i) v[k] = str(i[k], 300) || null;
  if ("notes" in i) v.notes = str(i.notes, 1000) || null;
  if ("runtime" in i) { if (!["wasm", "webgpu", "iframe-wasm"].includes(i.runtime)) return { error: "runtime invalid" }; v.runtime = i.runtime; }
  if ("supported_browsers" in i) { const o = obj(i.supported_browsers); if (!o) return { error: "supported_browsers object" }; v.supported_browsers = o; }
  void ENGINE_FIELDS;
  return { value: v };
}
