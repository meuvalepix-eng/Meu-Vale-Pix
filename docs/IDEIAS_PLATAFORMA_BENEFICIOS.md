# Especificação funcional vigente — Meu Vale Pix

> **Documento operacional atual — 29/11/2026.** Esta especificação substitui decisões anteriores de fila única ou exclusivamente por loja. O texto anterior permanece em [arquivo histórico](archive/IDEIAS_PLATAFORMA_BENEFICIOS_HISTORICO.md).

## 1. Objetivo

O Meu Vale Pix é uma plataforma de benefícios promocionais. A loja informa o valor integral da compra, emite um cupom individual com QR Code e entrega o comprovante ao consumidor. O consumidor consulta o cupom publicamente, sem cadastro.

## 2. Áreas e responsabilidades

| Área | Perfil | Responsabilidades |
|---|---|---|
| Administrador Geral | ADMIN | Cadastrar e administrar lojas; escolher modalidade; configurar comissão por loja; configurar a regra global dos lotes compartilhados; definir regras dos lotes individuais; consultar e auditar a plataforma |
| Administrador da Loja | STORE_ADMIN | Administrar acessos operacionais, maquininhas, chave Pix, cobranças e histórico da própria loja |
| Maquininha | CASHIER | Registrar compras, emitir/imprimir cupons, ler QR Code e iniciar o resgate autorizado |
| Consumidor | Público | Consultar cupom e resultado pelo QR Code, sem conta |

## 3. Regras econômicas

O Administrador Geral pode alterar as configurações a qualquer momento, com validação no servidor e auditoria:

- Comissão da plataforma: percentual único por loja, de 0,01% a 100%, aplicado a todas as compras daquela loja a partir de R$ 1,00.
- Modalidade de sorteio da loja: individual ou compartilhada.
- Lote individual: tamanho e quantidade de ganhadores configurados por loja.
- Lote compartilhado: tamanho e quantidade de ganhadores definidos uma única vez em uma tela própria do Administrador Geral, para todas as lojas participantes.
- Limite de cupons com saldo positivo pendente de cobrança por ciclo, configurado por loja.

Não há valor mínimo configurável por loja nem limite máximo de compra. A comissão registrada em cada cupom compõe integralmente a base do rateio. Todo o total das comissões do lote é dividido em partes iguais entre a banca e os ganhadores sorteados. A parcela da plataforma nessa regra é zero. O valor de compra não é usado para calcular o prêmio.

### Quando as alterações passam a valer

- Comissão: somente cupons emitidos depois da alteração usam a nova taxa; cupons existentes preservam seu snapshot.
- Modalidade: somente novas emissões seguem a modalidade nova. Cupons já emitidos e lotes abertos não são movidos.
- Tamanho do lote e quantidade de ganhadores: a alteração vale para o próximo lote criado naquela fila. O lote aberto mantém seu snapshot imutável.
- A configuração compartilhada é global e afeta somente o próximo lote compartilhado; não existe tamanho de lote ou número de ganhadores compartilhados no cadastro individual da loja.
- Alterações são auditadas com valores anteriores e novos, autor e data.

## 4. Modalidades e formação dos lotes

No cadastro da loja, o Administrador Geral registra a escolha confirmada pelo proprietário:

### 4.1 Sorteio individual da loja

- Cada loja possui uma fila exclusiva.
- Somente cupons emitidos por aquela loja entram nos lotes dela.
- O tamanho do lote e a quantidade de ganhadores são definidos no cadastro/edição da própria loja pelo Administrador Geral.
- O Administrador Geral pode alterar essas duas configurações quando quiser; a mudança vale a partir do próximo lote daquela loja.

### 4.2 Sorteio geral compartilhado

- A loja participa exclusivamente da fila geral compartilhada.
- Seus cupons são misturados aos cupons de todas as outras lojas que escolheram a modalidade compartilhada.
- Não há fechamento de lote por loja e não se configuram tamanho ou ganhadores compartilhados no cadastro da loja.
- O tamanho do lote e a quantidade de ganhadores são definidos livremente pelo Administrador Geral em uma tela separada de configuração global. Esses valores não podem ficar fixados no código.
- A emissão compartilhada deve recuperar e adaptar a implementação histórica da fila global existente no commit `72afbe65510eed72a88dc60407cee1f696c45ca1`, preservando reserva atômica de vagas, fechamento, sorteio e criação do lote seguinte.
- Se a regra global ainda não tiver sido configurada pelo Administrador Geral, a emissão compartilhada deve ser recusada com mensagem operacional clara; o servidor não deve inventar ou assumir tamanho/ganhadores.

### 4.3 Regras comuns aos dois modelos

- Cupons individuais nunca entram em lotes compartilhados; cupons compartilhados nunca entram em lotes individuais.
- Cada cupom preserva a loja de origem, operador, valor de compra, comissão e grupo/modalidade no momento da emissão.
- Todas as maquininhas da mesma loja usam a modalidade atual da loja.
- A mudança de modalidade não move cupons emitidos nem altera lotes em andamento.
- O fechamento e o sorteio são transacionais e serializados por fila. Filas individuais independentes não devem bloquear umas às outras.
- O servidor escolhe a quantidade configurada de ganhadores, sem repetir cupom, e grava o resultado e o snapshot da regra.

## 5. Cálculo do prêmio — regra idêntica nos dois modelos

1. O sistema soma as comissões registradas nos cupons do lote, usando o valor já calculado e congelado em cada cupom.
2. Destina 100% desse total ao fundo de rateio, sem retenção prévia de uma parcela pela plataforma.
3. A banca é uma parcela reservada e garantida. Não é cupom, não concorre e nunca entra na lista do sorteio.
4. O fundo é dividido em partes iguais entre a banca e todos os ganhadores sorteados.
5. Cada ganhador recebe o mesmo valor em centavos inteiros. A banca recebe a mesma parcela-base e todos os centavos restantes da divisão.

`valorIndividual = floor(fundoPremiacao / (ganhadoresSorteados + 1))`

`reservaBanca = fundoPremiacao - (valorIndividual × ganhadoresSorteados)`

O `+1` representa a banca reservada, não um concorrente. A seleção aleatória continua escolhendo exclusivamente cupons válidos, sem repetição.

Exemplo: fundo de R$ 100,02 e dois ganhadores sorteados: cada ganhador recebe R$ 33,34; a banca recebe R$ 33,34. Qualquer resíduo de divisão inteira fica com a banca, sem alterar o valor pago aos ganhadores.

A parcela da plataforma nessa regra é zero. O lote grava um snapshot imutável do total de comissões, fundo integral, parcela zero da plataforma, reserva da banca, prêmio individual e versão da regra. A antiga média dos valores de compra e qualquer multiplicador deixam de participar do cálculo.

**Observação de caixa:** a comissão usada na fórmula é a comissão registrada nos cupons. Como a cobrança da loja ocorre em fluxo separado, esse valor pode ainda estar pendente de recebimento. A plataforma precisa manter liquidez para cumprir os prêmios enquanto houver cobranças pendentes; comissão contabilizada não deve ser confundida com dinheiro já conciliado.

Para fechar um lote, o fundo precisa comportar pelo menos R$ 0,01 para cada destinatário (banca + ganhadores sorteados). Se não atingir esse mínimo, a transação não fecha o lote nem emite o último cupom; o Administrador Geral deve revisar a configuração antes de uma nova tentativa. O sistema não cria ganhadores com prêmio zero.


## 6. Maquininha e resgate

- O consumidor comparece à loja de origem do cupom premiado.
- A maquininha autorizada daquela loja valida o cupom e inicia o fluxo de resgate.
- A loja é o ponto de atendimento e validação, não a pagadora do prêmio.
- As opções operacionais existentes são saque para a loja ou saque para o cliente, conforme o fluxo Pix autorizado.
- O saque só é considerado concluído após confirmação definitiva do provedor.
- A impressão do cupom e a impressão do comprovante de pagamento são operações distintas.

## 7. Administrador Geral

O painel geral deve oferecer:

- Cadastro, edição, ativação e bloqueio de lojas.
- Escolha da modalidade individual/compartilhada no cadastro e edição.
- Para lojas individuais: edição do tamanho do lote e da quantidade de ganhadores.
- Para a fila compartilhada: tela global separada para definir e alterar tamanho do lote e quantidade de ganhadores.
- Edição da comissão e do limite financeiro de cada loja.
- Consulta global de cupons, lotes, ganhadores, resgates, cobranças e pagamentos.
- Auditoria de toda alteração administrativa.

A configuração global compartilhada não deve ser replicada nem individualizada no cadastro das lojas participantes.

## 8. Cobranças e pagamentos

Cobrança da loja e pagamento de prêmio são fluxos financeiros separados. A comissão de cada cupom é cobrada da respectiva loja. O prêmio é custeado integralmente pela plataforma. Alterações de comissão não recalculam cupons existentes. Transferências Pix só são baixadas após confirmação confiável do provedor e não podem ser repetidas às cegas em estado incerto.

## 9. Prazo de resgate

O prazo de resgate é de 30 dias corridos após a conclusão do lote. O cliente procura a loja de origem, que valida o cupom pela maquininha. A plataforma continua responsável pelo custeio do prêmio. A expiração e qualquer destinação posterior devem ser auditáveis, sem transferir à loja a obrigação de financiar o prêmio.

## 10. Segurança e manutenção

- A emissão é idempotente.
- A concorrência é serializada por fila.
- APIs validam papel, sessão, loja, origem e propriedade dos registros.
- Snapshots de lote, valor de compra e comissão são imutáveis após emissão/abertura.
- Não executar deploy, migrações em produção, transferências reais ou geração de APK sem autorização expressa.
- Documentos do produto numérico anterior são históricos e não orientam funcionalidades atuais.
