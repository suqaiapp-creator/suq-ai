// Run: npm i --no-save @electric-sql/pglite && node tools/db-test/voice_catalog.test.mjs
// يشغّل الـ migration في Postgres داخل الذاكرة (لا يلمس Supabase إطلاقاً). اختبارات بتأكيدات: يخرج برمز 1 عند أي فشل.
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const db = new PGlite();
const ADMIN = '11111111-1111-1111-1111-111111111111', MERCH = '22222222-2222-2222-2222-222222222222', OTHER = '33333333-3333-3333-3333-333333333333';
await db.exec(`
 create schema auth; create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.uid', true),'')::uuid $$;
 create role anon; create role authenticated;
 create table public.profiles(id uuid primary key references auth.users(id), is_super_admin boolean, account_status text);
 insert into auth.users values ('${ADMIN}'),('${MERCH}'),('${OTHER}');
 insert into public.profiles values ('${ADMIN}',true,'active'),('${MERCH}',false,'active');
`);
await db.exec(fs.readFileSync(new URL('../../supabase/migrations/20261206000000_voice_catalog.sql', import.meta.url), 'utf8'));
const q = async (s) => (await db.query(s)).rows;
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log('OK  ', name); } else { fail++; console.log('FAIL', name, extra); } };
const mustFail = async (name, sql, re) => { try { await db.exec(sql); fail++; console.log('FAIL', name, '(لم يفشل)'); } catch (e) { const good = !re || re.test(e.message); good ? pass++ : fail++; console.log(good ? 'OK  ' : 'FAIL', name, good ? '' : e.message.slice(0, 120)); } };
const as = (u) => db.exec(`reset role; set role authenticated; set request.jwt.uid='${u}';`);
await db.exec(`grant usage on schema public, auth to authenticated;`);
const V = (slug = 'en-us-joe-piper') => `slug='${slug}'`;
const row = async (slug = 'en-us-joe-piper') => (await q(`select * from voice_catalog where ${V(slug)}`))[0];

// بذور
const seeds = await q(`select slug,status,is_active,license_verified,model_version from voice_catalog`);
ok('4 seeds all draft/inactive/unverified/v1', seeds.length === 4 && seeds.every((r) => r.status === 'draft' && !r.is_active && !r.license_verified && r.model_version === 1));

await as(ADMIN);
// (هـ) تحقق الملفات داخل القاعدة
const goodFile = `{"role":"model","url":"https://huggingface.co/x/y/resolve/main/m.onnx","bytes":100,"sha256":"${'a'.repeat(64)}"}`;
const setFiles = (f) => `update voice_catalog set files='${f}'::jsonb where ${V('ar-msa-nabra')}`;
await mustFail('files: http url rejected', setFiles(`[${goodFile.replace('https', 'http')}]`), /voice_files_valid_chk/);
await mustFail('files: javascript url rejected', setFiles(`[${goodFile.replace('https://huggingface.co/x/y/resolve/main/m.onnx', 'javascript:alert(1)')}]`), /voice_files_valid_chk/);
await mustFail('files: sha256 uppercase/short rejected', setFiles(`[${goodFile.replace('a'.repeat(64), 'AB12')}]`), /voice_files_valid_chk/);
await mustFail('files: bytes 0 rejected', setFiles(`[${goodFile.replace('"bytes":100', '"bytes":0')}]`), /voice_files_valid_chk/);
await mustFail('files: bytes as string rejected', setFiles(`[${goodFile.replace('"bytes":100', '"bytes":"100"')}]`), /voice_files_valid_chk/);
await mustFail('files: unknown role rejected', setFiles(`[${goodFile.replace('"model"', '"evil"')}]`), /voice_files_valid_chk/);
await mustFail('files: object (not array) rejected', setFiles(goodFile), /voice_files_(valid|array)_chk/);
await mustFail('files: >12 entries rejected', setFiles('[' + Array(13).fill(goodFile).join(',') + ']'), /voice_files_valid_chk/);

// تجهيز Joe للاعتماد (محتوى فقط، دون اعتماد في العملية نفسها)
await db.exec(`update voice_catalog set training_data_license='CC0', license_evidence='https://example.org/card', sample_url='/tts/samples/joe.mp3', engine_version='piper-ort@1.0' where ${V()}`);
await mustFail('approve w/ size mismatch', `update voice_catalog set model_size_bytes=1 where ${V()}; update voice_catalog set status='approved', is_active=true, license_verified=true, quality_approved=true, tech_approved=true where ${V()}`, /voice_publish_guard|same operation/);
await db.exec(`update voice_catalog set model_size_bytes = voice_files_total(files) where ${V()}`);
await mustFail('approve without engine_version', `update voice_catalog set engine_version=null where ${V()}; update voice_catalog set status='approved', is_active=true, license_verified=true, quality_approved=true, tech_approved=true where ${V()}`, /voice_publish_guard/);
await db.exec(`update voice_catalog set engine_version='piper-ort@1.0' where ${V()}`);
await db.exec(`update voice_catalog set status='approved', is_active=true, license_verified=true, quality_approved=true, tech_approved=true where ${V()}`);
let r = await row();
ok('approval stamps approver + time', r.status === 'approved' && r.license_verified_by === ADMIN && r.tech_approved_at && r.quality_approved_by === ADMIN);
ok('public view lists approved voice', (await q(`select slug from voice_catalog_public`)).map((x) => x.slug).join() === 'en-us-joe-piper');

// (أ) هوية المعتمِد والوقت لا تُحرَّران
const t0 = r.license_verified_at;
await db.exec(`update voice_catalog set license_verified_by='${OTHER}', license_verified_at='2000-01-01', tech_approved_by='${OTHER}', quality_approved_at='2000-01-01', sort_order=61 where ${V()}`);
r = await row();
ok('(a) approver/date edits ignored while approved', r.license_verified_by === ADMIN && +new Date(r.license_verified_at) === +new Date(t0) && r.tech_approved_by === ADMIN && r.quality_approved_by === ADMIN && r.status === 'approved');
await as(OTHER); // مستخدم ليس سوبر أدمن
await as(ADMIN);
// (ب) تغيير الملفات + اعتماد في عملية واحدة
await db.exec(`insert into voice_catalog(slug,name_ar,name_en,lang,gender,engine_id) values ('draft-voice','x','x','en','male','piper-ort')`);
await mustFail('(b) change files + approve same op (draft before)', `update voice_catalog set files='[${goodFile}]'::jsonb, model_size_bytes=100, license_verified=true where slug='draft-voice'`, /same operation/);
await mustFail('(b) change license + set status approved same op', `update voice_catalog set model_license='MIT', status='approved' where slug='draft-voice'`, /same operation/);
await mustFail('(b) change devices + tech_approved same op', `update voice_catalog set supported_devices='{"ios":"tested"}', tech_approved=true where slug='draft-voice'`, /same operation/);
await db.exec(`update voice_catalog set files='[${goodFile}]'::jsonb, model_size_bytes=100 where slug='draft-voice'`);
await db.exec(`update voice_catalog set license_verified=true where slug='draft-voice'`);
ok('(b) approval allowed in a later, separate operation', (await row('draft-voice')).license_verified === true);

// (د) إسقاط الاعتماد المناسب
await db.exec(`update voice_catalog set supported_devices='{"ios":"fail"}' where ${V()}`);
r = await row();
ok('(d) device compat change resets TECH only', !r.tech_approved && r.license_verified && r.quality_approved && r.status === 'testing' && !r.is_active);
await db.exec(`update voice_catalog set tech_approved=true where ${V()}`); // يعاد منحه في عملية منفصلة
await db.exec(`update voice_catalog set status='approved', is_active=true where ${V()}`);
await db.exec(`update voice_catalog set engine_version='piper-ort@1.1' where ${V()}`);
r = await row(); ok('(d) engine_version change resets tech', !r.tech_approved && r.license_verified && r.status === 'testing' && !r.is_active);
await db.exec(`update voice_catalog set tech_approved=true where ${V()}; update voice_catalog set status='approved', is_active=true where ${V()}`);
await db.exec(`update voice_catalog set runtime_components='{"onnxruntime-web":"1.99"}' where ${V()}`);
r = await row(); ok('(d) runtime_components change resets tech', !r.tech_approved && r.license_verified && r.status === 'testing');
await db.exec(`update voice_catalog set tech_approved=true where ${V()}; update voice_catalog set status='approved', is_active=true where ${V()}`);
await db.exec(`update voice_engines set supported_browsers='{"safari_ios":"fail"}' where id='piper-ort'`);
r = await row(); ok('(d) engine spec change resets tech of its voices', !r.tech_approved && r.status === 'testing' && !r.is_active && r.license_verified);
await db.exec(`update voice_catalog set tech_approved=true where ${V()}; update voice_catalog set status='approved', is_active=true where ${V()}`);
const v1 = (await row()).model_version;
await db.exec(`update voice_catalog set files = jsonb_set(files, '{0,bytes}', '63221372') where ${V()}`);
r = await row(); ok('files change: version+1, ALL approvals reset', r.model_version === v1 + 1 && !r.license_verified && !r.quality_approved && !r.tech_approved && r.status === 'testing' && !r.is_active && r.license_verified_by === null);
await db.exec(`update voice_catalog set sort_order=70 where ${V()}`);
ok('non-file change keeps version', (await row()).model_version === v1 + 1);
await db.exec(`update voice_catalog set quality_approved=true where ${V()}; update voice_catalog set quality_approved=false where ${V()}`);
ok('un-approve clears approver stamp', (await row()).quality_approved_by === null);

// (ج) الحذف: التاجر/الأدمن عبر API لا يملكون صلاحية delete أصلاً؛ ومالك الجدول (مثلاً service role/SQL Editor) تُلغى محاولته وتُسجَّل دون تراجع
await mustFail('(c) authenticated admin delete denied', `delete from voice_catalog where ${V()}`, /permission denied/);
await db.exec(`reset role;`);
await db.exec(`delete from voice_catalog where ${V()}`);
await as(ADMIN);
ok('(c) owner delete cancelled (row still there)', !!(await row()));
ok('(c) delete attempt persisted in audit', (await q(`select count(*)::int c from voice_catalog_audit where action='delete_blocked'`))[0].c === 1);
await db.exec(`reset role;`);
await mustFail('truncate blocked even for owner', `truncate voice_catalog`, /not allowed/);
await as(ADMIN);

// إدخال لا يمنح اعتماداً ذاتياً
await db.exec(`insert into voice_catalog(slug,name_ar,name_en,lang,gender,engine_id,status,is_active,license_verified,model_version) values ('x-test-voice','x','x','en','male','piper-ort','approved',true,true,9)`);
r = await row('x-test-voice'); ok('insert cannot self-approve / set version', r.status === 'draft' && !r.is_active && !r.license_verified && r.model_version === 1);
await mustFail('audit tamper', `update voice_catalog_audit set action='x'`, /permission|policy/);

// التاجر
await db.exec(`update voice_catalog set model_size_bytes = voice_files_total(files) where ${V()}`);
await db.exec(`update voice_catalog set license_verified=true, quality_approved=true, tech_approved=true where ${V()}; update voice_catalog set status='approved', is_active=true where ${V()}`);
await as(MERCH);
ok('merchant cannot read table', (await q(`select count(*)::int c from voice_catalog`))[0].c === 0);
await mustFail('merchant insert', `insert into voice_catalog(slug,name_ar,name_en,lang,gender,engine_id) values ('hack-voice','x','x','en','male','piper-ort')`, /policy|permission/);
await db.exec(`update voice_catalog set is_active=false`);
await as(ADMIN); ok('merchant update affected nothing', (await row()).is_active === true);
await as(MERCH);
ok('merchant view: approved only', (await q(`select slug from voice_catalog_public`)).map((x) => x.slug).join() === 'en-us-joe-piper');
ok('merchant cannot read audit', (await q(`select count(*)::int c from voice_catalog_audit`))[0].c === 0);
await db.exec(`reset role; set role anon;`);
await mustFail('anon view', `select * from voice_catalog_public`, /permission/);
await db.exec(`reset role;`);
await db.exec(`update voice_engines set enabled=false where id='piper-ort'`);
ok('engine disabled hides voices', (await q(`select count(*)::int c from voice_catalog_public`))[0].c === 0);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
