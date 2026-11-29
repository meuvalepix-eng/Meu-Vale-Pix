# Arquitetura — Meu Vale Pix: Plataforma de Benefícios

## Produto e áreas

A aplicação atual é uma plataforma de cupons promocionais com QR Code. A estrutura anterior de jogo numérico foi reaproveitada apenas onde seus recursos técnicos ainda são úteis; os fluxos de apostas, jogador e cambista estão aposentados.

| Área | Papel | Responsabilidade |
|---|---|---|
| Administrador Geral | ADMIN | Cadastro e gestão global das lojas, parâmetros econômicos, indicadores e consulta global de cupons |
| Administrador da Loja | STORE_ADMIN | Gestão isolada da própria loja, usuários operacionais, maquininhas, Pix, cobranças e histórico |
| Maquininha | CASHIER | Emissão/impressão de cupons, leitura de QR Code e saque de prêmio para loja ou cliente |
| Consumidor | Público | Consulta do cupom por QR Code, sem conta ou dados de contato |

## Estrutura técnica

- src/app: páginas e rotas HTTP.
- src/components/admin: administração geral.
- src/components/store: administração da loja.
- src/components/cashier: interface operacional da maquininha.
- src/modules/benefits: emissão, lotes, apuração e regras dos cupons.
- src/modules/payments: cobranças e transferências Pix, integração e conciliação.
- android-app: APK Kotlin nativo, ponte Bluetooth e geração de bitmap térmico para cupom/comprovante.
- src/lib/auth: autenticação, sessão e autorização.
- prisma/schema.prisma: modelo PostgreSQL.
- prisma/migrations: histórico completo de alterações; não reordenar nem apagar migrations antigas sem análise.

## Regras de domínio

- Cada loja possui uma fila independente de cupons e lotes próprios.
- Todas as maquininhas da mesma loja compartilham a fila da loja.
- A emissão serializa somente a loja correspondente, preservando concorrência entre lojas.
- Cada cupom guarda valor de compra, percentual e valor da comissão, além do vínculo com lote/loja.
- Cada lote guarda tamanho, número de ganhadores e versão imutável da regra.
- Comissão da plataforma: percentual único por loja, configurado pelo Administrador Geral entre 0,01% e 100%.
- Alterações de lote/ganhadores aplicam-se ao próximo lote; o lote em andamento não é alterado.
- Limite de cobrança conta somente cupons com valor efetivamente devido à plataforma; cupons cuja taxa arredonda para zero não geram saldo a cobrar e não consomem vagas de cobrança.
- Cobranças Pix das lojas são independentes dos pagamentos de prêmios.
- Transferências de prêmios só são baixadas após confirmação confiável do provedor.

## Comissão individual por loja

- O Administrador Geral define um único percentual para cada loja, entre 0,01% e 100%, com até duas casas decimais.
- A mesma taxa é aplicada a qualquer compra a partir de R$ 1,00, sem limite máximo e sem faixas progressivas.
- O servidor lê a taxa cadastrada na loja; o terminal não envia nem escolhe o percentual.
- Cada cupom registra a taxa e o valor da comissão no momento da emissão. Alterações posteriores na loja não recalculam cupons existentes.
- Os campos financeiros antigos sem uso não participam do cálculo de emissão.

## Operação da maquininha

No APK, a maquininha usa uma tela operacional em tela cheia, sem navegação administrativa. A tela inicial tem valor da compra, teclado numérico grande, botão de confirmação/impressão e botão de leitura de QR Code. Após a leitura, o operador vê o resultado e, quando o prêmio está disponível, escolhe uma única modalidade: saque para a loja (transferência à chave validada da loja) ou saque para o cliente (Pix informado no atendimento).

A impressão do cupom promocional e a impressão dos comprovantes de pagamento são operações distintas. Ambas devem ser testadas no hardware térmico antes da entrega do APK.

## Manutenção e legado

- O endpoint interno de manutenção executa somente a expiração de cupons promocionais após 30 dias. Não deve criar, abrir, fechar ou sortear rodadas numéricas.
- Rotas do produto numérico foram bloqueadas no proxy e o perfil PLAYER não recebe sessões novas nem mantém sessões utilizáveis.
- Os modelos, enums, tabelas e migrations numéricas permanecem no repositório para preservar histórico e compatibilidade. Não são áreas funcionais ativas.
- docs/MANUAL_TECNICO.md, docs/PRODUCT_SPEC.md, docs/PRODUCT_RULES.md e demais documentos explicitamente históricos descrevem o produto anterior e não devem orientar novas funcionalidades.
- Não executar deploy, alterações de infraestrutura, migrações em produção ou geração do APK sem autorização expressa.
