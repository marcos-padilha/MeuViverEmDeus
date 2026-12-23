# Nosso Viver Independente — Etapa 1

## Origem e preservação
Cópia independente baseada na versão mais recente enviada em 22/12/2026. O projeto original não foi alterado.

## Estrutura preservada
- `Pages/NossoViverEmDeus.html`
- `assets/CSS/global.css`
- `assets/CSS/NossoViver.css`
- `assets/JS/Global.js`
- `assets/JS/NossoViver.js`
- `assets/images/*`

## Autenticação migrada no frontend
- Projeto Supabase novo: `https://mfluhwlihmwkkutrnbvc.supabase.co`.
- Chave publishable nova configurada no cliente.
- Login individual por e-mail e senha via Supabase Auth.
- Sessão persistida e renovação automática pelo SDK.
- Requisições enviam o JWT do usuário no cabeçalho `Authorization: Bearer`.
- Removidas deste frontend as referências a `couple-access`, `couple_token`, `x-couple-token` e autenticação por senha/tema.
- A camada de requisições aponta para a futura Edge Function `nosso-viver` no projeto novo.

## Backend — etapa seguinte
A Edge Function `nosso-viver` foi implementada em `supabase/functions/nosso-viver/index.ts`, com validação de JWT via `auth.getUser()` e consultas sob o JWT do usuário para respeitar RLS. A implementação foi adaptada às tabelas e colunas do schema atual, sem aplicar migrations ou SQL destrutivo.
Consulte `README-BACKEND-ADAPTATION.md` para ações, secrets externos e limitações de validação remota.

## YouVersion
A integração YouVersion deve ser implementada na Edge Function do projeto novo usando a nova App Key como segredo de ambiente no servidor. A chave não deve ser colocada no JavaScript público. O ID/versão bíblica também precisa ser confirmado para o novo aplicativo; não reutilizar automaticamente o identificador do código antigo.

## Pendências técnicas identificadas
- O HTML referencia `../assets/images/spotify-cover.png`, mas esse arquivo não está presente na cópia; verificar substituição ou fallback visual.
- Executar `supabase/SCHEMA_AUDIT.sql` no projeto remoto para confirmar schema, RLS, policies, triggers, relações e buckets.
- Publicar a Edge Function `nosso-viver` após revisar as políticas RLS.
- Confirmar o ID da Bíblia NVI e a secret `YOUVERSION_APP_KEY` no ambiente da função.
- Confirmar o bucket de imagens e configurar `NOTEBOOK_IMAGES_BUCKET` antes de habilitar upload.
