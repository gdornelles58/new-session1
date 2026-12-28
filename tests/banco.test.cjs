// Migração 005: papéis, categorias novas, apps antigos, repetição, edição, resumo, estoque e reaplicação.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { banco, CONTAS } = require('./apoio-banco.cjs');
const ctx = {};
ctx.window = ctx;
vm.runInNewContext(fs.readFileSync('app-src/itens.js', 'utf8'), ctx);
const puro = (o) => JSON.parse(JSON.stringify(o));
const corte = (qtd = 2, comp_mm = 1500, mais = {}) => puro(ctx.Itens.montar('mangueiras', { qtd, esp: { forma: 'corte', ref: '', familia: '2SN', bitola: '1/2"', comp_mm, ...mais } }));
const gaxeta = (qtd = 4, mais = {}) => puro(ctx.Itens.montar('vedacoes', { qtd, esp: { tipo: 'gaxeta', perfil: 'U', aplicacao: 'haste', medida: 'peca', un: 'mm', di: '50.8', de: '60', alt: '10', ...mais } }));
const terminal = (qtd = 3) => ({ forn: '100FJ-06-06', nosso: 'FJ 06-06', desc: 'Fêmea', qtd });
const codigo = (c) => (e) => (assert.equal(e.code, c, e.message), true);

let b;
before(async () => (b = await banco()));
after(() => b.db.close());

test('cada categoria é gravada como veio e volta igual', async () => {
  for (const [cat, item] of [['terminais', terminal()], ['engates', { forn: '001006', ref: '001006', cod: '271100', desc: 'Engate', qtd: 1 }], ['mangueiras', corte()], ['vedacoes', gaxeta()]]) {
    const p = await b.enviar('a', cat, [item]);
    assert.deepEqual([p.categoria, p.itens, p.user_id, p.autor_nome, p.etapa], [cat, [item], CONTAS.a, 'Conta a', 0]);
  }
});
test('item inválido é recusado nos três caminhos, com código próprio, e nada é gravado', async () => {
  const antes = (await b.sql('select count(*)::int n from pedidos'))[0].n;
  const ruins = [
    ['mangueiras', { ...corte(), esp: { ...corte().esp, comp_mm: null } }], ['mangueiras', { ...corte(), esp: { ...corte().esp, comp_mm: 1500.5 } }],
    ['mangueiras', { forn: 'x', qtd: 1 }], ['mangueiras', gaxeta()], ['vedacoes', corte()],
    ['vedacoes', { ...gaxeta(), esp: { ...gaxeta().esp, di: '70' } }], ['vedacoes', { ...gaxeta(), esp: { ...gaxeta().esp, extra: 1 } }],
    ['terminais', corte()], ['terminais', { forn: 'x', qtd: 1, desc: {} }], ['terminais', { forn: 'x', qtd: 1, lixo: 'y'.repeat(5000) }], ['inventada', terminal()],
  ];
  for (const [cat, item] of ruins) {
    const j = JSON.stringify([item]);
    await assert.rejects(b.enviar('a', cat, [item]), codigo('22023'));
    await assert.rejects(b.como('a', 'select criar_pedido($1, $2, $3)', [j, '', cat]), codigo('22023'));
    await assert.rejects(b.como('a', "insert into pedidos(user_id, autor_nome, categoria, itens) values ($1, '', $2, $3)", [CONTAS.a, cat, j]), codigo('22023'));
  }
  assert.equal((await b.sql('select count(*)::int n from pedidos'))[0].n, antes);
});
test('papéis: cada conta só alcança o que é dela', async () => {
  const p = await b.enviar('a', 'mangueiras', [corte()]);
  assert.equal((await b.como('b', 'select id from pedidos where id = $1', [p.id])).length, 0);
  assert.equal((await b.como('admin', 'select id from pedidos where id = $1', [p.id])).length, 1);
  assert.equal((await b.como('a', 'update pedidos set etapa = 4 where id = $1 returning id', [p.id])).length, 0);
  assert.equal((await b.como('a', 'delete from pedidos where id = $1 returning id', [p.id])).length, 0);
  await assert.rejects(b.como('a', "insert into pedidos(user_id, autor_nome, categoria, itens) values ($1, '', 'terminais', $2)", [CONTAS.b, JSON.stringify([terminal()])]));
  for (const c of ['suspenso', 'novo']) await assert.rejects(b.enviar(c, 'terminais', [terminal()]), codigo('42501'));
  for (const f of ['resumo_compras()', `editar_pedido('${p.id}', '[]', '')`, `editar_pedido_versao('${p.id}', '[]', '', null)`]) await assert.rejects(b.como('a', 'select ' + f), codigo('42501'));
  await assert.rejects(b.como('a', "insert into estoque_mangueiras values ('X', 'F', 1, 1)"));
  // Suspensa depois de pedir: perde a leitura na hora.
  await b.sql('update perfis set ativo = false where id = $1', [CONTAS.b]);
  await b.sql('update perfis set ativo = true where id = $1', [CONTAS.suspenso]);
  await b.enviar('suspenso', 'terminais', [terminal()]);
  assert.equal((await b.como('suspenso', 'select id from pedidos')).length, 1);
  await b.sql('update auth.users set banned_until = now() + interval \'1 day\' where id = $1', [CONTAS.suspenso]);
  assert.equal((await b.como('suspenso', 'select id from pedidos')).length, 0);
  await b.sql('update perfis set ativo = id <> $1 where id in ($1, $2)', [CONTAS.suspenso, CONTAS.b]);
});
test('sem conta não alcança nada', async () => {
  const f = await b.sql("select p.oid::regprocedure::text f from pg_proc p where pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute') and p.prorettype <> 'trigger'::regtype");
  const criadas = /medida_valor|especificacao_erro|itens_|registrar_pedido|criar_pedido|editar_pedido|excluir_pedido|resumo_compras|pode_pedir|sou_admin/;
  assert.deepEqual(f.map((x) => x.f).filter((x) => criadas.test(x)), []);
  for (const t of ['pedidos', 'estoque', 'estoque_mangueiras', 'historico_pedido', 'recibos_pedido']) await assert.rejects(b.como('anon', 'select * from ' + t), codigo('42501'));
  const amplas = await b.sql("select table_name, privilege_type from information_schema.role_table_grants where grantee = 'authenticated' and table_name in ('pedidos', 'estoque', 'estoque_mangueiras', 'historico_pedido') and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES')");
  assert.deepEqual(amplas, []);
});
test('repetir o envio devolve o mesmo pedido, mesmo depois de editado, excluído ou com outro conteúdo', async () => {
  const k = crypto.randomUUID();
  const p = await b.enviar('a', 'mangueiras', [corte(1)], k);
  assert.equal((await b.enviar('a', 'mangueiras', [corte(9)], k)).itens[0].qtd, 1);
  assert.notEqual((await b.enviar('b', 'mangueiras', [corte(1)], k)).id, p.id, 'a chave é de cada conta');
  await b.como('admin', 'select excluir_pedido($1)', [p.id]);
  assert.equal((await b.enviar('a', 'mangueiras', [corte(1)], k)).excluido, true);
  // Recusado não gasta a chave: corrigido, o mesmo envio entra.
  const k2 = crypto.randomUUID();
  await assert.rejects(b.enviar('a', 'mangueiras', [{ forn: 'x', qtd: 1 }], k2), codigo('22023'));
  assert.equal((await b.enviar('a', 'mangueiras', [corte(2)], k2)).itens[0].qtd, 2);
});
test('app antigo edita terminais, mas não apaga medidas de mangueira ou vedação', async () => {
  const t = await b.enviar('a', 'terminais', [terminal()]);
  await b.como('admin', 'select editar_pedido($1, $2, $3)', [t.id, JSON.stringify([terminal(8)]), 'ok']);
  assert.equal((await b.sql('select itens from pedidos where id = $1', [t.id]))[0].itens[0].qtd, 8);
  for (const [cat, item] of [['mangueiras', corte()], ['vedacoes', gaxeta()]]) {
    const p = await b.enviar('a', cat, [item]);
    const velho = [{ forn: item.forn, desc: item.desc, qtd: 99 }];
    await assert.rejects(b.como('admin', 'select editar_pedido($1, $2, $3)', [p.id, JSON.stringify(velho), '']), codigo('22023'));
    assert.deepEqual((await b.sql('select itens from pedidos where id = $1', [p.id]))[0].itens, [item]);
    await assert.rejects(b.enviar('a', 'terminais', velho), /Atualize o aplicativo para repetir/);
  }
});
test('edição confere a versão que estava na tela', async () => {
  const p = await b.enviar('a', 'mangueiras', [corte(1)]);
  const editar = (qtd, visto) => b.como('admin', 'select editar_pedido_versao($1, $2, $3, $4) r', [p.id, JSON.stringify([corte(qtd)]), 'o', visto]).then((r) => r[0].r);
  const um = await editar(2, null);
  assert.deepEqual([um.situacao, um.pedido.itens[0].qtd], ['salvo', 2]);
  const dois = await editar(3, p.criado_em);
  assert.deepEqual([dois.situacao, dois.pedido.itens[0].qtd], ['conflito', 2]);
  assert.equal((await editar(2, null)).situacao, 'salvo', 'repetir a mesma edição não é conflito');
  assert.equal((await editar(3, um.pedido.editado_em)).situacao, 'salvo');
  await b.como('admin', 'select excluir_pedido($1)', [p.id]);
  assert.equal((await editar(4, null)).situacao, 'excluido');
});
test('resumo separa peças, cortes e milímetros; estoque separa peças e metros', async () => {
  await b.db.exec('alter table pedidos disable trigger user; delete from pedidos; alter table pedidos enable trigger user;');
  await b.enviar('a', 'terminais', [terminal(5)]);
  await b.enviar('a', 'mangueiras', [corte(3, 1505), corte(1, 700, { forma: 'montada', lado_a: 'JIC', lado_b: 'BSP' })]);
  await b.enviar('b', 'vedacoes', [gaxeta(4), gaxeta(1, { alt: '', conferir: true, duvida: 'altura' })]);
  const r = (await b.como('admin', 'select resumo_compras() r'))[0].r;
  assert.deepEqual([r.hoje, r.pendentes, r.pecas, r.cortes, r.mm, r.a_conferir], [3, 3, 11, 3, 4515, 1]);
  assert.deepEqual(r.mangueiras, [{ nome: '2SN 1/2"', cortes: 3, mm: 4515 }]);
  assert.equal(r.meses.length, 1);
  assert.deepEqual([r.meses[0].valor, r.meses[0].mm], [11, 4515]);
  assert.ok(['nome', 'valor'].every((k) => k in r.produtos[0] && k in r.pessoas[0]), 'os apps antigos leem as mesmas chaves');
  await b.como('admin', "insert into estoque values ('vedacoes', 'GX', 'F', 1, 5)");
  await b.como('admin', "insert into estoque_mangueiras values ('2SN', 'F', 12505, 20000)");
  await assert.rejects(b.como('admin', "insert into estoque values ('mangueiras', 'M', 'F', 1, 5)"), codigo('23514'));
  assert.equal((await b.como('a', 'select * from estoque_mangueiras')).length, 0);
});
test('remover a conta preserva o pedido, sem dono apontando para o vazio', async () => {
  const p = await b.enviar('b', 'terminais', [terminal()]);
  await b.sql('delete from auth.users where id = $1', [CONTAS.b]);
  assert.deepEqual(await b.sql('select user_id, autor_nome from pedidos where id = $1', [p.id]), [{ user_id: null, autor_nome: 'Conta b' }]);
});
test('pedido órfão: nem o administrador troca autor ou grava item inválido tirando o dono', async () => {
  const p = await b.enviar('a', 'mangueiras', [corte()]);
  // Estado que versões antigas deixavam: dono que não existe mais.
  await b.sql("select set_config('session_replication_role', 'replica', false)");
  await b.sql('update pedidos set user_id = gen_random_uuid() where id = $1', [p.id]);
  await b.sql("select set_config('session_replication_role', 'origin', false)");
  await b.como('admin', "update pedidos set user_id = null, autor_nome = 'Trocado', itens = $2 where id = $1", [p.id, JSON.stringify([{ forn: '', qtd: -5 }])]);
  const [o] = await b.sql('select user_id, autor_nome, itens from pedidos where id = $1', [p.id]);
  assert.deepEqual([o.user_id, o.autor_nome, o.itens[0].esp.comp_mm > 0], [null, 'Conta a', true]);
});
for (const [nome, ate, opcoes] of [['003 (sem a 004)', '003', {}], ['004', '004', {}]])
  test('aplicada sobre a ' + nome + ' com pedidos antigos, e reaplicada, não muda nenhuma linha', async (t) => {
    const v = await banco(ate, opcoes);
    t.after(() => v.db.close());
    await v.enviar('a', 'terminais', [terminal()]);
    // Lixo que o banco antigo aceitava.
    await v.como('a', 'select criar_pedido($1, $2, $3)', [JSON.stringify([{ forn: 'x', qtd: 2, desc: { a: 1 }, lixo: 'z'.repeat(6000) }]), '', 'inventada']);
    const foto = () => v.sql('select md5(string_agg(p::text, chr(10) order by id)) h, count(*)::int n from pedidos p');
    const antes = await foto(), hist = await v.sql('select count(*)::int n from historico_pedido');
    await v.aplicar('005');
    await v.aplicar('005');
    assert.deepEqual(await foto(), antes);
    assert.deepEqual(await v.sql('select count(*)::int n from historico_pedido'), hist);
    // O pedido antigo segue vivo: muda de etapa e aparece no resumo.
    assert.equal((await v.como('admin', "update pedidos set etapa = 1 where categoria = 'inventada' returning id")).length, 1);
    assert.equal((await v.como('admin', 'select resumo_compras() r'))[0].r.pecas, 5);
    await v.enviar('a', 'mangueiras', [corte()]);
    assert.equal((await v.como('admin', "delete from estoque where codigo = 'nada' returning codigo")).length, 0, 'remoção do estoque liberada');
  });
test('sem a 003 a migração para antes de mexer em algo', async (t) => {
  const v = await banco('002');
  t.after(() => v.db.close());
  await assert.rejects(v.aplicar('005'), /003/);
  await v.db.exec('rollback').catch(() => {});
  assert.deepEqual(await v.sql("select to_regclass('estoque_mangueiras') t"), [{ t: null }]);
});
test('schema.sql não roda por cima da 005; 001 e 002 fora de ordem são corrigidas reaplicando a 005', async (t) => {
  const v = await banco();
  t.after(() => v.db.close());
  await assert.rejects(v.aplicar('base'), /já tem a migração 005/);
  await v.aplicar('001');
  await v.aplicar('002');
  await v.aplicar('005');
  await assert.rejects(v.enviar('a', 'inventada', [terminal()]), codigo('22023'));
  await assert.rejects(v.enviar('suspenso', 'terminais', [terminal()]), codigo('42501'));
  assert.equal((await v.enviar('a', 'mangueiras', [corte()])).categoria, 'mangueiras');
});
