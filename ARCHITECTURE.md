# Arquitetura — Meu Vale Pix: Plataforma de Benefícios

## Produto e áreas

A aplicação é uma plataforma de cupons promocionais com QR Code. A estrutura anterior foi reaproveitada apenas onde seus recursos técnicos ainda são úteis; apostas numéricas e perfis antigos não fazem parte do produto ativo.

| Área | Perfil | Responsabilidade |
|---|---|---|
| Administrador Geral | ADMIN | Gestão global das lojas, modalidades, comissões, regras de lotes e indicadores |
| Administrador da Loja | STORE_ADMIN | Gestão isolada da própria loja |
| Maquininha | CASHIER | Emissão, impressão, leitura de QR Code e resgate autorizado |
| Consumidor | Público | Consulta pública do cupom |

## Estrutura técnica

- `src/app`: páginas e rotas HTTP.
- `src/components/admin`: administração geral.
- `src/components/store`: administração da loja.
- `src/components/cashier`: interface operacional.
- `src/modules/benefits`: emissão, filas, lotes, apuração e regras.
- `src/modules/payments`: cobranças e transferências Pix.
- `android-app`: APK Kotlin nativo.
- `prisma/schema.prisma`: modelo PostgreSQL.
- `prisma/migrations`: histórico de alterações.

## Regras de domínio

- Cada loja tem modalidade `INDIVIDUAL` ou `SHARED`, definida pelo Administrador Geral.
- `INDIVIDUAL`: fila exclusiva por loja; tamanho e ganhadores configurados por loja.
- `SHARED`: fila única entre todas as lojas participantes; tamanho e ganhadores configurados uma vez em tela global do Administrador Geral.
- A configuração compartilhada não é definida no cadastro da loja nem por constantes de código. Sem configuração administrativa válida, não se emitem cupons para a fila compartilhada.
- Cada cupom mantém sua loja de origem, valor de compra, comissão e operador.
- Cada lote mantém snapshot imutável do tamanho, ganhadores e versão da regra.
- A plataforma paga integralmente o prêmio, em ambos os modelos.
- Todo o total das comissões congeladas nos cupons do lote compõe o fundo de rateio; a parcela da plataforma nessa regra é zero.
- O fundo integral é dividido igualmente, em centavos inteiros, entre a banca reservada e a quantidade configurada de ganhadores sorteados. A banca não é um cupom, não concorre e nunca entra na seleção aleatória.
- Cada ganhador sorteado recebe o mesmo valor. A banca recebe a mesma parcela-base e todo resíduo da divisão inteira.
- Alterações administrativas valem para novas emissões ou para o próximo lote da fila, preservando lotes abertos.
- A emissão é idempotente e a concorrência é serializada por fila.

## Operação e pagamentos

A loja de origem é o local de atendimento e validação do cupom premiado. A plataforma é a responsável financeira pelo prêmio. Cobranças de comissão das lojas e pagamentos de prêmios são fluxos independentes. Transferências Pix só são baixadas após confirmação confiável do provedor.

## Manutenção e limites

- Rotas e modelos antigos permanecem isolados conforme a estratégia de migração aprovada.
- Não executar deploy, alterações de infraestrutura, migrações em produção, transferências Pix reais ou geração de APK sem autorização expressa.
