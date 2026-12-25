-- IM-3: فحص للقراءة فقط (SELECT) على zahla-test. لا يعدّل شيئاً. الصقه في SQL Editor وأرسل لي النتائج (بدون مفاتيح).
-- 1) أعمدة ad_videos: النوع/القابلية للـ NULL/الافتراضي
select column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema='public' and table_name='ad_videos' order by ordinal_position;
-- 2) القيود (CHECK/FK/UNIQUE) على ad_videos، خصوصاً mode و video_type و status
select conname, contype, pg_get_constraintdef(oid) as def from pg_constraint where conrelid='public.ad_videos'::regclass order by contype, conname;
-- 3) هل RLS مفعّل؟ وسياساته
select relrowsecurity as rls_on, relforcerowsecurity as rls_forced from pg_class where oid='public.ad_videos'::regclass;
select policyname, cmd, roles, qual, with_check from pg_policies where schemaname='public' and tablename='ad_videos' order by policyname;
-- 4) الـ triggers على ad_videos (قد تعدّل/ترفض الإدراج)
select tgname, pg_get_triggerdef(oid) as def from pg_trigger where tgrelid='public.ad_videos'::regclass and not tgisinternal;
-- 5) الحاويات: الاسم، عامة أم خاصة، حد الحجم، الأنواع المسموحة (هل studio-projects موجودة؟)
select id, name, public, file_size_limit, allowed_mime_types, created_at from storage.buckets order by name;
-- 6) سياسات Storage (storage.objects)
select policyname, cmd, roles, qual, with_check from pg_policies where schemaname='storage' and tablename='objects' order by policyname;
-- 7) الاستخدام الحالي للحاوية العامة ad-videos (عدد/حجم/مجلدات) لنعرف ما يعتمد عليها
select split_part(name,'/',1) as top_folder, count(*) as files, pg_size_pretty(sum((metadata->>'size')::bigint)) as total from storage.objects where bucket_id='ad-videos' group by 1 order by count(*) desc limit 20;
-- 8) صفوف ad_videos الحالية حسب mode/video_type/provider (تأكد من عدم تعارض القيم)
select mode, video_type, provider, status, count(*) from public.ad_videos group by 1,2,3,4 order by 5 desc;
