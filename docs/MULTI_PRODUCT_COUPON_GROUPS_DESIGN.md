# Especificação anterior — supersedida

**Status: SUPERSEDIDA pelo módulo dinâmico de eventos, prêmios e filas independentes.**

A decisão anterior de limitar a plataforma a exatamente dois produtos fixos (`PRODUCT_A` e `PRODUCT_B`) não representa mais a especificação funcional vigente para a funcionalidade de eventos.

A referência atual é:

- `docs/EVENTS_PRIZES_INDEPENDENT_QUEUES_DESIGN.md`

A nova arquitetura permite eventos e prêmios dinâmicos, com uma fila independente por prêmio, mantendo a fila geral existente como contexto separado. Não utilizar este documento antigo como base para ampliar a funcionalidade. Os campos e migrations legados de dois produtos só devem ser preservados durante a transição necessária para proteger a fila geral e a compatibilidade existente.

Nenhum código da branch de unificação Meu Vale Pix + Meu Vale Compras faz parte deste escopo.
