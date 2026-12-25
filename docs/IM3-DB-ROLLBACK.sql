-- تراجع عن IM-3 DB SETUP v2 (معاملة واحدة). لا يمس أي بيانات. صفوف المشاريع المحفوظة تبقى لكن لن تعمل دوال التثبيت.
begin;
drop policy if exists zahla_studio_no_direct_insert on public.ad_videos;
drop policy if exists zahla_studio_no_direct_update on public.ad_videos;
drop policy if exists zahla_studio_no_direct_delete on public.ad_videos;
drop policy if exists zahla_studio_projects_server_only on storage.objects;
drop function if exists public.zahla_studio_commit(uuid, uuid, jsonb, uuid, int, bigint);
drop function if exists public.zahla_studio_remove(uuid, uuid, uuid);
drop function if exists public.zahla_studio_src_refs(uuid, text, uuid);
drop function if exists public.zahla_studio_usage(uuid, uuid);
drop function if exists public.zahla_try_jsonb(text);
commit;
-- الحاوية studio-projects: لا تُحذف بـ SQL. من لوحة Storage: افتحها → Empty bucket → Delete bucket.
