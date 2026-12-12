# نسخ المخطط من الإنتاج إلى zahla-test عبر SQL Editor فقط

**المبدأ:** كل استعلام أدناه من نوع `SELECT` يقرأ **فهرس النظام (catalog)** فقط، ويُنتج **نص SQL** في خلية واحدة اسمها `sql_to_run_on_zahla_test`. أنت تنسخ ذلك النص وتلصقه وتشغّله على zahla-test. لا يُنقل أي صف بيانات، ولا مستخدمين، ولا كلمات مرور، ولا مفاتيح، ولا أرصدة. لا شيء يُعدَّل في الإنتاج.

**اختبرتُ الاستعلامات** على قاعدة PostgreSQL تجريبية: أنتجت مخططاً مطابقاً (أعمدة، قيود، فهارس، سياسات، دوال، RLS، صلاحيات، triggers، views، buckets) وبلا بيانات. **لم أجرّبها على Supabase الحقيقي ولا على واجهة الجوال**، فقد تظهر فروق؛ لذلك راجع الناتج قبل تشغيله.

## قبل البدء
- افتح **تبويبين**: Supabase الإنتاج و Supabase zahla-test (تأكد من اسم المشروع أعلى الصفحة قبل كل تشغيل!).
- كل "استعلام قراءة" يُشغَّل في **الإنتاج**. الناتج يُلصق في **zahla-test** فقط.
- لا تشغّل ناتجاً على الإنتاج أبداً.
- إن كنتَ نفّذتَ `profiles-min.sql` على zahla-test سابقاً، احذف جدول profiles التجريبي أولاً (`drop table public.profiles cascade;`) لأن الاستنساخ سينشئ الأصلي.
- ملف الأصوات `voice_catalog.sql` **لا يُشغَّل الآن**؛ الاستنساخ يستثني جداول ودوال voice_* عمداً.

## كيف تنسخ النتيجة من الآيفون
بعد التشغيل اضغط على الخلية في جدول النتائج ثم "Copy" (أو اضغط مطولاً). إن كانت الخلية طويلة جداً أو لم تنسخ كاملة: أخبرني لأجهز لك نسخة مقسّمة جدولاً جدولاً. تحقق أن النص المنسوخ ينتهي بنهاية منطقية (فاصلة منقوطة) قبل تشغيله.

## قبل التنفيذ على zahla-test
- ابدأ كل مرة بنص جديد في SQL Editor. إذا فشل استعلام، **توقف** وأرسل لي رسالة الخطأ ولا تكمل.
- الترتيب مهم: 01 ← 02 ← 03 ← 04 ← 05 ← 06 ← 07 ← 08 ← 09 ← 10.

---

## الخطوة 00: جرد: الجداول وأعداد صفوفها (أعداد فقط)، الامتدادات، ودوال قد تحوي أسراراً. راجع النتيجة قبل المتابعة.
**النوع:** قراءة من الإنتاج

```sql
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
```

**راجع الناتج:** أي سطر `function MAY CONTAIN SECRET` يعني أن نص دالة يحوي كلمة مثل secret/key؛ افتح الدالة بنفسك قبل الخطوة 02 وأخبرني، ولا تنسخ دالة فيها مفتاح حرفي. أي سطر `non-enum custom type` أو `partitioned table` لا يغطيه الاستنساخ تلقائياً (أخبرني). عدد الصفوف يهمك لتعرف أين البيانات، ولن يُنقل منها شيء.

## الخطوة 01: الامتدادات والأنواع (enum) والتسلسلات.
**النوع:** قراءة من الإنتاج ← تنفيذ على zahla-test

```sql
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
```

**على zahla-test:** الصق الناتج كما هو ثم Run (إن كان الناتج فارغاً فلا يوجد شيء من هذا النوع، تابع).

## الخطوة 02: الدوال (قبل الجداول لأن الافتراضيات والقيود قد تستدعيها).
**النوع:** قراءة من الإنتاج ← تنفيذ على zahla-test

```sql
-- ⚠ READ-ONLY: شغّله على مشروع الإنتاج (SQL Editor). يقرأ الفهارس (catalog) فقط، لا بيانات ولا يعدّل شيئاً.
-- يُنفَّذ الناتج على zahla-test مسبوقاً بالسطر الأول (يسمح بإنشاء الدوال قبل الجداول).
select 'set check_function_bodies = false;' || E'\n' || coalesce(string_agg(pg_get_functiondef(p.oid) || ';', E'\n\n' order by p.proname, p.oid), '') as sql_to_run_on_zahla_test
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.prokind in ('f','p')
  and p.proname not like 'voice\_%' and p.proname <> 'zahla_is_super_admin'
  and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e');
```

**على zahla-test:** الصق الناتج كاملاً (يبدأ بـ `set check_function_bodies = false;`) ثم Run.

## الخطوة 03: الجداول والأعمدة (بلا قيود).
**النوع:** قراءة من الإنتاج ← تنفيذ على zahla-test

```sql
-- ⚠ READ-ONLY: شغّله على مشروع الإنتاج (SQL Editor). يقرأ الفهارس (catalog) فقط، لا بيانات ولا يعدّل شيئاً.
select coalesce(string_agg(ddl, E'\n\n' order by relname), '') as sql_to_run_on_zahla_test from (
  select c.relname, 'create table public.' || quote_ident(c.relname) || E' (\n  ' || string_agg(
    quote_ident(a.attname) || ' ' || format_type(a.atttypid, a.atttypmod)
    || case a.attidentity when 'a' then ' generated always as identity' when 'd' then ' generated by default as identity' else '' end
    || case when a.attgenerated = 's' then ' generated always as (' || pg_get_expr(ad.adbin, ad.adrelid) || ') stored'
            when ad.adbin is not null and a.attidentity = '' then ' default ' || pg_get_expr(ad.adbin, ad.adrelid) else '' end
    || case when a.attnotnull then ' not null' else '' end, E',\n  ' order by a.attnum) || E'\n);' as ddl
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped
  left join pg_attrdef ad on ad.adrelid=c.oid and ad.adnum=a.attnum
  where n.nspname='public' and c.relkind='r' and c.relname not like 'voice\_%'
  group by c.relname
) t;
```

**على zahla-test:** الصق الناتج كما هو ثم Run (إن كان الناتج فارغاً فلا يوجد شيء من هذا النوع، تابع).

## الخطوة 04: المفاتيح الأساسية والفريدة وCHECK ثم المفاتيح الأجنبية.
**النوع:** قراءة من الإنتاج ← تنفيذ على zahla-test

```sql
-- ⚠ READ-ONLY: شغّله على مشروع الإنتاج (SQL Editor). يقرأ الفهارس (catalog) فقط، لا بيانات ولا يعدّل شيئاً.
-- الجزء أ: PK/UNIQUE/CHECK/EXCLUDE ثم الجزء ب: المفاتيح الأجنبية. نفّذ الناتج بالترتيب نفسه (الناتج مرتّب).
select coalesce(string_agg('alter table public.' || quote_ident(c.relname) || ' add constraint ' || quote_ident(k.conname) || ' ' || pg_get_constraintdef(k.oid) || ';', E'\n'
  order by case k.contype when 'p' then 1 when 'u' then 2 when 'c' then 3 when 'x' then 4 else 5 end, c.relname, k.conname), '') as sql_to_run_on_zahla_test
from pg_constraint k join pg_class c on c.oid=k.conrelid join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r' and c.relname not like 'voice\_%' and k.contype in ('p','u','c','x','f') and k.conparentid = 0;
```

**على zahla-test:** الصق الناتج كما هو ثم Run (إن كان الناتج فارغاً فلا يوجد شيء من هذا النوع، تابع).

## الخطوة 05: الفهارس.
**النوع:** قراءة من الإنتاج ← تنفيذ على zahla-test

```sql
-- ⚠ READ-ONLY: شغّله على مشروع الإنتاج (SQL Editor). يقرأ الفهارس (catalog) فقط، لا بيانات ولا يعدّل شيئاً.
select coalesce(string_agg(i.indexdef || ';', E'\n' order by i.tablename, i.indexname), '') as sql_to_run_on_zahla_test
from pg_indexes i
where i.schemaname='public' and i.tablename not like 'voice\_%'
  and not exists (select 1 from pg_constraint k where k.conname = i.indexname);
```

**على zahla-test:** الصق الناتج كما هو ثم Run (إن كان الناتج فارغاً فلا يوجد شيء من هذا النوع، تابع).

## الخطوة 06: العروض (Views).
**النوع:** قراءة من الإنتاج ← تنفيذ على zahla-test

```sql
-- ⚠ READ-ONLY: شغّله على مشروع الإنتاج (SQL Editor). يقرأ الفهارس (catalog) فقط، لا بيانات ولا يعدّل شيئاً.
select coalesce(string_agg('create or replace view public.' || quote_ident(c.relname) || coalesce(' with (' || array_to_string(c.reloptions, ',') || ')', '') || ' as ' || pg_get_viewdef(c.oid, true), E'\n\n' order by c.oid), '') as sql_to_run_on_zahla_test
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='v' and c.relname not like 'voice\_%';
-- materialized views (relkind 'm') غير مشمولة عمداً؛ إن وُجدت ستظهر في 00 كنوع منفصل لاحقاً.
```

**على zahla-test:** الصق الناتج كما هو ثم Run (إن كان الناتج فارغاً فلا يوجد شيء من هذا النوع، تابع).

## الخطوة 07: الـ Triggers (بما فيها التي على auth.users).
**النوع:** قراءة من الإنتاج ← تنفيذ على zahla-test

```sql
-- ⚠ READ-ONLY: شغّله على مشروع الإنتاج (SQL Editor). يقرأ الفهارس (catalog) فقط، لا بيانات ولا يعدّل شيئاً.
-- يشمل triggers جداول public، وtriggers على auth.users (مثل إنشاء profile تلقائياً) لأنها تستدعي دوال public.
select coalesce(string_agg(pg_get_triggerdef(t.oid) || ';', E'\n' order by c.relname, t.tgname), '') as sql_to_run_on_zahla_test
from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
where not t.tgisinternal and t.tgparentid = 0
  and ((n.nspname='public' and c.relname not like 'voice\_%') or (n.nspname='auth' and c.relname='users'));
```

**على zahla-test:** الصق الناتج كما هو ثم Run (إن كان الناتج فارغاً فلا يوجد شيء من هذا النوع، تابع).

## الخطوة 08: تفعيل RLS وسياساته.
**النوع:** قراءة من الإنتاج ← تنفيذ على zahla-test

```sql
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
```

**على zahla-test:** الصق الناتج كما هو ثم Run (إن كان الناتج فارغاً فلا يوجد شيء من هذا النوع، تابع).

## الخطوة 09: صلاحيات anon / authenticated / service_role.
**النوع:** قراءة من الإنتاج ← تنفيذ على zahla-test

```sql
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
```

**على zahla-test:** الصق الناتج كما هو ثم Run (إن كان الناتج فارغاً فلا يوجد شيء من هذا النوع، تابع).

## الخطوة 10: إعدادات الـ Buckets وسياسات التخزين (بدون ملفات).
**النوع:** قراءة من الإنتاج ← تنفيذ على zahla-test

```sql
-- ⚠ READ-ONLY: شغّله على مشروع الإنتاج (SQL Editor). يقرأ الفهارس (catalog) فقط، لا بيانات ولا يعدّل شيئاً.
-- إعدادات الـ buckets وسياسات التخزين فقط (بدون أي ملفات/كائنات).
select coalesce(string_agg(stmt, E'\n' order by ord, stmt), '') as sql_to_run_on_zahla_test from (
  select 1 as ord, format('insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values (%L, %L, %L, %L, %L) on conflict (id) do nothing;', b.id, b.name, b.public, b.file_size_limit, b.allowed_mime_types) as stmt from storage.buckets b
  union all
  select 2, 'create policy ' || quote_ident(p.policyname) || ' on storage.objects as ' || lower(p.permissive) || ' for ' || lower(p.cmd) || ' to ' || array_to_string(p.roles, ', ')
    || coalesce(' using (' || p.qual || ')', '') || coalesce(' with check (' || p.with_check || ')', '') || ';'
    from pg_policies p where p.schemaname='storage' and p.tablename='objects'
) s;
```

**على zahla-test:** الصق الناتج كما هو ثم Run (إن كان الناتج فارغاً فلا يوجد شيء من هذا النوع، تابع).

---
## ما لا يغطيه SQL (يُضبط يدوياً من واجهة zahla-test)
- **Auth:** تفعيل مزودات الدخول (بريد/Google…)، تأكيد البريد، روابط إعادة التوجيه (أضف رابط Preview)، قوالب الرسائل.
- **Edge Functions** (إن وُجدت)، **pg_cron / pg_net jobs**، **Vault secrets**، **Realtime publications**: لا تُنسخ؛ الأسرار تُدخل بقيم اختبارية فقط.
- **بيانات الإعداد/البذور** (مثل سياسات قانونية، قوالب إعلانات، قدرات موظف والم، أقسام): هذه **بيانات** لا مخطط، لم تُنقل. إن احتاج التطبيق صفوفاً منها لتشتغل التجربة، نقرر معاً جدولاً جدولاً بعد رؤية الجرد في الخطوة 00، ولن تحوي بيانات مستخدمين.
- **الأرصدة/النقاط:** لا صفوف تُنقل؛ تُنشأ بيانات اختبار وهمية في zahla-test عند الحاجة.

## تحقق بعد الانتهاء (على zahla-test)
```sql
select count(*) as tables from information_schema.tables where table_schema='public';
select tablename, count(*) as policies from pg_policies where schemaname='public' group by 1 order by 1;
select (select count(*) from auth.users) as users, (select count(*) from public.profiles) as profiles;
```
المتوقع: عدد الجداول يساوي ما في الإنتاج (ناقص voice_*)، السياسات حاضرة، والمستخدمون 0 (قبل أن تنشئ مستخدمك التجريبي).
