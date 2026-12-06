-- ⚠ READ-ONLY: شغّله على مشروع الإنتاج (SQL Editor). يقرأ الفهارس (catalog) فقط، لا بيانات ولا يعدّل شيئاً.
-- الجزء أ: PK/UNIQUE/CHECK/EXCLUDE ثم الجزء ب: المفاتيح الأجنبية. نفّذ الناتج بالترتيب نفسه (الناتج مرتّب).
select coalesce(string_agg('alter table public.' || quote_ident(c.relname) || ' add constraint ' || quote_ident(k.conname) || ' ' || pg_get_constraintdef(k.oid) || ';', E'\n'
  order by case k.contype when 'p' then 1 when 'u' then 2 when 'c' then 3 when 'x' then 4 else 5 end, c.relname, k.conname), '') as sql_to_run_on_zahla_test
from pg_constraint k join pg_class c on c.oid=k.conrelid join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r' and c.relname not like 'voice\_%' and k.contype in ('p','u','c','x','f') and k.conparentid = 0;
