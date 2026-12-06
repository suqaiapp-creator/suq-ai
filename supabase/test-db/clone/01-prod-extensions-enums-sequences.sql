-- ⚠ READ-ONLY: شغّله على مشروع الإنتاج (SQL Editor). يقرأ الفهارس (catalog) فقط، لا بيانات ولا يعدّل شيئاً.
select '-- 01: نفّذ الناتج على zahla-test' || E'\n' || coalesce(string_agg(stmt, E'\n' order by ord, stmt), '') as sql_to_run_on_zahla_test from (
  select 1 as ord, 'create extension if not exists ' || quote_ident(e.extname) || ' with schema ' || quote_ident(n.nspname) || ';' as stmt
    from pg_extension e join pg_namespace n on n.oid=e.extnamespace
    where e.extname not in ('plpgsql','pg_stat_statements','pg_graphql','supabase_vault','pgsodium','pgjwt','pg_cron','pg_net','supautils')
  union all
  select 2, 'create type public.' || quote_ident(t.typname) || ' as enum (' || string_agg(quote_literal(en.enumlabel), ', ' order by en.enumsortorder) || ');'
    from pg_type t join pg_namespace n on n.oid=t.typnamespace join pg_enum en on en.enumtypid=t.oid where n.nspname='public' group by t.typname
  union all
  select 3, 'create sequence if not exists public.' || quote_ident(c.relname) || ';'
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind='S' and not exists (select 1 from pg_depend d where d.objid=c.oid and d.deptype='i')
) s;
