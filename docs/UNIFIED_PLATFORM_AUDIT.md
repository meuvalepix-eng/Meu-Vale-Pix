# Auditoria inicial — Plataforma única com Vale Pix e Vale Compras

**Branch:** `reformulacao/plataforma-unica-2026-12`  
**Base:** `main` do repositório Meu Vale Pix  
**Data:** 12/12/2026  
**Status:** auditoria inicial; nenhuma alteração funcional ou migration aplicada ainda.

## 1. Objetivo

Unificar em uma única aplicação as modalidades Vale Pix e Vale Compras. Uma mesma loja terá um único cadastro, um único login operacional e uma única carteira financeira. A diferença entre as modalidades será escolhida dentro da maquininha, por meio de operações/botões distintos, e também identificada automaticamente na leitura do QR Code.

Não haverá cadastro, identificação, vínculo, pareamento ou configuração individual de maquininhas no sistema. Qualquer aparelho com o APK poderá ser usado para entrar com as credenciais da loja.

## 2. Requisitos operacionais definidos

1. O Administrador Geral cadastra a loja uma única vez.
2. A loja terá um único usuário/login operacional e senha para acessar a maquininha, mesmo que utilize vários aparelhos.
3. Não serão criados usuários separados para Vale Pix e Vale Compras. O mesmo login terá acesso às modalidades habilitadas para aquela loja.
4. Na tela inicial autenticada haverá operações distintas, por exemplo:
   - **Emitir Vale Pix**
   - **Emitir Vale Compras**
   - **Consultar/Ler QR Code**
   - **Consultar financeiro e pagar o total devido da loja**
5. A modalidade escolhida na emissão ficará registrada no cupom/prêmio. O QR Code, ao ser consultado/lido, permitirá ao sistema identificar se é Vale Pix ou Vale Compras e apresentar a tela e as ações correspondentes.
6. **Vale Pix:** o ganhador poderá consultar o prêmio e solicitar o saque por Pix para sua própria chave exclusivamente pelo celular/dispositivo do cliente. A maquininha poderá identificar e consultar um QR Code Vale Pix, mas nunca poderá executar o saque.
7. **Vale Compras:** o ganhador poderá consultar o prêmio, mas o resgate ocorrerá exclusivamente na loja, pela maquininha. A operação deverá transferir o valor correspondente por Pix para a conta/chave Pix cadastrada do estabelecimento, e a loja entregará a mercadoria ao ganhador. A maquininha deverá apresentar a identificação Vale Compras e a função de resgate correspondente.
8. O backend deverá validar a modalidade gravada no cupom/prêmio. Não será suficiente diferenciar as operações apenas pelo texto ou botão da interface.
9. A loja terá uma única carteira/ledger. Todas as emissões e obrigações serão consolidadas por loja, independentemente da modalidade ou do aparelho que realizou a emissão.
10. O responsável poderá consultar o total devido e realizar o pagamento integral da loja em qualquer maquininha, usando o mesmo login. O pagamento não será separado por aparelho, botão ou modalidade.
11. Cada transação continuará registrando sua origem e modalidade para auditoria e relatórios, sem criar carteiras ou dívidas independentes.
12. A loja poderá ter uma ou ambas as modalidades habilitadas no cadastro. Os botões correspondentes serão apresentados conforme essa configuração.

## 3. Constatações verificadas na base limpa

### Android

- O projeto Android está em `android-app/`.
- O APK utiliza uma `MainActivity` com WebView.
- A Activity direciona o aplicativo para `/cashier-app-login`.
- A impressão Bluetooth é exposta à aplicação web por uma ponte Android.
- Portanto, não há necessidade inicial de duplicar o APK: o mesmo aplicativo pode apresentar as duas operações após o login único.

### Autenticação e acesso operacional

- O enum `UserRole` contém `CASHIER`, `STORE_ADMIN`, `ADMIN` e `PLAYER`.
- O login específico da maquininha aceita atualmente somente usuários com papel `CASHIER`.
- O endpoint atual em `/api/store/terminals` trata de gestão de acesso operacional pela loja e não corresponde ao modelo desejado.
- A arquitetura de usuários separados por modalidade ou de cadastro/vínculo de cada maquininha deve ser descartada para este requisito.
- O modelo desejado é um único acesso operacional por loja, com permissões para as modalidades habilitadas no cadastro da loja. O acesso pode ser usado em qualquer aparelho.

### Interface operacional

- `CashierWorkspace` atualmente alterna entre emissão/venda e consulta/resgate.
- A tela de emissão chama `POST /api/cashier/coupons` e imprime o cupom por meio da ponte Android.
- O workspace atual ainda precisa ser adaptado para oferecer ações de emissão separadas por modalidade e consulta de QR Code que identifique o tipo de prêmio.
- A escolha da modalidade deve ser enviada e validada no backend na emissão; não pode existir apenas como rótulo visual.

### Resgate de prêmios

- A rota pública `POST /api/public/coupons/[publicCode]/payout` permite ao consumidor informar chave Pix e solicitar o pagamento do prêmio.
- A rota autenticada de caixa `POST /api/cashier/coupons/[publicCode]/payout` atualmente responde HTTP 410 e informa que o resgate não ocorre na maquininha.
- A branch `desenvolvimento-meu-vale-compras` já contém um fluxo de resgate de Vale Compras pela maquininha: consulta do cupom, solicitação de resgate, transferência Pix para a chave validada da loja, acompanhamento/reconciliação Asaas e recibo de pagamento. Portanto, não devemos reconstruir esse mecanismo do zero; devemos portar/adaptar os serviços e garantias após comparar dependências e regras com a base limpa do Meu Vale Pix.
- A rota pública de saque Pix ainda precisa de uma regra central no backend que impeça o saque público de cupons da modalidade Vale Compras. A proteção inicial de sessão operacional já foi aplicada, mas não substitui a validação da modalidade persistida.
- Ao ler o QR Code, o sistema deve buscar o cupom/prêmio e identificar sua modalidade a partir do registro persistido, nunca confiar em uma modalidade informada livremente pelo aparelho.
- No Vale Compras, o destino do Pix é a conta/chave da loja cadastrada e validada. O resgate deve ser transacional, idempotente e auditável, com confirmação do provedor antes de marcar a operação como concluída.

### Banco de dados

- O modelo `User` já se relaciona com `Store`.
- O modelo `Store` possui configurações financeiras e de cupons, mas precisa ser inspecionado para verificar como representar modalidades habilitadas e credenciais operacionais únicas.
- O schema contém modelos e enums de pagamentos, carteira, cupons, sorteios e repasses que devem ser mapeados antes de alterações. Não adicionar campos ou migrations redundantes sem fechar o desenho de domínio.

## 4. Direção de arquitetura para implementação

1. Manter uma única entidade/cadastro de loja e uma única carteira/ledger financeiro da loja.
2. Configurar no cadastro da loja quais modalidades estão habilitadas: `PIX`, `GOODS` (Vale Compras) ou ambas.
3. Manter um único usuário operacional/login por loja, autorizado a utilizar todas as modalidades habilitadas. Não criar um usuário por modalidade.
4. Não cadastrar, registrar, parear ou vincular maquininhas no banco para fins de autorização operacional. Qualquer aparelho com o APK poderá receber as credenciais da loja.
5. Após o login, apresentar os botões de emissão correspondentes às modalidades habilitadas.
6. A emissão grava a modalidade no cupom/prêmio. A modalidade deve permanecer associada ao prêmio durante todo o ciclo de vida, mesmo se a configuração da loja mudar posteriormente.
7. A leitura/consulta do QR Code identifica o tipo de cupom no backend e apresenta a operação apropriada:
   - Vale Pix: a maquininha apenas consulta/identifica; saque permitido exclusivamente pelo fluxo público do celular do ganhador. Toda tentativa de saque originada na maquininha deve ser recusada no backend;
   - Vale Compras: consulta e resgate exclusivo na maquininha, com transferência para a conta da loja e entrega da mercadoria.
8. Todas as rotas validam no servidor a loja autenticada, o cupom/prêmio, sua modalidade e o estado atual da operação. Ocultar botões não é controle de segurança.
9. A rota pública de saque Pix recusa qualquer cupom/prêmio cuja modalidade seja Vale Compras. Em sentido inverso, toda rota autenticada da maquininha deve recusar saque de prêmios Vale Pix, mesmo que uma chamada seja feita diretamente à API. O saque Vale Pix permanece disponível exclusivamente no fluxo do celular do ganhador.
10. A carteira é consolidada por loja. O saldo/débito devido agrega operações de todos os aparelhos e modalidades, conforme as regras financeiras aprovadas. A consulta e a quitação integral podem ser feitas em qualquer aparelho com o login da loja.
11. A quitação deve ser atômica e idempotente: uma confirmação válida liquida o débito consolidado elegível da loja uma única vez, sem duplicidade ou quitação parcial acidental. A origem de cada lançamento permanece auditável.
12. Infraestrutura compartilhada (autenticação, cupons, fila, grupos, carteira e fechamento) não deve misturar destinos, estados ou permissões de resgate entre Vale Pix e Vale Compras.

## 5. Auditoria cruzada do mecanismo existente no Meu Vale Compras\n\nFoi inspecionada a branch `desenvolvimento-meu-vale-compras` do repositório `meuvalepix-eng/Meu-Vale-Compras-`. Foram encontrados estes componentes relevantes:\n\n- `src/components/cashier/cashier-coupon-lookup.tsx`: leitura/entrada do QR Code, consulta do cupom, escolha e confirmação do resgate GOODS, atualização do estado e impressão do recibo após confirmação. O componente registra separadamente o resultado das vias do cliente e da loja.\n- `src/app/api/cashier/coupons/[publicCode]/route.ts`: consulta autenticada e limitada à loja de origem; retorna situação do prêmio, disponibilidade de resgate, chave Pix da loja mascarada e estado do payout.\n- `src/app/api/cashier/coupons/[publicCode]/payout/route.ts`: inicia o resgate GOODS autenticado, verifica sessão, papel CASHIER, loja ativa, origem do cupom e chave Pix validada.\n- `src/modules/benefits/start-coupon-pix-payout.ts`: reserva transacional do pagamento, lock do cupom, validação do ator e do prêmio, chave Pix da loja, idempotência, histórico de tentativas e auditoria; chama a transferência Asaas fora da transação. Também protege retentativas quando o estado anterior do provedor é ambíguo.\n- `src/app/api/cashier/coupons/[publicCode]/payout/refresh/route.ts` e `src/app/api/internal/asaas/transfers/reconcile/route.ts`: consultam/reconciliam transferências existentes; a reconciliação não cria uma nova transferência.\n- `src/app/api/payments/asaas/transfers/webhook/route.ts` e `src/app/api/payments/asaas/transfers/authorize/route.ts`: processamento e autorização do evento de transferência, com validação de referência, valor e destino.\n- `src/app/api/cashier/coupons/[publicCode]/payout/receipt-print-event/route.ts`: registra os resultados de impressão do recibo; o APK usa a ponte Android para impressão física. O cupom emitido também usa `AndroidPrinter.imprimirCupomJson`.\n- `prisma/schema.prisma` e migrations da branch contêm `CouponPayout`, `CouponPayoutTransferAttempt`, `CouponPayoutReceipt` e eventos de impressão, além dos estados e métodos de payout. Essas estruturas precisam ser comparadas com o schema Pix antes de qualquer portabilidade.\n\n**Limitações e diferenças encontradas:**\n\n- O endpoint de emissão `POST /api/cashier/coupons` nessa branch responde HTTP 410; a emissão atual passa por pagamento Pix da participação e só então a confirmação emite o cupom. Portanto, a impressão automática encontrada não comprova que a regra de emissão imediata desejada para a plataforma unificada já esteja implementada.\n- O fluxo GOODS atual exige usuário `CASHIER` e uma verificação de User-Agent específica do APK Meu Vale Compras. A arquitetura unificada usa login único da loja em qualquer aparelho e não deve manter essa restrição de identidade do aplicativo sem decisão explícita.\n- O serviço atual tem conceitos de `CUSTOMER_REDEMPTION` e `STORE_EXPIRED_CLAIM`, prazo de resgate e regras próprias de prêmio expirado. Não presumir que esses prazos/destinos sejam automaticamente as regras finais da plataforma única.\n- A carteira/cobrança acumulada por loja aparece desativada na rota `src/app/api/store/billing/route.ts` (HTTP 410) nessa branch. Portanto, o resgate de prêmio GOODS existente não significa que o mecanismo de cobrança consolidada das emissões esteja pronto.\n\n**Diretriz:** reaproveitar como referência prioritária o mecanismo de consulta, reserva de payout, transferência Asaas, webhook, reconciliação, idempotência, auditoria e recibos; adaptar autenticação, emissão, interface e regras de negócio à arquitetura unificada. Não copiar a branch inteira nem mesclar suas alterações experimentais.\n\n## 6. Riscos e pontos que exigem inspeção antes da implementação

- Mapear a carteira/ledger existente e confirmar como consolidar débitos de todas as emissões sem duplicar lançamentos.
- Verificar como o sistema atual limita usuários operacionais por loja e adaptar para um único acesso operacional da loja, sem vínculo com aparelho.
- Comparar integralmente os serviços de payout e suas migrations da branch Meu Vale Compras com o schema e os serviços da base limpa Pix antes de portar qualquer parte.\n- Mapear como o valor do prêmio é calculado e reservado, como o destino Pix da loja é armazenado e como as tentativas de transferência são conciliadas.
- Definir o comportamento quando a loja desabilitar uma modalidade: novos cupons deixam de ser emitidos nessa modalidade, mas prêmios já emitidos mantêm a modalidade e o fluxo de resgate originais.
- Mapear regras de prêmios vencidos/abandonados e decidir se permanecem iguais entre modalidades.
- Rever permissões do Administrador Geral para cadastro, bloqueio e redefinição da senha única da loja.
- Considerar auditoria por usuário/aparelho sem transformar o aparelho em entidade cadastrada obrigatória. Se futuramente for necessário rastrear sessões, isso deve ser apenas metadado de sessão, não vínculo operacional permanente.
- Rever testes e migrations existentes antes de definir a alteração do schema.
- Confirmar as regras financeiras ainda pendentes antes de alterar ledger, cobrança ou distribuição. Não presumir percentuais antigos nem regras de elegibilidade que ainda não tenham sido reconfirmadas.

## 6. Escopo da primeira implementação

A primeira fatia funcional deverá ser restrita a:
- configuração das modalidades habilitadas por loja;
- acesso operacional único por loja;
- tela inicial com botões separados para emitir Vale Pix e Vale Compras;
- emissão persistindo a modalidade correta;
- consulta/leitura de QR Code identificando a modalidade registrada;
- carteira/financeiro único por loja, com consulta e quitação consolidada em qualquer aparelho;
- proteção server-side da rota pública de saque Pix para impedir resgate de Vale Compras fora da loja;\n- bloqueio server-side de qualquer saque Vale Pix iniciado pela maquininha, mantendo o saque exclusivamente no celular do ganhador.

O fluxo de resgate Vale Compras deverá reaproveitar/adaptar o mecanismo já existente na branch Meu Vale Compras após a comparação integral de schema, migrations, serviços e testes; não será refeito do zero nem copiado cegamente.

## 7. Estado de execução

- Branch de trabalho criada a partir de `main`.
- Árvore de arquivos e principais pontos de entrada inspecionados.
- Este documento registra a decisão de acesso simplificado: um login operacional por loja, botões de modalidade dentro da maquininha, sem cadastro de aparelhos, e carteira única compartilhada.\n- Auditoria cruzada inicial da branch `desenvolvimento-meu-vale-compras` identificou o mecanismo existente de resgate GOODS/transferência Asaas/recibos a ser adaptado.\n- Regra adicional registrada: a maquininha pode consultar Vale Pix, mas não pode sacar; saque Vale Pix é exclusivo do celular do ganhador.
- **Primeira proteção funcional aplicada:** `POST /api/public/coupons/[publicCode]/payout` agora identifica a sessão operacional autenticada (`CASHIER`) e recusa a solicitação com HTTP 403. Isso impede que a sessão normal da maquininha use diretamente a rota pública para iniciar saque Vale Pix. Commit: `31e8c315565ed95966ed502b402144d076e891b6`.
- Essa proteção é uma primeira barreira baseada na sessão, não uma prova física de que a requisição veio de um celular. A etapa definitiva ainda depende de separar os fluxos e persistir a modalidade imutável no cupom/prêmio, com validação server-side em todos os endpoints.
- Nenhuma migration criada ou executada.
- Nenhum deploy, merge ou acesso à produção realizado.
