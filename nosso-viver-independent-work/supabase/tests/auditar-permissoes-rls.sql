-- Auditoria somente de leitura das permissões e do RLS.
-- Execute depois de internal-user-data-rls.sql.

-- 1) Privilégios de tabela disponíveis ao papel authenticated e estado do RLS.
WITH target_tables(table_name) AS (
  VALUES
    ('profiles'),
    ('user_preferences'),
    ('study_notebooks'),
    ('notebook_topics'),
    ('notebook_subtopics'),
    ('study_notes'),
    ('study_note_references'),
    ('personal_cross_references'),
    ('prayer_reflections'),
    ('sermon_themes'),
    ('sermons'),
    ('bible_cross_references')
)
SELECT
  t.table_name,
  c.relrowsecurity AS rls_enabled,
  has_table_privilege('authenticated', c.oid, 'SELECT') AS can_select,
  has_table_privilege('authenticated', c.oid, 'INSERT') AS can_insert,
  has_table_privilege('authenticated', c.oid, 'UPDATE') AS can_update,
  has_table_privilege('authenticated', c.oid, 'DELETE') AS can_delete
FROM target_tables AS t
LEFT JOIN pg_class AS c
  ON c.oid = to_regclass(format('public.%I', t.table_name))
ORDER BY t.table_name;

-- 2) Políticas instaladas. Tabelas privadas devem restringir por user_id;
-- profiles deve restringir por id; bible_cross_references deve ser leitura.
SELECT
  tablename,
  policyname,
  roles,
  cmd,
  qual AS using_expression,
  with_check AS with_check_expression
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'profiles',
    'user_preferences',
    'study_notebooks',
    'notebook_topics',
    'notebook_subtopics',
    'study_notes',
    'study_note_references',
    'personal_cross_references',
    'prayer_reflections',
    'sermon_themes',
    'sermons',
    'bible_cross_references'
  )
ORDER BY tablename, policyname;

-- 3) Distribuição de registros por owner. Use para identificar linhas sem
-- user_id ou associadas a um UUID diferente do usuário esperado.
SELECT 'user_preferences' AS table_name, user_id::text AS owner_id, COUNT(*) AS rows_count
FROM public.user_preferences GROUP BY user_id
UNION ALL
SELECT 'study_notebooks', user_id::text, COUNT(*) FROM public.study_notebooks GROUP BY user_id
UNION ALL
SELECT 'notebook_topics', user_id::text, COUNT(*) FROM public.notebook_topics GROUP BY user_id
UNION ALL
SELECT 'notebook_subtopics', user_id::text, COUNT(*) FROM public.notebook_subtopics GROUP BY user_id
UNION ALL
SELECT 'study_notes', user_id::text, COUNT(*) FROM public.study_notes GROUP BY user_id
UNION ALL
SELECT 'study_note_references', user_id::text, COUNT(*) FROM public.study_note_references GROUP BY user_id
UNION ALL
SELECT 'personal_cross_references', user_id::text, COUNT(*) FROM public.personal_cross_references GROUP BY user_id
UNION ALL
SELECT 'prayer_reflections', user_id::text, COUNT(*) FROM public.prayer_reflections GROUP BY user_id
UNION ALL
SELECT 'sermon_themes', user_id::text, COUNT(*) FROM public.sermon_themes GROUP BY user_id
UNION ALL
SELECT 'sermons', user_id::text, COUNT(*) FROM public.sermons GROUP BY user_id
ORDER BY table_name, owner_id;
