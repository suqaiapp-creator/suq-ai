// يختبر استعلامات الاستنساخ على "إنتاج" تجريبي في PGlite ثم يطبّق الناتج على قاعدة فارغة ويقارن. لا يلمس Supabase.
import { PGlite } from '@electric-sql/pglite'; import fs from 'fs';
const dir = new URL('../../supabase/test-db/clone/', import.meta.url);
const setup = `create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key); create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]); create table storage.objects(id uuid primary key, bucket_id text, name text); alter table storage.objects enable row level security;
 create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;`;
const prod = new PGlite(); await prod.exec(setup);
await prod.exec(`set check_function_bodies=false;
 create type public.ad_status as enum ('draft','live','paused');
 create sequence public.legacy_seq;
 create function public.touch() returns trigger language plpgsql security definer set search_path=public as $$ begin new.updated_at := now(); return new; end $$;
 create function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$ begin return new; end $$;
 create function public.is_owner(uid uuid) returns boolean language sql stable as $$ select exists (select 1 from public.shops s where s.owner = uid) $$;
 create table public.profiles(id uuid primary key references auth.users(id) on delete cascade, is_super_admin boolean not null default false, account_status text not null default 'active', points integer not null default 0 check (points >= 0));
 create table public.shops(id uuid primary key default gen_random_uuid(), owner uuid not null references public.profiles(id), name text not null, updated_at timestamptz default now());
 create table public.products(id bigint generated always as identity primary key, shop_id uuid not null references public.shops(id) on delete cascade, title text not null, price numeric(10,2), status public.ad_status not null default 'draft', n integer default nextval('public.legacy_seq'), total numeric generated always as (coalesce(price,0)*2) stored, unique (shop_id,title));
 create index products_status_idx on public.products(status) where status='live';
 create view public.live_products with (security_invoker=true) as select id,title from public.products where status='live';
 create trigger shops_touch before update on public.shops for each row execute function public.touch();
 create trigger on_new_user after insert on auth.users for each row execute function public.handle_new_user();
 alter table public.shops enable row level security; alter table public.products enable row level security;
 create policy own_shops on public.shops for all to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
 create policy read_products on public.products for select to anon, authenticated using (status='live' or public.is_owner(auth.uid()));
 revoke all on public.profiles from anon, authenticated; grant select on public.profiles to authenticated; grant all on public.profiles to service_role;
 revoke all on function public.is_owner(uuid) from public, anon; grant execute on function public.is_owner(uuid) to authenticated, service_role;
 insert into storage.buckets values ('ad-images','ad-images',true,5242880,array['image/png']);
 create policy ad_images_read on storage.objects for select to public using (bucket_id='ad-images');
 insert into auth.users values (gen_random_uuid()); insert into public.profiles select id,false,'active',50 from auth.users;`);
const order = ['01-prod-extensions-enums-sequences','02-prod-functions','03-prod-tables','04-prod-constraints','05-prod-indexes','06-prod-views','07-prod-triggers','08-prod-rls-policies','09-prod-grants','10-prod-storage-config'];
const test = new PGlite(); await test.exec(setup);
let fail = 0;
const inv = (await prod.query(fs.readFileSync(new URL('00-prod-inventory.sql', dir), 'utf8'))).rows; console.log('inventory rows', inv.length, inv.filter(r=>r.kind==='table').map(r=>r.name+':'+r.info).join(' '));
for (const f of order) {
  const sql = (await prod.query(fs.readFileSync(new URL(f + '.sql', dir), 'utf8'))).rows[0].sql_to_run_on_zahla_test;
  try { await test.exec(sql); console.log('OK  ', f, sql.length + ' chars'); } catch (e) { fail++; console.log('FAIL', f, e.message.slice(0, 160), '\n', sql.slice(0, 400)); }
}
const sig = async (d) => JSON.stringify([
  (await d.query(`select table_name,column_name,data_type,is_nullable,column_default,is_identity,is_generated from information_schema.columns where table_schema='public' order by 1,2`)).rows,
  (await d.query(`select conrelid::regclass::text t, conname, pg_get_constraintdef(oid) d from pg_constraint where connamespace='public'::regnamespace order by 1,2`)).rows,
  (await d.query(`select indexdef from pg_indexes where schemaname='public' order by 1`)).rows,
  (await d.query(`select policyname,tablename,cmd,roles,qual,with_check from pg_policies order by 1`)).rows,
  (await d.query(`select proname,prosecdef,pg_get_functiondef(oid) f from pg_proc where pronamespace='public'::regnamespace order by 1`)).rows,
  (await d.query(`select c.relname,c.relrowsecurity,r.rolname,string_agg(p,',' order by p) privs from pg_class c cross join (values ('anon'),('authenticated'),('service_role')) r(rolname) cross join (values ('select'),('insert'),('update'),('delete')) pp(p) where c.relnamespace='public'::regnamespace and c.relkind in ('r','v') and has_table_privilege(r.rolname,c.oid,pp.p) group by 1,2,3 order by 1,3`)).rows,
  (await d.query(`select p.proname,r.rolname,has_function_privilege(r.rolname,p.oid,'execute') x from pg_proc p cross join (values ('anon'),('authenticated'),('service_role')) r(rolname) where p.pronamespace='public'::regnamespace order by 1,2`)).rows,
  (await d.query(`select tgname,pg_get_triggerdef(oid) from pg_trigger where not tgisinternal order by 1`)).rows,
  (await d.query(`select relname,reloptions::text,pg_get_viewdef(oid,true) from pg_class where relkind='v' and relnamespace='public'::regnamespace`)).rows,
  (await d.query(`select * from storage.buckets`)).rows]);
const [a, b] = [await sig(prod), await sig(test)];
if (a !== b) { fail++; const A = JSON.parse(a), B = JSON.parse(b); A.forEach((x, i) => { if (JSON.stringify(x) !== JSON.stringify(B[i])) console.log('DIFF section', i, '\nprod:', JSON.stringify(x).slice(0, 500), '\ntest:', JSON.stringify(B[i]).slice(0, 500)); }); } else console.log('OK   schema signature identical (columns, constraints, indexes, policies, functions, RLS+grants, triggers, views, buckets)');
const rows = (await test.query(`select (select count(*) from public.profiles)::int p, (select count(*) from auth.users)::int u`)).rows[0];
console.log(rows.p === 0 && rows.u === 0 ? 'OK   no data copied' : 'FAIL data copied', JSON.stringify(rows)); if (rows.p || rows.u) fail++;
process.exit(fail ? 1 : 0);
