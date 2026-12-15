# Duas filas independentes de cupons

Status: especificação aprovada para implementação nesta branch.

## Escopo fechado

Implementar somente duas modalidades fixas de emissão de cupons no Meu Vale Pix:

- **Produto A**: preço do cupom e tamanho do grupo configuráveis.
- **Produto B**: preço do cupom e tamanho do grupo configuráveis.

Configuração inicial prevista: Produto A por R$ 5,00 e Produto B por R$ 10,00, com grupos de 250 cupons e um ganhador cada. O Administrador Geral pode alterar esses parâmetros.

Não haverá cadastro de terceiro produto, catálogo dinâmico ou possibilidade de criar mais modalidades. O limite é exatamente dois produtos.

A alteração será feita exclusivamente na branch `feature/multiplos-grupos-filas-independentes-2026-12`. A branch `main` permanece intacta. O projeto é novo e será implantado em banco novo; não há migração de histórico operacional de produção anterior.

## Comportamento das filas

1. Produto A e Produto B possuem filas globais independentes, compartilhadas entre todas as maquininhas autorizadas.
2. Cada fila mantém sequência própria de grupos, grupo aberto, contador, tamanho, configuração e sorteio.
3. Uma maquininha apresenta somente os botões dos produtos ativos e habilitados para sua operação. O botão escolhido identifica o produto da emissão.
4. Emissões de maquininhas diferentes para o mesmo produto entram na mesma fila daquele produto.
5. Um produto pode fechar seu grupo e abrir o seguinte sem fechar, bloquear ou alterar a fila do outro produto.
6. O fechamento, apuração, sorteio, registro dos ganhadores e abertura do próximo grupo permanecem atômicos na transação da fila correspondente.
7. O preço do cupom e as regras do grupo são obtidos e validados no servidor. O cliente não pode escolher ou adulterar preço, produto, tamanho do grupo ou quantidade de ganhadores.
8. Alterações administrativas de preço ou tamanho do grupo valem somente para o próximo grupo. O grupo aberto mantém os valores e regras com que começou.
9. A idempotência considera o produto. Repetir uma emissão não cria outro cupom nem permite reutilizar a chave para trocar de produto.
10. A contagem real dos cupons vinculados ao grupo no banco é a fonte de verdade. Divergências bloqueiam a emissão e são auditadas.

## Ativação e desativação

- O Administrador Geral pode ativar ou desativar Produto A e Produto B separadamente.
- Produto desativado deixa de aparecer como opção de nova emissão na maquininha e a API recusa novas emissões daquele produto.
- Desativar não apaga, invalida, move ou altera cupons já emitidos.
- Se houver grupo aberto, ele fica preservado e pausado: não recebe novas emissões e não é sorteado parcialmente. Ao reativar a modalidade, a fila retoma o mesmo grupo e mantém todos os cupons e regras originais até completar o tamanho definido.
- Reativar permite novas emissões na mesma modalidade e retoma o grupo que estava aberto. Alterações de configuração continuam valendo somente para o grupo seguinte.
- Se um produto estiver desativado e sem grupo aberto, não deve ser criado grupo vazio automaticamente.

## Integridade e limites

- Nenhum cupom pode ser apagado, duplicado, transferido entre produtos ou grupos, ou excluído do sorteio.
- Não haverá uma terceira modalidade nem interface para cadastrar produtos adicionais.
- As duas filas são globais entre lojas e maquininhas habilitadas para o respectivo produto.
- Não alterar regras de pagamento, comissão, cobrança, resgate, premiação, recibos, relatórios ou outros módulos, salvo ajustes estritamente necessários para preservar a emissão e a associação do cupom ao grupo/produto.
- Não redesenhar nem substituir a plataforma existente.

## Implementação mínima prevista

1. Persistir as duas modalidades fixas, com preço, tamanho do grupo, ganhadores, versão e estado ativo/inativo.
2. Associar cada cupom e cada grupo a uma das duas modalidades.
3. Isolar configuração, estado da fila e sequência por modalidade.
4. Atualizar o serviço transacional de emissão para selecionar a fila pela modalidade validada no servidor.
5. Atualizar a API de emissão e a interface da maquininha para exibir os botões das modalidades ativas.
6. Disponibilizar ao Administrador Geral apenas os controles necessários para configurar preço, tamanho do grupo, ganhadores e ativação/desativação dos dois produtos.
7. Preservar o fluxo existente de emissão, fechamento e sorteio; não implementar melhorias paralelas.
8. O preço do cupom também fica congelado no grupo. Se o Administrador alterar o preço enquanto há grupo aberto, a mudança vale apenas para o grupo seguinte.
9. A desativação pausa a fila, sem concluir antecipadamente um grupo incompleto; a reativação retoma o grupo preservado.
10. Criar testes para isolamento das filas, compartilhamento entre maquininhas do mesmo produto, desativação com grupo em andamento, reativação, idempotência e concorrência.

## Fora do escopo

- Criar produtos adicionais ou um catálogo genérico.
- Alterar pagamentos, webhooks, comissões, cobrança diária, resgates, regras de premiação ou repasses.
- Refazer consulta pública, recibos, relatórios ou painéis que não precisem de ajuste mínimo para a emissão.
- Fazer merge para `main`, publicar em produção ou gerar APK antes da implementação e dos testes.
