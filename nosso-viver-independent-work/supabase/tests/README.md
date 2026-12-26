# Verificação de isolamento entre usuários

O ZIP contém o SQL de RLS de `user_preferences`, mas não contém um dump completo do schema nem as políticas implantadas das demais tabelas. Por isso, não foi criado um teste automatizado que presumisse colunas ou relacionamentos não confirmados.

## Teste manual mínimo

1. Crie duas contas de teste independentes (A e B) e confirme os e-mails.
2. Entre como A e crie pelo menos um caderno, um estudo, uma oração e uma preferência.
3. Entre como B em outro perfil de navegador.
4. Confirme que B não lista nem abre registros de A.
5. Tente chamar a Edge Function com o JWT de B e IDs de registros de A nas operações de leitura, atualização e exclusão aplicáveis. Todas devem negar o acesso ou retornar ausência de registro, sem revelar o conteúdo de A.
6. Faça chamadas autenticadas diretamente à API REST para `profiles` e `user_preferences` com JWT de B, consultando e tentando atualizar o UUID de A. RLS deve impedir leitura e alteração cruzadas.
7. Repita com A e B invertidos.

## Critério de aprovação

- Usuário autenticado consegue operar seus próprios registros.
- Usuário autenticado não consegue ler, inserir em nome de outro, alterar ou excluir registros de outro usuário.
- Usuário anônimo não consegue acessar tabelas privadas.
- Tabelas de conteúdo compartilhado, como `bible_cross_references`, permanecem acessíveis conforme sua finalidade e suas políticas próprias.

Para automatizar essa suíte com pgTAP, primeiro exporte o schema SQL atualizado e as políticas RLS reais de todas as tabelas envolvidas. Os testes devem refletir esse schema confirmado, não nomes de colunas presumidos.
