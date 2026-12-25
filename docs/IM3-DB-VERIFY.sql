-- فحص قراءة فقط بعد تنفيذ IM3-DB-SETUP.sql: انسخ خلية result وأرسلها.
select jsonb_build_object(
 'bucket', (select jsonb_build_object('id',id,'public',public,'limit',file_size_limit,'mime',allowed_mime_types) from storage.buckets where id='studio-projects'),
 'old_buckets_public', (select jsonb_agg(jsonb_build_object('id',id,'public',public)) from storage.buckets where id in ('ad-videos','ad-images','products','product-images')),
 'ad_videos_policies', (select jsonb_agg(jsonb_build_object('n',policyname,'permissive',permissive,'cmd',cmd)) from pg_policies where schemaname='public' and tablename='ad_videos'),
 'storage_policies', (select jsonb_agg(jsonb_build_object('n',policyname,'permissive',permissive,'cmd',cmd,'roles',roles)) from pg_policies where schemaname='storage' and tablename='objects'),
 'functions', (select jsonb_agg(jsonb_build_object('f',p.proname,'secdef',p.prosecdef,'anon',has_function_privilege('anon',p.oid,'execute'),'auth',has_function_privilege('authenticated',p.oid,'execute'),'service',has_function_privilege('service_role',p.oid,'execute'))) from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'zahla_%')
)::text as result;
