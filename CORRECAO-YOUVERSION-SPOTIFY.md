# Correção das integrações YouVersion e Spotify

## YouVersion

- A Bíblia permanece na Nova Versão Internacional (NVI), identificador YouVersion `129`.
- A consulta do índice e das passagens é feita pela REST API oficial da YouVersion na Edge Function `nosso-viver`.
- A App Key continua exclusivamente no secret `YOUVERSION_APP_KEY` do Supabase. Ela não é enviada ao navegador.
- A passagem é solicitada em HTML com títulos e notas; a atribuição de direitos autorais é obtida dos metadados da versão.
- Cada capítulo apresenta também um link externo para a mesma referência na YouVersion.

## Spotify

- O player foi substituído pelo embed oficial do programa `TEOLOGIA DA REFORMA`.
- O feed RSS público do programa continua sendo usado para carregar o episódio mais recente, a capa, a descrição e a roleta.
- Quando o feed disponibilizar um identificador de episódio Spotify, a roleta abre esse episódio no player. Sem esse identificador, o player permanece no programa e o link abre a página do podcast.
- O endereço do programa é `https://open.spotify.com/show/0SIvDrNg2i4PK3937GvQEP`.
- A imagem de capa local inexistente foi removida como fallback; a capa só aparece quando o feed fornece uma imagem válida.

## Publicação necessária

1. Publique os arquivos do site, incluindo `index.html`, `assets/CSS`, `assets/JS` e este projeto atualizado.
2. Reimplante a Edge Function `nosso-viver` com o arquivo atualizado `supabase/functions/nosso-viver/index.ts`.
3. Não coloque a `YOUVERSION_APP_KEY` no HTML ou em arquivos JavaScript do navegador.

## Verificações realizadas nesta entrega

- Sintaxe dos três arquivos JavaScript do site.
- Transpilação sintática do TypeScript da Edge Function.
- Parse do HTML e verificação de IDs duplicados.
- Confirmação de que o player Spotify usa o embed oficial do programa.
- Integridade do arquivo ZIP.

A autenticação real na YouVersion e a leitura ao vivo do feed dentro do Supabase dependem da publicação da Edge Function e dos secrets já configurados no projeto remoto; não foram simuladas como testes remotos.
