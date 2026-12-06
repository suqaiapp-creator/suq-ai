-- ⚠ READ-ONLY: شغّله على مشروع الإنتاج (SQL Editor). يقرأ الفهارس (catalog) فقط، لا بيانات ولا يعدّل شيئاً.
select coalesce(string_agg('create or replace view public.' || quote_ident(c.relname) || coalesce(' with (' || array_to_string(c.reloptions, ',') || ')', '') || ' as ' || pg_get_viewdef(c.oid, true), E'\n\n' order by c.oid), '') as sql_to_run_on_zahla_test
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='v' and c.relname not like 'voice\_%';
-- materialized views (relkind 'm') غير مشمولة عمداً؛ إن وُجدت ستظهر في 00 كنوع منفصل لاحقاً.
