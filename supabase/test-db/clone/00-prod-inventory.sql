-- ⚠ READ-ONLY: شغّله على مشروع الإنتاج (SQL Editor). يقرأ الفهارس (catalog) فقط، لا بيانات ولا يعدّل شيئاً.
-- يعرض: الجداول وعدد صفوفها (أعداد فقط)، الامتدادات، الأنواع، ودوال يُحتمل أن تحوي أسراراً داخل نصها.
select 'table' as kind, c.relname as name, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', c.relname), false, true, '')))[1]::text as info
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind in ('r','p') and c.relname not like 'voice\_%'
union all
select 'extension', e.extname, n.nspname from pg_extension e join pg_namespace n on n.oid=e.extnamespace
union all
select 'non-enum custom type (يحتاج مراجعة يدوية)', t.typname, t.typtype::text from pg_type t join pg_namespace n on n.oid=t.typnamespace
 where n.nspname='public' and t.typtype in ('d','c') and not exists (select 1 from pg_class c where c.reltype=t.oid or c.reltype=t.typelem) and t.typtype<>'e'
union all
select 'function MAY CONTAIN SECRET (راجعها يدوياً)', p.proname, '' from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.prosrc ~* '(eyJ[a-zA-Z0-9_-]{20,}|sk_(live|test)_|secret|password|api[_-]?key|service_role)'
union all
select 'partitioned table', c.relname, '' from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='p'
order by 1,2;
