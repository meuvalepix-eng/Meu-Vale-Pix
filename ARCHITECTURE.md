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
- Cada cupom guarda valor de compra, comissão, mínimo e vínculo com lote/loja.
- Cada lote guarda tamanho, número de ganhadores e versão imutável da regra.
- Comissão da plataforma: 0,01% a 100%, configurada globalmente pelo Administrador Geral e compartilhada por todas as lojas.
- Alterações de lote/ganhadores aplicam-se ao próximo lote; o lote em andamento não é alterado.
- Limite de cobrança conta somente cupons com valor efetivamente devido à plataforma; cupons cuja taxa arredonda para zero não geram saldo a cobrar e não consomem vagas de cobrança.
- Cobranças Pix das lojas são independentes dos pagamentos de prêmios.
- Transferências de prêmios só são baixadas após confirmação confiável do provedor.

## Comissão global por faixa de compra

- A comissão destinada ao aplicativo é configurada uma única vez no Administrador Geral e vale para todas as lojas; não existe percentual nem compra mínima configurável por loja.
- As nove faixas fixas são: R$ 1,00–R$ 20,00 (10%); acima de R$ 20,00–R$ 50,00 (9%); acima de R$ 50,00–R$ 100,00 (8%); acima de R$ 100,00–R$ 200,00 (7%); acima de R$ 200,00–R$ 400,00 (6%); acima de R$ 400,00–R$ 600,00 (5%); acima de R$ 600,00–R$ 800,00 (4%); acima de R$ 800,00–R$ 1.000,00 (3%); e acima de R$ 1.000,00 sem teto (2%).
- Os percentuais definidos são progressivos, de 10% a 2%, em nove faixas. A tabela precisa estar integralmente configurada antes de novas emissões.
- A maquininha aceita compras a partir de R$ 1,00. O servidor determina a faixa e calcula a comissão; não confia em percentual enviado pelo terminal.
- O cupom grava o percentual e o valor calculado no momento da emissão. Alterações futuras da tabela não recalculam cupons existentes.
- Alterações são registradas em SettingChange e AuditEvent. Os antigos campos por loja e de valor mínimo permanecem no banco apenas para compatibilidade e histórico; não são mais lidos na emissão nem expostos na configuração de lojas.

## Operação da maquininha

No APK, a maquininha usa uma tela operacional em tela cheia, sem navegação administrativa. A tela inicial tem valor da compra, teclado numérico grande, botão de confirmação/impressão e botão de leitura de QR Code. Após a leitura, o operador vê o resultado e, quando o prêmio está disponível, escolhe uma única modalidade: saque para a loja (transferência à chave validada da loja) ou saque para o cliente (Pix informado no atendimento).

A impressão do cupom promocional e a impressão dos comprovantes de pagamento são operações distintas. Ambas devem ser testadas no hardware térmico antes da entrega do APK.

## Manutenção e legado

- O endpoint interno de manutenção executa somente a expiração de cupons promocionais após 30 dias. Não deve criar, abrir, fechar ou sortear rodadas numéricas.
- Rotas do produto numérico foram bloqueadas no proxy e o perfil PLAYER não recebe sessões novas nem mantém sessões utilizáveis.
- Os modelos, enums, tabelas e migrations numéricas permanecem no repositório para preservar histórico e compatibilidade. Não são áreas funcionais ativas.
- docs/MANUAL_TECNICO.md, docs/PRODUCT_SPEC.md, docs/PRODUCT_RULES.md e demais documentos explicitamente históricos descrevem o produto anterior e não devem orientar novas funcionalidades.
- Não executar deploy, alterações de infraestrutura, migrações em produção ou geração do APK sem autorização expressa.
