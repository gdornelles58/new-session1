# Pedidos Dorneles 1.1.0

Esta versão reúne as correções de pedidos e a primeira implementação dos recursos de compras, leitura e estoque. Os manifestos em `dist/atualizacao` continuam apontando para a distribuição anterior.

## Ordem de implantação

1. Em uma base de homologação com o esquema original e as migrações 001 e 002, aplicar uma única vez [003_operacao.sql](supabase/migrations/003_operacao.sql). A migração mantém a função antiga de criação para os aplicativos já instalados. A nova interface precisa da coluna `etapa` e da função `registrar_pedido`.
2. Conferir o histórico anterior. Como a versão anterior não registrava etapas, os pedidos existentes começam em **Solicitado**. Até a revisão desses pedidos o número de pendentes inclui registros antigos. O histórico de alterações começa na migração.
3. Implantar [ler-foto](servidor/supabase/functions/ler-foto/index.ts) no mesmo projeto Supabase, usando a configuração de IA existente. A resposta mantém a primeira leitura no formato anterior e traz até 20 etiquetas. Para testar em outra base, ajustar o endereço e a chave pública em `app-src/config.js` e a política de conexão no HTML. Nunca colocar chaves de serviço no cliente.
4. Rodar os testes e gerar versões de homologação. Validar os passos abaixo em Windows e Android. O fluxo manual do GitHub Actions gera aplicativos de depuração, sem assinatura de distribuição. Usar aparelho de teste para evitar conflito com a instalação assinada.
5. Depois da homologação, aplicar a migração e a função em produção antes de distribuir os clientes. O script de lançamento e as chaves de assinatura descritos no README continuam necessários para o lançamento oficial.

## Verificação local

Na raiz do repositório com Node 24 ou 26, executar em sequência

```sh
npm ci
npm run recursos
npm test
```

O teste de banco usa PostgreSQL local em memória (PGlite), recria o esquema e aplica as três migrações com o serviço de autenticação simulado. Os testes de tela usam jsdom. O leitor usa uma imagem sintética de código de barras. A foto de várias etiquetas recebe uma resposta simulada. Os testes não enviam fotos, pedidos nem credenciais.

## Conferência no aparelho

- Entrar com duas contas diferentes no mesmo aparelho. Sair, inclusive por inatividade, limpa as fotos, a seleção e as observações. Reabrir o app sem sair recupera os carrinhos. Favoritos e associações de código de barras ficam por conta e aparelho.
- Com uma sessão já aberta, desconectar a rede, confirmar um pedido e conferir a fila. Reconectar e verificar que o mesmo envio aparece uma única vez. As tentativas usam a mesma chave. A fila persiste em armazenamento local até a confirmação do servidor e volta a sincronizar com a mesma conta. Não limpar os dados do app com envios pendentes. Login, histórico, leitura por IA e alterações administrativas exigem conexão.
- Testar uma caixa com código de barras e uma foto com duas etiquetas. Um código numérico desconhecido precisa ser associado pelo operador a um terminal. Uma leitura de terminal abaixo de 70% ou uma medida fora do catálogo pede confirmação. A detecção de duplicata considera imagens iguais após o processamento no lote. Engates usam sugestões por semelhança com escolha manual.
- Conferir o painel com um administrador. A paginação traz 30 pedidos por vez. As seleções continuam ao trocar de página e são limpas ao trocar de filtro. Excel e PDF usam a seleção ou a página atual. Consolidar agrupa por categoria, referência e código, sem editar os pedidos. No Windows conferir a pasta Downloads. No Android escolher o destino no seletor do sistema.
- Alterar a etapa de um pedido e conferir o aviso na conta do funcionário. Os avisos são internos, com o app aberto, por consulta a cada minuto aos pedidos recentes. O diagnóstico guarda as últimas 30 falhas locais e consulta as 50 correções mais recentes. O histórico administrativo mostra até 100 eventos.
- Cadastrar código, fornecedor, saldo físico e mínimo. A sugestão é a diferença positiva entre mínimo e saldo. O saldo é manual. Marcar como recebido não movimenta estoque. O gráfico mensal mede peças solicitadas, sem descontar cancelamentos ou medir saídas físicas.

## Arquivos públicos

O repositório público inclui instaladores em `dist/`, um arquivo agregado antigo `bundle_repo.txt`, configuração de integração em `.mcp.json` e dados de contato no HTML. Rever o conteúdo antes de publicar novas versões. A varredura local por nomes de arquivos de assinatura e formatos comuns de chaves privadas nos arquivos rastreados não substitui uma revisão do histórico do Git. A pasta `dist/` é usada pelo atualizador dos aplicativos instalados.
