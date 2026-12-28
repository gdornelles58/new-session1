const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const { PGlite } = require('@electric-sql/pglite');
const src = (p) => fs.readFileSync(p, 'utf8');
const app = (p) => src('app-src/' + p);
const dom = () => new JSDOM(app('index.html'), { runScripts: 'outside-only', url: 'https://localhost' });
const w = dom().window;
for (const p of ['catalogo', 'itens', 'pedidos']) w.eval(app(p + '.js'));
const { Pedidos: P, CATALOGO: C } = w;
test('todos os códigos do catálogo', () => {
  for (const [k, medidas] of Object.entries(C.CODES))
    for (const m of medidas) {
      const code = k + '-' + m;
      assert.equal(C.convert(code).forn, code);
      assert.ok(C.convert(code).noCatalogo);
    }
});
test('quantidade, soma e categorias', () => {
  for (const v of ['', 0, '0', '2.5', '2e4', -1, 1000000, null]) assert.equal(P.qtd(v), 0);
  const o = { categoria: 'terminais', itens: [{ forn: 'ABC', qtd: 500000 }] };
  const lista = P.consolidar([o, o, { ...o, categoria: 'engates' }]);
  assert.equal(lista.length, 2);
  assert.ok(P.validar(lista));
  assert.equal(P.validar([o.itens[0]]), '');
});
test('fila mantém a chave após falha e evita envio duplo', async () => {
  let chamadas = [];
  const fila = P.fila(
    {
      rpc: async (_, p) => {
        chamadas.push(p.p_chave);
        return chamadas.length === 1 ? { error: {} } : { data: { id: 'ok' } };
      },
    },
    'A',
    () => true,
    () => {},
    () => {}
  );
  const add = () => fila.incluir('terminais', [{ forn: 'A', qtd: 1 }], '');
  add();
  assert.throws(add);
  await fila.sincronizar();
  assert.equal(fila.ler().length, 1);
  await Promise.all([fila.sincronizar(), fila.sincronizar()]);
  assert.equal(chamadas.length, 2);
  assert.equal(chamadas[0], chamadas[1]);
  assert.equal(fila.ler().length, 0);
});
test('fila offline sobrevive à reabertura e fica separada por conta', async () => {
  const envios = [];
  const cliente = {
    rpc: async (_, p) => {
      envios.push(p.p_usuario);
      return { data: { id: 'ok' } };
    },
  };
  const abrir = (uid) =>
    P.fila(
      cliente,
      uid,
      () => true,
      () => {},
      () => {}
    );
  Object.defineProperty(w.navigator, 'onLine', { configurable: true, value: false });
  try {
    abrir('ana').incluir('engates', [{ forn: '102', qtd: 4 }], '');
    await abrir('ana').sincronizar();
    assert.equal(envios.length, 0);
    assert.equal(abrir('bia').ler().length, 0);
    assert.equal(abrir('ana').ler().length, 1);
  } finally {
    delete w.navigator.onLine;
  }
  await abrir('ana').sincronizar();
  assert.deepEqual(envios, ['ana']);
  assert.equal(abrir('ana').ler().length, 0);
});
test('fila recupera de JSON corrompido e permite remover item preso', async () => {
  w.localStorage.setItem('dorneles:fila:corrompida', '{invalido');
  const avisos = [];
  const f = P.fila(
    { rpc: async () => ({ error: { message: 'erro definitivo' } }) },
    'corrompida',
    () => true,
    (t) => avisos.push(t),
    () => {}
  );
  assert.equal(f.ler().length, 0);
  const k1 = f.incluir('terminais', [{ forn: 'A', qtd: 1 }], '');
  const k2 = f.incluir('terminais', [{ forn: 'B', qtd: 2 }], '');
  await f.sincronizar();
  assert.equal(f.erro(k1), 'erro definitivo');
  f.remover(k1);
  assert.equal(f.ler().length, 1);
  assert.equal(f.ler()[0].p_chave, k2);
  assert.equal(f.erro(k1), '');
  f.remover(k2);
  assert.equal(f.ler().length, 0);
});
test('migração, autorização, estoque, reenvio, auditoria e painel', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const uid = '00000000-0000-4000-a000-000000000001';
  await db.exec(`create role anon;create role authenticated;create role supabase_auth_admin;
 create schema auth;grant usage on schema auth to authenticated;
 create table auth.users(id uuid primary key,raw_user_meta_data jsonb,email text,email_confirmed_at timestamptz,banned_until timestamptz,last_sign_in_at timestamptz);
 create table auth.mfa_factors(user_id uuid,status text);
 create table auth.sessions(user_id uuid);
 create function auth.uid() returns uuid language sql as $$select '${uid}'::uuid$$;
 create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;`);
  for (const arquivo of [
    'servidor/supabase/schema.sql',
    'supabase/migrations/001_pedidos_por_usuario.sql',
    'supabase/migrations/002_admin_total.sql',
    'supabase/migrations/003_operacao.sql',
    'supabase/migrations/004_melhorias_operacao.sql',
  ])
    await db.exec(src(arquivo));
  await db.exec(
    `insert into auth.users(id,raw_user_meta_data) values ('${uid}','{"nome":"Teste","lgpd":true}');update perfis set ativo=true;`
  );
  await db.exec('set role authenticated');
  const consulta = async (sql) => (await db.query(sql)).rows[0];
  const rpc = `select registrar_pedido('${uid}','${uid}','terminais','[{"forn":"FJ","qtd":3}]','') as o`;
  await assert.rejects(consulta(rpc.replace('"qtd":3', '"qtd":null')));
  await assert.rejects(consulta(rpc.replace(uid, uid.slice(0, -1) + '2')));
  const a = await consulta(rpc),
    b = await consulta(rpc);
  assert.equal(a.o.id, b.o.id);
  await assert.rejects(consulta('select resumo_compras()'));
  assert.equal(await consulta('select * from historico_pedido'), undefined);
  const stock = "insert into estoque values('terminais','FJ','Multi',1,5)";
  await assert.rejects(db.exec(stock));
  await db.exec(`reset role;insert into admins(user_id) values ('${uid}');set role authenticated;` + stock);
  assert.equal((await consulta('select resumo_compras() as r')).r.pecas, 3);
  await db.exec(`reset role;delete from admins where user_id='${uid}';set role authenticated;delete from estoque where codigo='FJ';reset role;`);
  assert.equal((await consulta("select count(*) as n from estoque where codigo='FJ'")).n, 1);
  await db.exec(`insert into admins(user_id) values ('${uid}');set role authenticated;delete from estoque where codigo='FJ';`);
  assert.equal((await consulta('select count(*) as n from estoque')).n, 0);
  await db.exec('update pedidos set etapa=4;delete from pedidos;');
  assert.equal((await consulta('select count(*) as n from historico_pedido')).n, 3);
  assert.equal((await consulta(rpc)).o.excluido, true);
});
test('interface com Supabase simulado', async (t) => {
  const win = dom().window;
  t.after(() => win.close());
  const $ = (id) => win.document.getElementById(id);
  const tick = () => new Promise((r) => setTimeout(r, 20));
  const o = {
    id: '12345678',
    etapa: 0,
    autor_nome: 'Teste',
    criado_em: new Date(),
    categoria: 'terminais',
    itens: [{ forn: '100FJ-06-06', qtd: 5 }],
  };
  let falhar = false;
  const est = [
    { categoria: 'terminais', codigo: '100FJ-06-06', fornecedor: 'Multi', saldo: 1, minimo: 5 },
    { categoria: 'engates', codigo: 'ER-01', fornecedor: 'Hidrauservice', saldo: 10, minimo: 5 },
  ];
  const query = new Proxy(
    {},
    {
      get: (_, k) =>
        k === 'then'
          ? (resolve) => resolve({ data: [o], count: 1, error: falhar ? {} : null })
          : () => query,
    }
  );
  const estQuery = new Proxy(
    {},
    {
      get: (_, k) =>
        k === 'then'
          ? (resolve) => resolve({ data: est, error: null })
          : () => estQuery,
    }
  );
  const sb = {
    auth: {
      getSession: async () => ({ data: { session: {} } }),
      getUser: async () => ({ data: { user: { id: 'A' } } }),
      mfa: { getAuthenticatorAssuranceLevel: async () => ({}) },
      onAuthStateChange() {},
      signOut: async () => {},
    },
    rpc: async (k) => ({
      data: {
        meu_estado: { admin: true, ativo: true, nome: 'Teste' },
        admin_painel: { pessoas: [] },
        resumo_compras: { hoje: 1, pecas: 5, pendentes: 1 },
        registrar_pedido: o,
      }[k],
    }),
    from: (tabela) => (tabela === 'estoque' ? estQuery : query),
  };
  Object.assign(win, {
    structuredClone,
    scrollTo() {},
    fetch: async () => ({ ok: true, json: async () => JSON.parse(app('engates-catalogo.json')) }),
    supabase: { createClient: () => sb },
  });
  win.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  win.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  win.HTMLElement.prototype.scrollIntoView = () => {};
  for (const p of [
    'tema',
    'config',
    'catalogo',
    'itens',
    'pedidos',
    'movimento',
    'operacao',
    'lote',
    'olho',
    'nav',
    'nativo',
    'engates',
    'bancada',
    'mangueiras',
    'vedacoes',
    'mesa',
    'app',
  ])
    win.eval(app(p + '.js'));
  win.Mov.confirmar = async () => true;
  await tick();
  const click = (s) => win.document.querySelector(s).click();
  const input = (s, v) => {
    const e = win.document.querySelector(s);
    e.value = v;
    e.dispatchEvent(new win.Event('input', { bubbles: true }));
  };
  assert.equal(win.document.querySelectorAll('#pillNav button').length, 5);
  click('#topo [data-mais]');
  assert.ok(win.document.querySelector('#extras [data-k="admin"]'));
  click('#extras [data-k="politica"]');
  assert.equal($('v-politica').classList.contains('hide'), false);
  click('#polBack');
  click('#rapidos [data-dias="7"]');
  await tick();
  assert.equal($('filtroTitulo').textContent, 'Filtros ativos');
  click('#pdLimpar');
  await tick();
  assert.equal($('filtroTitulo').textContent, 'Filtrar pedidos');
  $('pdEtapa').value = 'abertos';
  $('pdEtapa').dispatchEvent(new win.Event('change'));
  await tick();
  assert.equal($('filtroTitulo').textContent, 'Filtros ativos');
  $('pdCat').value = 'terminais';
  $('pdCat').dispatchEvent(new win.Event('change'));
  await tick();
  input('#pdBusca', '100FJ');
  await new Promise((r) => setTimeout(r, 260));
  assert.match($('pdLista').textContent, /100FJ-06-06/);
  click('#pdLimpar');
  await tick();
  assert.equal($('pdEtapa').value, '');
  assert.equal($('pdCat').value, '');
  assert.equal($('pdBusca').value, '');
  assert.equal($('filtroTitulo').textContent, 'Filtrar pedidos');
  click('#estoque');
  await tick();
  assert.match($('estLista').textContent, /Multi/);
  assert.match($('estLista').textContent, /Hidrauservice/);
  $('estRepor').checked = true;
  $('estRepor').dispatchEvent(new win.Event('change'));
  assert.match($('estLista').textContent, /Multi/);
  assert.doesNotMatch($('estLista').textContent, /Hidrauservice/);
  input('#estBusca', 'inexistente');
  assert.match($('estLista').textContent, /Nenhum item/);
  input('#estBusca', '');
  click('[data-del-est]');
  await tick();
  click('#fecharPainel');
  click('[data-ed]');
  click('#edAdd');
  click('#edSalvar');
  assert.match($('edMsg').textContent, /Item 2/);
  click('#edCancelar');
  await tick();
  click('[data-sel]');
  assert.equal($('loteEtapa').disabled, false);
  assert.equal($('aplicarEtapa').disabled, false);
  $('loteEtapa').value = '2';
  click('#aplicarEtapa');
  await tick();
  assert.match(win.document.querySelector('.avisos').textContent, /Enviado ao fornecedor/);
  assert.equal($('barraSel').hidden, true);
  assert.equal($('aplicarEtapa').disabled, true);
  click('[data-sel]');
  click('#agrupar');
  assert.match($('conteudo').textContent, /01\. 100FJ-06-06 \(5 unidades\)/);
  click('#fecharPainel');
  click('[data-repetir]');
  await tick();
  for (const v of ['', '0', '2.5']) {
    input('#cart [data-q]', v);
    assert.ok($('btnFechar').disabled);
  }
  input('#cart [data-q]', '3');
  click('#btnFechar');
  click('#confirmar');
  await tick();
  assert.match($('doneMsg').textContent, /salvo/);
  falhar = true;
  click('#doneBack');
  await tick();
  assert.match($('pdLista').textContent, /conexão/);
  click('#sideNav [data-k="engates"]');
  await tick();
  click('#egGrade [data-p]');
  click('#egVer');
  input('#egRevLista [data-v]', '1.5');
  assert.equal($('egEnviar').disabled, true);
  input('#egRevLista [data-v]', '2');
  click('#egRevLista [data-m]');
  click('#egRevLista [data-m]');
  assert.equal($('egEnviar').disabled, true);
  click('#egRevDesfazer');
  assert.equal($('egEnviar').disabled, false);
  input('#egObs', 'Observação privada');
  click('#sideNav [data-k="term"]');
  click('[data-man]');
  input('[data-cod]', 'FJ 99-99');
  input('[data-qtd]', '3');
  win.Mov.confirmar = async () => false;
  click('[data-addall]');
  await tick();
  assert.equal($('btnFechar').disabled, true);
  win.Mov.confirmar = async () => true;
  click('[data-addall]');
  await tick();
  assert.equal($('btnFechar').disabled, false);
  click('[data-r]');
  click('#desfazer');
  assert.equal($('btnFechar').disabled, false);
  input('#tObs', 'rascunho');
  assert.match(win.localStorage.getItem('dorneles:A:terminais'), /rascunho/);
  click('#btnSair');
  await tick();
  assert.equal($('cart').textContent, '');
  assert.equal($('egObs').value, '');
  assert.equal(win.localStorage.getItem('dorneles:A:terminais'), null);
  assert.equal(win.localStorage.getItem('dorneles:A:engates'), null);
  assert.equal($('egRevLista').textContent, '');
});
