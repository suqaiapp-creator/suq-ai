-- فحص قراءة فقط لكائنات IM-3 الجديدة فقط. انسخ خلية result وأرسلها.
select jsonb_build_object(
 'functions', (select jsonb_agg(jsonb_build_object('f', p.proname, 'secdef', p.prosecdef, 'config', p.proconfig, 'note', obj_description(p.oid, 'pg_proc'),
    'anon', has_function_privilege('anon', p.oid, 'execute'), 'auth', has_function_privilege('authenticated', p.oid, 'execute'), 'service', has_function_privilege('service_role', p.oid, 'execute')) order by p.proname)
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'zahla\_%'),
 'policies', (select jsonb_agg(jsonb_build_object('t', schemaname || '.' || tablename, 'n', policyname, 'permissive', permissive, 'cmd', cmd, 'roles', roles, 'using', qual, 'check', with_check) order by policyname)
    from pg_policies where policyname like 'zahla\_studio%'),
 'bucket', (select jsonb_build_object('id', id, 'public', public, 'limit', file_size_limit, 'mime', allowed_mime_types) from storage.buckets where id = 'studio-projects')
)::text as result;
