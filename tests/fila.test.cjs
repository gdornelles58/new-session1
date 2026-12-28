const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

// Aparelho simulado: a mesma memória pode ser reaberta, como ao fechar e abrir o app.
function aparelho(memoria = {}) {
  const w = new JSDOM('', { runScripts: 'outside-only', url: 'https://localhost' }).window;
  for (const [k, v] of Object.entries(memoria)) w.localStorage.setItem(k, v);
  for (const p of ['itens', 'pedidos']) w.eval(fs.readFileSync('app-src/' + p + '.js', 'utf8'));
  return w;
}
// Servidor simulado com a regra do banco: uma gravação por chave.
function servidor(regra = () => null) {
  const s = { gravados: new Map(), chamadas: [] };
  s.rpc = async (nome, p) => {
    s.chamadas.push(p);
    const n = s.chamadas.filter((x) => x.p_chave === p.p_chave).length;
    const gravar = () => s.gravados.has(p.p_chave) || s.gravados.set(p.p_chave, { id: 'p' + s.gravados.size, itens: p.p_itens });
    const r = await regra(p, n, gravar);
    if (r) return r;
    gravar();
    return { data: s.gravados.get(p.p_chave), status: 200 };
  };
  return s;
}
function abrir(w, s, extra) {
  const feitos = [], avisos = [];
  const f = w.Pedidos.fila(s, 'ana', () => true, (t) => avisos.push(t), (d, i) => feitos.push([d, i]), extra);
  return Object.assign(f, { feitos, avisos });
}
const memoria = (w) => Object.fromEntries(Object.keys(w.localStorage).map((k) => [k, w.localStorage.getItem(k)]));
const reabrir = (w, s) => abrir(aparelho(memoria(w)), s);
const peca = (forn, qtd = 1) => ({ forn, qtd });
const recusa = { error: { code: '22023', message: 'Item 1: código recusado.' }, status: 400 };
const REDE = { error: { code: '', message: 'TypeError: Failed to fetch' }, status: 0 };
const espera = (codigo, texto) => (e) => e.code === codigo && (!texto || texto.test(e.message));

test('recusado no início da fila não trava os seguintes e fica visível com o motivo', async () => {
  const w = aparelho(), s = servidor((p) => (p.p_itens[0].forn === 'RUIM' ? recusa : null)), f = abrir(w, s);
  const ruim = f.incluir('terminais', [peca('RUIM')], ''), b = f.incluir('terminais', [peca('B')], ''), c = f.incluir('engates', [peca('C')], '');
  await f.sincronizar();
  assert.deepEqual(f.feitos.map(([, i]) => i.p_chave), [b, c]);
  assert.equal(f.estado(ruim), 'recusado');
  assert.equal(f.erro(ruim), 'Item 1: código recusado.');
  assert.match(f.resumo(), /não foi aceito/);
  assert.equal(f.incerto(ruim), false);
  const antes = s.chamadas.length;
  await f.sincronizar();
  assert.equal(s.chamadas.length, antes, 'recusado não é reenviado sozinho');
  const g = reabrir(w, s);
  assert.equal(g.estado(ruim), 'recusado', 'continua recusado depois de fechar e abrir');
  g.remover(ruim);
  assert.equal(g.ler().length, 0);
});
test('resposta perdida, app fechado e reaberto: um pedido só', async () => {
  const w = aparelho(), s = servidor((p, n, gravar) => (n === 1 ? (gravar(), REDE) : null)), f = abrir(w, s);
  const k = f.incluir('terminais', [peca('A')], '');
  await f.sincronizar();
  assert.equal(f.estado(k), 'falha');
  assert.equal(f.incerto(k), true);
  assert.equal(f.feitos.length, 0);
  const g = reabrir(w, s);
  assert.equal(g.incerto(k), true);
  await g.sincronizar();
  assert.equal(s.gravados.size, 1);
  assert.equal(g.feitos.length, 1);
  assert.equal(g.estado(k), '');
});
test('requisição sem resposta não prende a fila', async () => {
  let travar = true;
  const s = servidor(() => (travar ? new Promise(() => {}) : null)), f = abrir(aparelho(), s, { limite: 30 });
  const k = f.incluir('terminais', [peca('A')], '');
  const p = f.sincronizar();
  assert.equal(f.estado(k), 'enviando');
  assert.equal(f.remover(k), false, 'não descarta no meio do envio');
  await p;
  assert.equal(f.estado(k), 'falha');
  travar = false;
  await f.sincronizar();
  assert.equal(f.ler().length, 0);
});
test('outra janela com a vez travada não prende a fila', async () => {
  const w = aparelho();
  Object.defineProperty(w.navigator, 'locks', { value: { request: (_, { signal }) => new Promise((_ok, fail) => signal.addEventListener('abort', () => fail(Error('AbortError')))) } });
  const f = abrir(w, servidor(), { limite: 30 });
  f.incluir('terminais', [peca('A')], '');
  await f.sincronizar();
  assert.equal(f.feitos.length, 1);
});
test('quem falha sempre no servidor não segura os outros e não mostra texto cru', async () => {
  const s = servidor((p) => (p.p_itens[0].forn === 'X' ? { error: { code: 'XX000', message: 'boom' }, status: 500 } : null)), f = abrir(aparelho(), s);
  const x = f.incluir('terminais', [peca('X')], '');
  f.incluir('terminais', [peca('B')], '');
  await f.sincronizar();
  assert.equal(f.feitos.length, 1);
  assert.equal(f.estado(x), 'falha');
  assert.doesNotMatch(f.erro(x), /boom/);
});
test('servidor sem a migração 005: mangueira espera, terminais passam', async () => {
  let atualizado = false;
  const s = servidor((p) => (!atualizado && p.p_categoria === 'mangueiras' ? { error: { code: 'P0001', message: 'Confira os itens' }, status: 400 } : null)), w = aparelho(), f = abrir(w, s);
  const m = f.incluir('mangueiras', [w.Itens.montar('mangueiras', { qtd: 1, esp: { forma: 'corte', familia: '2SN', bitola: '1/2"', comp_mm: 1500 } })], '');
  f.incluir('terminais', [peca('B')], '');
  await f.sincronizar();
  assert.equal(f.feitos.length, 1);
  assert.equal(f.estado(m), 'falha');
  assert.match(f.erro(m), /ainda não recebe Mangueiras/);
  atualizado = true;
  await f.sincronizar();
  assert.equal(f.ler().length, 0);
});
test('conta suspensa e sessão vencida guardam o pedido, sem recusar', async () => {
  for (const [r, texto] of [[{ error: { code: '42501', message: 'Conta não liberada' }, status: 403 }, /liberação/], [{ error: { code: 'P0001', message: 'Conta não liberada' }, status: 400 }, /liberação/], [{ error: { code: 'PGRST303', message: 'JWT expired' }, status: 401 }, /Entre de novo/]]) {
    const f = abrir(aparelho(), servidor(() => r)), k = f.incluir('terminais', [peca('A')], '');
    await f.sincronizar();
    assert.equal(f.estado(k), 'falha');
    assert.match(f.erro(k), texto);
  }
});
test('toque duplo gera um envio; pedido igual depois pede confirmação', async () => {
  const s = servidor(), f = abrir(aparelho(), s);
  const k = f.incluir('terminais', [peca('A')], '');
  assert.equal(f.incluir('terminais', [peca('A')], ''), k);
  await f.sincronizar();
  assert.equal(f.incluir('terminais', [peca('A')], ''), k, 'segundo toque depois de o primeiro já ter chegado');
  assert.equal(f.ler().length, 0);
  const g = abrir(aparelho({ 'dorneles:fila:ana': JSON.stringify([{ p_usuario: 'ana', p_categoria: 'terminais', p_itens: [peca('A')], p_obs: '', p_chave: 'antiga' }]) }), s);
  assert.throws(() => g.incluir('terminais', [peca('A')], ''), espera('IDENTICO'));
  assert.ok(g.incluir('terminais', [peca('A')], '', { repetido: true }));
  assert.equal(g.ler().length, 2);
});
test('pedido incluído durante o envio sai na mesma rodada; sincronizar repetido não duplica', async () => {
  const s = servidor(), f = abrir(aparelho(), s);
  f.incluir('terminais', [peca('A')], '');
  const p = f.sincronizar();
  f.incluir('terminais', [peca('B')], '');
  await Promise.all([p, f.sincronizar(), f.sincronizar()]);
  assert.equal(s.chamadas.length, 2);
  assert.equal(f.feitos.length, 2);
});
test('armazenamento cheio nunca diz que guardou', () => {
  const w = aparelho(), f = abrir(w, servidor());
  w.Storage.prototype.setItem = () => { throw new w.DOMException('The quota has been exceeded.', 'QuotaExceededError'); };
  assert.throws(() => f.incluir('terminais', [peca('A')], ''), espera('ARMAZENAMENTO', /Libere espaço/));
  assert.equal(f.ler().length, 0);
  w.Storage.prototype.setItem = () => {}; // aceita e não grava
  assert.throws(() => f.incluir('terminais', [peca('A')], ''), espera('ARMAZENAMENTO'));
});
test('recebido pelo servidor, mas o aparelho não deixa apagar da fila: confirma uma vez só', async () => {
  const w = aparelho(), s = servidor(), f = abrir(w, s);
  f.incluir('terminais', [peca('A')], '');
  w.Storage.prototype.setItem = () => { throw Error(); };
  await f.sincronizar();
  await f.sincronizar();
  assert.equal(f.feitos.length, 1);
  assert.equal(s.chamadas.length, 1);
});
test('fila cortada no meio: recupera os inteiros, guarda o texto original e avisa', () => {
  const um = JSON.stringify({ p_usuario: 'ana', p_categoria: 'terminais', p_itens: [peca('A')], p_obs: '', p_chave: 'k1' });
  const cortado = '[' + um + ',{"p_usuario":"ana","p_categoria":"terminais","p_itens":[{"forn":"B","qt';
  const w = aparelho({ 'dorneles:fila:ana': cortado }), f = abrir(w, servidor());
  assert.equal(f.ler().map((x) => x.p_chave).join(), 'k1');
  assert.match(f.danos(), /Outro pedido foi recuperado/);
  assert.match(abrir(w, servidor()).danos(), /danificado/, 'o recado sobrevive a fechar o app');
  f.danosVistos();
  assert.equal(f.danos(), '');
  assert.deepEqual(JSON.parse(w.localStorage.getItem('dorneles:fila-danificada:ana')), [cortado]);
  f.incluir('terminais', [peca('C')], '');
  assert.equal(f.ler().length, 2);
});
test('entradas nulas ou sem lista de itens não derrubam o app nem somem sem cópia', async () => {
  const bom = { p_usuario: 'ana', p_categoria: 'terminais', p_itens: [peca('A')], p_obs: '', p_chave: 'k1' };
  const w = aparelho({ 'dorneles:fila:ana': JSON.stringify([null, 5, { p_chave: 'x' }, { ...bom, p_itens: 'nada' }, { ...bom, p_itens: [null] }, bom]) });
  const f = abrir(w, servidor());
  await f.sincronizar();
  assert.equal(f.feitos.length, 1);
  assert.ok(w.localStorage.getItem('dorneles:fila-danificada:ana'));
});
test('texto danificado que não pôde ser copiado não é apagado por um pedido novo', () => {
  const w = aparelho({ 'dorneles:fila:ana': '[{"p_usu' }), original = w.Storage.prototype.setItem, f = abrir(w, servidor());
  w.Storage.prototype.setItem = function (k, v) { if (k.includes('danificada')) throw Error(); original.call(this, k, v); };
  assert.equal(f.ler().length, 0);
  f.incluir('terminais', [peca('A')], '');
  assert.equal(f.ler().length, 1, 'o pedido novo tem a própria gaveta');
  assert.equal(w.localStorage.getItem('dorneles:fila:ana'), '[{"p_usu');
});
test('quantidade em texto vira número, texto inválido para o banco sai, observação longa é avisada', () => {
  const f = abrir(aparelho(), servidor());
  f.incluir('terminais', [{ forn: 'A\u0000\ud83d', qtd: '5' }], ' oi ');
  assert.equal(JSON.stringify(f.ler()[0].p_itens), '[{"forn":"A","qtd":5}]');
  assert.equal(f.ler()[0].p_obs, 'oi');
  assert.throws(() => f.incluir('terminais', [peca('A')], 'x'.repeat(501)), espera('ITENS', /501 letras/));
});

test('duas janelas na mesma conta: pedido incluído enquanto a outra envia não some', async () => {
  const w = aparelho(), s = servidor(), a = abrir(w, s), b = abrir(w, s);
  // A janela A já leu a fila quando a B guarda um pedido: gravar a lista inteira apagaria o da B.
  const ler = w.Storage.prototype.getItem, chaves = [];
  a.incluir('terminais', [peca('A1')], '');
  let vez = 0;
  w.Storage.prototype.getItem = function (k) {
    const v = ler.call(this, k);
    if (/^dorneles:fila:ana:/.test(k) && vez++ === 1) chaves.push(b.incluir('terminais', [peca('B1')], ''));
    return v;
  };
  chaves.push(a.incluir('terminais', [peca('A2')], ''));
  w.Storage.prototype.getItem = ler;
  assert.equal(chaves.length, 2);
  for (let n = 0; n < 40; n++) {
    chaves.push((n % 2 ? a : b).incluir('terminais', [peca('N' + n)], ''));
    if (n % 3 === 0) a.sincronizar();
    if (n % 5 === 0) b.sincronizar();
    await new Promise((ok) => setTimeout(ok, 1));
  }
  await Promise.all([a.sincronizar(), b.sincronizar()]);
  await a.sincronizar();
  assert.equal(a.ler().length, 0);
  for (const k of chaves) assert.ok(s.gravados.has(k), 'pedido perdido');
  assert.equal(s.gravados.size, 43);
});
test('fila da 1.4.0 passa para o formato novo sem perder, repetir nem trocar a ordem', async () => {
  const antigo = (n, mais = {}) => ({ p_usuario: 'ana', p_categoria: 'terminais', p_itens: [peca('P' + n)], p_obs: '', p_chave: 'k' + n, ...mais });
  const lista = [antigo(1, { tentado: 1 }), antigo(2, { recusado: 'Confira.' }), antigo(3)];
  const w = aparelho({ 'dorneles:fila:ana': JSON.stringify(lista) }), s = servidor(), original = w.Storage.prototype.setItem;
  // Sem espaço para mudar: a lista antiga fica onde está e continua valendo.
  w.Storage.prototype.setItem = () => { throw Error(); };
  const f = abrir(w, s);
  assert.equal(f.ler().map((x) => x.p_chave).join(), 'k1,k2,k3');
  assert.ok(w.localStorage.getItem('dorneles:fila:ana'));
  w.Storage.prototype.setItem = original;
  f.incluir('terminais', [peca('P4')], '');
  assert.equal(w.localStorage.getItem('dorneles:fila:ana'), null);
  assert.equal(f.ler().map((x) => x.p_itens[0].forn).join(), 'P1,P2,P3,P4');
  assert.deepEqual([f.incerto('k1'), f.estado('k2'), f.erro('k2')], [true, 'recusado', 'Confira.']);
  const g = reabrir(w, s);
  await g.sincronizar();
  assert.equal(s.chamadas.map((x) => x.p_itens[0].forn).join(), 'P1,P3,P4');
  assert.equal(g.ler().map((x) => x.p_chave).join(), 'k2');
});

test('lista antiga danificada não entra em ciclo quando a tela relê a fila a cada aviso', async () => {
  const bom = { p_usuario: 'ana', p_categoria: 'terminais', p_itens: [peca('A')], p_obs: '', p_chave: 'k1' };
  for (const texto of [JSON.stringify([null, bom]), '[' + JSON.stringify(bom) + ',{"p_us', 'lixo total']) {
    const w = aparelho({ 'dorneles:fila:ana': texto }), s = servidor();
    let telas = 0;
    const f = w.Pedidos.fila(s, 'ana', () => true, () => { if (++telas > 50) throw Error('ciclo'); f.resumo(); f.ler(); }, () => {});
    f.ler();
    await f.sincronizar();
    assert.equal(s.gravados.size, texto === 'lixo total' ? 0 : 1, texto);
    assert.match(f.danos(), /danificado/);
  }
});
test('descartar vale também para o pedido que ficou na lista antiga por falta de espaço', async () => {
  const p = (k) => ({ p_usuario: 'ana', p_categoria: 'terminais', p_itens: [peca(k)], p_obs: '', p_chave: k });
  const w = aparelho({ 'dorneles:fila:ana': JSON.stringify([p('k1'), p('k2')]) }), original = w.Storage.prototype.setItem;
  w.Storage.prototype.setItem = function (k, v) { if (k.startsWith('dorneles:fila:ana:')) throw Error('cheio'); original.call(this, k, v); };
  const s = servidor(), f = abrir(w, s);
  assert.equal(f.ler().length, 2);
  f.remover('k1');
  assert.equal(f.ler().map((x) => x.p_chave).join(), 'k2');
  await f.sincronizar();
  assert.deepEqual([...s.gravados.keys()], ['k2']);
  assert.equal(f.ler().length, 0);
});
test('só fica em dúvida o envio sem resposta clara', async () => {
  const clara = { error: { code: 'XX000', message: 'erro' }, status: 500 };
  for (const [r, duvida] of [[REDE, true], [clara, false]]) {
    const f = abrir(aparelho(), servidor(() => r)), k = f.incluir('terminais', [peca('A')], '');
    await f.sincronizar();
    assert.equal(f.incerto(k), duvida);
  }
});
