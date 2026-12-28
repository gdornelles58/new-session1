# Migrações do banco

Banco novo: rode `servidor/supabase/schema.sql` e depois os arquivos daqui, em ordem numérica.
Banco em uso: rode só o que falta, em ordem, pelo SQL Editor do Supabase, um arquivo inteiro por vez.

| Arquivo | O que faz | Rodar de novo |
|---|---|---|
| 001_pedidos_por_usuario.sql | Contas e pedidos por pessoa | Não, depois da 003 ou da 005 |
| 002_admin_total.sql | Painel do administrador | Não, depois da 003 ou da 005 |
| 003_operacao.sql | Envio sem repetição, histórico, estoque e resumo | Não. Só roda uma vez |
| 004_melhorias_operacao.sql | Remoção no estoque e índices | Pode |
| 005_mangueiras_vedacoes.sql | Mangueiras, Gaxetas e raspadores, conferência dos itens | Pode. Exige a 003; repete a 004 |

A 001, a 002 e o `schema.sql` trazem de volta regras antigas. Se alguém rodar a 001 ou a 002 em um banco
que já tem a 005, rode a 005 outra vez logo em seguida. O `schema.sql` se recusa a rodar nesse caso.

Os testes `tests/banco.test.cjs` aplicam a 005 sobre a 003 e sobre a 004, duas vezes seguidas.
