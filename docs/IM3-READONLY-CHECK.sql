-- IM-3: فحص للقراءة فقط (SELECT واحد) على zahla-test. لا يعدّل شيئاً.
-- النتيجة خلية واحدة JSON: انسخها كاملة وأرسلها. لا تحتوي أي مفاتيح أو بيانات تجار.
select jsonb_build_object(
 'columns', (select jsonb_agg(jsonb_build_object('c',column_name,'t',data_type,'null',is_nullable,'def',column_default) order by ordinal_position) from information_schema.columns where table_schema='public' and table_name='ad_videos'),
 'constraints', (select jsonb_agg(jsonb_build_object('n',conname,'k',contype,'def',pg_get_constraintdef(oid))) from pg_constraint where conrelid='public.ad_videos'::regclass),
 'rls', (select jsonb_build_object('on',relrowsecurity,'forced',relforcerowsecurity) from pg_class where oid='public.ad_videos'::regclass),
 'policies', (select jsonb_agg(jsonb_build_object('n',policyname,'cmd',cmd,'roles',roles,'using',qual,'check',with_check)) from pg_policies where schemaname='public' and tablename='ad_videos'),
 'triggers', (select jsonb_agg(jsonb_build_object('n',tgname,'def',pg_get_triggerdef(oid))) from pg_trigger where tgrelid='public.ad_videos'::regclass and not tgisinternal),
 'buckets', (select jsonb_agg(jsonb_build_object('id',id,'public',public,'limit',file_size_limit,'mime',allowed_mime_types)) from storage.buckets),
 'storage_policies', (select jsonb_agg(jsonb_build_object('n',policyname,'cmd',cmd,'roles',roles,'using',qual,'check',with_check)) from pg_policies where schemaname='storage' and tablename='objects'),
 'ad_videos_bucket_usage', (select jsonb_agg(x) from (select split_part(name,'/',1) f, count(*) n, sum((metadata->>'size')::bigint) bytes from storage.objects where bucket_id='ad-videos' group by 1 order by 2 desc limit 20) x),
 'ad_videos_values', (select jsonb_agg(y) from (select mode, video_type, provider, status, count(*) n from public.ad_videos group by 1,2,3,4 order by 5 desc limit 30) y)
)::text as result;
