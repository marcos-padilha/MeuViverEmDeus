# Revisão necessária das políticas RLS

Este arquivo é uma especificação de revisão, não uma migration. Nenhuma policy foi criada, removida ou alterada automaticamente porque não houve acesso administrativo ao projeto remoto para ler o estado atual de `pg_policies`.

Execute `SCHEMA_AUDIT.sql` e confirme, no mínimo, os seguintes requisitos:

| Tabela | Regra de propriedade exigida |
|---|---|
| `profiles` | `id = auth.uid()` em leitura e escrita. |
| `user_preferences` | `user_id = auth.uid()` em leitura e escrita. |
| `study_notebooks` | `user_id = auth.uid()` em SELECT/INSERT/UPDATE/DELETE. |
| `notebook_topics` | `user_id = auth.uid()`; se `notebook_id` não for nulo, o caderno referenciado deve pertencer a `auth.uid()`. |
| `notebook_subtopics` | `user_id = auth.uid()` e o `topic_id` referenciado deve pertencer a `auth.uid()`. |
| `study_notes` | `user_id = auth.uid()`; `notebook_id`, `topic_id` e `subtopic_id`, quando informados, devem pertencer ao mesmo usuário. `subtopic_id` deve pertencer ao `topic_id` selecionado. |
| `study_note_references` | `user_id = auth.uid()` e `study_note_id` deve apontar para um estudo de `auth.uid()`. |
| `personal_cross_references` | `user_id = auth.uid()` em todas as operações. |
| `prayer_reflections` | `user_id = auth.uid()` em todas as operações. |
| `sermon_themes` | `user_id = auth.uid()` em todas as operações. |
| `sermons` | `user_id = auth.uid()`; `theme_id`, quando informado, deve pertencer ao mesmo usuário. Estudos em `imported_study_ids` devem ser validados como pertencentes ao mesmo usuário (o backend valida isso nas ações de criação/edição). |
| `bible_cross_references` | SELECT compartilhado; não conceder INSERT/UPDATE/DELETE a `authenticated` sem um processo administrativo separado. |

Para Storage, a policy de `storage.objects` deve limitar o primeiro segmento do caminho a `auth.uid()` e, para imagens vinculadas a subtópicos, confirmar que o subtópico do segundo segmento pertence ao mesmo usuário. O código usa o padrão `{user_id}/{subtopic_id}/{uuid}.{jpg|png|webp}`.

**Importante:** políticas permissivas adicionais são combinadas por OR no Postgres. Apenas adicionar uma policy restritiva não corrige uma policy permissiva preexistente. Revise todas as policies existentes antes de decidir qualquer alteração.
