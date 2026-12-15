# Grupos independentes de cupons por produto

Status: decisão de produto registrada para implementação na branch `feature/multiplos-grupos-filas-independentes-2026-12`.

## Objetivo

Permitir que uma mesma loja opere dois ou mais produtos promocionais simultaneamente no Meu Vale Pix, usando uma única maquininha/aplicativo com um botão por produto. Cada produto direciona os cupons para uma fila global própria, compartilhada por todas as maquininhas autorizadas a vender aquele produto.

Exemplo inicial:
- Produto A: cupom de R$ 5,00, tamanho de grupo configurável.
- Produto B: cupom de R$ 10,00, tamanho de grupo configurável.

Os valores e tamanhos acima são exemplos; o Administrador Geral configura cada produto.

## Modelo operacional

1. Cada produto promocional possui identificador imutável, nome, preço fixo do cupom, estado ativo/inativo, tamanho do grupo, quantidade de ganhadores e versão das regras.
2. Cada maquininha recebe acesso aos produtos habilitados para sua loja. A tela de venda mostra um botão distinto para cada produto habilitado.
3. O botão selecionado determina o produto antes da emissão. O valor do cupom não é digitado livremente: é carregado da configuração do produto no servidor.
4. Todas as maquininhas que vendem o mesmo produto alimentam a mesma fila global daquele produto. Filas de produtos diferentes nunca compartilham grupos.
5. Cada produto mantém sequência própria de grupos, contador, grupo aberto, próximo número de sequência e configuração.
6. O fechamento, apuração financeira, seleção de ganhadores, gravação dos resultados e abertura do próximo grupo são atômicos dentro da transação daquele produto. Um produto pode fechar enquanto outro continua recebendo cupons.
7. O grupo aberto conserva tamanho, quantidade de ganhadores, preço e versão das regras com que foi criado. Alterações administrativas só valem para o próximo grupo daquele produto.
8. A contagem real de cupons associados ao grupo no banco é a fonte de verdade. Divergência com o contador bloqueia a emissão e gera auditoria; nunca se descarta cupom para ajustar contadores.
9. Idempotência inclui o produto. Repetição da mesma requisição não pode emitir outro cupom nem trocar o produto ao qual o cupom pertence.
10. Cupom, grupo, produto, preço aplicado e configuração devem permanecer vinculados para consulta pública, comprovante, apuração, cobrança e auditoria.

## Maquininha

- Uma única aplicação Android/maquininha apresenta um botão por produto habilitado, por exemplo “Grupo R$ 5,00” e “Grupo R$ 10,00”.
- Selecionar um botão inicia o fluxo de emissão daquele produto e não altera o produto de uma operação já iniciada.
- A API valida se o produto está ativo e habilitado para a loja da maquininha; não confia em preço, loja ou permissões enviados pelo cliente.
- O comprovante impresso e a consulta do QR Code identificam o produto e o grupo correspondentes.
- A maquininha pode consultar o progresso de cada produto separadamente.

## Administração

O Administrador Geral poderá criar/editar produtos e configurar, por produto:
- nome/descrição;
- preço fixo do cupom;
- tamanho dos próximos grupos;
- quantidade de ganhadores;
- ativação e desativação para novas vendas.

Não é permitido alterar o preço ou tamanho de um grupo já aberto. Desativar um produto impede novas emissões, mas não cancela cupons existentes nem interrompe a conclusão do grupo aberto.

## Fechamento financeiro e sorteio

Cada produto mantém sua própria apuração e seus próprios registros de grupo. O fechamento de um produto não fecha os demais. Cobranças da loja devem conservar o vínculo de cada cupom com seu produto, sem misturar preço de participação, comissão e valores de premiação. A implementação deve auditar todos os consumidores de CouponBatch antes de introduzir a separação, inclusive resgate Pix, expiração, painel administrativo, cobrança diária, relatórios e consultas públicas.

## Regras de integridade obrigatórias

- Nenhum cupom emitido pode ser apagado, duplicado, movido de produto/grupo ou excluído do sorteio.
- Nenhum produto pode capturar cupons de outro produto.
- Uma fila por produto, global entre lojas e maquininhas habilitadas para aquele produto.
- Fechamento e abertura do próximo grupo por produto em uma única transação.
- Configurações são versionadas e copiadas para o grupo no momento de sua criação.
- O sistema nunca reduz a quantidade de cupons existentes para se adequar a um limite administrativo.
- A implantação é em banco novo, sem importar histórico de usuários, grupos ou cupons de sistemas anteriores.

## Plano técnico

1. Introduzir entidade de produto promocional e vínculos de produto em Coupon e CouponBatch.
2. Tornar CouponDrawConfig e CouponQueueState identificados pelo produto, preservando lock order consistente e isolamento entre filas.
3. Alterar emissão para receber productId e derivar preço/configuração no servidor; incluir productId na chave lógica de idempotência.
4. Expor configuração e progresso por produto para o Administrador Geral.
5. Adaptar a maquininha para renderizar um botão por produto habilitado e enviar o identificador do produto escolhido.
6. Adaptar painel, consulta de cupom, comprovante, apuração, resgate, cobrança e relatórios para exibir/filtrar o produto sem perder a rastreabilidade.
7. Criar testes de concorrência demonstrando que vendas simultâneas de dois produtos não bloqueiam nem contaminam a fila um do outro, e que várias maquininhas do mesmo produto compartilham uma fila.
8. Executar validação Prisma, TypeScript, lint, testes unitários e testes PostgreSQL antes de considerar a implementação concluída.

## Estado da auditoria inicial

A branch foi criada diretamente de `main`. A implementação atual de emissão usa uma única fila global identificada por `global`, uma única configuração `CouponDrawConfig(global)` e associa cada cupom apenas ao grupo `CouponBatch`. A tela atual da maquininha emite um cupom por chamada e permite informar valor de compra. Portanto, a separação por produto exige alteração coordenada do banco, serviço transacional, APIs, interfaces administrativas e APK; não pode ser resolvida apenas adicionando um segundo botão visual.
