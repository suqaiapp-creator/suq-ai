-- ⚠ READ-ONLY: شغّله على مشروع الإنتاج (SQL Editor). يقرأ الفهارس (catalog) فقط، لا بيانات ولا يعدّل شيئاً.
select coalesce(string_agg(stmt, E'\n' order by ord, stmt), '') as sql_to_run_on_zahla_test from (
  select 1 as ord, 'alter table public.' || quote_ident(c.relname) || ' enable row level security;' as stmt
    from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relrowsecurity and c.relname not like 'voice\_%'
  union all
  select 2, 'alter table public.' || quote_ident(c.relname) || ' force row level security;'
    from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relforcerowsecurity and c.relname not like 'voice\_%'
  union all
  select 3, 'create policy ' || quote_ident(p.policyname) || ' on ' || quote_ident(p.schemaname) || '.' || quote_ident(p.tablename)
    || ' as ' || lower(p.permissive) || ' for ' || lower(p.cmd) || ' to ' || array_to_string(p.roles, ', ')
    || coalesce(' using (' || p.qual || ')', '') || coalesce(' with check (' || p.with_check || ')', '') || ';'
    from pg_policies p where p.schemaname in ('public') and p.tablename not like 'voice\_%'
) s;
