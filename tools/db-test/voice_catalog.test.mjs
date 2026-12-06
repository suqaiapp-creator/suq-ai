// Run: npm i --no-save @electric-sql/pglite && node tools/db-test/voice_catalog.test.mjs
// Runs the migration in an in-memory Postgres (never touches Supabase).
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const db = new PGlite();
await db.exec(`
 create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.uid', true),'')::uuid $$;
 create role anon; create role authenticated;
 create table public.profiles(id uuid primary key references auth.users(id), is_super_admin boolean, account_status text);
 insert into auth.users values ('11111111-1111-1111-1111-111111111111'),('22222222-2222-2222-2222-222222222222');
 insert into public.profiles values ('11111111-1111-1111-1111-111111111111',true,'active'),('22222222-2222-2222-2222-222222222222',false,'active');
`);
const sql = fs.readFileSync(new URL('../../supabase/migrations/20261206000000_voice_catalog.sql', import.meta.url),'utf8');
await db.exec(sql);
const q = async (s)=> (await db.query(s)).rows;
console.log('seed', await q(`select slug,status,is_active,license_verified from voice_catalog order by sort_order`));
console.log('audit', (await q(`select count(*)::int c from voice_catalog_audit`))[0]);
const t = async (name, fn) => { try { const r = await fn(); console.log('OK  ', name, r??''); } catch(e){ console.log('ERR ', name, '->', e.message.slice(0,110)); } };
// as admin
await db.exec(`grant usage on schema public, auth to authenticated; set role authenticated; set request.jwt.uid='11111111-1111-1111-1111-111111111111';`);
await t('admin select', async()=> (await q(`select count(*)::int c from voice_catalog`))[0].c);
await t('approve w/o evidence (must fail)', ()=> db.exec(`update voice_catalog set status='approved', is_active=true, license_verified=true, quality_approved=true, tech_approved=true where slug='en-us-joe-piper'`));
await t('fill evidence + approve', async()=>{ await db.exec(`update voice_catalog set training_data_license='CC0', license_evidence='https://huggingface.co/rhasspy/piper-voices/raw/main/en/en_US/joe/medium/MODEL_CARD', sample_url='/tts/samples/joe.mp3' where slug='en-us-joe-piper'`);
  await db.exec(`update voice_catalog set status='approved', is_active=true, license_verified=true, quality_approved=true, tech_approved=true where slug='en-us-joe-piper'`);
  return (await q(`select status,is_active,license_verified_by is not null as stamped from voice_catalog where slug='en-us-joe-piper'`))[0]; });
await t('public view as admin sees joe', async()=> (await q(`select slug from voice_catalog_public`)));
await t('change model file => approval resets', async()=>{ await db.exec(`update voice_catalog set model_license='MIT v2' where slug='en-us-joe-piper'`); return (await q(`select status,is_active,license_verified,quality_approved from voice_catalog where slug='en-us-joe-piper'`))[0]; });
await t('delete blocked', ()=> db.exec(`delete from voice_catalog where slug='en-us-joe-piper'`));
await t('insert tries to self-approve', async()=>{ await db.exec(`insert into voice_catalog(slug,name_ar,name_en,lang,gender,engine_id,status,is_active,license_verified) values ('x-test-voice','x','x','en','male','piper-ort','draft',false,false)`); return (await q(`select status,license_verified from voice_catalog where slug='x-test-voice'`))[0]; });
await t('audit rows', async()=> (await q(`select action,count(*)::int c from voice_catalog_audit group by 1 order by 1`)));
await t('audit tamper (must fail)', ()=> db.exec(`update voice_catalog_audit set action='x'`));
// re-approve joe for public view check as merchant
await db.exec(`update voice_catalog set status='approved', is_active=true, license_verified=true, quality_approved=true, tech_approved=true where slug='en-us-joe-piper'`);
// as merchant
await db.exec(`reset role; set role authenticated; set request.jwt.uid='22222222-2222-2222-2222-222222222222';`);
await t('merchant select table (expect 0 rows)', async()=> (await q(`select count(*)::int c from voice_catalog`))[0].c);
await t('merchant insert (must fail)', ()=> db.exec(`insert into voice_catalog(slug,name_ar,name_en,lang,gender,engine_id) values ('hack-voice','x','x','en','male','piper-ort')`));
await t('merchant update (0 rows)', async()=>{ await db.exec(`update voice_catalog set is_active=false`); });
await t('merchant audit select', async()=> (await q(`select count(*)::int c from voice_catalog_audit`))[0].c);
await t('merchant view approved only', async()=> (await q(`select slug from voice_catalog_public`)));
await db.exec(`reset role; set role anon;`);
await t('anon view (must fail)', async()=> (await q(`select * from voice_catalog_public`)));
await db.exec(`reset role;`);
await t('engine disabled hides voices', async()=>{ await db.exec(`update voice_engines set enabled=false where id='piper-ort'`); return (await q(`select count(*)::int c from voice_catalog_public`))[0].c; });

// إصدارات النماذج: تغيير files يزيد model_version ويسقط الاعتماد
await db.exec(`update voice_engines set enabled=true where id='piper-ort'`);
await t('model_version starts at 1', async()=> (await q(`select model_version v from voice_catalog where slug='en-us-joe-piper'`))[0].v);
await t('files change bumps version + resets approval', async()=>{ await db.exec(`update voice_catalog set files = jsonb_set(files,'{0,sha256}','"${'b'.repeat(64)}"') where slug='en-us-joe-piper'`); return (await q(`select model_version v,status,is_active from voice_catalog where slug='en-us-joe-piper'`))[0]; });
await t('non-file change keeps version', async()=>{ await db.exec(`update voice_catalog set sort_order=77 where slug='en-us-joe-piper'`); return (await q(`select model_version v from voice_catalog where slug='en-us-joe-piper'`))[0].v; });
// إعادة تشغيل شقّ السياسات (idempotent) لا يجب أن يفشل — يُختبر خارج هذا الملف بإعادة تنفيذ الـ migration
