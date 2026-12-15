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


## 8. Auditoria complementar — incompatibilidades confirmadas no código

Esta seção registra verificações feitas diretamente nos arquivos da branch em 12/12/2026. Ela complementa os itens anteriores e prevalece sobre qualquer descrição anterior que tenha tratado esses pontos como ainda não inspecionados.

### 8.1 Emissão e validade não condicionada ao pagamento

- `src/app/api/cashier/coupons/route.ts` exige sessão CASHIER e chama `issueCoupon`.
- A função `issueCoupon` em `src/modules/benefits/issue-coupon.ts` reserva `Store.outstandingCouponCount` e rejeita a emissão quando o contador alcança `Store.couponLimit`, lançando `COUPON_STORE_BILLING_LIMIT_REACHED`.
- A rota transforma esse erro em HTTP 409 e orienta pagar uma cobrança para liberar novas emissões.
- Essa trava conflita com a regra definida pelo usuário: a emissão do cupom não depende de a loja ter pago; todo cupom emitido deve entrar na fila e continuar válido. O limite de inadimplência não pode invalidar, reter ou excluir cupom já emitido. A política de cobrança/bloqueio de novas emissões precisa ser redesenhada sem alterar a validade dos cupons existentes.
- A emissão atual também exige compra mínima de R$ 1,00 e comissão configurada. Essas regras devem ser conferidas contra a regra comercial final antes de reaproveitar o serviço; não devem ser assumidas como universais para as duas modalidades.

### 8.2 Grupo aberto atualmente é alterado pela configuração

- `updateGlobalCouponDrawConfig` em `src/modules/benefits/issue-coupon.ts` atualiza o tamanho e a quantidade de ganhadores do lote que já está aberto.
- Se a quantidade atual de cupons atingir o novo tamanho informado, a própria alteração de configuração pode sortear/fechar o grupo naquele momento.
- Isso conflita diretamente com a decisão final: o grupo aberto mantém imutavelmente o tamanho e as regras com que começou; uma alteração do Administrador Geral vale somente para o próximo grupo criado.
- A implementação correta deverá atualizar apenas a configuração de próximo grupo. O lote aberto deve conservar seu snapshot de tamanho, quantidade de ganhadores e versão de regras até completar a meta original.

### 8.3 Fila global e fechamento transacional: parte já alinhada

- `issueSharedCoupon` usa um único `CouponQueueState` identificado por `global`, com `storeId = null`, e trava a linha da fila com `FOR UPDATE`.
- Antes de reservar a próxima posição, compara a quantidade real de cupons ligados ao lote com o contador; em divergência, registra auditoria e interrompe a operação.
- Quando o lote atinge a meta, seleciona ganhadores, atualiza o lote e cria o próximo lote dentro da mesma transação.
- Esses mecanismos estão alinhados em parte com fila global, contagem real no banco e atomicidade. Devem ser preservados e cobertos por testes ao corrigir a imutabilidade do lote aberto e remover o limite de emissão condicionado à cobrança.

### 8.4 Acesso operacional e conceitos de caixa

- `POST /api/auth/login` aceita CASHIER e valida o vínculo com loja ativa; o usuário autenticado é uma identidade de usuário, não uma identidade física de aparelho.
- `src/app/api/store/terminals/route.ts` cria um único usuário CASHIER por loja e impede um segundo usuário operacional. A rota é chamada de terminals, mas na prática administra credenciais de acesso, não dispositivos registrados.
- O schema ainda contém `Purchase.cashierId`, `CashierCommission`, `CashierSettlement`, `NumericPrizePayout.cashierId` e `PrintJob.deviceName`. Esses elementos precisam ser classificados: histórico/auditoria pode permanecer; comissões/saldos/fechamentos por caixa não podem continuar como subcontabilidade se a regra final é uma carteira única da loja.
- O login compartilhado em vários aparelhos não exige cadastro de cada aparelho. Metadados técnicos de impressão ou sessão não podem se transformar em vínculo obrigatório nem em carteira separada.

### 8.5 Resgate e proteção de modalidade

- A rota pública de payout consulta o cupom por `publicCode` e chama `startCouponPixPayout` com método PIX e tipo CUSTOMER_REDEMPTION; no arquivo consultado, a rota não verifica uma modalidade persistida, pois o modelo `Coupon` não possui campo de modalidade.
- A recusa de sessão CASHIER adicionada no commit `31e8c315565ed95966ed502b402144d076e891b6` é apenas uma barreira temporária. Ela não prova que a chamada veio fisicamente de um celular e não substitui autorização por modalidade e contexto de resgate. Deve ser revista e substituída pela arquitetura definitiva, sem empilhar novas verificações locais.
- A consulta autenticada do caixa devolve `redemption.available: false` fixo, e a rota de payout do caixa responde HTTP 410. Portanto, o fluxo de Vale Compras ainda não está integrado nesta branch.
- O modelo `Coupon` guarda loja, emissor, grupo, valor, comissão e status, mas não guarda modalidade. Essa identidade precisa ser persistida de forma imutável no cupom/prêmio, e lida pelo backend em todas as rotas de consulta e resgate.

### 8.6 Conclusão técnica desta etapa

Não iniciar a implementação funcional por pequenos guards. A refatoração deve tratar como um único desenho coerente: modalidade imutável no domínio do cupom/prêmio; autorização por contexto e modalidade; acesso operacional único sem dispositivo obrigatório; carteira/obrigações consolidadas por loja; emissão que não depende de quitação; grupo aberto imutável; e reaproveitamento controlado do fluxo Asaas/recibos GOODS após auditoria de compatibilidade. Preservar os mecanismos já corretos de fila global, idempotência, lock transacional, contagem real e trilha de auditoria.

**Estado desta auditoria complementar:** somente leitura de código e documentação. Nenhuma regra funcional foi alterada nesta etapa; nenhuma migration, teste ou deploy foi executado.


## 9. Ajustes aplicados na branch de reformulação — 12/12/2026

Foram aplicadas correções focadas nas duas divergências confirmadas, sem alterar a branch principal:

1. **Emissão independente da quitação:** em `src/modules/benefits/issue-coupon.ts`, a reserva do contador `outstandingCouponCount` continua sendo feita para manter o saldo pendente de cobrança correto, mas a condição `outstandingCouponCount < couponLimit` foi removida. O contador deixou de funcionar como limite de emissão. O fluxo ainda valida loja ativa, idempotência, comissão e regras de emissão; somente a trava vinculada à dívida foi removida. A rota `src/app/api/cashier/coupons/route.ts` também deixou de apresentar o erro de limite de cupons não quitados.
2. **Configuração futura e grupo aberto imutável:** `updateGlobalCouponDrawConfig` agora atualiza somente `CouponDrawConfig`, registra em auditoria `appliesTo: NEXT_BATCH_ONLY` e não lê, redimensiona, fecha ou sorteia o lote aberto. O próximo lote será criado com a versão mais recente da configuração quando a fila precisar dele. O lote atual conserva `batchSize`, `winnersPerBatch` e `ruleVersion` já gravados.
3. **Interface administrativa:** o componente `AdminSharedCouponDrawConfig` já informava que alterações valem para o próximo lote e que o lote em andamento mantém suas regras; não foi necessária alteração visual.

### Limites do ajuste

- Não foi alterado ainda o modelo de modalidade persistida no cupom, nem os fluxos definitivos separados de resgate Vale Pix/Vale Compras. Isso exige migration e revisão coordenada de emissão, consulta pública, consulta autenticada, payout, webhook e reconciliação; não seria seguro introduzir um campo isolado no schema sem adaptar todos esses pontos.
- O acesso operacional compartilhado entre dispositivos e a consolidação definitiva de carteira/ledger também permanecem em auditoria; não foi removida nenhuma estrutura histórica de caixa nesta etapa.
- Nenhum teste automatizado foi executado nesta etapa, pois o acesso disponível foi ao conteúdo do repositório via GitHub e não a um checkout executável com dependências e banco de teste. Nenhuma migration foi criada ou aplicada. Nenhum deploy foi realizado.



## 10. Identificação impressa do grupo e número da sorte — regra aprovada

A identificação pública de cada cupom deverá apresentar, de forma legível e junto ao QR Code, dois números distintos:

1. **Número do grupo:** identificador do grupo/lote ao qual o cupom pertence. Deve ser impresso no cupom e permanecer visível mesmo quando sua sequência crescer. Não remover esse identificador por conveniência de layout. Se futuramente o número ficar longo demais para o papel ou para a impressora, deverá ser redesenhada a apresentação física, preservando a identificação integral e inequívoca do grupo.
2. **Número da sorte:** número oficial do participante dentro daquele grupo. Deve ser impresso em destaque, com tamanho e contraste suficientes para leitura presencial, próximo ou abaixo do QR Code. Não é um código auxiliar nem um apelido visual: é o número pelo qual o participante e o resultado do sorteio serão anunciados.

### 10.1 Formatação conforme o tamanho do grupo

O número da sorte será sequencial dentro de cada grupo, começando em **1** (não em zero). A quantidade de dígitos será determinada pelo total de cupons configurado para aquele grupo, e todos os números deverão ser preenchidos à esquerda com zeros até atingir essa largura. Assim, em um grupo de 100 cupons, o número 1 será impresso como 001, o número 2 como 002 e assim sucessivamente até 100:

- Grupo de 100 cupons: 001 a 100;
- Grupo de 250 cupons: 001 a 250;
- Grupo de 500 cupons: 001 a 500;
- Grupo de 1.000 cupons: 0001 a 1000.

A largura deve ser calculada a partir da quantidade configurada para o grupo específico (por exemplo, três dígitos para grupos de até 999 cupons e quatro dígitos para grupos de 1.000 cupons). Como o tamanho do grupo é congelado quando o grupo é criado, a formatação dos números da sorte também deve respeitar esse snapshot; alterações de configuração só afetam grupos futuros.

### 10.2 Unicidade, vínculo e imutabilidade

- Cada número da sorte deve ser atribuído a um cupom real persistido no banco de dados e vinculado ao grupo correspondente.
- O número da sorte deve ser único dentro do respectivo grupo e não pode ser duplicado, reutilizado, transferido para outro cupom ou alterado depois da emissão.
- O par **número do grupo + número da sorte** identifica publicamente um cupom sem confundir números iguais que existam em grupos diferentes.
- O QR Code continua existindo e deve carregar/permitir resolver a referência segura do cupom. A numeração impressa não substitui os controles internos, a referência segura nem as validações de resgate.
- O sorteio deve selecionar um cupom efetivamente registrado e elegível no grupo, e o resultado deve manter o vínculo com esse registro. Não sortear um número solto que não corresponda a um cupom existente.

### 10.3 Divulgação presencial do resultado

O resultado deverá poder ser comunicado de forma clara usando os dois identificadores, por exemplo: **“Foi sorteado o grupo 0000124587. O número da sorte 025 é o ganhador!”**. Isso evita confusão quando vários grupos forem encerrados e sorteados em sequência, especialmente em eventos presenciais nos quais participantes podem não perceber a abertura de um novo grupo.

A identificação pelo grupo e número da sorte permite anunciar o ganhador sem exigir que o público faça a leitura do QR Code ou utilize um celular para reconhecer o resultado. O cupom físico apresentado pelo participante e os procedimentos seguros de conferência/resgate continuam necessários; conhecer ou informar os números em voz alta, isoladamente, não autoriza pagamento nem dispensa a validação do cupom e do titular conforme o fluxo da modalidade.

### 10.4 Aplicação às modalidades

A numeração pertence ao fluxo unificado de grupos e sorteio compartilhado da plataforma. Vale Pix e Vale Compra utilizam a mesma fila/grupos e a mesma identificação pública do resultado. A modalidade gravada no cupom continua determinando exclusivamente o fluxo de resgate: Vale Pix pelo celular do ganhador; Vale Compra pela maquininha da loja. A numeração pública não altera nem mistura essas permissões.

### 10.5 Critérios mínimos de validação

A implementação deverá comprovar, por testes, no mínimo:

- formatação correta com zeros à esquerda para os tamanhos de grupo suportados;
- atribuição de número da sorte a cada cupom real e persistido;
- unicidade por grupo e possibilidade de repetição do mesmo número em grupos diferentes;
- imutabilidade do número após a emissão;
- impressão legível do número do grupo e do número da sorte junto ao QR Code;
- resultado do sorteio apontando para o cupom persistido correto e divulgando grupo + número da sorte;
- consulta/resgate preservando a validação segura do cupom e a separação de modalidade.

**Estado:** regra de negócio aprovada pelo usuário e documentada nesta auditoria. Esta alteração é documental; não implementa ainda a numeração no banco, na emissão, no sorteio, na impressão ou nas telas. Nenhum teste, migration, deploy ou alteração funcional foi executado por causa desta seção.


## 11. Implementação inicial da numeração do cupom — 14/12/2026

Foi iniciada a implementação da regra aprovada na seção 10, sem alterar o fluxo global de sorteio:

- O campo `Coupon.luckyNumber` foi incluído no schema como número inteiro persistido.
- Foi criada a migration `20261214100000_add_coupon_lucky_number`: adiciona a coluna, numera registros já existentes por grupo de forma determinística usando data de emissão e ID como desempate, torna a coluna obrigatória e cria unicidade composta por grupo + número.
- A emissão atribui `actualMemberCount + 1` dentro da mesma transação que bloqueia a fila global e cria o cupom.
- A resposta da emissão da maquininha passou a devolver o número formatado com zeros à esquerda conforme o tamanho congelado do grupo.
- Foi adicionada função de formatação com validação de faixa e testes unitários para grupos de 100, 250, 500 e 1.000.
- Os testes de integração foram ajustados para exigir que mudanças de configuração afetem somente grupos futuros e para conferir a numeração sequencial e sem duplicidade em grupos compartilhados e em emissão concorrente.

**Limitações desta entrega:** o número já é persistido e devolvido pela API de emissão, mas a tela/arquivo físico de impressão, a consulta pública do cupom e o anúncio do resultado ainda precisam ser conectados a esse campo. A modalidade do cupom também permanece pendente de implementação coordenada com configuração por loja, autorização e resgates separados.

**Validação:** arquivos gravados e relidos na branch. Os testes automatizados, geração do Prisma Client, validação do schema e execução da migration ainda não foram rodados neste ambiente. A migration foi criada no repositório, mas não foi aplicada a nenhum banco. Nenhum deploy ou merge foi realizado.


## 12. Regra financeira oficial — distribuição por cupom (14/12/2026)

Decisão confirmada pelo usuário: cada valor efetivamente arrecadado por cupom será distribuído integralmente: 25% para a loja, 25% para a plataforma e 50% para o fundo de prêmios.

Esta regra substitui, para novas emissões e novos grupos, as distribuições históricas de 30%/30%/40% e 30%/40%/30%. A parcela da loja não integra a cobrança da plataforma. A cobrança consolidada da loja considera exclusivamente os 25% pertencentes à plataforma.

Arredondamento: as parcelas da loja e da plataforma são calculadas em centavos e arredondadas para baixo; o prêmio recebe o saldo restante. Assim, a soma das três parcelas é exatamente igual ao valor arrecadado, sem criar ou perder centavos. Para valores divisíveis por quatro centavos, a divisão é exatamente 25/25/50.

Imutabilidade: cada cupom grava sua versão e os valores das três parcelas. O grupo consolida os valores gravados nos cupons que efetivamente o compõem. Alterações futuras deverão criar nova versão e nunca recalcular cupons já emitidos nem grupos já abertos.

Implementação nesta branch: adicionados snapshots por cupom (storeShareCents, platformFeeCents, prizeShareCents, allocationRuleVersion) e consolidação por grupo (storeShareCents, platformShareCents, prizePoolCents, allocationRuleVersion). A cobrança da loja continua somando exclusivamente platformFeeCents, agora correspondente aos 25% da plataforma. A reserva interna do prêmio existente permanece separada da divisão externa: os 50% formam o fundo de prêmios; a política preexistente de divisão entre ganhadores e reserva não foi alterada nesta etapa.

Limitações de validação: migration ainda não executada; testes, validação do Prisma e build ainda precisam ser rodados. Nenhum deploy, merge para main ou alteração de produção foi realizado.


## 13. Bloqueio financeiro da emissão — implementação inicial

- A entidade `Store` possui `billingBlockedAt`, preenchido quando uma cobrança consolidada da loja é reservada no banco.
- A reserva e a emissão usam lock da mesma linha de `Store`. Assim, a emissão concorrente aguarda a reserva e, ao prosseguir, verifica o bloqueio persistido antes de criar outro cupom.
- O bloqueio é por loja, não por aparelho. Portanto, alcança todas as maquininhas que utilizem as credenciais operacionais daquela loja.
- Uma repetição idempotente de cupom já emitido continua podendo recuperar o mesmo cupom; o bloqueio impede somente uma nova emissão.
- O bloqueio não altera, cancela, apaga nem retira cupons já emitidos da fila ou do sorteio.
- O webhook e a rotina de reconciliação só limpam o bloqueio depois de confirmar no Asaas o pagamento correspondente e somente quando não existir outra cobrança da loja em estado `PENDING` ou `PROCESSING`.
- Se a cobrança vencer sem pagamento, o bloqueio permanece. Não existe liberação automática por decurso de 24 horas.

**Escopo desta etapa:** foi implementado o estado persistente de bloqueio, sua verificação no serviço de emissão, o acionamento durante a reserva de cobrança e a liberação após confirmação/reconciliação. Ainda não foi implementado o fechamento financeiro global agendado, a configuração do horário pelo Administrador Geral, a interface de QR Code/aviso para a maquininha nem os testes automatizados específicos de concorrência e reprocessamento. A migration foi criada, mas não foi aplicada a nenhum banco.

## 14. Configuração do horário de fechamento financeiro — etapa inicial

- Foi criada a rota administrativa `/api/admin/store-billing-config`, protegida por sessão e perfil `ADMIN`.
- O Administrador Geral pode consultar e salvar o horário diário no formato `HH:mm`.
- O horário fica armazenado na tabela `Setting`, na chave `store_billing_daily_close_time`, sem exigir nova coluna ou migration.
- Cada alteração efetiva registra o valor anterior, o novo valor, o administrador responsável e o horário da alteração em `SettingChange` e `AuditEvent`.
- O fuso horário definido para a configuração é `America/Sao_Paulo`.
- Não foi escolhido um horário padrão silenciosamente: enquanto a configuração não existir, a API informa `configured: false` e `closeTime: null`.

**Limitação desta etapa:** a configuração administrativa já pode ser gravada e consultada, mas ainda não dispara o fechamento global. A rotina agendada, a idempotência por dia, a criação/reconciliação de cobranças para todas as lojas e a exibição do QR Code na maquininha continuam pendentes. Nenhum teste, build, migration, deploy ou merge foi executado nesta etapa.
