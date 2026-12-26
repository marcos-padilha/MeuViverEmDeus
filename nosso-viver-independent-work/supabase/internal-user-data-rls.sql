-- Nosso Viver em Deus — permissões e isolamento por usuário autenticado.
-- Projeto: mfluhwlihmwkkutrnbvc
--
-- IMPORTANTE:
-- 1) Execute no SQL Editor do projeto correto, como administrador.
-- 2) Este script NÃO altera nem apaga registros, tabelas ou colunas.
-- 3) Ele substitui as políticas RLS existentes nas tabelas listadas abaixo
--    por políticas de propriedade individual. Isso é intencional para evitar
--    que uma política permissiva antiga se some às novas por OR.
-- 4) A propriedade é o UUID de auth.users: profiles.id = auth.uid() e
--    user-owned-table.user_id = auth.uid(). Não use username como owner.
-- 5) A tabela bible_cross_references é compartilhada e fica somente leitura.

BEGIN;

-- O papel authenticated precisa acessar o schema public.
GRANT USAGE ON SCHEMA public TO authenticated;

-- profiles é acessada diretamente pelo frontend via Supabase JS e também
-- pela Edge Function. O fluxo atual consulta, cria e atualiza o próprio perfil.
GRANT SELECT, INSERT, UPDATE
ON TABLE public.profiles
TO authenticated;

-- Dados particulares: CRUD completo, sempre protegido pelas políticas RLS
-- criadas neste script.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.user_preferences,
  public.study_notebooks,
  public.notebook_topics,
  public.notebook_subtopics,
  public.study_notes,
  public.study_note_references,
  public.personal_cross_references,
  public.prayer_reflections,
  public.sermon_themes,
  public.sermons
TO authenticated;

-- Dataset bíblico compartilhado: leitura autenticada, sem escrita pelo app.
GRANT SELECT
ON TABLE public.bible_cross_references
TO authenticated;

-- Confirma a existência de todas as tabelas antes de substituir políticas.
DO $$
DECLARE
  table_name text;
  required_tables text[] := ARRAY[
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
  ];
BEGIN
  FOREACH table_name IN ARRAY required_tables LOOP
    IF to_regclass(format('public.%I', table_name)) IS NULL THEN
      RAISE EXCEPTION 'Tabela obrigatória ausente: public.%', table_name;
    END IF;
  END LOOP;
END;
$$;

-- Ativa RLS em todas as tabelas que contêm dados particulares.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_notebooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notebook_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notebook_subtopics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_note_references ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.personal_cross_references ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prayer_reflections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sermon_themes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sermons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bible_cross_references ENABLE ROW LEVEL SECURITY;

-- Remove políticas anteriores somente das tabelas controladas por este app.
-- A remoção evita que políticas permissivas antigas (OR) ampliem o acesso.
DO $$
DECLARE
  policy_row record;
BEGIN
  FOR policy_row IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = ANY (ARRAY[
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
      ])
  LOOP
    EXECUTE format(
      'DROP POLICY %I ON %I.%I',
      policy_row.policyname,
      policy_row.schemaname,
      policy_row.tablename
    );
  END LOOP;
END;
$$;

-- PERFIL: profiles.id é o mesmo UUID do usuário autenticado.
CREATE POLICY nv_profiles_select_own
ON public.profiles
FOR SELECT TO authenticated
USING (id = (SELECT auth.uid()));

CREATE POLICY nv_profiles_insert_own
ON public.profiles
FOR INSERT TO authenticated
WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY nv_profiles_update_own
ON public.profiles
FOR UPDATE TO authenticated
USING (id = (SELECT auth.uid()))
WITH CHECK (id = (SELECT auth.uid()));

-- PREFERÊNCIAS: cada usuário acessa apenas sua própria linha.
CREATE POLICY nv_user_preferences_owner
ON public.user_preferences
FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));

-- CADERNOS: cada linha pertence ao UUID autenticado.
CREATE POLICY nv_study_notebooks_owner
ON public.study_notebooks
FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));

-- TEMAS: além do dono, o caderno vinculado (quando informado) precisa
-- pertencer ao mesmo usuário.
CREATE POLICY nv_notebook_topics_owner
ON public.notebook_topics
FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND (
    notebook_id IS NULL
    OR EXISTS (
      SELECT 1
      FROM public.study_notebooks AS n
      WHERE n.id = notebook_topics.notebook_id
        AND n.user_id = (SELECT auth.uid())
    )
  )
);

-- SUBTÓPICOS: o tema pai precisa pertencer ao mesmo usuário.
CREATE POLICY nv_notebook_subtopics_owner
ON public.notebook_subtopics
FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.notebook_topics AS t
    WHERE t.id = notebook_subtopics.topic_id
      AND t.user_id = (SELECT auth.uid())
  )
);

-- ESTUDOS: caderno, tema e subtópico vinculados devem pertencer ao mesmo
-- usuário; tema e subtópico, quando presentes, precisam ser coerentes.
CREATE POLICY nv_study_notes_owner
ON public.study_notes
FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.study_notebooks AS n
    WHERE n.id = study_notes.notebook_id
      AND n.user_id = (SELECT auth.uid())
  )
  AND (
    topic_id IS NULL
    OR EXISTS (
      SELECT 1
      FROM public.notebook_topics AS t
      WHERE t.id = study_notes.topic_id
        AND t.user_id = (SELECT auth.uid())
        AND (t.notebook_id IS NULL OR t.notebook_id = study_notes.notebook_id)
    )
  )
  AND (
    subtopic_id IS NULL
    OR EXISTS (
      SELECT 1
      FROM public.notebook_subtopics AS st
      WHERE st.id = study_notes.subtopic_id
        AND st.user_id = (SELECT auth.uid())
        AND st.topic_id = study_notes.topic_id
    )
  )
);

-- REFERÊNCIAS DE ESTUDO: a referência sempre pertence a um estudo do mesmo
-- usuário, não basta preencher user_id com o UUID correto.
CREATE POLICY nv_study_note_references_owner
ON public.study_note_references
FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.study_notes AS sn
    WHERE sn.id = study_note_references.study_note_id
      AND sn.user_id = (SELECT auth.uid())
  )
);

-- REFERÊNCIAS CRUZADAS PESSOAIS.
CREATE POLICY nv_personal_cross_references_owner
ON public.personal_cross_references
FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));

-- ORAÇÕES E REFLEXÕES.
CREATE POLICY nv_prayer_reflections_owner
ON public.prayer_reflections
FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));

-- TEMAS DE PREGAÇÃO.
CREATE POLICY nv_sermon_themes_owner
ON public.sermon_themes
FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));

-- PREGAÇÕES: o tema e todos os estudos vinculados devem ser do mesmo usuário.
CREATE POLICY nv_sermons_owner
ON public.sermons
FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND (
    theme_id IS NULL
    OR EXISTS (
      SELECT 1
      FROM public.sermon_themes AS st
      WHERE st.id = sermons.theme_id
        AND st.user_id = (SELECT auth.uid())
    )
  )
  AND NOT EXISTS (
    SELECT 1
    FROM unnest(COALESCE(sermons.imported_study_ids, ARRAY[]::uuid[]))
      AS linked_study(study_id)
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.study_notes AS sn
      WHERE sn.id = linked_study.study_id
        AND sn.user_id = (SELECT auth.uid())
    )
  )
);

-- REFERÊNCIAS BÍBLICAS: tabela compartilhada e somente leitura pelo app.
CREATE POLICY nv_bible_cross_references_read
ON public.bible_cross_references
FOR SELECT TO authenticated
USING (true);

-- A função de pesquisa foi criada no passo anterior do projeto. Se existir,
-- concede sua execução ao usuário autenticado sem elevar seus privilégios.
DO $$
BEGIN
  IF to_regprocedure('public.search_bible_cross_references(text,integer)') IS NOT NULL THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.search_bible_cross_references(text, integer) TO authenticated';
  END IF;
END;
$$;

COMMIT;

-- Após a migração, verifique o resultado com:
-- supabase/tests/auditar-permissoes-rls.sql
