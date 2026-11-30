/* SUQ AI - Walm Security Engine v1.0.0
 * Read-only advisory lookup. No installation or execution.
 */
const VERSION = '1.0.0';
const ENDPOINT = 'https://api.osv.dev/v1/query';
const MAX_BYTES = 24000;
const MAX_RESPONSE = 2000000;
const MAX_PACKAGES = 20;
const TIMEOUT = 5000;
const PUBLIC_PACKAGES = new Set([
  'next', 'react', 'react-dom', '@supabase/supabase-js',
  '@supabase/ssr', 'openai', '@runwayml/sdk', 'typescript',
  'eslint', 'eslint-config-next', 'tailwindcss', 'postcss',
  'autoprefixer', 'lucide-react', 'zod', 'sharp', 'semver',
  '@types/node', '@types/react', '@types/react-dom',
]);
const SECTIONS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
const EXACT = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
function extract(content) {
  if (typeof content !== 'string' || Buffer.byteLength(content, 'utf8') > MAX_BYTES) throw new Error('محتوى الملف غير صالح أو يتجاوز الحد.');
  const data = JSON.parse(content.replace(/^\uFEFF/, ''));
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('بنية package.json غير صالحة.');
  const entries = [], seen = new Set();
  let skipped = 0;
  for (const section of SECTIONS) {
    const deps = data[section];
    if (!deps || typeof deps !== 'object' || Array.isArray(deps)) continue;
    for (const [name, raw] of Object.entries(deps)) {
      if (!PUBLIC_PACKAGES.has(name) || typeof raw !== 'string' || raw.length > 100) { skipped++; continue; }
      const declared = raw.trim();
      const version = declared.replace(/^[~^]/, '');
      if (!EXACT.test(version)) { skipped++; continue; }
      const key = JSON.stringify([name, declared]);
      if (seen.has(key)) continue;
      seen.add(key);
      if (entries.length >= MAX_PACKAGES) { skipped++; continue; }
      entries.push({name, section, declared_version: declared, checked_version: version, verification_kind: declared === version ? 'exact_version' : 'declared_base_version'});
    }
  }
  return {entries, skipped};
}
async function readJson(response) {
  if (!response.body) throw new Error('Empty response');
  const reader = response.body.getReader();
  const chunks = []; let size = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE) throw new Error('Response limit exceeded');
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally { try { await reader.cancel(); } catch {} reader.releaseLock(); }
}
function normalizeAdvisory(v, name) {
  const id = typeof v.id === 'string' && /^[A-Za-z0-9._-]{1,150}$/.test(v.id) ? v.id : null;
  if (!id) throw new Error('Invalid advisory ID');
  const affected = Array.isArray(v.affected) ? v.affected.filter(a => a?.package?.ecosystem === 'npm' && a.package.name === name) : [];
  const fixed = new Set();
  for (const a of affected) for (const range of Array.isArray(a.ranges) ? a.ranges : []) {
    if (range.type !== 'SEMVER') continue;
    for (const event of Array.isArray(range.events) ? range.events : []) if (typeof event.fixed === 'string' && EXACT.test(event.fixed)) fixed.add(event.fixed);
  }
  const severity = [v.database_specific?.severity, ...affected.map(a => a.database_specific?.severity)]
    .filter(s => typeof s === 'string').map(s => s.toUpperCase()).filter(s => ['CRITICAL','HIGH','MODERATE','MEDIUM','LOW'].includes(s));
  const order = {CRITICAL:4,HIGH:3,MODERATE:2,MEDIUM:2,LOW:1};
  severity.sort((a,b) => order[b]-order[a]);
  return {id, source_url: `https://osv.dev/vulnerability/${encodeURIComponent(id)}`,
    severity: severity[0] || 'UNKNOWN', severity_source: severity.length ? 'advisory_database_specific' : null,
    cvss_vectors: (Array.isArray(v.severity) ? v.severity : []).filter(s => typeof s?.score === 'string' && /^CVSS:[A-Za-z0-9:./_-]{1,250}$/.test(s.score)).slice(0,5).map(s => s.score),
    reported_fixed_versions: [...fixed].slice(0,30),
    withdrawn: Boolean(v.withdrawn)};
}
async function query(entry) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
  const base = {...entry, source: 'OSV', checked_at: new Date().toISOString(), installed_version_verified: false};
  try {
    const response = await fetch(ENDPOINT, {method:'POST', headers:{'Content-Type':'application/json',Accept:'application/json'}, body:JSON.stringify({package:{ecosystem:'npm',name:entry.name},version:entry.checked_version}), cache:'no-store',redirect:'error',signal:controller.signal});
    if (!response.ok) { await response.body?.cancel(); return {...base,status:'unavailable',http_status:response.status,advisories:[]}; }
    const data = await readJson(response);
    if (!data || typeof data !== 'object' || Array.isArray(data) || (data.vulns !== undefined && !Array.isArray(data.vulns))) throw new Error('Invalid OSV response');
    const records = data.vulns || [];
    const advisories = records.slice(0,100).map(v => normalizeAdvisory(v,entry.name)).filter(v => !v.withdrawn);
    const partial = Boolean(data.next_page_token) || records.length > 100;
    return {...base,status:partial?'partial':advisories.length?'advisories_found':'no_known_advisories_returned',advisories,partial};
  } catch { return {...base,status:controller.signal.aborted?'timeout':'verification_failed',advisories:[]}; }
  finally { clearTimeout(timer); }
}
export async function verifyPackageSecurity({path,content,consent} = {}) {
  if (typeof window !== 'undefined') throw new Error('Server only');
  if (consent !== true) throw new Error('الموافقة مطلوبة قبل الفحص الخارجي.');
  if (path !== 'package.json') return {success:false,applicable:false,status:'unsupported_file',results:[]};
  const started = Date.now();
  const {entries,skipped} = extract(content);
  const results = [];
  for (let i=0;i<entries.length;i+=5) results.push(...await Promise.all(entries.slice(i,i+5).map(query)));
  const incomplete = results.filter(r => !['advisories_found','no_known_advisories_returned'].includes(r.status)).length;
  return {success:true,applicable:true,engine:'walm_security',version:VERSION,source:'OSV',path,
    status:!results.length?'no_supported_packages':incomplete||skipped?'partial':'completed',
    summary:{checked:results.length,skipped,incomplete,packages_with_advisories:results.filter(r=>r.advisories.length>0).length},results,duration_ms:Date.now()-started,
    limitations:['الفحص للإصدارات المحددة أو الأساسية المعلنة فقط، وليس الإصدارات المثبتة.','لا يشمل التبعيات الفرعية أو كامل نطاقات الإصدارات.','عدم ظهور تنبيهات لا يثبت الأمان.','الإصدارات المصححة المذكورة ليست توصية ترقية مؤكدة؛ يلزم فحص التوافق وجميع التنبيهات.','الخطورة غير المعروفة لا تعني خطورة منخفضة.','لا يتم استكمال صفحات النتائج الإضافية في هذا الإصدار.'],
    safety:{read_only:true,consent_required:true,approved_packages_only:true,source_code_sent:false,installation:false,github_write:false,database_write:false,openai_used:false}};
}
export function getWalmSecurityInfo() {
  return {name:'Walm Security',version:VERSION,source:'OSV',read_only:true,supported_files:['package.json'],consent_required:true,installed_version_verification:false,compatibility_verification:false,transitive_dependency_scanning:false};
}
