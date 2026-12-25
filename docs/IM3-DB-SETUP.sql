-- IM-3 DB SETUP v2 (zahla-test فقط، لا Production). معاملة واحدة: أي خطأ = لا يُطبَّق شيء.
-- لا يغيّر أي جدول أو صف أو حاوية موجودة. التراجع: IM3-DB-ROLLBACK.sql
begin;

-- 0) فحص تعارض مسبق: يفشل (فيتراجع كل شيء) إن وُجد كائن بنفس الاسم لم ينشئه IM-3، أو حاوية بإعدادات مختلفة
do $$
begin
  if exists (select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname in ('zahla_try_jsonb','zahla_studio_usage','zahla_studio_src_refs','zahla_studio_commit','zahla_studio_remove')
               and coalesce(pg_catalog.obj_description(p.oid, 'pg_proc'), '') not like 'zahla-im3%') then
    raise exception 'IM3 conflict: a function with an IM-3 name already exists and is not from IM-3';
  end if;
  if exists (select 1 from pg_catalog.pg_policy pol join pg_catalog.pg_class c on c.oid = pol.polrelid join pg_catalog.pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'public' and c.relname = 'ad_videos' and pol.polname in ('zahla_studio_no_direct_insert','zahla_studio_no_direct_update','zahla_studio_no_direct_delete')
               and coalesce(pg_catalog.obj_description(pol.oid, 'pg_policy'), '') not like 'zahla-im3%') then
    raise exception 'IM3 conflict: a policy with an IM-3 name already exists on ad_videos and is not from IM-3';
  end if;
  if exists (select 1 from pg_catalog.pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'zahla_studio_projects_server_only'
             and (permissive <> 'RESTRICTIVE' or coalesce(qual, '') not like '%studio-projects%')) then
    raise exception 'IM3 conflict: storage policy zahla_studio_projects_server_only exists with a different definition';
  end if;
  if exists (select 1 from storage.buckets where id = 'studio-projects'
             and not (public = false and file_size_limit = 41943040 and allowed_mime_types @> array['video/mp4','image/jpeg','image/png'] and allowed_mime_types <@ array['video/mp4','image/jpeg','image/png'])) then
    raise exception 'IM3 conflict: bucket studio-projects already exists with different settings (must be private, 41943040 bytes, mp4/jpeg/png)';
  end if;
end $$;

-- 1) دوال (search_path فارغ + أسماء مخططات صريحة)
create or replace function public.zahla_try_jsonb(t text) returns jsonb language plpgsql immutable set search_path = ''
as $$ begin return t::jsonb; exception when others then return null; end $$;

create or replace function public.zahla_studio_usage(p_shop uuid, p_exclude uuid default null) returns jsonb language sql stable set search_path = ''
as $$
  with v as (select public.zahla_try_jsonb(a.prompt) p from public.ad_videos a where a.shop_id = p_shop and a.mode = 'studio_recipes' and a.id is distinct from p_exclude),
  s as (select distinct on (v.p->'src'->>'sha256') coalesce(nullif(v.p->'src'->>'bytes','')::bigint, 0) b from v where v.p->'src'->>'sha256' is not null)
  select jsonb_build_object('projects', (select count(*) from v),
    'bytes', (select coalesce(sum(coalesce(nullif(v.p->'bytes'->>'video','')::bigint, 0) + coalesce(nullif(v.p->'bytes'->>'thumb','')::bigint, 0)), 0) from v) + (select coalesce(sum(s.b), 0) from s));
$$;

create or replace function public.zahla_studio_src_refs(p_shop uuid, p_sha text, p_exclude uuid default null) returns int language sql stable set search_path = ''
as $$
  select count(*)::int from public.ad_videos a where a.shop_id = p_shop and a.mode = 'studio_recipes' and a.id is distinct from p_exclude and public.zahla_try_jsonb(a.prompt)->'src'->>'sha256' = p_sha;
$$;

-- تثبيت ذري تحت قفل المحل: هوية المالك + تحقق كامل من القيم + idempotency + الحصة + الإدراج + حذف المستبدَل
create or replace function public.zahla_studio_commit(p_shop uuid, p_owner uuid, p_row jsonb, p_replace uuid, p_max_projects int, p_max_bytes bigint) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare np jsonb; u jsonb; shared boolean; add_b numeric; v_id uuid; op jsonb; o_sha text; o_src text; v_pid uuid; vb numeric; tb numeric; sb numeric; vf text; dur numeric;
begin
  if p_shop is null or p_owner is null or p_row is null or p_max_projects is null or p_max_projects < 1 or p_max_projects > 1000 or p_max_bytes is null or p_max_bytes < 1 then return jsonb_build_object('ok', false, 'code', 'invalid_project'); end if;
  perform pg_advisory_xact_lock(hashtextextended('zahla-studio:' || p_shop::text, 0));
  if not exists (select 1 from public.shops s where s.id = p_shop and s.owner_id = p_owner) then return jsonb_build_object('ok', false, 'code', 'forbidden'); end if;
  if jsonb_typeof(p_row) is distinct from 'object' or char_length(coalesce(p_row->>'prompt', '')) not between 2 and 6000 then return jsonb_build_object('ok', false, 'code', 'invalid_project'); end if;
  np := public.zahla_try_jsonb(p_row->>'prompt');
  if np is null or jsonb_typeof(np) is distinct from 'object' or np->>'kind' is distinct from 'studio_recipes' or np->>'v' is distinct from '1' then return jsonb_build_object('ok', false, 'code', 'invalid_project'); end if;
  if coalesce(np->>'sha256', '') !~ '^[0-9a-f]{64}$' or coalesce(np->'src'->>'sha256', '') !~ '^[0-9a-f]{64}$' then return jsonb_build_object('ok', false, 'code', 'invalid_hash'); end if;
  if jsonb_typeof(np->'bytes'->'video') is distinct from 'number' or jsonb_typeof(np->'bytes'->'thumb') is distinct from 'number' or jsonb_typeof(np->'src'->'bytes') is distinct from 'number' then return jsonb_build_object('ok', false, 'code', 'invalid_size'); end if;
  vb := (np->'bytes'->>'video')::numeric; tb := (np->'bytes'->>'thumb')::numeric; sb := (np->'src'->>'bytes')::numeric;
  if vb <> trunc(vb) or tb <> trunc(tb) or sb <> trunc(sb) or vb < 1 or vb > 62914560 or tb < 1 or tb > 409600 or sb < 1 or sb > 1572864 then return jsonb_build_object('ok', false, 'code', 'invalid_size'); end if;
  vf := np->'files'->>'video';
  if vf is null or vf !~ ('^studio/' || p_shop::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.mp4$')
     or np->'files'->>'thumb' is distinct from regexp_replace(vf, '\.mp4$', '.jpg')
     or np->'files'->>'src' is distinct from ('studio/' || p_shop::text || '/src/' || (np->'src'->>'sha256') || '.png') then return jsonb_build_object('ok', false, 'code', 'invalid_path'); end if;
  if p_row->>'format' is null or p_row->>'format' not in ('1:1','4:5','9:16','16:9') or coalesce(p_row->>'duration_seconds', '') !~ '^[0-9]{1,2}$' or char_length(coalesce(p_row->>'title', '')) > 200 then return jsonb_build_object('ok', false, 'code', 'invalid_project'); end if;
  dur := (p_row->>'duration_seconds')::numeric; if dur < 1 or dur > 60 then return jsonb_build_object('ok', false, 'code', 'invalid_project'); end if;
  v_pid := nullif(p_row->>'product_id', '')::uuid;
  if v_pid is null or not exists (select 1 from public.products pr where pr.id = v_pid and pr.shop_id = p_shop) then return jsonb_build_object('ok', false, 'code', 'product_not_yours'); end if;
  -- idempotency: نفس ملف الفيديو سبق تثبيته (إعادة طلب بعد انقطاع الاتصال) → نرجع المشروع نفسه بلا إنشاء ثانٍ
  select a.id into v_id from public.ad_videos a where a.shop_id = p_shop and a.mode = 'studio_recipes' and public.zahla_try_jsonb(a.prompt)->'files'->>'video' = vf limit 1;
  if v_id is not null then return jsonb_build_object('ok', true, 'id', v_id, 'replayed', true, 'old_files', '[]'::jsonb, 'old_src', null, 'old_sha', null); end if;
  if p_replace is not null and not exists (select 1 from public.ad_videos a where a.id = p_replace and a.shop_id = p_shop and a.mode = 'studio_recipes') then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  u := public.zahla_studio_usage(p_shop, p_replace);
  shared := public.zahla_studio_src_refs(p_shop, np->'src'->>'sha256', p_replace) > 0;
  add_b := vb + tb + case when shared then 0 else sb end;
  if (u->>'projects')::int + 1 > p_max_projects then return jsonb_build_object('ok', false, 'code', 'too_many_projects'); end if;
  if (u->>'bytes')::numeric + add_b > p_max_bytes then return jsonb_build_object('ok', false, 'code', 'storage_full'); end if;
  insert into public.ad_videos (shop_id, product_id, status, mode, video_type, provider, title, format, duration_seconds, video_url, thumbnail_url, prompt, completed_at)
  values (p_shop, v_pid, 'completed', 'studio_recipes', 'studio', 'zahla-studio', coalesce(nullif(p_row->>'title', ''), 'إعلان'), p_row->>'format', dur::int, p_row->>'video_url', p_row->>'thumbnail_url', p_row->>'prompt', now())
  returning id into v_id;
  if p_replace is not null then
    select public.zahla_try_jsonb(a.prompt) into op from public.ad_videos a where a.id = p_replace and a.shop_id = p_shop;
    delete from public.ad_videos a where a.id = p_replace and a.shop_id = p_shop;
    o_sha := op->'src'->>'sha256';
    if o_sha is not null and public.zahla_studio_src_refs(p_shop, o_sha, null) = 0 then o_src := op->'files'->>'src'; end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'old_files', case when op is null then '[]'::jsonb else jsonb_build_array(op->'files'->>'video', op->'files'->>'thumb') end, 'old_src', o_src, 'old_sha', o_sha);
end $$;

create or replace function public.zahla_studio_remove(p_shop uuid, p_owner uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare op jsonb; o_sha text; o_src text;
begin
  if p_shop is null or p_owner is null or p_id is null then return jsonb_build_object('ok', false, 'code', 'invalid_project'); end if;
  perform pg_advisory_xact_lock(hashtextextended('zahla-studio:' || p_shop::text, 0));
  if not exists (select 1 from public.shops s where s.id = p_shop and s.owner_id = p_owner) then return jsonb_build_object('ok', false, 'code', 'forbidden'); end if;
  select public.zahla_try_jsonb(a.prompt) into op from public.ad_videos a where a.id = p_id and a.shop_id = p_shop and a.mode = 'studio_recipes';
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  delete from public.ad_videos a where a.id = p_id and a.shop_id = p_shop;
  o_sha := op->'src'->>'sha256';
  if o_sha is not null and public.zahla_studio_src_refs(p_shop, o_sha, null) = 0 then o_src := op->'files'->>'src'; end if;
  return jsonb_build_object('ok', true, 'old_files', case when op is null then '[]'::jsonb else jsonb_build_array(op->'files'->>'video', op->'files'->>'thumb') end, 'old_src', o_src, 'old_sha', o_sha);
end $$;

-- للخادم فقط (service_role)
revoke all on function public.zahla_try_jsonb(text), public.zahla_studio_usage(uuid, uuid), public.zahla_studio_src_refs(uuid, text, uuid), public.zahla_studio_commit(uuid, uuid, jsonb, uuid, int, bigint), public.zahla_studio_remove(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.zahla_try_jsonb(text), public.zahla_studio_usage(uuid, uuid), public.zahla_studio_src_refs(uuid, text, uuid), public.zahla_studio_commit(uuid, uuid, jsonb, uuid, int, bigint), public.zahla_studio_remove(uuid, uuid, uuid) to service_role;
comment on function public.zahla_try_jsonb(text) is 'zahla-im3 v2';
comment on function public.zahla_studio_usage(uuid, uuid) is 'zahla-im3 v2';
comment on function public.zahla_studio_src_refs(uuid, text, uuid) is 'zahla-im3 v2';
comment on function public.zahla_studio_commit(uuid, uuid, jsonb, uuid, int, bigint) is 'zahla-im3 v2';
comment on function public.zahla_studio_remove(uuid, uuid, uuid) is 'zahla-im3 v2';

-- 2) منع الإدراج/التعديل/الحذف المباشر لصفوف المشاريع (RESTRICTIVE؛ لا يمس بقية الفيديوهات ولا القراءة)
drop policy if exists zahla_studio_no_direct_insert on public.ad_videos;
create policy zahla_studio_no_direct_insert on public.ad_videos as restrictive for insert to authenticated with check (mode <> 'studio_recipes');
drop policy if exists zahla_studio_no_direct_update on public.ad_videos;
create policy zahla_studio_no_direct_update on public.ad_videos as restrictive for update to authenticated using (mode <> 'studio_recipes') with check (mode <> 'studio_recipes');
drop policy if exists zahla_studio_no_direct_delete on public.ad_videos;
create policy zahla_studio_no_direct_delete on public.ad_videos as restrictive for delete to authenticated using (mode <> 'studio_recipes');
comment on policy zahla_studio_no_direct_insert on public.ad_videos is 'zahla-im3 v2';
comment on policy zahla_studio_no_direct_update on public.ad_videos is 'zahla-im3 v2';
comment on policy zahla_studio_no_direct_delete on public.ad_videos is 'zahla-im3 v2';

-- 3) الحاوية الخاصة (إن وُجدت بنفس الإعدادات تُترك؛ بإعدادات مختلفة فُشل الفحص في الأعلى)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
select 'studio-projects', 'studio-projects', false, 41943040, array['video/mp4','image/jpeg','image/png']
where not exists (select 1 from storage.buckets where id = 'studio-projects');
drop policy if exists zahla_studio_projects_server_only on storage.objects;
create policy zahla_studio_projects_server_only on storage.objects as restrictive for all to anon, authenticated using (bucket_id <> 'studio-projects') with check (bucket_id <> 'studio-projects');

commit;
