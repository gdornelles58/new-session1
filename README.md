# Pedidos de terminais

Aplicativo de pedidos para uma empresa de mangueiras e conexões hidráulicas. O funcionário fotografa a caixinha do terminal, o app lê o código e converte para o código do fornecedor (Multi Conexões), e o pedido fica salvo no grupo da empresa.

- `prototipo/`: versão que roda como artefato do Claude (dados no navegador, cifrados).
- `servidor/`: versão para colocar no ar com Supabase + Netlify, instalável no celular e no computador (PWA). O passo a passo está em `servidor/COMO-COLOCAR-NO-AR.md`.

`servidor/web/config.js` vem com valores de exemplo: cole ali o endereço e a chave pública (anon) do seu Supabase. Nunca coloque neste repositório a chave da Anthropic nem a chave `service_role` do Supabase; elas ficam só nos segredos do Supabase.
