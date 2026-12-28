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
  const add = (opcoes) => fila.incluir('terminais', [{ forn: 'A', qtd: 1 }], '', opcoes);
  // Toque duplo devolve o mesmo pedido, em vez de criar outro ou assustar com erro.
  const chave = add();
  assert.equal(add(), chave);
  assert.equal(fila.ler().length, 1);
  // Passado o toque duplo, um pedido igual é decisão da pessoa: avisa e só entra se ela confirmar.
  const agora = w.Date.now;
  w.Date.now = () => agora() + 5000;
  try {
    assert.throws(() => add(), { code: 'IDENTICO' });
    assert.equal(fila.ler().length, 1);
    const outro = add({ repetido: true });
    assert.notEqual(outro, chave);
    assert.equal(fila.ler().length, 2);
    assert.ok(fila.remover(outro));
  } finally {
    w.Date.now = agora;
  }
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
    { rpc: async () => ({ error: { code: '22023', message: 'erro definitivo' }, status: 400 }) },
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
    user_id: 'A',
    etapa: 0,
    autor_nome: 'Teste',
    criado_em: new Date(),
    categoria: 'terminais',
    itens: [{ nosso: 'FJ 06-06', forn: '100FJ-06-06', desc: 'Fêmea', qtd: 5 }],
  };
  let falhar = false;
  const chamadas = [];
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
          : k === 'maybeSingle'
          ? async () => ({ data: o, error: falhar ? {} : null })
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
      getSession: async () => ({ data: { session: { user: { id: 'A' } } } }),
      getUser: async () => ({ data: { user: { id: 'A' } } }),
      mfa: { getAuthenticatorAssuranceLevel: async () => ({}) },
      onAuthStateChange() {},
      signOut: async () => {},
    },
    rpc: async (k, p) => (chamadas.push([k, p]), {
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
  assert.equal($('v-pedidos').classList.contains('hide'), false);

  // Lista e ficha: o mesmo pedido, com a etapa e as ações só na ficha.
  await tick();
  assert.match($('pdLista').textContent, /100FJ-06-06/);
  assert.match($('pdFicha').textContent, /12345678[\s\S]*100FJ-06-06[\s\S]*5 un\./);
  assert.equal(win.document.querySelectorAll('#pdLista [data-acao]').length, 0, 'sem ações repetidas em cada linha');
  $('pdEtapa').value = 'abertos';
  $('pdEtapa').dispatchEvent(new win.Event('change'));
  $('pdCat').value = 'terminais';
  $('pdCat').dispatchEvent(new win.Event('change'));
  await tick();
  input('#pdBusca', '100FJ');
  await new Promise((r) => setTimeout(r, 260));
  assert.match($('pdLista').textContent, /100FJ-06-06/);
  assert.equal($('pdLimpar').hidden, false);
  click('#pdLimpar');
  await tick();
  for (const id of ['pdEtapa', 'pdCat', 'pdBusca']) assert.equal($(id).value, '');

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
  $('estRepor').checked = false;
  $('estRepor').dispatchEvent(new win.Event('change'));
  assert.equal($('saldoRemover').hidden, true, 'remover só aparece para um item escolhido');
  click('#estLista [data-saldo]');
  assert.equal($('saldoForm').elements.codigo.value, '100FJ-06-06');
  click('#saldoRemover');
  await tick();
  assert.match($('estMsg').textContent, /100FJ-06-06 removido do estoque/);
  click('#fecharPainel');

  // Edição: item incompleto é apontado e nada é gravado.
  click('#pdFicha [data-acao="editar"]');
  await tick();
  click('#edAdd');
  click('#edSalvar');
  await tick();
  assert.match($('edMsg').textContent, /[Ii]tem 2/);
  assert.equal(chamadas.filter((c) => c[0].startsWith('editar_pedido')).length, 0);
  click('#edCancelar');
  await tick();
  assert.equal($('v-pedidos').classList.contains('hide'), false);

  // Etapa em lote e compra agrupada.
  click('#pdLista [data-sel]');
  assert.equal($('barraSel').hidden, false);
  assert.equal($('aplicarEtapa').disabled, false);
  $('loteEtapa').value = '2';
  click('#aplicarEtapa');
  await tick();
  assert.match(win.document.querySelector('.avisos').textContent, /Enviado ao fornecedor/);
  assert.equal($('barraSel').hidden, true);
  assert.equal($('aplicarEtapa').disabled, true);
  click('#pdLista [data-sel]');
  click('#agrupar');
  assert.match($('conteudo').textContent, /100FJ-06-06/);
  assert.match($('conteudo').textContent, /5/);
  click('#fecharPainel');

  // Repetir, corrigir quantidade e enviar pela revisão.
  click('#pdFicha [data-acao="repetir"]');
  await tick();
  for (const v of ['', '0', '2.5']) {
    input('#cart [data-q]', v);
    assert.ok($('btnFechar').disabled, 'quantidade ' + v);
  }
  input('#cart [data-q]', '3');
  click('#btnFechar');
  await new Promise((r) => setTimeout(r, 380)); // a revisão ignora o toque que a abriu
  click('#confirmar');
  await tick();
  const envio = chamadas.find((c) => c[0] === 'registrar_pedido')[1];
  assert.deepEqual([envio.p_categoria, envio.p_itens[0].forn, envio.p_itens[0].qtd], ['terminais', '100FJ-06-06', 3]);
  assert.match($('doneTit').textContent, /recebido/);
  assert.match($('doneEstado').textContent, /12345678/);

  // Sem servidor, a lista anterior continua na tela e vem marcada como antiga.
  falhar = true;
  click('#doneBack');
  await tick();
  assert.match($('pdLista').textContent, /Não deu para atualizar|conexão/);
  assert.match($('pdLista').textContent, /100FJ-06-06/);

  click('#sideNav [data-k="engates"]');
  await tick();
  click('#egGrade [data-p]');
  input('#egRevLista [data-v]', '1.5');
  assert.equal($('egVer').disabled, true);
  input('#egRevLista [data-v]', '2');
  assert.equal($('egVer').disabled, false);
  input('#egObs', 'Observação privada');

  // Código fora do catálogo só entra com confirmação.
  click('#sideNav [data-k="term"]');
  click('[data-man]');
  input('[data-cod]', 'FJ 99-99');
  input('[data-qtd]', '3');
  win.Mov.confirmar = async () => false;
  click('[data-addall]');
  await tick();
  assert.equal(win.document.querySelectorAll('#cart [data-q]').length, 0);
  win.Mov.confirmar = async () => true;
  click('[data-addall]');
  await tick();
  assert.equal(win.document.querySelectorAll('#cart [data-q]').length, 1);
  assert.equal($('btnFechar').disabled, false);
  click('#cart [data-r]');
  assert.equal(win.document.querySelectorAll('#cart [data-q]').length, 0);
  click('[data-desfazer]');
  assert.equal(win.document.querySelectorAll('#cart [data-q]').length, 1);
  input('#tObs', 'rascunho');
  await tick();
  assert.match(win.localStorage.getItem('dorneles:A:terminais'), /rascunho/);

  // Sair com pedido em montagem pergunta; recusar mantém tudo, aceitar apaga os rascunhos.
  let pergunta = '';
  win.Mov.confirmar = async (texto) => ((pergunta = texto), false);
  click('#sideNav [data-k="sair"]');
  await tick();
  assert.match(pergunta, /Terminais[\s\S]*será apagado/);
  assert.match(win.localStorage.getItem('dorneles:A:terminais'), /rascunho/);
  win.Mov.confirmar = async () => true;
  click('#sideNav [data-k="sair"]');
  await tick();
  assert.equal($('cart').textContent, '');
  assert.equal($('egObs').value, '');
  assert.equal(win.localStorage.getItem('dorneles:A:terminais'), null);
  assert.equal(win.localStorage.getItem('dorneles:A:engates'), null);
  assert.equal($('egRevLista').textContent.trim(), '');
});
