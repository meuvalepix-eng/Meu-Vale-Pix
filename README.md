# Meu Vale Pix — Plataforma de Benefícios

Plataforma promocional para estabelecimentos comerciais. A loja informa o valor integral da compra e emite um cupom individual com QR Code. O consumidor consulta o cupom publicamente, sem criar conta.

## Produto atual

O sistema atual é a **Plataforma de Benefícios**. Não há apostas numéricas, carteira de jogador, rodadas numéricas ou área de cambista no produto ativo.

### Áreas e perfis

- **Administrador Geral (ADMIN)**: cadastra, ativa, bloqueia e configura lojas; define a comissão global por faixa de compra, tamanho do lote, ganhadores e limite de cupons; consulta os cupons e indicadores globais.
- **Administrador da Loja (STORE_ADMIN)**: administra somente sua loja, acessos operacionais, maquininhas, chave Pix, cobranças e histórico.
- **Maquininha (CASHIER)**: interface operacional em tela cheia. Registra valor com teclado numérico grande, emite/imprime cupom, lê QR Code e apresenta duas opções de saque para prêmios: para a loja ou para o cliente.
- **Consumidor**: consulta o cupom e o resultado pelo QR Code, sem cadastro ou coleta de contato.

## Regras fundamentais

- Lotes e filas são independentes por loja. Todas as maquininhas da mesma loja compartilham a fila daquela loja.
- A comissão é global, configurada pelo Administrador Geral por nove faixas de valor, com percentuais de 10% a 2%, e compartilhada por todas as lojas. Não existe percentual individual nem valor mínimo por loja.
- Os percentuais globais são fixos e progressivos: 10%, 9%, 8%, 7%, 6%, 5%, 4%, 3% e 2%. Não existe aprovação prévia obrigatória de combinações econômicas.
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
