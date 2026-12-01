# Meu Vale Pix — Plataforma de Benefícios

Plataforma promocional para estabelecimentos comerciais. A loja informa o valor integral da compra e emite um cupom individual com QR Code. O consumidor consulta o cupom publicamente, sem criar conta.

## Produto atual

O sistema atual é a **Plataforma de Benefícios**. Não há apostas numéricas, carteira de jogador, rodadas numéricas ou área de cambista no produto ativo.

### Áreas e perfis

- **Administrador Geral (ADMIN)**: cadastra e configura lojas, modalidade de sorteio, comissão e lotes individuais; configura separadamente o tamanho e os ganhadores da fila compartilhada; consulta cupons e indicadores globais.
- **Administrador da Loja (STORE_ADMIN)**: administra somente sua loja, acessos operacionais, maquininhas, chave Pix, cobranças e histórico.
- **Maquininha (CASHIER)**: interface operacional em tela cheia. Registra valor com teclado numérico grande, emite/imprime cupom, lê QR Code e apresenta duas opções de saque para prêmios: para a loja ou para o cliente.
- **Consumidor**: consulta o cupom e o resultado pelo QR Code, sem cadastro ou coleta de contato.

## Regras fundamentais

- Cada loja escolhe entre fila individual exclusiva ou fila geral compartilhada com outras lojas que escolheram a mesma modalidade.
- Lotes individuais têm tamanho e quantidade de ganhadores configurados por loja; lotes compartilhados usam uma única configuração global, em tela própria do Administrador Geral.
- Em ambos os modelos, cada ganhador recebe a média integral dos valores de compra do lote. O número de ganhadores não divide o prêmio.
- A comissão é calculada separadamente por cupom e nunca participa do cálculo do prêmio.
- Cada loja possui um único percentual de comissão, configurado pelo Administrador Geral entre 0,01% e 100%, com até duas casas decimais.
- A taxa da loja vale para todas as compras a partir de R$ 1,00, sem limite máximo e sem faixas. Cada cupom preserva a taxa e o valor calculados na emissão.
- Alterações de lote e ganhadores valem para o próximo lote; lotes abertos preservam seu snapshot.
- Cobrança da loja e pagamento de prêmio são fluxos financeiros separados.
- A emissão e os pagamentos devem manter idempotência, isolamento transacional e conciliação com o provedor.

## Documentação de referência

- [Caderno funcional da Plataforma de Benefícios](docs/IDEIAS_PLATAFORMA_BENEFICIOS.md) — decisões atuais e histórico de evolução.
- [Arquitetura atual](ARCHITECTURE.md) — áreas, serviços e limites do legado.
- [Auditoria de adaptação do sistema legado](docs/AUDIT_LEGACY_REVIEW.md) — achados, correções e pendências.

Documentos do produto numérico anterior foram mantidos para rastreabilidade histórica. Eles não são especificações operacionais e não autorizam reativar o sistema numérico.

## Desenvolvimento e operação

- Não remover migrations nem registros históricos sem análise de compatibilidade e autorização.
- Não publicar, fazer deploy, alterar dados de produção ou executar migrações em produção sem autorização expressa.
- Não gerar APK antes da conclusão da plataforma e da validação do fluxo de impressão.
- Validar Prisma, TypeScript, testes, lint, migrações PostgreSQL descartáveis e build antes de integrar alterações.
