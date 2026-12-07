# Arquitetura — Meu Vale Pix: Plataforma de Benefícios

## Produto e áreas

A aplicação é uma plataforma de cupons promocionais com QR Code. A estrutura anterior foi reaproveitada apenas onde seus recursos técnicos ainda são úteis; apostas numéricas e perfis antigos não fazem parte do produto ativo.

| Área | Perfil | Responsabilidade |
|---|---|---|
| Administrador Geral | ADMIN | Gestão global das lojas, comissões, parâmetros da fila global e indicadores |
| Administrador da Loja | STORE_ADMIN | Gestão isolada da própria loja |
| Maquininha | CASHIER | Emissão e impressão de cupons |
| Consumidor | Público | Consulta pública do cupom |

## Estrutura técnica

- `src/app`: páginas e rotas HTTP.
- `src/components/admin`: administração geral.
- `src/components/store`: administração da loja.
- `src/components/cashier`: interface operacional.
- `src/modules/benefits`: emissão, fila global, grupos, apuração e regras.
- `src/modules/payments`: cobranças e transferências Pix.
- `android-app`: APK Kotlin nativo.
- `prisma/schema.prisma`: modelo PostgreSQL.
- `prisma/migrations`: histórico de alterações.

## Regras da fila global

- Existe uma única fila global e contínua, compartilhada pelos estabelecimentos participantes. Não há filas independentes por loja na regra atual.
- Cada cupom permanece vinculado à loja que o emitiu. A participação conjunta na fila não transfere a origem nem a titularidade do cupom.
- O Administrador Geral configura globalmente o tamanho-alvo do grupo e a quantidade de ganhadores.
- A alteração do tamanho-alvo é aplicada imediatamente ao grupo aberto. Ao aumentar, o grupo permanece aberto até alcançar o novo alvo. Ao diminuir, se a quantidade real já for igual ou superior ao novo alvo, o grupo é fechado considerando todos os cupons existentes.
- Nenhuma alteração de configuração pode apagar, duplicar, mover ou excluir cupons do sorteio.
- A quantidade real de cupons persistidos é a fonte de verdade. Se o contador divergir da composição real, a emissão e novas alterações de configuração ficam bloqueadas até reconciliação segura.
- A reconciliação ajusta somente o contador, sem mover ou excluir cupons, e é recusada quando o sorteio já está devido.
- O fechamento do grupo, o cálculo do prêmio, a seleção de ganhadores e a criação do próximo grupo ocorrem em uma única transação.
- A emissão concorrente é serializada e idempotente para preservar a integridade dos cupons.

## Regras financeiras e pagamentos

As regras financeiras devem ser mantidas separadas da mecânica de formação da fila. A loja de origem de cada cupom permanece registrada para permitir atribuição e auditoria. Cobranças e transferências Pix são fluxos independentes; transferências só devem ser consideradas concluídas após confirmação confiável do provedor.

## Manutenção e limites

- Rotas e modelos antigos permanecem isolados conforme a estratégia de migração aprovada; referências históricas a filas individuais ou compartilhadas não substituem a regra global descrita acima.
- Não executar deploy, alterações de infraestrutura, migrações em produção, transferências Pix reais ou geração de APK sem autorização expressa.
