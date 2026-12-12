# Auditoria inicial — Plataforma única com perfis Pix e Mercadorias

**Branch:** `reformulacao/plataforma-unica-2026-12`  
**Base:** `main` do repositório Meu Vale Pix  
**Data:** 12/12/2026  
**Status:** auditoria inicial; nenhuma alteração funcional ou migration aplicada ainda.

## 1. Objetivo

Unificar em uma única aplicação as modalidades de prêmio em Pix e prêmio em mercadoria. Uma mesma loja poderá habilitar uma ou ambas as modalidades, mantendo um único cadastro, um único financeiro e uma única carteira.

O acesso operacional será feito por usuários vinculados à loja. Cada usuário terá uma modalidade/perfil autorizado (Pix ou Mercadorias), e poderá entrar em qualquer maquininha compatível. **Não haverá cadastro, identificação, vínculo ou configuração individual de maquininhas no sistema.** O aparelho é apenas o meio de acesso; não define a loja, a modalidade nem a carteira.

## 2. Requisitos operacionais definidos

1. O Administrador Geral cadastra a loja uma única vez.
2. A loja possui uma única carteira/conta financeira consolidada.
3. O Administrador Geral cria os usuários operacionais da loja e fornece login e senha.
4. Uma loja que opere somente Pix terá usuário(s) com perfil Pix; uma loja que opere somente Mercadorias terá usuário(s) com perfil Mercadorias.
5. Se a mesma loja operar as duas modalidades, serão criados usuários/perfis separados para cada modalidade, mas todos vinculados ao mesmo cadastro de loja. Exemplo: usuário Pix e usuário Mercadorias.
6. O usuário não fica vinculado a uma maquininha. Pode autenticar-se em qualquer aparelho e, ao sair, outro usuário pode entrar no mesmo aparelho.
7. O login determina a interface e as operações permitidas. O backend deve validar o perfil em todas as operações; ocultar botões não é controle de segurança.
8. Todas as maquininhas e todos os usuários da loja movimentam a mesma carteira. Emissões de qualquer usuário/modalidade são consolidadas no financeiro da loja.
9. O responsável pode consultar o total devido e realizar o pagamento integral da loja a partir de qualquer maquininha, independentemente de qual usuário ou aparelho originou as emissões. Não há pagamento fracionado por maquininha.
10. Cada transação deve preservar sua origem (usuário, modalidade, data e demais dados de auditoria), sem criar carteiras ou dívidas separadas por usuário ou aparelho.

## 3. Constatações verificadas na base limpa

### Android

- O projeto Android está em `android-app/`.
- O APK utiliza uma `MainActivity` com WebView.
- A Activity direciona o aplicativo para `/cashier-app-login`.
- A impressão Bluetooth é exposta à aplicação web por uma ponte Android.
- Portanto, não há necessidade inicial de duplicar o APK: após autenticação, o backend pode retornar o perfil do usuário e o WebView carregar a área operacional correspondente.

### Autenticação e usuários operacionais

- O enum `UserRole` contém `CASHIER`, `STORE_ADMIN`, `ADMIN` e `PLAYER`.
- O login específico da maquininha aceita atualmente somente usuários com papel `CASHIER`.
- O endpoint atual em `/api/store/terminals` trata de gestão de acesso operacional pela loja e não corresponde ao modelo desejado.
- A arquitetura atual/proposta anterior de cadastrar ou vincular cada maquininha deve ser descartada para este requisito.
- O modelo correto é cadastrar usuários operacionais vinculados à loja, com perfil Pix ou Mercadorias. Nenhum registro de terminal/dispositivo será necessário para autorizar o uso normal.

### Interface operacional

- `CashierWorkspace` atualmente alterna entre emissão/venda e consulta/resgate.
- A tela de emissão chama `POST /api/cashier/coupons` e imprime o cupom por meio da ponte Android.
- O workspace atual não recebe um perfil de modalidade para compor sua interface.
- Após login, a interface deverá ser determinada pelo perfil do usuário autenticado, independentemente do aparelho usado.

### Resgate de prêmios

- A rota pública `POST /api/public/coupons/[publicCode]/payout` permite ao consumidor informar chave Pix e solicitar o pagamento do prêmio.
- A rota autenticada de caixa `POST /api/cashier/coupons/[publicCode]/payout` atualmente responde HTTP 410 e informa que o resgate não ocorre na maquininha.
- A modalidade Mercadorias exige um fluxo novo de resgate pela maquininha e uma regra central no backend que impeça o saque público Pix para cupons dessa modalidade. Não basta alterar a interface.

### Banco de dados

- O modelo `User` já se relaciona com `Store`, mas não possui um campo explícito para o perfil operacional Pix/Mercadorias.
- O modelo `Store` possui configurações financeiras e de cupons, mas não expressa claramente a habilitação de modalidades por loja nem o conceito de carteira única compartilhada entre os usuários operacionais.
- O schema contém modelos e enums de pagamentos, carteira, cupons e repasses que devem ser mapeados antes de alterações. Não adicionar campos ou migrations redundantes sem fechar o desenho de domínio.

## 4. Direção de arquitetura para implementação

1. Manter uma única entidade/cadastro de loja e uma única carteira/ledger financeiro da loja.
2. Permitir que a loja habilite uma ou ambas as modalidades: `PIX` e `GOODS`.
3. Criar usuários operacionais vinculados à loja, com perfil de modalidade definido no cadastro do usuário. Se a loja operar as duas modalidades, terá usuários separados por perfil, mas não cadastros ou carteiras separados.
4. Não cadastrar, registrar, parear ou vincular maquininhas no banco para fins de autorização operacional. Qualquer aparelho com o APK poderá receber qualquer usuário válido.
5. O login retorna o perfil autorizado; o APK único carrega a interface correspondente.
6. Todas as rotas validam no servidor o usuário, a loja, o perfil e a modalidade do cupom/prêmio.
7. A rota pública de saque Pix valida a modalidade do prêmio e recusa qualquer cupom configurado para mercadoria.
8. O perfil Mercadorias terá resgate exclusivo pela maquininha, com transferência Pix para a conta do estabelecimento, confirmação canônica do provedor, idempotência e comprovantes.
9. A carteira é consolidada por loja. O saldo/debito devido deve agregar operações de todos os usuários e modalidades, conforme as regras financeiras aprovadas. A consulta e a quitação integral da dívida da loja podem ser feitas a partir de qualquer aparelho e usuário autorizado para a operação financeira.
10. A quitação deve ser atômica e idempotente: uma confirmação válida liquida o débito consolidado elegível da loja uma única vez, sem duplicidade ou quitação parcial acidental. A origem de cada lançamento permanece auditável.
11. Infraestrutura compartilhada (autenticação, cupons, fila, grupos, carteira e fechamento) não deve misturar destinos, estados ou permissões de resgate entre Pix e Mercadorias.

## 5. Riscos e pontos que exigem inspeção antes da implementação

- Mapear a carteira/ledger existente e confirmar como consolidar débitos de todos os usuários e modalidades sem duplicar lançamentos.
- Definir com precisão quais usuários podem consultar e quitar o débito total da loja. O requisito atual indica que o acesso operacional autorizado deve permitir a quitação consolidada em qualquer aparelho; a autorização não deve depender do aparelho.
- Determinar se o vínculo da modalidade pertence à loja, ao usuário, ao cupom/grupo ou a mais de um nível. Direção atual: loja habilita modalidades; usuário operacional possui perfil fixo; cada cupom/prêmio deve preservar a modalidade aplicável no momento da emissão para impedir que uma alteração posterior mude seu destino.
- Mapear como o valor do prêmio é calculado e reservado, como o destino Pix da loja é armazenado e como as tentativas de transferência são conciliadas.
- Mapear regras de prêmios vencidos/abandonados e decidir se permanecem iguais entre modalidades.
- Rever permissões do Administrador Geral para cadastro, bloqueio, redefinição de senha e alteração de perfil dos usuários operacionais.
- Rever testes e migrations existentes antes de definir a alteração do schema.
- Confirmar as regras financeiras ainda pendentes antes de alterar ledger, cobrança ou distribuição. Não presumir percentuais antigos nem regras de elegibilidade que ainda não tenham sido reconfirmadas.

## 6. Escopo da primeira implementação

A primeira fatia funcional deverá ser restrita a:
- modelagem das modalidades habilitadas por loja e do perfil por usuário operacional;
- cadastro e gestão de usuários operacionais pelo Administrador Geral, vinculados à loja;
- remoção da dependência de cadastro/vínculo de maquininha para autenticação e autorização;
- retorno do perfil no login e carregamento da interface correta em qualquer aparelho;
- carteira/financeiro único por loja, com consulta e quitação consolidada disponíveis a partir de qualquer aparelho, conforme permissões;
- proteção server-side da rota pública de saque Pix.

O resgate Mercadorias e sua transferência para a loja serão implementados após a inspeção completa dos serviços financeiros existentes, sem reaproveitamento cego do fluxo de saque do consumidor.

## 7. Estado de execução

- Branch de trabalho criada a partir de `main`.
- Árvore de arquivos e principais pontos de entrada inspecionados.
- Este documento registra a correção do requisito de acesso: usuários vinculados à loja, sem cadastro individual de maquininhas, e carteira única compartilhada.
- Nenhum código funcional alterado.
- Nenhuma migration criada ou executada.
- Nenhum deploy, merge ou acesso à produção realizado.
