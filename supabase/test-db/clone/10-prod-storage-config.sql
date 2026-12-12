-- ⚠ READ-ONLY: شغّله على مشروع الإنتاج (SQL Editor). يقرأ الفهارس (catalog) فقط، لا بيانات ولا يعدّل شيئاً.
-- إعدادات الـ buckets وسياسات التخزين فقط (بدون أي ملفات/كائنات).
select coalesce(string_agg(stmt, E'\n' order by ord, stmt), '') as sql_to_run_on_zahla_test from (
  select 1 as ord, format('insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values (%L, %L, %L, %L, %L) on conflict (id) do nothing;', b.id, b.name, b.public, b.file_size_limit, b.allowed_mime_types) as stmt from storage.buckets b
  union all
  select 2, 'create policy ' || quote_ident(p.policyname) || ' on storage.objects as ' || lower(p.permissive) || ' for ' || lower(p.cmd) || ' to ' || array_to_string(p.roles, ', ')
    || coalesce(' using (' || p.qual || ')', '') || coalesce(' with check (' || p.with_check || ')', '') || ';'
    from pg_policies p where p.schemaname='storage' and p.tablename='objects'
) s;
