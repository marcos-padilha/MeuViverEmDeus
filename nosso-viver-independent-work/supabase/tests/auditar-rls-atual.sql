-- Auditoria SOMENTE DE LEITURA das proteções RLS do Nosso Viver em Deus.
-- Execute no SQL Editor do projeto Supabase correto.
-- Este arquivo não altera políticas, permissões, tabelas ou registros.

-- 1) Confirma se RLS está ativado e se FORCE ROW LEVEL SECURITY está ativo.
select
  n.nspname as schema_name,
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as force_rls
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind in ('r', 'p')
  and c.relname in (
    'profiles',
    'user_preferences',
    'study_notebooks',
    'notebook_topics',
    'notebook_subtopics',
    'study_notes',
    'study_note_references',
    'bible_cross_references',
    'personal_cross_references',
    'prayer_reflections',
    'sermon_themes',
    'sermons'
  )
order by c.relname;

-- 2) Exibe as políticas RLS existentes, incluindo USING e WITH CHECK.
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
    'profiles',
    'user_preferences',
    'study_notebooks',
    'notebook_topics',
    'notebook_subtopics',
    'study_notes',
    'study_note_references',
    'bible_cross_references',
    'personal_cross_references',
    'prayer_reflections',
    'sermon_themes',
    'sermons'
  )
order by tablename, policyname;
