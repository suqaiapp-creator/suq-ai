-- IM-3 DB SETUP (zahla-test فقط). لا تشغّله على Production. يُنفَّذ بعد موافقة صريحة.
-- يضيف: (أ) دوال تثبيت/حذف المشاريع بقفل لكل محل (ب) سياسات تمنع التعامل المباشر مع صفوف المشاريع
-- (ج) حاوية studio-projects خاصة. لا يغيّر أي جدول أو صف موجود ولا الحاويات الحالية.
-- التراجع: docs/IM3-DB-ROLLBACK.sql

-- (أ) دوال -----------------------------------------------------------------------------------
create or replace function public.zahla_try_jsonb(t text) returns jsonb language plpgsql immutable
set search_path = public, pg_temp as $$ begin return t::jsonb; exception when others then return null; end $$;

-- الاستخدام الحالي للمحل (بدون المشروع المُستبدَل). اللقطة المشتركة تُحسب مرة واحدة لكل بصمة.
create or replace function public.zahla_studio_usage(p_shop uuid, p_exclude uuid default null) returns jsonb language sql stable
set search_path = public, pg_temp as $$
  with v as (select public.zahla_try_jsonb(prompt) p from public.ad_videos where shop_id = p_shop and mode = 'studio_recipes' and id is distinct from p_exclude),
  s as (select distinct on (p->'src'->>'sha256') coalesce(nullif(p->'src'->>'bytes','')::bigint, 0) b from v where p->'src'->>'sha256' is not null)
  select jsonb_build_object('projects', (select count(*) from v),
    'bytes', (select coalesce(sum(coalesce(nullif(p->'bytes'->>'video','')::bigint, 0) + coalesce(nullif(p->'bytes'->>'thumb','')::bigint, 0)), 0) from v) + (select coalesce(sum(b), 0) from s));
$$;

-- كم مشروعاً يشير لهذه اللقطة (لمنع حذفها وهي مستخدمة)
create or replace function public.zahla_studio_src_refs(p_shop uuid, p_sha text, p_exclude uuid default null) returns int language sql stable
set search_path = public, pg_temp as $$
  select count(*)::int from public.ad_videos where shop_id = p_shop and mode = 'studio_recipes' and id is distinct from p_exclude and public.zahla_try_jsonb(prompt)->'src'->>'sha256' = p_sha;
$$;

-- تثبيت مشروع (ومعه الاستبدال) في معاملة واحدة تحت قفل المحل: فحص الحصة + إدراج + حذف القديم
create or replace function public.zahla_studio_commit(p_shop uuid, p_row jsonb, p_replace uuid, p_max_projects int, p_max_bytes bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare np jsonb; u jsonb; shared boolean; add_b bigint; v_id uuid; op jsonb; o_sha text; o_src text; v_pid uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('zahla-studio:' || p_shop::text, 0));
  np := public.zahla_try_jsonb(p_row->>'prompt');
  if np is null or np->>'kind' is distinct from 'studio_recipes' or coalesce(np->'src'->>'sha256','') = '' then return jsonb_build_object('ok', false, 'code', 'invalid_project'); end if;
  v_pid := nullif(p_row->>'product_id','')::uuid;
  if v_pid is null or not exists (select 1 from public.products where id = v_pid and shop_id = p_shop) then return jsonb_build_object('ok', false, 'code', 'product_not_yours'); end if;
  if p_replace is not null and not exists (select 1 from public.ad_videos where id = p_replace and shop_id = p_shop and mode = 'studio_recipes') then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  u := public.zahla_studio_usage(p_shop, p_replace);
  shared := public.zahla_studio_src_refs(p_shop, np->'src'->>'sha256', p_replace) > 0;
  add_b := coalesce((np->'bytes'->>'video')::bigint, 0) + coalesce((np->'bytes'->>'thumb')::bigint, 0) + case when shared then 0 else coalesce((np->'src'->>'bytes')::bigint, 0) end;
  if (u->>'projects')::int + 1 > p_max_projects then return jsonb_build_object('ok', false, 'code', 'too_many_projects'); end if;
  if (u->>'bytes')::bigint + add_b > p_max_bytes then return jsonb_build_object('ok', false, 'code', 'storage_full'); end if;
  insert into public.ad_videos (shop_id, product_id, status, mode, video_type, provider, title, format, duration_seconds, video_url, thumbnail_url, prompt, completed_at)
  values (p_shop, v_pid, 'completed', 'studio_recipes', 'studio', 'zahla-studio', coalesce(nullif(p_row->>'title',''), 'إعلان'), coalesce(p_row->>'format','9:16'), coalesce((p_row->>'duration_seconds')::int, 15), p_row->>'video_url', p_row->>'thumbnail_url', p_row->>'prompt', now())
  returning id into v_id;
  if p_replace is not null then
    select public.zahla_try_jsonb(prompt) into op from public.ad_videos where id = p_replace and shop_id = p_shop;
    delete from public.ad_videos where id = p_replace and shop_id = p_shop;
    o_sha := op->'src'->>'sha256';
    if o_sha is not null and public.zahla_studio_src_refs(p_shop, o_sha, null) = 0 then o_src := op->'files'->>'src'; end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'old_files', case when op is null then '[]'::jsonb else jsonb_build_array(op->'files'->>'video', op->'files'->>'thumb') end, 'old_src', o_src, 'old_sha', o_sha);
end $$;

-- حذف مشروع تحت نفس القفل؛ يرجع ملفاته، واللقطة فقط إن لم يعد يستخدمها أي مشروع
create or replace function public.zahla_studio_remove(p_shop uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare op jsonb; o_sha text; o_src text;
begin
  perform pg_advisory_xact_lock(hashtextextended('zahla-studio:' || p_shop::text, 0));
  select public.zahla_try_jsonb(prompt) into op from public.ad_videos where id = p_id and shop_id = p_shop and mode = 'studio_recipes';
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  delete from public.ad_videos where id = p_id and shop_id = p_shop;
  o_sha := op->'src'->>'sha256';
  if o_sha is not null and public.zahla_studio_src_refs(p_shop, o_sha, null) = 0 then o_src := op->'files'->>'src'; end if;
  return jsonb_build_object('ok', true, 'old_files', case when op is null then '[]'::jsonb else jsonb_build_array(op->'files'->>'video', op->'files'->>'thumb') end, 'old_src', o_src, 'old_sha', o_sha);
end $$;

-- الدوال للخادم فقط (service_role): لا يستطيع التاجر استدعاءها مباشرة
revoke all on function public.zahla_try_jsonb(text), public.zahla_studio_usage(uuid, uuid), public.zahla_studio_src_refs(uuid, text, uuid), public.zahla_studio_commit(uuid, jsonb, uuid, int, bigint), public.zahla_studio_remove(uuid, uuid) from public, anon, authenticated;
grant execute on function public.zahla_try_jsonb(text), public.zahla_studio_usage(uuid, uuid), public.zahla_studio_src_refs(uuid, text, uuid), public.zahla_studio_commit(uuid, jsonb, uuid, int, bigint), public.zahla_studio_remove(uuid, uuid) to service_role;

-- (ب) منع التعامل المباشر مع صفوف المشاريع (إدراج/تعديل/حذف) عبر Supabase من التاجر أو الأدمن في المتصفح.
-- RESTRICTIVE: تُضاف شرطاً على السياسات الحالية؛ بقية الفيديوهات (mode آخر) لا تتأثر. القراءة تبقى كما هي.
drop policy if exists zahla_studio_no_direct_insert on public.ad_videos;
create policy zahla_studio_no_direct_insert on public.ad_videos as restrictive for insert to authenticated with check (mode <> 'studio_recipes');
drop policy if exists zahla_studio_no_direct_update on public.ad_videos;
create policy zahla_studio_no_direct_update on public.ad_videos as restrictive for update to authenticated using (mode <> 'studio_recipes') with check (mode <> 'studio_recipes');
drop policy if exists zahla_studio_no_direct_delete on public.ad_videos;
create policy zahla_studio_no_direct_delete on public.ad_videos as restrictive for delete to authenticated using (mode <> 'studio_recipes');

-- (ج) حاوية خاصة: 40MB، MP4/JPEG/PNG فقط. لا سياسات وصول مباشر؛ الرفع والعرض بروابط موقّعة من الخادم فقط.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('studio-projects', 'studio-projects', false, 41943040, array['video/mp4', 'image/jpeg', 'image/png']) on conflict (id) do nothing;
-- حزام أمان إضافي: حتى لو وُجدت لاحقاً سياسة عامة واسعة، تبقى هذه الحاوية مغلقة أمام anon/authenticated
drop policy if exists zahla_studio_projects_server_only on storage.objects;
create policy zahla_studio_projects_server_only on storage.objects as restrictive for all to anon, authenticated using (bucket_id <> 'studio-projects') with check (bucket_id <> 'studio-projects');
