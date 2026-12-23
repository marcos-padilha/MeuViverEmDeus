-- READ-ONLY AUDIT. Execute no SQL below changes schema or data.
-- Confirms real columns, foreign keys, RLS flags/policies and Storage buckets.

-- 1) Columns, types, defaults and nullability for the confirmed schema.
select
  table_schema,
  table_name,
  ordinal_position,
  column_name,
  data_type,
  udt_name,
  is_nullable,
  column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in (
    'profiles', 'user_preferences', 'study_notebooks', 'notebook_topics',
    'notebook_subtopics', 'study_notes', 'study_note_references',
    'bible_cross_references', 'personal_cross_references',
    'prayer_reflections', 'sermon_themes', 'sermons'
  )
order by table_name, ordinal_position;

-- 2) Foreign keys and delete behavior.
select
  tc.table_name,
  kcu.column_name,
  ccu.table_name as foreign_table_name,
  ccu.column_name as foreign_column_name,
  rc.delete_rule
from information_schema.table_constraints tc
join information_schema.key_column_usage kcu
  on tc.constraint_name = kcu.constraint_name
 and tc.constraint_schema = kcu.constraint_schema
join information_schema.constraint_column_usage ccu
  on ccu.constraint_name = tc.constraint_name
 and ccu.constraint_schema = tc.constraint_schema
join information_schema.referential_constraints rc
  on rc.constraint_name = tc.constraint_name
 and rc.constraint_schema = tc.constraint_schema
where tc.constraint_type = 'FOREIGN KEY'
  and tc.table_schema = 'public'
  and tc.table_name in (
    'profiles', 'user_preferences', 'study_notebooks', 'notebook_topics',
    'notebook_subtopics', 'study_notes', 'study_note_references',
    'bible_cross_references', 'personal_cross_references',
    'prayer_reflections', 'sermon_themes', 'sermons'
  )
order by tc.table_name, kcu.column_name;

-- 3) RLS enabled/forced state.
select
  n.nspname as schema_name,
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
  and c.relname in (
    'profiles', 'user_preferences', 'study_notebooks', 'notebook_topics',
    'notebook_subtopics', 'study_notes', 'study_note_references',
    'bible_cross_references', 'personal_cross_references',
    'prayer_reflections', 'sermon_themes', 'sermons'
  )
order by c.relname;

-- 4) Existing policies; inspect USING and WITH CHECK expressions.
select
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual as using_expression,
  with_check as with_check_expression
from pg_policies
where schemaname = 'public'
  and tablename in (
    'profiles', 'user_preferences', 'study_notebooks', 'notebook_topics',
    'notebook_subtopics', 'study_notes', 'study_note_references',
    'bible_cross_references', 'personal_cross_references',
    'prayer_reflections', 'sermon_themes', 'sermons'
  )
order by tablename, policyname;

-- 5) Storage buckets only; no bucket is created by this script.
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
order by name;

-- 6) Additional tables potentially supporting older modules/relationships.
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_type = 'BASE TABLE'
order by table_name;
