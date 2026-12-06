-- ⚠ READ-ONLY: شغّله على مشروع الإنتاج (SQL Editor). يقرأ الفهارس (catalog) فقط، لا بيانات ولا يعدّل شيئاً.
select coalesce(string_agg(i.indexdef || ';', E'\n' order by i.tablename, i.indexname), '') as sql_to_run_on_zahla_test
from pg_indexes i
where i.schemaname='public' and i.tablename not like 'voice\_%'
  and not exists (select 1 from pg_constraint k where k.conname = i.indexname);
