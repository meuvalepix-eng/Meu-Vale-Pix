# Auditoria de adaptação — legado numérico para Plataforma de Benefícios

Data: 29/11/2026  
Branch de trabalho: work/benefits-platform-cleanup  
Escopo: autenticação, rotas, scheduler, páginas, administração, maquininha, impressão, domínio de cupons, documentação e preservação do banco.

## Contexto

A plataforma atual nasceu de uma estrutura anterior de jogo numérico. O reaproveitamento técnico é aceitável quando existe função real no produto novo; reaproveitar telas, permissões e rotas numéricas apenas por conveniência não é. A auditoria separa o que deve ser mantido como histórico do que deve ser retirado da operação.

## Mapeamento de áreas aprovado

| Área atual | Perfil | Destino |
|---|---|---|
| Administrador geral | ADMIN | Administração global, lojas, parâmetros econômicos e consulta global de cupons |
| Administrador da loja | STORE_ADMIN | Administração isolada do estabelecimento e dos acessos operacionais |
| Maquininha | CASHIER | Tela operacional de emissão, impressão, leitura de QR Code e saque |
| Consumidor | Público | Consulta de cupom por QR Code, sem cadastro |

Não existe perfil CAMPER/CAMPISTA no enum atual. O perfil CASHIER é o acesso operacional das maquininhas; STORE_ADMIN já é o perfil correto para o administrador da loja. PLAYER é legado do produto numérico e não deve ser reaproveitado como administrador de loja.

## Vestígios antigos encontrados e tratamento

### 1. Área do jogador e cadastro público

**Achado:** /player ainda apresentava aposta numérica, carteira, histórico e resultados. /api/auth/register ainda criava usuários PLAYER. O login aceitava esse perfil e sessões antigas podiam continuar sendo usadas.

**Correção aplicada nesta branch:**
- /player redireciona para /login.
- cadastro público retorna HTTP 410 e orienta o consumidor a consultar o cupom pelo QR Code.
- login rejeita o perfil PLAYER.
- getSessionUser não reconhece sessões de PLAYER como sessão ativa.

**Preservação:** registros User, enum PLAYER, compras, apostas, resultados e migrations antigas não foram apagados.

### 2. APIs do jogo numérico

**Achado:** APIs de jogador, compras numéricas, prêmios de cambista, rodadas, saques, impressão antiga e operações administrativas do jogo continuavam no repositório.

**Correção aplicada nesta branch:**
- src/proxy.ts mantém respostas HTTP 410 para prefixos legados, incluindo APIs de player, compras, prêmios, rodadas, saques, impressão e consulta de recibos numéricos.
- foram removidos 61 arquivos de rotas/testes numéricos antigos, mais os handlers/testes de integração Mercado Pago que pertenciam ao sistema anterior;
- a API global antiga de configuração de sorteio foi removida;
- a página /consulta, que procurava recibos SQ e resultados numéricos, foi redirecionada para a página inicial.

**Preservação:** os modelos, enums, tabelas, colunas e migrations do sistema anterior continuam preservados. O proxy mantém a resposta explícita 410 para os caminhos de API desativados.

### 3. Scheduler numérico

**Achado:** o worker de manutenção criava, abria, fechava e sorteava rodadas numéricas, alocava compras antigas e liquidava prêmios numéricos, apesar de o produto atual usar grupos independentes por loja.

**Correção aplicada nesta branch:**
- o endpoint interno foi simplificado para manter somente a expiração dos cupons promocionais após 30 dias, transferindo o direito de resgate à loja emissora quando não existe pagamento reservado.
- a rotina preserva transação serializável e evento de auditoria.

**Preservação:** rodadas, compras e prêmios históricos permanecem no banco. Também foram removidos os serviços de domínio e testes sem uso de números, compras, rodadas, saques, liquidação numérica e Mercado Pago. A implementação de cupons e a integração Asaas foram mantidas.

### 4. Regras econômicas e lotes

**Achado:** a tela e a documentação herdadas misturavam comissão individual por loja, uma tabela global e aprovação econômica obrigatória. Essas regras não correspondiam à decisão atual do produto.

**Decisões confirmadas pelo responsável do produto:**
- a comissão da plataforma é global e compartilhada por todas as lojas;
- existem sete faixas fixas de valor de compra: R$ 1,00–R$ 20,00; acima de R$ 20,00–R$ 50,00; acima de R$ 50,00–R$ 100,00; acima de R$ 100,00–R$ 200,00; acima de R$ 200,00–R$ 400,00; acima de R$ 400,00–R$ 1.000,00; e acima de R$ 1.000,00 sem teto;
- somente os limites das sete faixas estão definidos. **Nenhum percentual foi definido pelo responsável do produto**; todos os percentuais usados em testes são dados fictícios e temporários de teste;
- o Administrador Geral será o único responsável por cadastrar os sete percentuais reais, quando forem informados/decididos;
- cadastro e configuração de loja não incluem percentual de comissão nem valor mínimo de compra;
- a emissão aceita compra a partir de R$ 1,00 e fica bloqueada enquanto a tabela global não estiver integralmente configurada;
- lote e quantidade de ganhadores são parâmetros operacionais por loja, independentes da comissão global.

**Correções aplicadas nesta branch:**
- a tela e a API do Administrador Geral apresentam as sete faixas globais e exigem o preenchimento integral antes de salvar;
- os percentuais começam vazios quando ainda não existe configuração global;
- a emissão valida a configuração global e bloqueia cupons reais enquanto ela estiver ausente ou inválida;
- cada cupom grava o percentual e o valor calculados no momento da emissão;
- os antigos campos de comissão e compra mínima por loja não participam do cálculo de emissão;
- os testes de integração usam taxas fictícias no banco de testes e restauram a configuração anterior ao final;
- não existe aprovação prévia obrigatória de combinações econômicas.

### 5. Contagem de cupons com comissão arredondada para zero

**Achado:** a emissão incrementa o contador de cobrança somente quando existe valor efetivamente devido. Com comissão de 0,01% e compra muito pequena, a taxa pode arredondar para zero centavo.

**Conclusão da revisão:** esse comportamento é coerente com o conceito de cupons ainda não quitados: sem saldo devido, não existe cobrança pendente nem vaga financeira a reservar. A regra foi mantida, e foi acrescentado teste PostgreSQL para confirmar que cupons com taxa zero não consomem o limite, enquanto cupons com taxa positiva consomem e liberam a vaga somente após a cobrança ser paga.

**Correção adicional aplicada nesta branch:**
- teste de integração para várias maquininhas concorrendo pelas últimas vagas de cobrança do mesmo estabelecimento.

### 6. Consulta global de cupons

**Achado:** o painel mostrava indicadores agregados, mas não oferecia pesquisa individual completa por cupom e estado.

**Correção aplicada nesta branch:**
- criada API administrativa paginada para consultar cupons por código e situação;
- criado monitor global com loja, grupo, valor de compra, referência do prêmio, prazo, estado do pagamento e indicação de pagamentos com falha;
- prêmios com pagamento FAILED passam a compor a métrica de pendências;
- criada API e tela de histórico da loja com consulta paginada de cupons, grupos, resultados, operador, pagamentos e resgates.

**Pendente:** a operação administrativa de recuperação/reprocessamento de pagamentos definitivamente falhos ainda precisa de desenho e testes específicos; não se deve disparar outra transferência sem conciliar o estado canônico no provedor.

### 7. Interface da maquininha e impressão

**Achado:** a tela da maquininha tinha formulários e explicações longas, e o botão de impressão do cupom chamava window.print(). A ponte Android existente imprimia comprovantes de pagamento, não o cupom QR recém-emitido.

**Correção aplicada nesta branch:**
- componentes antigos de aposta, carteira, histórico numérico, recibo de aposta, liquidação e painel de cambista foram removidos;
- criada área de trabalho de tela cheia para CASHIER, sem menu administrativo;
- teclado numérico de botões grandes, valor em destaque, OK para emitir e botão de leitura do QR Code;
- depois da leitura, as duas opções são apresentadas como “Saque para a loja” e “Saque para o cliente”;
- após confirmação do pagamento, a interface retorna à tela inicial;
- criada rotina Kotlin para renderizar o QR Code do cupom em bitmap térmico e método AndroidPrinter.imprimirCupomJson, separado da impressão dos comprovantes de pagamento;
- após impressão bem-sucedida do cupom no APK, a tela volta ao teclado de valor.

**Correção adicional:** o componente antigo de impressão de recibos de apostas, a tela de configuração Bluetooth ligada às rotas antigas e os módulos TypeScript de print-job numérico foram removidos. A impressão de comprovantes do cupom continua no fluxo Android nativo atual.

**Validação já executada:** o workflow 46321162238 aprovou a compilação Kotlin Android sem empacotar APK. A validação física com impressora térmica 58 mm continua pendente. Nenhum APK foi gerado nesta etapa.

### 8. Documentação antiga

**Achado:** README, ARCHITECTURE.md e BRANCH-STATUS.md descreviam o sistema numérico ou estavam desatualizados; o caderno funcional misturava regras globais antigas e regras atuais por loja.

**Correção aplicada nesta branch:**
- README e ARCHITECTURE.md reescritos para descrever as áreas atuais;
- BRANCH-STATUS.md atualizado;
- caderno funcional recebeu decisões consolidadas e marcação explícita de regras globais/aprovação de 2% como obsoletas.

**Pendente:** classificar individualmente todos os documentos restantes em current, historical ou obsolete e atualizar os links/avisos do índice. Os documentos técnicos antigos não devem ser apagados enquanto servirem de rastreabilidade das migrations e do comportamento histórico.

### 9. Perfis herdados e nomenclatura

**Achado:** a estrutura atual não possui perfil CAMPER/CAMPISTA. O enum possui PLAYER, CASHIER, ADMIN e STORE_ADMIN. A antiga tela de cambista foi substituída na operação por CASHIER/maquininha; STORE_ADMIN já é o perfil do administrador da loja.

**Correção aplicada:** o fluxo operacional novo usa CASHIER; o administrador da loja usa STORE_ADMIN; não foi criado um perfil novo de cambista nem reutilizado PLAYER para outro propósito. Os nomes de login foram ajustados para “maquininha” e “operação” em vez de “cambista”.

## Pontos que chamaram atenção e continuam exigindo correção

1. **Cobrança Pix da loja com resposta incerta:** os novos QR Codes estáticos não expiram após 30 minutos, e a conciliação procura pagamentos por referência externa. A documentação atual do Asaas descreve a criação do QR estático e a consulta dos pagamentos recebidos por `pixQrCodeId`, mas não documenta uma operação de leitura/listagem do QR estático por `externalReference`. Se o Asaas criou o QR e a resposta se perdeu antes de salvar o ID/payload, a aplicação não consegue reconstruir o QR não pago. A cobrança deve permanecer em estado incerto, bloquear uma nova cobrança para a mesma loja e exigir conciliação/manual com o provedor; não criar outro QR automaticamente. A confirmação de pagamento deve continuar sendo feita pelo webhook/consulta canônica do Asaas.
2. **Transferência de prêmio FAILED:** o webhook consulta o estado canônico no Asaas e registra FAILED/CANCELLED; a conciliação automática trata somente PROCESSING/UNKNOWN e não reenvia transferências. A consulta ADMIN de cupons já exibe status e motivo da falha, mas não existe ação administrativa de reprocessamento. Como CouponPayout é único por cupom e as chaves/referências também são únicas, uma nova tentativa exige histórico separado por tentativa, nova idempotência/referência e autorização ADMIN após confirmação canônica terminal. O desenho e os testes obrigatórios foram registrados em `docs/COUPON_PAYOUT_FAILED_REVIEW.md`. Não habilitar reenvio até implementar esse desenho.
3. **Identificação física da maquininha:** a emissão registra usuário operacional e loja, mas a identidade persistente do equipamento ainda precisa ser definida sem prender o APK a uma loja.
4. **Cobertura concorrente:** foram adicionados testes específicos de várias maquininhas da mesma loja disputando as últimas vagas. O workflow 46321162238 aprovou os testes PostgreSQL de integração, incluindo 40 solicitações simultâneas disputando 10 vagas e 1.000 emissões em 20 lojas.
5. **Validação física da impressão:** o Kotlin compilou, mas ainda é necessário testar câmera, Bluetooth, papel 58 mm, impressão do cupom e comprovante de saque em hardware real.
6. **Documentação histórica:** os documentos antigos foram identificados e sinalizados; alguns arquivos técnicos ainda devem ser classificados individualmente antes de qualquer exclusão.

## Limites desta etapa

- Nenhuma migration foi apagada ou executada em produção.
- Nenhum dado histórico foi removido.
- Nenhum deploy ou alteração de infraestrutura foi feito.
- Nenhum APK foi gerado.
- A branch ainda não foi integrada à main.
- O reprocessamento administrativo de prêmios Pix com falha continua não implementado; o desenho seguro está documentado em `docs/COUPON_PAYOUT_FAILED_REVIEW.md`.
