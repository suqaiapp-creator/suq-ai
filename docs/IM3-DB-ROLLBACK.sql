-- تراجع عن IM-3 DB SETUP (آمن: لا يمس أي بيانات أخرى). إن وُجدت مشاريع محفوظة فستبقى صفوفها كما هي لكن لن تعمل دوال التثبيت.
drop policy if exists zahla_studio_no_direct_insert on public.ad_videos;
drop policy if exists zahla_studio_no_direct_update on public.ad_videos;
drop policy if exists zahla_studio_no_direct_delete on public.ad_videos;
drop policy if exists zahla_studio_projects_server_only on storage.objects;
drop function if exists public.zahla_studio_commit(uuid, jsonb, uuid, int, bigint);
drop function if exists public.zahla_studio_remove(uuid, uuid);
drop function if exists public.zahla_studio_src_refs(uuid, text, uuid);
drop function if exists public.zahla_studio_usage(uuid, uuid);
drop function if exists public.zahla_try_jsonb(text);
-- الحاوية: لا تُحذف بـ SQL (Supabase يمنع ذلك). من لوحة Storage: افتح studio-projects → Empty bucket → Delete bucket.
-- لحذف صفوف المشاريع (اختياري): delete from public.ad_videos where mode = 'studio_recipes';  (بعد حذف السياسات أعلاه)
