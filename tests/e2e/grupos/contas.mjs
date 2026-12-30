import fs from 'node:fs';
import { HOMOLOG, assert, aparelho, alvo, ate, armazenado, controle, entrar, esperarTela, ir, json, limparControle, login, marca, pausa, pedirTerminal, recebido, sql, tela } from '../base.mjs';

const ativo = (nome, sim) => sql(`update perfis set ativo=${sim} where nome='${nome}'`);
const rascunho = async (p, qtd = 7) => {
  await ir(p, 'term');
  await p.fill('#buscaTerm', `${qtd}x FJ 06-06`);
  await p.press('#buscaTerm', 'Enter');
  await ate(async () => /100FJ-06-06/.test((await armazenado(p, ':terminais')) || ''), 'rascunho gravado');
};
export default {
  'funcionário A pede, B não vê, administrador vê e muda a etapa': async (usar) => {
    const m = marca(), a = usar(await entrar('func.a'));
    await pedirTerminal(a, m);
    await recebido(a);
    const [ped] = json(`select id, etapa, autor_nome from pedidos where obs='${m}'`);
    const b = usar(await entrar('func.b'));
    await b.fill('#homeBusca', m);
    await b.waitForSelector('#homeOrders .vazio');
    const viaApi = await b.evaluate(async (id) => {
      const tok = JSON.parse(localStorage[Object.keys(localStorage).find((k) => k.endsWith('auth-token'))]).access_token;
      const r = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/pedidos?id=eq.${id}`, { headers: { apikey: CONFIG.SUPABASE_ANON_KEY, authorization: 'Bearer ' + tok } });
      return r.json();
    }, ped.id);
    assert.deepEqual(viaApi, [], 'a API não pode entregar o pedido de A para B');
    const adm = usar(await entrar('admin'));
    await adm.fill('#pdBusca', m);
    await adm.waitForFunction((n) => document.querySelectorAll('#pdLista .mesa-item').length === 1 && document.querySelector('#pdFicha h2').textContent.includes(n), ped.id.slice(0, 8).toUpperCase());
    await adm.click('#pdFicha [data-para="2"]');
    await ate(() => sql(`select etapa from pedidos where id='${ped.id}'`) === '2', 'etapa gravada');
    assert.match(await adm.innerText('#pdLista .mesa-item .mesa-etapa'), /Enviado ao fornecedor/);
    await adm.click('.aviso-flut [data-acao]');
    await ate(() => sql(`select etapa from pedidos where id='${ped.id}'`) === '0', 'desfazer da etapa');
  },
  'funcionário não tem menu, tela nem ações de administrador': async (usar) => {
    const p = usar(await entrar('func.a'));
    assert.equal(await p.locator('[data-k="admin"], [data-k="pedidos"]').count(), 0);
    assert.equal(await p.locator('#homeFicha [data-acao="editar"], #homeFicha [data-acao="excluir"], #homeOrders [data-sel]').count(), 0);
  },
  'conta suspensa durante o uso perde o acesso e mantém fila e rascunho': async (usar) => {
    const m = marca(), p = usar(await entrar('func.a'));
    try {
      await controle({ modo: 'fora' });
      await pedirTerminal(p, m);
      await esperarTela(p, 'v-done');
      await rascunho(p, 9);
      ativo('Bento Balcão Teste', false);
      await limparControle();
      await p.reload();
      await esperarTela(p, 'v-link');
      await p.waitForFunction(() => /Acesso suspenso/.test(document.querySelector('#v-link').innerText));
      assert.match(await p.innerText('#v-link'), /1 pedido está guardado neste aparelho/);
      await pausa(800);
      assert.equal(json(`select id from pedidos where obs='${m}'`).length, 0, 'suspenso não envia');
      assert.match(await armazenado(p, 'dorneles:fila:'), new RegExp(m), 'a fila continua guardada');
      assert.match(await armazenado(p, ':terminais'), /"qtd":9/, 'o rascunho continua guardado');
      ativo('Bento Balcão Teste', true);
      await p.reload();
      await ate(() => json(`select id from pedidos where obs='${m}'`).length === 1, 'pedido segue depois de liberado', 15000);
    } finally { ativo('Bento Balcão Teste', true); }
  },
  'sessão revogada pede login e não apaga o rascunho': async (usar) => {
    const p = usar(await entrar('func.a'));
    await rascunho(p, 9);
    await p.evaluate(() => {
      const k = Object.keys(localStorage).find((x) => x.endsWith('auth-token')), v = JSON.parse(localStorage[k]);
      v.expires_at = 1; v.refresh_token = 'revogado'; localStorage[k] = JSON.stringify(v);
    });
    await p.reload();
    await esperarTela(p, 'v-auth');
    assert.match(await armazenado(p, ':terminais'), /"qtd":9/);
    await login(p, 'func.a');
    await esperarTela(p, 'v-home');
    await p.click('#homeRascunhos [data-rasc="terminais"]');
    assert.equal(await p.inputValue('#cart [data-q]'), '9');
  },
  'troca de usuário no mesmo aparelho não mistura nada': async (usar) => {
    const m = marca(), p = usar(await entrar('func.a'));
    await rascunho(p, 8);
    await p.fill('#tObs', m);
    await controle({ modo: 'fora' });
    await pedirTerminal(p, m, 'FB 08-08', 2);
    await esperarTela(p, 'v-done');
    await rascunho(p, 5);
    await limparControle();
    await controle({ modo: 'antes', alvo: 'registrar_pedido' });
    await ir(p, 'sair');
    assert.match(await p.innerText('#pergunta'), /Terminais[\s\S]*1 pedido ainda não foi enviado/);
    await p.click('#pergunta [type=submit]');
    await login(p, 'func.b');
    await esperarTela(p, 'v-home');
    assert.ok(!(await p.innerText('body')).includes(m), 'nada de A na tela de B');
    assert.equal(await p.locator('#homeRascunhos button').count(), 0);
    await limparControle();
    await pausa(700);
    assert.equal(json(`select id from pedidos where obs='${m}'`).length, 0, 'a fila de A não sai pela conta de B');
    await ir(p, 'sair');
    await login(p, 'func.a');
    await ate(() => json(`select autor_nome from pedidos where obs='${m}'`)[0]?.autor_nome === 'Bento Balcão Teste', 'a fila de A segue quando A volta', 12000);
  },
  'sair só pergunta quando há algo a perder': async (usar) => {
    const p = usar(await entrar('func.b'));
    await ir(p, 'sair');
    await esperarTela(p, 'v-auth');
    assert.equal(await p.locator('#pergunta[open]').count(), 0);
  },
  'rascunho estragado não impede nenhuma aba de abrir': async (usar) => {
    const p = usar(await entrar('func.b'));
    for (const ruim of ['{}', 'null', '[]', '"x"', '{"itens":{}}', '{"itens":[null,{"qtd":2},{"forn":"100FJ-06-06","qtd":"4"}]}', '{"linhas":[null,3]}', '{corta']) {
      await p.evaluate((v) => {
        const uid = JSON.parse(localStorage[Object.keys(localStorage).find((k) => k.endsWith('auth-token'))]).user.id;
        for (const k of ['terminais', 'engates', 'mangueiras', 'vedacoes', 'favoritos', 'barras', 'recentes']) localStorage['dorneles:' + uid + ':' + k] = v;
        localStorage['dorneles:conta'] = v;
      }, ruim);
      await p.reload();
      await esperarTela(p, 'v-home');
      for (const [k, v] of [['term', 'v-term'], ['mangueiras', 'v-mangueiras'], ['vedacoes', 'v-vedacoes'], ['engates', 'v-engates']]) { await ir(p, k); assert.equal(await tela(p), v, `${k} com ${ruim}`); }
      assert.deepEqual(p.erros, [], ruim);
    }
  },
  'cadastro novo espera liberação e entra sozinho quando liberado': async (usar) => {
    const p = usar(await entrar('novo'));
    assert.match(await p.innerText('#v-link'), /Aguardando liberação/);
    assert.equal(await p.locator('[data-k="term"]').count(), 0);
    try {
      sql("update perfis set ativo=true, liberado_em=now() where nome='Edu Novo Teste'");
      await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // o mesmo que voltar ao app
      await esperarTela(p, 'v-home');
      assert.ok(await p.locator('[data-k="term"]').count());
    } finally { sql("update perfis set ativo=false, liberado_em=null where nome='Edu Novo Teste'"); }
  },
  'sair e excluir a conta não deixam conteúdo de pedido no aparelho': async (usar) => {
    const m = marca(), nome = 'Descartavel ' + m, amb = JSON.parse(fs.readFileSync(`${HOMOLOG}/ambientes/${alvo.amb}.json`)), { SERVICE_ROLE_KEY } = JSON.parse(fs.readFileSync(HOMOLOG + '/chaves-locais.json'));
    const u = await (await fetch(`http://127.0.0.1:${amb.auth}/admin/users`, { method: 'POST', headers: { authorization: 'Bearer ' + SERVICE_ROLE_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ email: m + '@teste.local', password: 'Teste@12345', email_confirm: true, user_metadata: { tipo: 'pessoa', nome, lgpd: true, dados: {} } }) })).json();
    assert.ok(u.id, JSON.stringify(u));
    ativo(nome, true);
    const p = usar(await aparelho()), sobra = () => p.evaluate((id) => Object.keys(localStorage).filter((k) => k.includes(id)).map((k) => k + ' = ' + localStorage[k]), u.id);
    await p.goto(alvo.url);
    await login(p, m);
    await esperarTela(p, 'v-home');
    await pedirTerminal(p, m);
    await recebido(p);
    assert.ok((await sobra()).some((x) => x.includes(m)), 'guarda o último pedido para avisar de repetição');
    await p.evaluate(() => [...document.querySelectorAll('[data-k="sair"]')][0].click());
    if (await p.locator('#pergunta[open]').count()) await p.click('#pergunta [type="submit"]');
    await esperarTela(p, 'v-auth');
    assert.deepEqual((await sobra()).filter((x) => x.includes(m)), [], 'depois de sair');
    // Sessão vencida com o app fechado: ao abrir, o resumo também sai.
    await login(p, m);
    await esperarTela(p, 'v-home');
    await pedirTerminal(p, m, 'FJ 06-06', 9);
    await recebido(p);
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.endsWith('auth-token')) localStorage.removeItem(k); });
    await p.reload();
    await esperarTela(p, 'v-auth');
    await pausa(300);
    assert.deepEqual((await sobra()).filter((x) => /:recebidos/.test(x)), [], 'sessão vencida');
    // Conta que não volta a entrar: em 30 dias saem rascunhos e favoritos. A fila nunca sai por prazo.
    const passar = (dias) => p.evaluate(([id, dias]) => {
      localStorage.setItem(`dorneles:${id}:terminais`, '{"itens":[]}');
      localStorage.setItem(`dorneles:${id}:favoritos`, '["100FJ-06-06"]');
      localStorage.setItem(`dorneles:${id}:ausente`, dias + '|2020-1-1'); // dias já contados; reabrir hoje soma um
    }, [u.id, dias]);
    const reabrir = async () => { await p.reload(); await esperarTela(p, 'v-auth'); await pausa(300); return (await sobra()).map((x) => x.split(' = ')[0]).sort(); };
    await passar(28);
    assert.ok((await reabrir()).includes(`dorneles:${u.id}:terminais`), 'antes do prazo o rascunho continua');
    assert.ok((await reabrir()).includes(`dorneles:${u.id}:terminais`), 'abrir de novo no mesmo dia não conta');
    await passar(29);
    assert.deepEqual(await reabrir(), [], '30 dias sem entrar');
    // Relógio errado, um ano para a frente ou para trás e depois certo: soma dias, não apaga.
    await passar(0);
    for (const ano of [2031, 2020]) {
      await p.addInitScript((ano) => { const D = Date; window.Date = class extends D { constructor(...a) { super(...(a.length ? a : [D.now()])); if (!a.length) this.setFullYear(ano); } }; }, ano);
      assert.ok((await reabrir()).includes(`dorneles:${u.id}:terminais`), 'relógio em ' + ano);
    }
    assert.match((await sobra()).find((x) => x.includes(':ausente')), / = [23]\|/, 'cada data nova conta um dia');
    // Pedido de verdade guardado sem servidor, 40 dias parado: continua e é enviado quando a pessoa entra.
    await login(p, m);
    await esperarTela(p, 'v-home');
    await controle({ modo: 'fora' });
    await pedirTerminal(p, m, 'FJ 06-06', 7);
    await p.waitForFunction((id) => Object.keys(localStorage).some((k) => k.startsWith('dorneles:fila:' + id)), u.id);
    await p.evaluate((id) => {
      for (const k of Object.keys(localStorage)) if (k.endsWith('auth-token')) localStorage.removeItem(k);
      localStorage.setItem('dorneles:fila-danificada:' + id, '["x"]');
    }, u.id);
    await p.reload();
    await esperarTela(p, 'v-auth');
    await passar(40);
    const ficou = await reabrir();
    assert.ok(ficou.some((k) => k.startsWith('dorneles:fila:' + u.id)), 'pedido não enviado fica: ' + ficou);
    assert.deepEqual(ficou.filter((k) => !k.startsWith('dorneles:fila')), [], 'o resto sai');
    assert.ok(ficou.includes('dorneles:fila-danificada:' + u.id), 'cópia do danificado fica');
    await limparControle();
    await login(p, m);
    await esperarTela(p, 'v-home');
    await p.waitForFunction((id) => !Object.keys(localStorage).some((k) => k.startsWith('dorneles:fila:' + id)), u.id, { timeout: 30000 });
    assert.equal(json(`select count(*)::int as n from pedidos where user_id='${u.id}' and itens->0->>'qtd'='7'`)[0].n, 1, 'enviado uma vez');
    await pedirTerminal(p, m, 'FJ 06-06', 8);
    await recebido(p);
    await p.evaluate((id) => localStorage.setItem('dorneles:fila-aviso:' + id, 'x'), u.id);
    await p.evaluate(() => document.getElementById('privDel').click());
    await p.fill('#perguntaTxt', 'EXCLUIR');
    await p.click('#pergunta [type="submit"]');
    await esperarTela(p, 'v-auth');
    assert.deepEqual(await sobra(), [], 'depois de excluir a conta');
  },
};
