-- A tabela contém referências bíblicas compartilhadas (dataset CC BY 4.0).
-- O app chama a Edge Function com o JWT do usuário; por isso o papel
-- authenticated precisa ter SELECT e uma política de leitura compatível.

GRANT SELECT ON TABLE public.bible_cross_references TO authenticated;

ALTER TABLE public.bible_cross_references ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'bible_cross_references'
          AND policyname = 'authenticated_read_bible_cross_references'
    ) THEN
        EXECUTE '
            CREATE POLICY authenticated_read_bible_cross_references
            ON public.bible_cross_references
            FOR SELECT
            TO authenticated
            USING (true)
        ';
    END IF;
END
$$;

-- Diagnóstico: mostra o formato real dos primeiros elementos de reference_list.
-- Esperado pelo código atualizado: strings de referência, inclusive arrays aninhados,
-- ou objetos contendo reference/target_reference/bible_reference/ref.
SELECT
    source_book_code,
    source_chapter,
    source_verse,
    anchor_translation,
    anchor_text,
    jsonb_typeof(reference_list) AS reference_list_type,
    jsonb_typeof(reference_list -> 0) AS first_item_type,
    reference_list -> 0 AS first_item_sample
FROM public.bible_cross_references
WHERE jsonb_array_length(reference_list) > 0
ORDER BY id
LIMIT 5;
