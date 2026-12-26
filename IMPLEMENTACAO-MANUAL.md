# Implementação aplicada — passos manuais restantes

Este pacote contém alterações no frontend e um arquivo SQL novo. Nenhuma alteração foi executada no projeto Supabase remoto.

## 1. Publicar os arquivos do site

1. Faça uma cópia de segurança da versão atualmente publicada.
2. Publique os arquivos atualizados mantendo a estrutura de diretórios do ZIP.
3. Confirme que `index.html` carrega os scripts nesta ordem: `Global.js`, `UserPreferences.js`, `NossoViver.js`.
4. Limpe o cache do navegador ou teste em uma janela privada.

## 2. Aplicar as políticas de `user_preferences`

1. Abra o Dashboard do projeto Supabase correto.
2. Entre em **SQL Editor**.
3. Abra o arquivo `nosso-viver-independent-work/supabase/user-preferences-rls.sql` deste pacote.
4. Antes de executar, consulte as políticas existentes de `public.user_preferences` para evitar duplicidade com nomes diferentes.
5. Execute o SQL. Ele habilita RLS e cria políticas de SELECT, INSERT e UPDATE restritas ao `auth.uid()`.
6. Em **Table Editor → user_preferences → RLS**, confirme que RLS está habilitado.

O arquivo é idempotente para as três políticas com os nomes exatos usados nele. Ele não remove políticas com outros nomes; revise-as manualmente.

## 3. Conferir as políticas de `profiles`

O login não depende da tabela `profiles`. Para habilitar a criação e edição do perfil em segundo plano, o arquivo `nosso-viver-independent-work/supabase/profiles-rls-login.sql` precisa estar aplicado, com SELECT, INSERT e UPDATE limitados ao próprio `id`. Confira as políticas existentes antes de executar.

## 4. Confirmar URLs de autenticação

No Dashboard Supabase, em **Authentication → URL Configuration**:

- Configure a URL principal publicada em **Site URL**.
- Inclua todas as origens/URLs legítimas do site em **Redirect URLs**, inclusive os domínios de preview que realmente utiliza.
- O projeto redireciona confirmação e recuperação para a página atual (`window.location.pathname`). A URL precisa estar permitida.

## 5. Confirmar SMTP e e-mails

Em **Authentication → SMTP Settings** e **Email Templates**:

- Confirme que o SMTP está configurado e verificado, se estiver usando provedor próprio.
- Confira os templates de confirmação e recuperação.
- Confirme que o link de recuperação preserva o fluxo padrão do Supabase Auth.
- Não altere a Edge Function nem as variáveis de ambiente apenas por causa destas mudanças de frontend.

## 6. Testes manuais recomendados

Use dois endereços de e-mail de teste independentes.

1. Criar conta A com username exclusivo; confirmar e-mail; entrar.
2. Criar conta B com outro e-mail e tentar username igual ao da conta A. O cadastro deve conseguir completar o perfil com username alternativo gerado a partir do UUID, se o backend devolver o conflito de unicidade esperado.
3. Atualizar nome de exibição e username pela área **Minha conta**.
4. Tentar salvar um username já utilizado pela outra conta. A interface deve informar que o nome está em uso.
5. Solicitar recuperação de senha, abrir o link no mesmo navegador e definir uma senha nova.
6. Sair e entrar novamente com a senha nova.
7. Abrir DevTools → Network e confirmar que `preferences-get` e `preferences-update` são chamadas autenticadas quando a aplicação inicializa e quando um consumidor do módulo atualiza preferências.
8. Confirmar no banco que cada linha de `user_preferences` tem o `user_id` da própria conta.
9. Confirmar que a conta B não consegue consultar ou alterar linhas da conta A, inclusive tentando chamadas diretas à API com o JWT da conta B.

## 7. Limitação importante sobre preferências

O backend já oferece `preferences-get` e `preferences-update`. O novo `UserPreferences.js` conecta essas ações e mantém a API `window.UserPreferences` (`load`, `get`, `update`, `clear`). O ZIP atual não possui controles visuais de preferências já identificados; por isso o módulo prepara a persistência sem inventar uma tela de configurações ou opções visuais que ainda não fazem parte do produto.

Exemplo de uso futuro em um controle existente:

```javascript
await window.UserPreferences.update({ theme: "light" });
const theme = window.UserPreferences.get("theme", "light");
```

## 8. O que não foi alterado

- O login e a manutenção do perfil foram desacoplados da Edge Function `nosso-viver`; a autenticação usa diretamente o Supabase Auth.
- Nenhuma Edge Function foi publicada.
- Nenhuma tabela ou coluna foi criada/alterada.
- Nenhuma política remota foi executada.
- Nenhuma chave/segredo foi alterada.
- Nenhuma função de negócio da aplicação foi deliberadamente removida.

A validação realizada localmente cobre sintaxe JavaScript e integridade básica do HTML. O funcionamento de Auth, e-mails, RLS, Edge Function e banco remoto depende dos testes no seu projeto Supabase.
