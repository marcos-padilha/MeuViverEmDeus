# Nosso Viver em Deus — relatório de recuperação técnica

## Resultado desta entrega

Esta entrega corrige pontos concretos no transporte comum da aplicação, no CORS da Edge Function, na leitura da chave publicável no runtime Supabase, na renderização de passagens YouVersion e na navegação das referências cruzadas. O projeto atual continua sendo a base; `Nosso Cantinho` foi consultado exclusivamente para a página e o comportamento de `Nosso Viver em Deus`.

**Importante:** o código foi corrigido e validado localmente, mas a Edge Function ainda precisa ser publicada no projeto Supabase remoto para que o site hospedado receba as correções. Não tenho acesso operacional à sua conta Supabase neste ambiente e, portanto, não afirmo que o `Failed to fetch` em produção já desapareceu. O relatório separa o que foi corrigido no código das ações externas necessárias para ativar e validar a correção.

## Causas e correções implementadas

### 1. Transporte compartilhado — `assets/JS/Global.js`

Todas as áreas autenticadas usam a função central `requisicao()`. Quando esse transporte falha, várias abas apresentam o mesmo erro, mesmo que as operações específicas de cada módulo estejam implementadas.

Correções:
- Mantida a mesma URL da Edge Function e o mesmo formato do payload `{ action, ...dados }`.
- Mantidos o JWT da sessão atual e o cabeçalho `apikey`.
- Incluído timeout de 35 segundos, para impedir carregamentos sem fim.
- Falhas de rede, CORS e DNS agora geram diagnóstico com a ação, endpoint e origem do site. Nenhum token de sessão é registrado.
- Não há repetição automática de requisições de escrita, evitando duplicação de registros.
- A lógica de login, cadastro, recuperação de senha e sessão não foi alterada.

### 2. CORS e chave pública do runtime — `supabase/functions/nosso-viver/index.ts`

Correções:
- A lista `ALLOWED_ORIGINS` aceita uma origem por linha, separadas por vírgulas ou ponto e vírgula.
- As três origens já identificadas para este projeto foram incluídas como padrões: `https://www.meuviveremdeus.com.br`, `https://meuviveremdeus.com.br` e `https://site-biblico.padilhamarcosvmh.workers.dev`.
- A função devolve `Access-Control-Allow-Origin` somente para uma origem permitida; deixou de devolver o valor inválido `null`.
- O preflight `OPTIONS` responde antes de exigir autenticação e utiliza o helper oficial `corsHeaders` do SDK Supabase, mantendo atualizada a lista de cabeçalhos aceitos pelo cliente. A resposta restringe os métodos a `POST` e `OPTIONS` e substitui a origem wildcard do helper por uma origem exata autorizada.
- As respostas de validação e erro dentro do handler mantêm os cabeçalhos CORS.
- O backend agora lê a chave publicável do runtime Supabase atual (`SUPABASE_PUBLISHABLE_KEYS`, usando a chave `default`) e mantém compatibilidade com os nomes legados `SUPABASE_PUBLISHABLE_KEY` e `SUPABASE_ANON_KEY`.

A configuração `verify_jwt = false` em `supabase/config.toml` foi preservada intencionalmente: ela permite que o preflight OPTIONS alcance o handler. Isso **não libera operações anônimas**. O handler exige um Bearer token, valida-o com `db.auth.getUser(accessToken)` e faz as consultas com o JWT do usuário, mantendo o RLS ativo.

### 3. YouVersion

A consulta de passagem foi adaptada para o método oficial `getPassageDisplay()` do SDK. Esse método reúne HTML de leitura transformado, atribuição, folhas de estilo e atributos do container, em vez de tentar obter metadados de uma resposta HTML bruta.

- `YOUVERSION_APP_KEY` permanece exclusivamente como secret da Edge Function.
- `YOUVERSION_BIBLE_ID` continua configurável; o padrão preservado é `129` (NVI em português brasileiro).
- Foi incluído `jsdom` como dependência necessária para a transformação HTML no runtime servidor.
- A chamada de exibição tem limite próprio de 24 segundos; a consulta externa permanece limitada a 30 segundos.
- O formato da resposta mantém os campos que o frontend já utiliza: passagem, atribuição, folhas de estilo e atributos do container.

A disponibilidade da versão e as permissões concedidas ao aplicativo YouVersion ainda dependem da configuração da conta/aplicativo e só podem ser confirmadas após deploy e chamada real.

### 4. Referências bíblicas navegáveis

O schema atual guarda `target_reference` como texto. A implementação adaptada estava exibindo esse conteúdo como texto simples, perdendo a navegação de referências que existia no comportamento original.

Foi restaurada a transformação de referências em formato USFM (por exemplo, `JHN.3.16`) em botões navegáveis, reutilizando a classe CSS existente `bible-cross-reference-link`. O clique abre a passagem correspondente na aba Bíblia. Nenhum componente visual novo foi criado.

### 5. Spotify — player original preservado

A função `carregarEpisodioMaisRecente()` foi comparada com a versão do ZIP original e permaneceu idêntica. O HTML mantém o elemento `<audio id="podcast-audio-player">`; não foi inserido iframe nem substituído o player por embed. A função de renderização das referências também aguarda o índice bíblico antes de criar os links, inclusive quando a referência é aberta a partir da aba Conexões bíblicas. A Edge Function continua consultando o feed RSS original configurado no projeto, e a roleta de episódios existente foi mantida.

## Compatibilidade com o schema informado

A Edge Function independente permanece adaptada ao schema SQL atual, não ao modelo antigo do `Nosso Cantinho`. As operações usam os nomes atuais, incluindo:

- `study_notebooks.sort_order`
- `notebook_topics.notebook_id` e `sort_order`
- `notebook_subtopics.topic_id`, `user_id` e `sort_order`
- `study_notes.content`, `summary`, `bible_reference`, `notebook_id`, `topic_id` e `subtopic_id`
- `study_note_references.study_note_id`, `bible_reference` e `note`
- `bible_cross_references.source_reference`, `target_reference`, `explanation` e `source_name`
- `personal_cross_references.source_reference`, `target_reference` e `explanation`
- `prayer_reflections.entry_type`, `content`, `entry_date`, `bible_reference` e `observations`
- `sermon_themes` e `sermons`, incluindo `theme_id` e `imported_study_ids`

As operações particulares derivam `user_id` do JWT validado. Leituras, atualizações e exclusões filtram pelo usuário autenticado; importações de estudos para pregações também verificam que os estudos pertençam à mesma conta. As referências da tabela compartilhada `bible_cross_references` são somente leitura no fluxo comum, pois o schema informado não contém `user_id` nessa tabela.

Não foram criadas tabelas, não foram adicionadas migrações destrutivas e não foram desativadas políticas RLS.

## Preservação visual e comparação com a referência

- `index.html`: idêntico ao ZIP atual recebido.
- `assets/CSS/global.css`: idêntico ao ZIP atual recebido.
- `assets/CSS/NossoViver.css`: idêntico ao ZIP atual recebido.
- Função do player Spotify: idêntica ao ZIP atual recebido.
- Elemento `<audio>` original: preservado.
- O login e a autenticação individual do projeto atual foram preservados; a autenticação antiga de casal do `Nosso Cantinho` não foi copiada.

## Verificações executadas localmente

- Sintaxe dos arquivos JavaScript verificada com `node --check`.
- Sintaxe TypeScript analisada pelo parser/transpiler local; sem erros de parsing.
- Correspondência estática entre as 39 ações encontradas nas chamadas `requisicao()` do frontend (incluindo ações escolhidas por condições/ternários) e as rotas do backend: nenhuma ação sem rota correspondente.
- Testes isolados do parser CORS: origens conhecidas e origens configuradas por linha reconhecidas; origem desconhecida não recebe autorização; chave `default` do JSON `SUPABASE_PUBLISHABLE_KEYS` é extraída corretamente.
- Hashes de HTML e CSS comparados com o ZIP original: todos idênticos.
- Hash/conteúdo da função do player comparado com o ZIP original: idêntico.

Não foi possível executar deploy ou testes remotos: o ambiente de trabalho não tem Supabase CLI/Deno configurados e não possui conexão direta com o seu projeto. Assim, não houve leitura do banco remoto, teste real das políticas RLS, chamada autenticada à YouVersion, leitura remota do RSS ou teste no navegador de produção.

## Ações necessárias no painel Supabase para ativar a correção

Projeto Supabase esperado: `mfluhwlihmwkkutrnbvc`.

### Secrets da Edge Function

No painel do projeto, em **Edge Functions → Secrets**, configure:

`ALLOWED_ORIGINS` (uma origem por linha):

```text
https://www.meuviveremdeus.com.br
https://meuviveremdeus.com.br
https://site-biblico.padilhamarcosvmh.workers.dev
```

`YOUVERSION_APP_KEY`: a chave vigente do novo aplicativo YouVersion, sem colocá-la no frontend. Como a chave foi compartilhada na conversa, por precaução trate-a como exposta e substitua/rotacione-a no portal YouVersion antes de usar em produção.

`YOUVERSION_BIBLE_ID`: `129` (NVI), caso essa seja a versão autorizada para o app.

Não crie manualmente `SUPABASE_PUBLISHABLE_KEYS`: é uma variável reservada/injetada pelo runtime Supabase. A Edge Function agora reconhece seu formato atual.

A lista `Allowed origins` do portal YouVersion e o secret `ALLOWED_ORIGINS` da Edge Function Supabase são configurações diferentes. Configure cada uma no respectivo serviço.

### Deploy da Edge Function

A partir da pasta `nosso-viver-independent-work` deste ZIP, com Supabase CLI instalado e autenticado:

```bash
supabase login
supabase link --project-ref mfluhwlihmwkkutrnbvc
supabase functions deploy nosso-viver --project-ref mfluhwlihmwkkutrnbvc
```

Mantenha `supabase/config.toml` junto ao projeto durante o deploy para preservar a configuração de preflight e validação manual do JWT.

### Verificação do preflight CORS

Depois do deploy, execute:

```bash
curl -i -X OPTIONS "https://mfluhwlihmwkkutrnbvc.supabase.co/functions/v1/nosso-viver" \
  -H "Origin: https://www.meuviveremdeus.com.br" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: apikey, authorization, content-type"
```

A resposta esperada é HTTP `204` e deve conter `Access-Control-Allow-Origin: https://www.meuviveremdeus.com.br`. Faça a mesma verificação para o domínio efetivamente usado no navegador. Se o domínio real não estiver entre os três padrões, adicione-o ao secret `ALLOWED_ORIGINS` e faça o deploy novamente.

## Limitações funcionais que exigem decisão de interface/dados

- O cartão “Reflexão do dia” no início continua sendo texto estático no HTML. O schema fornecido não inclui uma tabela ou fonte de reflexões diárias compartilhadas; não inventei dados nem alterei o cartão.
- A interface de pregações apresenta temas sugeridos, mas não oferece uma tela própria com controles visuais de CRUD de temas. O backend tem operações de temas e cria/atualiza temas quando uma pregação é salva; não acrescentei botões ou uma nova tela porque a regra é manter o design atual.
- A Bíblia mantém a versão NVI configurada como padrão e não ganha um seletor de versões novo, pois esse controle não está no modelo visual atual.
- O conjunto de colunas informado não revela as políticas RLS realmente instaladas no banco. O arquivo `supabase/tests/auditar-rls-atual.sql` é uma consulta somente de leitura para listar a ativação do RLS e as políticas das 12 tabelas. Execute no SQL Editor do projeto correto antes de considerar a isolação entre contas certificada.

## Critério para declarar a recuperação concluída

A versão estática e o código local foram corrigidos e verificados nos limites descritos acima. A recuperação em produção só deve ser considerada concluída depois de publicar a Edge Function, configurar os secrets, obter o preflight esperado, fazer testes autenticados de leitura/criação/edição/exclusão nos módulos, validar a leitura YouVersion e confirmar as políticas RLS com duas contas distintas.
