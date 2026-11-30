# Especificação funcional vigente — Meu Vale Pix

> **Documento operacional atual — 29/11/2026.** Esta especificação substitui as decisões anteriores de fila única ou exclusivamente por loja. O texto anterior foi preservado em [arquivo histórico](archive/IDEIAS_PLATAFORMA_BENEFICIOS_HISTORICO.md).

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

- Comissão da plataforma: uma taxa única por loja, definida pelo Administrador Geral e aplicada a todas as compras da loja.
- Não existe valor mínimo configurável por loja; a emissão começa em R$ 1,00.
- Quantidade de cupons por lote.
- Quantidade de ganhadores por lote, entre 1 e o tamanho do lote.
- Limite de cupons com saldo positivo pendente de cobrança por ciclo.

Não existe aprovação prévia obrigatória de combinações econômicas. A configuração é direta, mas não irrestrita: a API valida limites e coerência e registra os valores anteriores/novos, autor e data da alteração.

### Quando as alterações passam a valer

- Comissão por loja: a taxa atualizada aplica-se somente aos cupons emitidos depois da alteração.
- Tamanho do lote e número de ganhadores: aplicam-se ao próximo lote criado pela loja.
- Lotes abertos e cupons emitidos preservam o snapshot de regras vigente no momento de sua criação/emissão.
- Uma loja não altera as regras de outra.

### Comissão arredondada para zero

A comissão é calculada em centavos. Se a taxa de um cupom arredondar para zero centavo, esse cupom não gera saldo a cobrar e não consome vagas do contador financeiro de cupons pendentes. Somente cupons com valor positivo devido à plataforma entram na cobrança.

## 4. Modalidades de sorteio e formação dos lotes

Cada loja escolhe no cadastro, com confirmação do proprietário, uma das duas modalidades:

- **Sorteio exclusivo da loja:** mantém a fila própria. Somente cupons daquela loja formam seus lotes e participam de seus sorteios.
- **Sorteio geral compartilhado:** os cupons da loja entram na fila comum de todas as lojas que também escolheram essa modalidade. O lote pode ser completado por vendas de estabelecimentos diferentes; nenhuma loja precisa atingir sozinha a quantidade configurada.

Regras operacionais comuns:

- A modalidade é configurada pelo Administrador Geral no cadastro/edição da loja e deve ser registrada em auditoria.
- Todas as maquininhas de uma loja seguem a modalidade vigente da loja.
- Cupons de lojas exclusivas nunca se misturam com cupons da fila compartilhada.
- Cada cupom preserva sua loja de origem, operador, valor, comissão e modalidade/grupo de sorteio no momento da emissão.
- A mudança de modalidade não move cupons já emitidos nem altera lotes abertos. Ela vale somente para novos cupons, a partir do próximo lote compatível; lotes em andamento terminam com os participantes e regras originais.
- O fechamento do lote é transacional. No modo exclusivo, a contagem é por loja; no modo compartilhado, a contagem é global entre as lojas participantes. Para o modo compartilhado, a implementação deve recuperar e adaptar o fluxo global que já existiu no projeto (histórico Git, commit `72afbe65510eed72a88dc60407cee1f696c45ca1`), em vez de criar um mecanismo paralelo do zero. Esse fluxo já fazia reserva atômica de vaga, fechamento do lote, sorteio e abertura do lote seguinte com snapshot da regra.
- O servidor escolhe a quantidade configurada de ganhadores, sem repetição de cupom, e grava o resultado e o snapshot das regras.
- **A plataforma é sempre a responsável financeira pelo pagamento integral do prêmio**, tanto nos sorteios exclusivos quanto no sorteio geral compartilhado. A loja não paga o prêmio nem assume responsabilidade financeira por ele. A comissão de cada cupom é a contribuição da loja à plataforma e permanece vinculada à loja/cupom de origem. No sorteio geral, o lote e a apuração são comuns, mas cada cupom preserva sua loja de origem para atendimento e resgate.
- A emissão é idempotente: repetir uma solicitação por falha de rede não cria cupom duplicado.
- A concorrência deve ser serializada por fila/grupo, sem bloquear desnecessariamente filas independentes.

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
- Consultar prêmios pendentes de resgate na loja de origem e prêmios expirados, mantendo a plataforma como responsável pelo custeio.

O saque administrativo de prêmio expirado é separado do resgate feito pela maquininha e deve gerar comprovante digital e auditoria.

## 8. Administrador Geral

O painel geral deve permitir:

- Cadastro, edição, ativação e bloqueio de lojas.
- Configuração da modalidade de sorteio de cada loja (exclusivo ou geral compartilhado), percentual único de comissão, tamanho de lote, quantidade de ganhadores e limite financeiro por loja.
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

- A plataforma é a única responsável financeira pelo prêmio e realiza o pagamento integral. A loja não desembolsa o prêmio.
- O cliente comparece à loja de origem do cupom premiado. A maquininha da própria loja valida o cupom e inicia o fluxo autorizado de recebimento/saque.
- A loja recebe o cliente e opera a maquininha; isso não transforma a loja em pagadora nem altera a origem dos recursos do prêmio.
- A comissão por cupom é uma obrigação separada da loja perante a plataforma e não é uma contribuição específica para aquele ganhador.
- O pagamento é reservado com referência externa única e idempotência.
- O sistema consulta o estado canônico do Asaas e só marca como pago após confirmação.
- Webhook e worker de reconciliação são complementares.
- Uma transferência em estado incerto não pode ser repetida sem conciliação.
- Falha definitiva exige fluxo administrativo seguro de revisão/reprocessamento; não deve ser resolvida criando uma segunda transferência às cegas.

## 10. Prazo de resgate

- O consumidor tem 30 dias corridos após a conclusão do lote para comparecer à loja de origem do cupom e solicitar o resgate.
- A loja de origem é o ponto de atendimento e validação do cupom; ela não é a pagadora do prêmio.
- O prêmio é custeado e pago pela plataforma. A maquininha autorizada da loja registra a solicitação, valida o cupom e encaminha a operação de recebimento conforme o fluxo de saque definido.
- Ao vencer o prazo sem resgate, aplica-se a regra de destinação do prêmio expirado, sem transferir à loja a obrigação de financiar o prêmio.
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
## 11.1 Modalidade de sorteio por loja

O proprietário escolhe, durante o cadastro ou alteração da loja, se deseja participar somente dos sorteios próprios ou integrar a fila geral compartilhada. A decisão fica registrada no cadastro e na auditoria do Administrador Geral. A troca vale apenas para novas emissões; cupons e lotes existentes preservam o grupo original. Lojas exclusivas nunca compartilham lotes com lojas participantes do grupo geral. No sorteio geral, os cupons são reunidos em lotes comuns, mas cada um mantém a loja de origem. A plataforma paga integralmente o prêmio; a loja de origem é apenas o local de atendimento, validação e operação do resgate pela maquininha. A comissão de cada cupom é cobrada da respectiva loja conforme sua taxa configurada. A base técnica do fluxo compartilhado deve ser recuperada do histórico do próprio projeto (commit `72afbe65510eed72a88dc60407cee1f696c45ca1`), que continha a fila única antes da separação por loja.

## 11.2 Comissão individual por loja

O Administrador Geral configura um único percentual para cada loja, entre 0,01% e 100%, com até duas casas decimais. Essa mesma taxa é aplicada a todas as compras daquela loja a partir de R$ 1,00, sem limite máximo e sem faixas progressivas. O servidor lê o percentual salvo na loja e grava a taxa e o valor calculado em cada cupom. Alterações futuras afetam apenas novas emissões. A auditoria registra cada alteração da configuração da loja.
