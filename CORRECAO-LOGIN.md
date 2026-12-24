# Nosso Viver em Deus — correção e diagnóstico do login

## Causa principal identificada

A Edge Function `nosso-viver` compara a origem HTTP recebida com `ALLOWED_ORIGINS`.
O código original exigia igualdade literal. Assim, `meuviveremdeus.com.br` não
correspondia a `https://meuviveremdeus.com.br`, e o domínio `www` também precisava
ser listado separadamente.

Isso podia permitir que `signInWithPassword()` autenticassse a conta, mas impedir
a chamada seguinte (`profile-get`) feita por `garantirPerfil()`. A interface então
exibia falha mesmo com credenciais válidas.

## Configuração recomendada do segredo ALLOWED_ORIGINS

No Supabase > Edge Functions > Secrets, configure:

```text
https://meuviveremdeus.com.br,https://www.meuviveremdeus.com.br,https://meuviveremdeus.vercel.app,http://localhost:5501,http://127.0.0.1:5501
```

Inclua somente as origens realmente utilizadas. Se seu servidor local usar outra
porta ou hostname, substitua os endereços locais pelos valores exatos.

O código atualizado aceita domínios de produção sem protocolo como HTTPS, mas
recomenda-se manter os protocolos explícitos. Para `localhost` e `127.0.0.1`,
use HTTP explícito.

Publique a versão atualizada da Edge Function `nosso-viver` para que a correção
do código entre em produção. Alterações nos Secrets são disponibilizadas à função
sem necessidade de alterar o código; confirme que o valor salvo está correto.

## Fluxo de autenticação revisado

1. `signInWithPassword()` autentica diretamente no Supabase Auth.
2. `garantirPerfil()` consulta `profile-get` na Edge Function.
3. Se não existir perfil, `profile-update` cria/atualiza o registro.
4. Só então a interface libera o aplicativo.

O Resend é usado pelo Supabase Auth para e-mails de confirmação e recuperação;
não participa da validação de e-mail/senha de um login normal.

## Verificação necessária no banco

O SQL fornecido contém a definição da tabela `profiles`, mas não informa se RLS
está habilitado nem quais políticas existem. Se RLS estiver habilitado e não
houver políticas equivalentes, as operações de leitura e upsert do perfil podem
falhar.

O arquivo `supabase/profiles-rls-login.sql` contém políticas restritas ao próprio
usuário. Revise as políticas existentes antes de executar; não desabilite RLS.

## Configurações que os prints não permitem validar

- Se a senha SMTP armazenada é uma chave SMTP válida do Resend.
- Se o Supabase Auth está com SMTP customizado habilitado.
- Se o Site URL e Redirect URLs do Supabase Auth incluem as URLs usadas.
- Se o projeto Supabase do painel é o mesmo projeto referenciado em `Global.js`.
- Se as políticas RLS de `profiles` estão presentes.
- Se a Edge Function publicada corresponde ao código deste ZIP.

## Arquivos de autenticação analisados

- `index.html`: formulários de login, cadastro e recuperação e carregamento dos scripts.
- `assets/JS/Global.js`: cliente Supabase, login, cadastro, recuperação, sessão,
  perfil e chamadas à Edge Function.
- `assets/JS/NossoViver.js`: inicialização da página após autenticação.
- `supabase/functions/nosso-viver/index.ts`: CORS, validação do JWT e operações de perfil.

As verificações sintáticas de JavaScript passaram com Node.js. Isso não substitui
um teste integrado com as credenciais, políticas e configurações reais do Supabase.
