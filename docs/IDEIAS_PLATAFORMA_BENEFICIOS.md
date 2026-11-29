# Especificação funcional vigente — Meu Vale Pix

> **Documento operacional atual — 29/11/2026.** Esta especificação substitui as decisões antigas de fila global, lotes misturando lojas e aprovação econômica obrigatória. O texto anterior foi preservado em [arquivo histórico](archive/IDEIAS_PLATAFORMA_BENEFICIOS_HISTORICO.md).

## 1. Objetivo

O Meu Vale Pix é uma plataforma de benefícios promocionais para estabelecimentos comerciais. A loja informa o valor da compra, emite um cupom individual com QR Code e entrega o comprovante ao consumidor. O consumidor consulta o cupom publicamente pelo QR Code, sem cadastro.

Não existem apostas numéricas, carteira de jogador, rodadas numéricas, perfil de jogador ou área de cambista no produto ativo.

## 2. Áreas, perfis e responsabilidades

| Área | Perfil | Responsabilidades |
|---|---|---|
| Administrador Geral | ADMIN | Cadastrar, editar, ativar e bloquear lojas; configurar regras econômicas; consultar indicadores e cupons de toda a plataforma |
| Administrador da Loja | STORE_ADMIN | Administrar somente a própria loja, acessos operacionais, maquininhas, chave Pix, cobranças e histórico |
| Maquininha | CASHIER | Registrar compra, emitir/imprimir cupom, ler QR Code e executar saque de prêmio para loja ou cliente |
| Consumidor | Público | Consultar cupom e resultado pelo QR Code, sem criar conta |

A estrutura antiga não possui perfil CAMPER/CAMPISTA. O perfil PLAYER é legado e não deve ser reaproveitado. STORE_ADMIN é o administrador da loja. CASHIER é o acesso operacional individual de cada maquininha/operador.

## 3. Regras econômicas

O Administrador Geral pode configurar livremente cada loja, sempre com validação no servidor e auditoria:

- Comissão da plataforma: nove faixas progressivas fixas, de **10% a 2%**, definidas globalmente pelo Administrador Geral e compartilhadas por todas as lojas.
- Não existe valor mínimo configurável por loja; a emissão começa em R$ 1,00.
- Quantidade de cupons por lote.
- Quantidade de ganhadores por lote, entre 1 e o tamanho do lote.
- Limite de cupons com saldo positivo pendente de cobrança por ciclo.

Não existe aprovação prévia obrigatória de combinações econômicas. A configuração é direta, mas não irrestrita: a API valida limites e coerência e registra os valores anteriores/novos, autor e data da alteração.

### Quando as alterações passam a valer

- Comissão global: aplica-se aos cupons emitidos depois da alteração.
- Tamanho do lote e número de ganhadores: aplicam-se ao próximo lote criado pela loja.
- Lotes abertos e cupons emitidos preservam o snapshot de regras vigente no momento de sua criação/emissão.
- Uma loja não altera as regras de outra.

### Comissão arredondada para zero

A comissão é calculada em centavos. Se a taxa de um cupom arredondar para zero centavo, esse cupom não gera saldo a cobrar e não consome vagas do contador financeiro de cupons pendentes. Somente cupons com valor positivo devido à plataforma entram na cobrança.

## 4. Lotes e filas por loja

- Cada loja possui fila, contador e lotes independentes.
- Todas as maquininhas da mesma loja compartilham a fila e a configuração daquela loja.
- Cupons de lojas diferentes nunca entram no mesmo lote.
- O fechamento do lote é transacional e ocorre quando a quantidade configurada de cupons daquela loja é atingida.
- O servidor escolhe a quantidade configurada de ganhadores, sem repetição de cupom.
- O prêmio por ganhador é calculado com base na média das compras do lote, conforme a regra gravada no snapshot do lote.
- A emissão é idempotente: repetir uma solicitação por falha de rede não cria cupom duplicado.
- A concorrência é serializada dentro da loja, sem bloquear desnecessariamente outras lojas.

## 5. Maquininha — experiência operacional obrigatória

A maquininha é uma ferramenta de operação, não um painel administrativo.

### Tela inicial

- Tela cheia, ocupando a área útil do aparelho.
- Valor da compra em destaque.
- Teclado numérico com botões grandes e proporcionais à tela.
- Botão **OK** para confirmar a compra, emitir o cupom e imprimir o QR Code.
- Botão **LER QR CODE** para abrir a câmera e escanear o cupom.
- Sem menus, gráficos, histórico, atalhos administrativos ou blocos de explicação.
- Texto mínimo, apenas rótulos indispensáveis à operação.

### Emissão

1. Operador digita o valor integral da compra.
2. Toca em OK.
3. O servidor valida valor mínimo, regra da loja, limite financeiro, idempotência e posição no lote.
4. O cupom é emitido e o QR Code é enviado à impressora térmica Bluetooth pelo método nativo do APK.
5. Após impressão bem-sucedida, a tela retorna ao teclado de valor. Deve ser possível reimprimir o cupom quando a operação exigir.

### Leitura e saque de prêmio

1. Operador toca em LER QR CODE.
2. A câmera escaneia o QR Code e consulta o cupom no servidor.
3. Se o cupom não for premiado, estiver aguardando ou já tiver sido resgatado, a tela mostra o resultado e permite voltar.
4. Se o prêmio estiver disponível, aparecem exatamente duas ações:
   - **SAQUE PARA A LOJA** — transferência Pix do prêmio para a chave validada da loja emissora.
   - **SAQUE PARA O CLIENTE** — transferência Pix para a chave informada pelo consumidor.
5. O saque só é considerado concluído após confirmação definitiva do provedor Pix.
6. O comprovante digital/físico é gerado conforme o fluxo autorizado. Depois da confirmação e impressão do comprovante, a maquininha retorna à tela inicial.

A configuração da impressora pode ficar acessível na tela de login da maquininha; não deve ocupar espaço nem abrir menu na tela operacional principal.

## 6. Consumidor e consulta pública

- Consumidor não cria conta, não faz aposta e não informa telefone, e-mail ou dados pessoais para consultar o cupom.
- A consulta é somente leitura e ocorre pelo QR Code ou código público do cupom.
- A página mostra situação, loja emissora, grupo e valor do prêmio quando aplicável.
- O resgate não é iniciado pelo celular do consumidor; é realizado na maquininha autorizada.

## 7. Administrador da Loja

O administrador da loja tem acesso somente aos dados do próprio estabelecimento e pode:

- Cadastrar e bloquear/reativar acessos operacionais conforme permissões disponíveis.
- Gerenciar maquininhas e seus usuários.
- Consultar cupons, lotes, resultados, resgates e histórico.
- Gerar e acompanhar cobranças Pix da própria loja.
- Administrar a chave Pix do estabelecimento conforme validação exigida.
- Consultar prêmios que, após 30 dias sem resgate pelo consumidor, se tornem disponíveis exclusivamente à loja emissora.

O saque administrativo de prêmio expirado é separado do resgate feito pela maquininha e deve gerar comprovante digital e auditoria.

## 8. Administrador Geral

O painel geral deve permitir:

- Cadastro, edição, ativação e bloqueio de lojas.
- Configuração global dos percentuais por faixa de compra, além de lote, ganhadores e limite financeiro por loja.
- Indicadores globais de cupons emitidos, premiados, pendentes, pagos/resgatados e expirados.
- Consulta individual paginada de cupons por código, loja e situação.
- Identificação de cupons próximos do fim do prazo de resgate e de pagamentos com falha.
- Auditoria das alterações administrativas.

Bloquear uma loja deve encerrar as sessões dos usuários vinculados e impedir novas operações. Os registros históricos da loja permanecem consultáveis pelo Administrador Geral.

## 9. Cobranças da loja e pagamentos de prêmios

São fluxos financeiros separados.

### Cobrança da loja

- A loja pode gerar cobrança Pix antes de atingir o limite financeiro.
- Cada cobrança inclui somente cupons com taxa positiva e ainda não quitados.
- A confirmação do provedor quita apenas os cupons vinculados àquela cobrança.
- QR Code estático novo não recebe expiração artificial de 30 minutos.
- Se a criação da cobrança ficar incerta, não se deve criar outra cobrança automaticamente sem conciliação por referência externa, para evitar duplicidade.
- Quando a cobrança estiver em estado incerto e sem QR Code disponível, a interface deve informar que está em conciliação e não orientar o operador a repetir a criação.

### Pagamento de prêmio

- O pagamento é reservado com referência externa única e idempotência.
- O sistema consulta o estado canônico do Asaas e só marca como pago após confirmação.
- Webhook e worker de reconciliação são complementares.
- Uma transferência em estado incerto não pode ser repetida sem conciliação.
- Falha definitiva exige fluxo administrativo seguro de revisão/reprocessamento; não deve ser resolvida criando uma segunda transferência às cegas.

## 10. Prazo de resgate

- O consumidor tem 30 dias corridos após a conclusão do lote para resgatar o prêmio na loja emissora.
- Ao vencer o prazo sem pagamento/resgate, o direito passa à loja emissora.
- A rotina de manutenção só pode expirar cupons promocionais; não pode criar, fechar ou sortear rodadas numéricas.
- A expiração e o eventual saque pela loja devem ser auditáveis e não podem apagar o cupom.

## 11. Segurança, banco novo e legado

- A implantação será feita em um **banco PostgreSQL novo e vazio**. Não haverá importação nem preservação de dados do sistema numérico anterior.
- O schema Prisma e a migration inicial devem conter somente modelos, enums, índices e relações usados pela Plataforma de Benefícios. Remover os modelos antigos de jogador, apostas, rodadas, compras numéricas, carteira, saques numéricos, liquidação de cambistas, pagamentos antigos e impressão antiga, depois de confirmar que o código ativo não depende deles.
- Substituir a cadeia de migrations herdada por uma **migration baseline limpa**, gerada a partir do schema final da Plataforma de Benefícios. O banco vazio deve ser criado com `prisma migrate deploy`, sem exigir banco anterior, dados de bootstrap antigos ou migrações manuais.
- Não manter tabelas vazias apenas para preservar compatibilidade com o produto anterior. A antiga cadeia de migrations pode ficar apenas no histórico do Git, fora do diretório operacional `prisma/migrations`.
- Isso não elimina o histórico próprio da nova plataforma: cupons, lotes, pagamentos, resgates, comprovantes e eventos de auditoria continuam necessários ao funcionamento, à conciliação e à segurança do Meu Vale Pix.
- APIs atuais devem validar papel, loja, sessão, origem e propriedade dos registros.
- A emissão e os pagamentos devem manter idempotência e transações adequadas à concorrência.
- O identificador do usuário operacional deve acompanhar cada cupom; a identificação persistente do dispositivo físico deve ser adicionada quando definida sem comprometer a segurança.
- Código antigo de apostas, jogador, cambista, rodadas, carteira, saques numéricos, recibos SQ e Mercado Pago não faz parte da aplicação ativa.
- Documentos antigos estão em histórico e não são especificação operacional.
## 11.1 Comissão global progressiva por compra

A comissão do aplicativo é uma configuração global no Administrador Geral, compartilhada por todas as lojas. O cadastro e a edição das lojas não possuem percentual individual nem valor mínimo de compra. As nove faixas são fixas: R$ 1,00–R$ 20,00 (10%); acima de R$ 20,00–R$ 50,00 (9%); acima de R$ 50,00–R$ 100,00 (8%); acima de R$ 100,00–R$ 200,00 (7%); acima de R$ 200,00–R$ 400,00 (6%); acima de R$ 400,00–R$ 600,00 (5%); acima de R$ 600,00–R$ 800,00 (4%); acima de R$ 800,00–R$ 1.000,00 (3%); e acima de R$ 1.000,00 sem limite máximo (2%). Cada percentual é editável, e a tabela precisa estar completa antes da emissão. A partir de R$ 1,00, o servidor escolhe a faixa e grava a alíquota e o valor da comissão no cupom. Alterações futuras só valem para novas emissões. A auditoria registra cada mudança. Colunas antigas de comissão por loja e mínimo permanecem apenas para preservar dados e compatibilidade, sem efeito na regra atual.

## 12. Critérios de entrega

Antes da conclusão:

- Prisma validate/generate.
- TypeScript, testes unitários e de rotas, lint.
- Migrations em PostgreSQL descartável.
- Testes de integração de emissão, idempotência, várias maquininhas na mesma loja e lojas diferentes em paralelo.
- Testes de conciliação de cobrança e transferência Asaas.
- Build de produção.
- Compilação Android e teste real de câmera, Bluetooth, impressão do cupom QR e comprovante de saque em impressora térmica.
- Auditoria final das telas, textos e links para garantir que nenhuma função numérica antiga continue acessível.

Nenhum deploy, alteração em produção ou APK final deve ocorrer antes da validação e autorização expressa.
