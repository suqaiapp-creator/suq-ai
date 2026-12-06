-- ⚠ READ-ONLY: شغّله على مشروع الإنتاج (SQL Editor). يقرأ الفهارس (catalog) فقط، لا بيانات ولا يعدّل شيئاً.
-- يعيد صلاحيات anon/authenticated/service_role على الجداول والدوال كما هي في الإنتاج (Supabase يمنح افتراضياً ثم قد تكون سُحبت).
select coalesce(string_agg(stmt, E'\n' order by ord, stmt), '') as sql_to_run_on_zahla_test from (
  select 1 as ord, 'revoke all on table public.' || quote_ident(c.relname) || ' from anon, authenticated;' as stmt
    from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','v') and c.relname not like 'voice\_%'
  union all
  select 2, 'grant ' || string_agg(x.privilege_type, ', ') || ' on table public.' || quote_ident(c.relname) || ' to ' || quote_ident(r.rolname) || ';'
    from pg_class c join pg_namespace n on n.oid=c.relnamespace, lateral aclexplode(c.relacl) x join pg_roles r on r.oid=x.grantee
    where n.nspname='public' and c.relkind in ('r','v') and c.relname not like 'voice\_%' and r.rolname in ('anon','authenticated','service_role')
    group by c.relname, r.rolname
  union all
  select 3, 'revoke all on function public.' || quote_ident(p.proname) || '(' || pg_get_function_identity_arguments(p.oid) || ') from public, anon, authenticated;'
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.prokind in ('f','p') and p.proname not like 'voice\_%' and p.proname <> 'zahla_is_super_admin' and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')
  union all
  select 4, 'grant execute on function public.' || quote_ident(p.proname) || '(' || pg_get_function_identity_arguments(p.oid) || ') to ' || case when x.grantee = 0 then 'public' else quote_ident(r.rolname) end || ';'
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace, lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
    left join pg_roles r on r.oid=x.grantee
    where n.nspname='public' and p.prokind in ('f','p') and p.proname not like 'voice\_%' and p.proname <> 'zahla_is_super_admin' and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')
      and (x.grantee = 0 or r.rolname in ('anon','authenticated','service_role'))
) s;
