-- ⚠ READ-ONLY: شغّله على مشروع الإنتاج (SQL Editor). يقرأ الفهارس (catalog) فقط، لا بيانات ولا يعدّل شيئاً.
-- يشمل triggers جداول public، وtriggers على auth.users (مثل إنشاء profile تلقائياً) لأنها تستدعي دوال public.
select coalesce(string_agg(pg_get_triggerdef(t.oid) || ';', E'\n' order by c.relname, t.tgname), '') as sql_to_run_on_zahla_test
from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
where not t.tgisinternal and t.tgparentid = 0
  and ((n.nspname='public' and c.relname not like 'voice\_%') or (n.nspname='auth' and c.relname='users'));
