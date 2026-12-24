# Correção do preflight CORS da função nosso-viver

## Causa

A função trata `OPTIONS` no código (`functions/nosso-viver/index.ts`) e valida o token de sessão manualmente com `db.auth.getUser(accessToken)`. Porém, por padrão, o gateway do Supabase executa `verify_jwt` antes do handler. O preflight CORS do navegador não envia o token Bearer da requisição real. Se o gateway exigir JWT no `OPTIONS`, a requisição é barrada antes de o código CORS responder.

## Alteração

O `supabase/config.toml` contém:

```toml
[functions.nosso-viver]
verify_jwt = false
```

Isso desativa somente a verificação JWT automática do gateway para esta função. **Não remove a autenticação da aplicação**: o handler continua exigindo `Authorization: Bearer <access_token>` e valida o token com `db.auth.getUser(accessToken)` antes de executar qualquer ação.

## Publicação

Na raiz do projeto, com o Supabase CLI instalado e o projeto correto vinculado:

```bash
supabase functions deploy nosso-viver --project-ref mfluhwlihmwkkutrnbvc
```

O deploy deve ler `supabase/config.toml`. Se a publicação for feita pelo Dashboard, confirme nas configurações da função que a verificação JWT do gateway está desativada para `nosso-viver`.

## Teste esperado

- O preflight `OPTIONS` deve chegar ao handler e retornar `204` com `Access-Control-Allow-Origin` correspondente à origem permitida.
- A requisição `POST` deve continuar exigindo JWT válido. Sem token ou com token inválido, o handler responde `401`.
- Com token válido, `profile-get` deve retornar normalmente, respeitando RLS.

Não altere `ALLOWED_ORIGINS` se ele já contém as quatro origens informadas e corretamente separadas por vírgulas.
