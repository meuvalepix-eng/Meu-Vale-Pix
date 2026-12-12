# Auditoria inicial — Plataforma única com perfis Pix e Mercadorias

**Branch:** `reformulacao/plataforma-unica-2026-12`  
**Base:** `main` do repositório Meu Vale Pix  
**Data:** 12/12/2026  
**Status:** auditoria inicial; nenhuma alteração funcional ou migration aplicada ainda.

## 1. Objetivo

Unificar em uma única aplicação as modalidades de prêmio em Pix e prêmio em mercadoria. Uma mesma loja poderá ter várias maquininhas, com perfis independentes. A direção aprovada é um único APK Android, com interface e permissões carregadas conforme o perfil associado ao usuário/dispositivo.

## 2. Constatações verificadas na base limpa

### Android

- O projeto Android está em `android-app/`.
- O APK utiliza uma `MainActivity` com WebView.
- A Activity direciona o aplicativo para `/cashier-app-login`.
- A impressão Bluetooth é exposta à aplicação web por uma ponte Android.
- Portanto, não há necessidade inicial de duplicar o APK: a seleção do perfil pode ocorrer após autenticação no backend e determinar a área operacional carregada no WebView.

### Autenticação e usuários de maquininha

- O enum `UserRole` contém `CASHIER`, `STORE_ADMIN`, `ADMIN` e `PLAYER`.
- O login específico da maquininha aceita atualmente somente usuários com papel `CASHIER`.
- O endpoint atual de cadastro/gestão de acesso operacional em `/api/store/terminals` é operado pelo administrador da loja e permite somente um usuário `CASHIER` por loja.
- Isso não corresponde ao novo requisito: o Administrador Geral deverá cadastrar cada maquininha/usuário e atribuir seu perfil Pix ou Mercadorias. A estrutura de cadastro e autorização precisa ser redesenhada.

### Interface operacional

- `CashierWorkspace` atualmente alterna entre emissão/venda e consulta/resgate.
- A tela de emissão chama `POST /api/cashier/coupons` e imprime o cupom por meio da ponte Android.
- O workspace atual não recebe um perfil de modalidade para compor sua interface.

### Resgate de prêmios

- A rota pública `POST /api/public/coupons/[publicCode]/payout` permite ao consumidor informar chave Pix e solicitar o pagamento do prêmio.
- A rota autenticada de caixa `POST /api/cashier/coupons/[publicCode]/payout` atualmente responde HTTP 410 e informa que o resgate não ocorre na maquininha.
- Assim, a modalidade Mercadorias exige um fluxo novo de resgate pela maquininha e uma regra central no backend que impeça o saque público Pix para cupons dessa modalidade. Não basta alterar a interface.

### Banco de dados

- O modelo `User` já se relaciona com `Store`, mas não possui um campo explícito para o perfil operacional Pix/Mercadorias.
- O modelo `Store` possui configurações financeiras e de cupons, mas não expressa a habilitação de modalidades por loja.
- O schema contém modelos e enums de pagamentos, carteira, cupons e repasses que devem ser mapeados antes de alterações. Não adicionar campos ou migrations redundantes sem fechar o desenho de domínio.

## 3. Direção de arquitetura proposta para implementação

1. Criar um conceito explícito de modalidade de prêmio: `PIX` e `GOODS` (mercadoria).
2. Permitir que a loja habilite uma ou ambas as modalidades.
3. Associar cada usuário/dispositivo de maquininha a exatamente um perfil operacional.
4. O login retorna o perfil autorizado; o APK continua único e carrega a interface correspondente.
5. Todas as rotas de emissão, consulta e resgate validam no servidor o perfil, a loja e a modalidade do cupom/prêmio.
6. A rota pública de saque Pix valida a modalidade do prêmio e recusa qualquer cupom configurado para mercadoria.
7. O perfil Mercadorias terá resgate exclusivo pela maquininha, com transferência Pix para a conta do estabelecimento, confirmação canônica do provedor, idempotência e comprovantes.
8. Infraestrutura compartilhada (autenticação, cupons, fila, grupos, carteira e fechamento) não deve misturar destinos, estados ou permissões financeiros.

## 4. Riscos e pontos que exigem inspeção antes da implementação

- Determinar se o vínculo de modalidade pertence à loja, ao cupom/grupo ou a ambos. A proposta inicial é: loja habilita modalidades; cada maquininha tem perfil fixo; cada cupom/prêmio grava snapshot da modalidade na emissão para impedir que uma alteração posterior da loja mude o destino de um prêmio já emitido.
- Mapear como o valor do prêmio é calculado e reservado, como o destino Pix da loja é armazenado e como as tentativas de transferência são conciliadas.
- Mapear regras de prêmios vencidos/abandonados e decidir se permanecem iguais entre modalidades.
- Revisar cadastro de lojas e permissões do Administrador Geral para que o cadastro de terminais deixe de depender do administrador da loja.
- Rever testes e migrations existentes antes de definir a alteração do schema.
- Confirmar as regras financeiras novas ainda pendentes no documento mestre antes de alterar ledger, cobrança ou distribuição.

## 5. Escopo da primeira implementação

A primeira fatia funcional deverá ser restrita a:
- modelagem de modalidades e perfis;
- cadastro de múltiplas maquininhas por loja pelo Administrador Geral;
- atribuição de perfil Pix ou Mercadorias por usuário/dispositivo;
- retorno do perfil no login e carregamento da interface correta;
- proteção server-side da rota pública de saque Pix.

O resgate Mercadorias e sua transferência para a loja serão implementados após a inspeção completa dos serviços financeiros existentes, sem reaproveitamento cego do fluxo de saque do consumidor.

## 6. Estado de execução

- Branch de trabalho criada a partir de `main`.
- Árvore de arquivos e principais pontos de entrada inspecionados.
- Nenhum código funcional alterado.
- Nenhuma migration criada ou executada.
- Nenhum deploy, merge ou acesso à produção realizado.
