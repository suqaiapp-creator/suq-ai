-- ⚠ READ-ONLY: شغّله على مشروع الإنتاج (SQL Editor). يقرأ الفهارس (catalog) فقط، لا بيانات ولا يعدّل شيئاً.
-- يُنفَّذ الناتج على zahla-test مسبوقاً بالسطر الأول (يسمح بإنشاء الدوال قبل الجداول).
select 'set check_function_bodies = false;' || E'\n' || coalesce(string_agg(pg_get_functiondef(p.oid) || ';', E'\n\n' order by p.proname, p.oid), '') as sql_to_run_on_zahla_test
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.prokind in ('f','p')
  and p.proname not like 'voice\_%' and p.proname <> 'zahla_is_super_admin'
  and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e');
