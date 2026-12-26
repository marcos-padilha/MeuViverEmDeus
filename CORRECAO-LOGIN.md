# Correção definitiva do fluxo de login

## O que foi alterado

O login agora depende exclusivamente do Supabase Auth (`signInWithPassword`). A autenticação não chama mais a Edge Function `nosso-viver` e não espera a consulta/criação do perfil para liberar o acesso.

O fluxo ficou assim:

1. O navegador envia e-mail e senha diretamente para o Supabase Auth.
2. Se o Supabase Auth retornar uma sessão válida, o site libera imediatamente a aplicação.
3. A consulta/criação do perfil acontece em segundo plano, diretamente na tabela `public.profiles`, usando a sessão autenticada e as políticas RLS.
4. Uma falha de perfil, preferências ou Edge Function não encerra nem impede uma sessão válida.

A edição do perfil também usa diretamente `public.profiles`, sem depender da Edge Function.

## Arquivo alterado

- `nosso-viver-independent-work/assets/JS/Global.js`

## Dependências que permanecem necessárias

- O projeto Supabase configurado no início de `Global.js` deve ser o projeto que contém as contas.
- A chave pública `sb_publishable_...` deve pertencer ao mesmo projeto.
- O projeto Supabase precisa estar ativo e o serviço Authentication habilitado.
- Para carregar/editar o perfil, a tabela `public.profiles` deve existir e ter RLS permitindo que cada usuário leia e altere somente a própria linha. O login em si não depende dessa tabela.

## Limite do que foi possível validar

Foram verificadas a sintaxe JavaScript e a estrutura do pacote. Não foi possível autenticar contra o Supabase remoto nem verificar as credenciais/estado do projeto a partir deste ambiente. O login não depende mais de `ALLOWED_ORIGINS`, CORS ou publicação da Edge Function `nosso-viver`.
