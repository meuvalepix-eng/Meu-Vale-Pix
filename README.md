# Meu Vale Pix — Plataforma de Benefícios

Plataforma promocional para estabelecimentos comerciais. A loja registra o valor integral da compra e emite um cupom individual com QR Code para o consumidor.

O valor da compra fica associado ao cupom e serve de referência para o prêmio. O percentual configurado para a loja calcula separadamente o valor devido à plataforma. Não há apostas por dezenas, centenas ou outras faixas numéricas.

## Documento funcional de referência

O documento de referência deste desenvolvimento é [docs/IDEIAS_PLATAFORMA_BENEFICIOS.md](docs/IDEIAS_PLATAFORMA_BENEFICIOS.md).

A documentação e os fluxos antigos de jogos permanecem isolados como legado e não devem orientar novas funcionalidades da Plataforma de Benefícios. Não misturar regras de apostas, rodadas ou resultados numéricos com cupons. Os grupos de sorteio promocional são independentes por loja; várias maquininhas do mesmo estabelecimento alimentam o mesmo grupo.

O documento registra decisões e pendências; funcionalidades descritas como não aprovadas, não validadas ou ainda pendentes não devem ser consideradas prontas para produção.

## Áreas do produto

- Administração geral: lojas, parâmetros econômicos, regras de lotes e indicadores globais.
- Loja: acompanhamento do estabelecimento, acessos operacionais, cobranças e chave Pix.
- Maquininha: registro do valor da compra, emissão e resgate de cupons.
- Consumidor: consulta do cupom e do resultado por QR Code.

## Desenvolvimento e operação

- Nunca publique credenciais reais ou dados de consumidores.
- Valide o schema Prisma e as migrações antes de qualquer deploy.
- Testes unitários não substituem testes de integração PostgreSQL, concorrência ou carga.
- Não declare capacidade de produção ou de grande escala sem evidências reproduzíveis.
