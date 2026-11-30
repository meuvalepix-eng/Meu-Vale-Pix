# Auditoria de prontidão para operação — Meu Vale Pix

Atualizado em 2026-11-30. Documento de acompanhamento da branch `work/benefits-platform-cleanup`.

## Estado comprovado nesta revisão

- O workflow de qualidade e o workflow de compilação Kotlin concluíram com sucesso no commit `8dbe393f922191c31973a58d14310d0a3fec9448`.
- O workflow Android de qualidade compila Kotlin, mas não empacota APK.
- O fluxo manual `.github/workflows/build-unified-apk.yml` produz APK `debug` para teste; não é release assinado para distribuição.
- O manifesto Android declara Bluetooth clássico e a permissão `BLUETOOTH_CONNECT` para Android 12 ou superior. A aplicação lista impressoras pareadas, não faz descoberta Bluetooth.
- A inicialização do APK abre `/cashier-app-login`; o login rejeita perfis diferentes de `CASHIER`, verifica status ativo da loja e cria sessão de 12 horas.
- A documentação Android foi alinhada para explicar que a permissão Bluetooth é solicitada ao abrir a configuração da impressora, não no início do login.
- Nenhum APK foi gerado nesta revisão; nenhum dispositivo físico ou impressora foi homologado.

## Bloqueadores antes de operação real

### 1. Enquadramento jurídico — bloqueador absoluto

O modelo envolve compras, emissão de cupons, sorteio e prêmio em dinheiro/Pix. A classificação jurídica e o formato permitido precisam ser avaliados por advogado brasileiro especializado e, se aplicável, pela autoridade competente. A regulamentação de promoções comerciais pode exigir autorização prévia e restringir a entrega de prêmios em dinheiro/Pix. Não ativar sorteios reais, cobranças comerciais associadas ou transferências de prêmios antes de obter orientação formal sobre o enquadramento específico do produto.

### 2. Identidade e vínculo da maquininha — decisão de produto e segurança pendente

O login autentica um usuário com papel `CASHIER` e vínculo a uma loja. O modelo Prisma inspecionado não contém entidade persistente de dispositivo/terminal nem vínculo de sessão a uma maquininha física. Assim, o código auditado comprova isolamento por usuário/perfil/loja, mas não comprova que uma conta esteja vinculada a um único aparelho ou terminal cadastrado.

Antes da operação, decidir se uma loja poderá usar várias maquininhas e se cada uma terá cadastro, aprovação, revogação e identificação próprios. Só então especificar e implementar pareamento/registro de dispositivo, trilha de auditoria e política de troca de aparelho. Não presumir que o endereço MAC da impressora seja identidade confiável da maquininha.

### 3. Homologação física do Android e impressão

Executar APK de teste em aparelhos Android reais, incluindo:
- login, logout, expiração e revogação de sessão;
- câmera e leitura de QR Code;
- pareamento, reconexão e perda de conexão Bluetooth;
- impressoras térmicas reais de 58 mm e, se suportadas comercialmente, 80 mm;
- impressão de cupom e das duas vias de comprovante;
- falha de papel, desligamento da impressora, repetição e confirmação do evento de impressão.

A compilação Kotlin no CI não substitui esses testes. Gerar APK `release` assinado e configurar política de distribuição somente depois da homologação e autorização de lançamento.

### 4. Asaas e operação financeira

Executar testes completos no Sandbox para cobrança de loja, webhooks, reconciliação, transferências simuladas, falhas, eventos duplicados/atrasados e retomada após indisponibilidade. Conferir os valores, referências, destinatários e estados canônicos no provedor. Não usar credenciais de produção nem enviar transferências reais durante homologação.

### 5. Infraestrutura de produção

Antes de publicar:
- confirmar domínio e HTTPS;
- revisar variáveis e secrets obrigatórios no ambiente real;
- validar banco novo e cadeia completa de migrations em ambiente descartável;
- testar backup e restauração;
- configurar monitoramento, alertas e procedimento de incidente;
- executar checklist de deploy e rollback;
- obter autorização explícita antes de migration ou deploy em produção.

## Estado da entrega

**Parcial — pipeline automatizado aprovado; homologação jurídica, Sandbox, hardware e infraestrutura de produção pendentes.**

Este documento registra evidências e pendências. Não autoriza deploy, alteração de DNS/secrets, migration em banco real, emissão comercial, sorteio real ou movimentação financeira.
