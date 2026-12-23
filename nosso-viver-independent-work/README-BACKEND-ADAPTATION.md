# Nosso Viver Independente — adaptação do backend

## Implementação local

- Edge Function: `supabase/functions/nosso-viver/index.ts`.
- Nome da função: `nosso-viver`.
- `verify_jwt = true` em `supabase/config.toml`.
- O backend valida o token novamente com `auth.getUser(accessToken)` e usa o mesmo JWT em todas as consultas; não usa Service Role.
- Os CRUDs pessoais filtram por `user_id` e dependem também das políticas RLS do banco.
- Não foi criada nem aplicada migration. `supabase/SCHEMA_AUDIT.sql` é somente leitura.

## Secrets/configuração necessária no projeto Supabase

- `YOUVERSION_APP_KEY`: App Key do novo aplicativo YouVersion (secret de Edge Function; nunca no frontend).
- `YOUVERSION_BIBLE_ID`: ID da Bíblia NVI autorizada no aplicativo. O código usa `129` como fallback compatível com a integração anterior; confirme o ID autorizado na conta YouVersion antes do deploy.
- `NOTEBOOK_IMAGES_BUCKET`: nome do bucket real de imagens. Não foi definido no código porque o bucket do projeto novo ainda não foi verificado.
- `ALLOWED_ORIGINS`: opcional, lista separada por vírgulas. Sem configuração, CORS fica aberto para origens públicas do site; a função não usa cookies.

O Supabase injeta `SUPABASE_URL` e `SUPABASE_ANON_KEY`/`SUPABASE_PUBLISHABLE_KEY` no ambiente da função conforme a configuração do projeto. A chave administrativa não é necessária para os CRUDs implementados.

## Ações preservadas/implementadas

- Cadernos: `study-list-notebooks`, `study-create-notebook`, `study-update-notebook`, `study-delete-notebook`, `study-reorder-notebooks`.
- Temas: `list-topics`, `create-topic`, `rename-topic`, `update-topic`, `delete-topic`, `reorder-topics`.
- Subtópicos: `list-subtopics`, `create-subtopic`, `rename-subtopic`, `update-subtopic`, `delete-subtopic`, `reorder-subtopics`.
- Estudos: `study-list-notebook-notes`, `study-list-notes`, `study-create-note`, `study-get-note`, `study-update-note`, `study-delete-note`.
- Referências dos estudos: `study-add-reference`, `study-remove-reference`.
- Referências compartilhadas: `get-bible-cross-references`, `list-bible-cross-references`, `search-bible-cross-references`.
- Referências pessoais: `list-personal-cross-references`, `search-personal-cross-references`, `create-personal-cross-reference`, `update-personal-cross-reference`, `delete-personal-cross-reference`.
- Orações/reflexões: `prayer-reflection-list`, `prayer-reflection-get`, `prayer-reflection-create`, `prayer-reflection-update`, `prayer-reflection-delete`.
- Pregações e temas pessoais: `sermon-list`, `sermon-get`, `sermon-create`, `sermon-update`, `sermon-delete`, `sermon-theme-list`, `sermon-theme-create`, `sermon-theme-update`, `sermon-theme-delete`.
- YouVersion: `test-nvi-passage`, `list-bible-versions`, `get-bible-index`, `get-bible-passage`.
- Podcast compartilhado: `get-latest-podcast-episode`.
- Storage condicional: `upload-notebook-image`, `get-notebook-image-urls` (só habilitam quando `NOTEBOOK_IMAGES_BUCKET` for configurado).

## Ajustes de modelo

- Estudos são vinculados a um único caderno por `study_notes.notebook_id`; a antiga tabela de junção `study_notebook_notes` não é utilizada. A interface agora apresenta seleção única de caderno e gerenciamento básico de temas/subtópicos no formulário do estudo.
- Referências de estudo são gravadas em `study_note_references` (`study_note_id`, `bible_reference`, `note`).
- A estrutura de pregação não tem tabela de junção: vários estudos são preservados em `sermons.imported_study_ids` após validar que todos pertencem ao usuário.
- Dados pessoais não são gravados em `bible_cross_references`; a tabela compartilhada é somente consultada.
- Campos não existentes no schema de pregações e referências pessoais são empacotados em texto compatível com as colunas `notes` e `explanation` para manter compatibilidade com alguns campos da interface antiga. Não são criadas colunas extras.
- Memórias, poemas, coleções e documentos retornam HTTP 501 até que suas tabelas/buckets reais sejam identificados. Nenhuma tabela presumida é consultada.

## Verificações ainda externas

Não foi possível verificar neste ambiente o schema remoto, policies RLS, triggers, buckets, secrets, deploy da Edge Function, licenças/ID da Bíblia na conta YouVersion ou testes com duas contas reais. Execute `supabase/SCHEMA_AUDIT.sql` no SQL Editor e revise as políticas antes de publicar. A função pressupõe RLS ativa e políticas corretas; não desabilita RLS.
