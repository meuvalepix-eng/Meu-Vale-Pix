# Meu Vale Pix — Plataforma de Benefícios

Plataforma promocional para estabelecimentos comerciais. A loja informa o valor integral da compra e emite um cupom individual com QR Code. O consumidor consulta o cupom publicamente, sem criar conta.

## Produto atual

O sistema atual é a **Plataforma de Benefícios**. Não há apostas numéricas, carteira de jogador, rodadas numéricas ou área de cambista no produto ativo.

### Áreas e perfis

- **Administrador Geral (ADMIN)**: cadastra e configura lojas, modalidade de sorteio, comissão e parâmetros da fila global; consulta cupons e indicadores globais.
- **Administrador da Loja (STORE_ADMIN)**: administra somente sua loja, acessos operacionais, maquininhas, chave Pix, cobranças e histórico.
- **Maquininha (CASHIER)**: interface operacional em tela cheia para registrar vendas e emitir/imprimir cupons.
- **Consumidor**: consulta o cupom e o resultado pelo QR Code, sem cadastro ou coleta de contato.

## Regras fundamentais

- Existe uma única fila global e contínua de cupons, compartilhada entre os estabelecimentos participantes. A formação do grupo não depende de uma única loja.
- Cada cupom preserva sua loja de origem, valor, operador e demais dados da emissão. Participar da fila global não altera a titularidade nem a origem do cupom.
- O tamanho-alvo do grupo e a quantidade de ganhadores são parâmetros globais administrados pelo Administrador Geral.
- Alterar o tamanho-alvo afeta imediatamente o grupo que está aberto: aumentar mantém o grupo aberto até atingir o novo alvo; diminuir fecha o grupo quando a quantidade real de cupons já atingir ou superar o novo alvo.
- Nenhum cupom emitido pode ser apagado, duplicado, transferido para outro grupo ou omitido do sorteio por causa de uma alteração de configuração.
- A quantidade real de cupons persistidos no banco é a fonte de verdade. Divergências no contador bloqueiam novas emissões e alterações até uma reconciliação segura.
- A reconciliação corrige somente o contador; não move nem exclui cupons e não pode ser executada quando o sorteio já estiver devido.
- O fechamento do grupo, a apuração do prêmio, a seleção dos ganhadores e a abertura do próximo grupo são tratados atomicamente.
- A emissão e os pagamentos devem manter idempotência, isolamento transacional e conciliação com o provedor.

## Documentação de referência

- [Caderno funcional da Plataforma de Benefícios](docs/IDEIAS_PLATAFORMA_BENEFICIOS.md) — decisões atuais e histórico de evolução.
- [Arquitetura atual](ARCHITECTURE.md) — áreas, serviços e limites do legado.
- [Auditoria de adaptação do sistema legado](docs/AUDIT_LEGACY_REVIEW.md) — achados, correções e pendências.
- [Auditoria de prontidão para operação](docs/PLATFORM_GO_LIVE_AUDIT.md) — bloqueios e validações antes de operação real.

Documentos do produto numérico anterior foram mantidos para rastreabilidade histórica. Eles não são especificações operacionais e não autorizam reativar o sistema numérico.

## Desenvolvimento e operação

- Não remover migrations nem registros históricos sem análise de compatibilidade e autorização.
- Não publicar, fazer deploy, alterar dados de produção ou executar migrações em produção sem autorização expressa.
- Não gerar APK antes da conclusão da plataforma e da validação do fluxo de impressão.
- Validar Prisma, TypeScript, testes, lint, migrações PostgreSQL descartáveis e build antes de integrar alterações.
