// Etapa com trava, seleção, busca e histórico do painel do administrador.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

const ID = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
// Banco de mentira: só os filtros que operacao.js usa.
function banco(linhas) {
  const leituras = [];
  return {
    linhas,
    leituras,
    from: () => {
      const q = { filtros: [], muda: null, faixa: null };
      const passo = (f) => (q.filtros.push(f), q);
      Object.assign(q, {
        select: () => q,
        order: (k, { ascending } = {}) => ((q.ordem ??= [k, ascending ? 1 : -1]), q),
        update: (m) => ((q.muda = m), q),
        eq: (k, v) => passo((o) => o[k] === v),
        in: (k, v) => ((q.lista = v.length), passo((o) => v.includes(o[k]))),
        lt: (k, v) => passo((o) => o[k] < v),
        gte: (k, v) => passo((o) => o[k] >= v),
        not: (k) => passo((o) => o[k] != null),
        limit: (n) => ((q.limite = n), q),
        range: (a, b) => ((q.faixa = [a, b]), q),
        then: (ok, nao) =>
          Promise.resolve()
            .then(() => {
              if (banco.caiu) return { data: null, error: { message: 'rede' }, count: null };
              const r = linhas.filter((o) => q.filtros.every((f) => f(o)));
              if (q.ordem) r.sort((a, b) => (String(a[q.ordem[0]]) < String(b[q.ordem[0]]) ? -1 : String(a[q.ordem[0]]) > String(b[q.ordem[0]]) ? 1 : 0) * q.ordem[1]);
              if (q.muda) r.forEach((o) => Object.assign(o, q.muda, { editado_em: 'agora', editado_por: 'eu' }));
              else if (!q.limite) leituras.push(q.lista || q.faixa);
              if (q.limite) return { data: structuredClone(r.slice(0, q.limite)), error: null, count: r.length };
              return { data: structuredClone(q.faixa ? r.slice(q.faixa[0], q.faixa[1] + 1) : r), error: null, count: r.length };
            })
            .then(ok, nao),
      });
      return q;
    },
    rpc: async () => ({ data: null, error: { message: 'x' } }),
  };
}
function tela(linhas, filtro = {}) {
  const dom = new JSDOM(
    `<dialog id="painel"><h2 id="titulo"></h2><button id="fecharPainel"></button><div id="conteudo"></div></dialog><div id="metricas"></div>
     <div id="pdEtapas"></div><select id="pdEtapa"></select><input id="pdBusca"><input id="pdDe"><input id="pdAte"><div id="rapidos"></div><input id="selPagina" type="checkbox"><button id="pdLimpar"></button>
     <button id="excel"></button><button id="pdf"></button><div id="pdLista"></div><div id="barraSel"><b id="selecionados"></b><select id="loteEtapa"><option value="0"></option><option value="1"></option><option value="3"></option></select>
     <button id="aplicarEtapa"></button><button id="agrupar"></button><button id="selLimpar"></button></div><button id="estoque"></button><button id="eventos"></button><button id="qualidade"></button>`,
    { runScripts: 'outside-only', url: 'http://localhost/' }
  );
  const w = dom.window,
    avisos = [],
    st = { uid: 'u' };
  w.CSS = { escape: String };
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  w.Mov = new Proxy({ aviso: (t, k, o) => avisos.push({ t, k, ...o }), confirmar: async () => true }, { get: (a, k) => a[k] || (() => {}) });
  for (const f of ['catalogo', 'itens', 'pedidos', 'operacao']) w.eval(fs.readFileSync('app-src/' + f + '.js', 'utf8'));
  const $ = (id) => w.document.getElementById(id),
    sb = banco(linhas),
    pagina = structuredClone(linhas.slice(0, 30)),
    mudaram = [];
  const op = w.Operacao.iniciar({ sb, esc: (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt()};`), $, estado: () => st, orders: () => pagina, filtro: () => filtro, renderPedidos() {}, renderAdmin() {}, fmtDate: String, aoMudarEtapa: (ids) => mudaram.push(...ids) });
  const marcar = (os) => {
    $('pdLista').innerHTML = os.map((o) => op.caixa(o)).join('');
    for (const c of $('pdLista').querySelectorAll('input')) { c.checked = true; c.dispatchEvent(new w.Event('change', { bubbles: true })); }
  };
  return { w, $, op, sb, pagina, avisos, mudaram, marcar };
}
const pedido = (n, mais = {}) => ({ id: ID(n), autor_nome: 'Conta de teste', categoria: 'terminais', itens: [{ forn: '100FJ-06-06', desc: 'Fêmea', qtd: 2 }], obs: '', criado_em: '2026-05-04T15:00:00Z', etapa: 0, ...mais });
const espera = () => new Promise((ok) => setTimeout(ok, 20));

test('mudar etapa não passa por cima de outra pessoa e devolve a etapa atual', async () => {
  const { op, sb, pagina } = tela([pedido(1), pedido(2)]);
  assert.equal(await op.mudarEtapa(pagina[0], 1), '');
  assert.deepEqual([pagina[0].etapa, pagina[0].editado_em, sb.linhas[0].etapa], [1, 'agora', 1]);
  sb.linhas[1].etapa = 4;
  assert.match(await op.mudarEtapa(pagina[1], 1), /Outra pessoa.*"Recebido"/);
  assert.deepEqual([pagina[1].etapa, sb.linhas[1].etapa], [4, 4]);
  sb.linhas.pop();
  assert.match(await op.mudarEtapa(pagina[1], 0), /excluído/);
});
test('mudança em massa: conta quem ficou de fora, mostra a etapa dele e desfaz', async () => {
  const { $, sb, pagina, avisos, mudaram, marcar } = tela([pedido(1), pedido(2, { etapa: 1 }), pedido(3)]);
  marcar(pagina);
  assert.match($('selecionados').textContent, /3 selecionados/);
  sb.linhas[2].etapa = 4;
  $('loteEtapa').value = '3';
  await $('aplicarEtapa').onclick();
  assert.deepEqual(sb.linhas.map((o) => o.etapa), [3, 3, 4]);
  assert.deepEqual(pagina.map((o) => o.etapa), [3, 3, 4]);
  assert.equal(mudaram.length, 3);
  const a = avisos.at(-1);
  assert.match(a.t, /2 pedidos em "Aguardando entrega"\. Outra pessoa já tinha alterado 1 pedido: 00000003\./);
  await a.acao();
  assert.deepEqual(sb.linhas.map((o) => o.etapa), [0, 1, 4]);
  assert.equal(avisos.at(-1).t, 'Etapa anterior de volta.');
});
test('desfazer do lote sem conexão não diz que voltou; tentar de novo volta', async () => {
  const { $, sb, pagina, avisos, marcar } = tela([pedido(1), pedido(2, { etapa: 1 })]);
  marcar(pagina);
  $('loteEtapa').value = '3';
  await $('aplicarEtapa').onclick();
  const desfazer = avisos.at(-1).acao;
  banco.caiu = true;
  try {
    await desfazer();
  } finally {
    banco.caiu = undefined;
  }
  const a = avisos.at(-1);
  assert.match(a.t, /A etapa não voltou\. 2 pedidos continuam em "Aguardando entrega"/);
  assert.deepEqual([a.k, a.rotulo], ['err', 'Tentar de novo']);
  assert.deepEqual(sb.linhas.map((o) => o.etapa), [3, 3]);
  await a.acao();
  assert.deepEqual(sb.linhas.map((o) => o.etapa), [0, 1]);
  assert.equal(avisos.at(-1).t, 'Etapa anterior de volta.');
});
test('lote com pedido excluído diz qual foi, em vez de culpar outra pessoa', async () => {
  const { $, sb, pagina, avisos, marcar } = tela([pedido(1), pedido(2)]);
  marcar(pagina);
  sb.linhas.pop();
  $('loteEtapa').value = '1';
  await $('aplicarEtapa').onclick();
  assert.equal(avisos.at(-1).t, '1 pedido em "Em análise". 1 pedido já tinha sido excluído: 00000002.');
});
test('"fora desta página" acompanha a página; tirar um pedido não desmarca os outros', async () => {
  const { $, op, pagina, marcar } = tela([pedido(1), pedido(2), pedido(3)]);
  marcar(pagina.slice(0, 2));
  assert.equal($('selecionados').textContent, '2 selecionados');
  pagina.splice(0, 2);
  op.atualizar();
  assert.equal($('selecionados').textContent, '2 selecionados, 2 fora desta página');
  op.tirar(ID(3));
  assert.match($('selecionados').textContent, /^2 selecionados/);
  op.tirar(ID(1));
  assert.match($('selecionados').textContent, /^1 selecionado,/);
});
test('pedido novo, alterado ou excluído aparece na busca e na exportação na hora', async () => {
  const { w, op, sb } = tela([pedido(1), pedido(2)]);
  const busca = async (t) => (await op.pagina({ busca: t }, 0)).count;
  assert.equal(await busca('femea'), 2);
  sb.linhas.push(pedido(3, { criado_em: '2026-05-05T15:00:00Z' }));
  assert.equal((await op.escolhidos()).length, 3, 'exportação lê tudo de novo');
  // Depois da pausa de quem está digitando, a busca confere no servidor antes de usar a memória.
  const agora = w.Date.now;
  let passou = 0;
  w.Date.now = () => agora() + (passou += 2000);
  assert.equal(await busca('00000003'), 1);
  const lidos = sb.leituras.length;
  assert.equal(await busca('femea'), 3);
  assert.equal(sb.leituras.length, lidos, 'nada mudou: não baixa de novo');
  Object.assign(sb.linhas[0], { obs: 'urgente', editado_em: '2026-05-06T10:00:00Z' });
  assert.equal(await busca('urgente'), 1);
  sb.linhas.pop();
  assert.equal(await busca('femea'), 2);
  banco.caiu = true;
  assert.ok((await op.pagina({ busca: 'femea' }, 0)).error, 'sem conexão a busca não finge que está em dia');
  banco.caiu = undefined;
});
test('buscar gaxeta não traz pedido só com raspador, nem pino traz pedido só com luva', async () => {
  const w0 = tela([pedido(1)]).w,
    peca = (tipo) => structuredClone(w0.Itens.montar('vedacoes', { qtd: 1, esp: { tipo, ref: 'X1', medida: 'peca', un: 'mm' } })),
    engate = (desc) => ({ forn: '1', ref: '1', cod: '2', desc, qtd: 1 });
  const { op } = tela([
    pedido(1, { categoria: 'vedacoes', itens: [peca('gaxeta')] }),
    pedido(2, { categoria: 'vedacoes', itens: [peca('raspador')] }),
    pedido(3, { categoria: 'vedacoes', itens: [peca('gaxeta'), peca('raspador')] }),
    pedido(4, { categoria: 'engates', itens: [engate('LUVA ADAPTADORA')] }),
    pedido(5, { categoria: 'engates', itens: [engate('PINO TRAVA')] }),
  ]);
  for (const [t, ids] of [['gaxeta', [1, 3]], ['gaxetas', [1, 3]], ['raspadores', [2, 3]], ['pinos', [5]], ['luva', [4]]])
    assert.equal((await op.pagina({ busca: t }, 0)).data.map((o) => Number(o.id.slice(0, 8))).sort().join(), ids.join(), t);
});
test('busca acha campo da especificação e não baixa tudo de novo; mais de 500 pedidos entram', async () => {
  const w0 = tela([pedido(1)]).w;
  const m = w0.Itens.montar('mangueiras', { qtd: 2, esp: { forma: 'corte', ref: '', familia: 'R2AT', bitola: '1/2"', comp_mm: 1500, aplicacao: 'Concha da pá', conferir: true, duvida: 'pressão' } });
  const linhas = Array.from({ length: 1200 }, (_, n) => pedido(n + 1));
  linhas.push(pedido(5000, { categoria: 'mangueiras', itens: [structuredClone(m)] }));
  const { op, sb } = tela(linhas);
  for (const [t, n] of [['r2at', 1], ['concha pa', 1], ['a conferir pressao', 1], ['1,50 m', 1], ['femea', 1200], ['#00005000', 1]])
    assert.equal((await op.pagina({ busca: t }, 0)).count, n, t);
  assert.equal(sb.leituras.length, 3, 'três blocos, uma vez só');
  op.invalidar();
  await op.pagina({ busca: 'x' }, 0);
  assert.equal(sb.leituras.length, 6);
});
test('seleção grande é relida em partes e a compra usa a quantidade atual', async () => {
  const { $, sb, pagina, marcar } = tela(Array.from({ length: 240 }, (_, n) => pedido(n + 1)));
  marcar(sb.linhas.map((o) => (pagina.push(o), o)));
  sb.linhas[0].itens = [{ forn: '100FJ-06-06', desc: 'Fêmea', qtd: 100 }];
  sb.linhas.splice(5, 1);
  await $('agrupar').onclick();
  await espera();
  assert.ok(sb.leituras.every((l) => l <= 100), 'endereço não estoura');
  const t = $('conteudo').textContent;
  assert.match(t, /1 pedido mudou depois de marcado/);
  assert.match(t, /1 pedido foi excluído/);
  assert.match(t, /576 un\./); // 238 × 2 + 100
});
test('texto malicioso não vira página', async () => {
  const mau = pedido(1, { itens: [{ forn: '<img src=x>', desc: '"><script>1</script>', qtd: 1 }] });
  const { $, pagina, marcar } = tela([mau]);
  marcar(pagina);
  await $('agrupar').onclick();
  assert.equal($('conteudo').querySelector('img, script'), null);
});
test('histórico em frases, com especificação e observação', () => {
  const { w } = tela([pedido(1)]);
  const g = (qtd, mais = {}) => w.Itens.montar('vedacoes', { qtd, esp: { tipo: 'gaxeta', perfil: 'U', material: '', aplicacao: 'haste', medida: 'peca', un: 'mm', di: '50', de: '60', alt: '10', ...mais } });
  const h = (antes, depois) => w.Operacao.mudancas({ acao: 'UPDATE', antes: { categoria: 'vedacoes', etapa: 0, ...antes }, depois: { categoria: 'vedacoes', etapa: 0, ...depois } });
  const r = h({ itens: [g(2)], obs: 'a' }, { itens: [g(5), g(1, { di: '51' })], obs: '', etapa: 2 });
  assert.match(r[0], /de Solicitado para Enviado ao fornecedor/);
  assert.match(r.join('\n'), /Entrou: Gaxeta, perfil U.*51 mm/);
  assert.match(r.join('\n'), /Quantidade: Gaxeta, perfil U, interno 50 mm × externo 60 mm × altura 10 mm.*, de 2 peças para 5 peças/);
  assert.match(r.join('\n'), /Observação: de "a" para "vazia"/);
  assert.equal(h({ itens: [g(2)], user_id: 'x' }, { itens: [g(2)], user_id: null })[0], 'A conta de quem pediu foi removida');
  assert.equal(h({ itens: [g(2)] }, { itens: [g(2)] })[0], 'Salvo sem mudança');
});
