// Contrato dos itens: medidas exatas, o que soma e o que não soma, textos hostis, versões antigas
// e a mesma decisão no aplicativo e no banco.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { banco } = require('./apoio-banco.cjs');
const ctx = {};
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['catalogo', 'itens', 'pedidos']) vm.runInContext(fs.readFileSync('app-src/' + f + '.js', 'utf8'), ctx);
const { Itens, Pedidos } = ctx;
const puro = (o) => JSON.parse(JSON.stringify(o));
const CORTE = { forma: 'corte', ref: 'R2-08', familia: 'R2AT', bitola: '1/2"', comp_mm: 1500 };
const MONTADA = { ...CORTE, forma: 'montada', lado_a: 'Fêmea JIC', lado_b: 'Macho NPT' };
const VED = { tipo: 'gaxeta', perfil: 'U', material: 'Poliuretano (PU)', aplicacao: 'haste', medida: 'peca', un: 'mm', di: '50', de: '60', alt: '10' };
const m = (esp = {}, qtd = 1) => puro(Itens.montar('mangueiras', { qtd, esp: { ...CORTE, ...esp } }));
const v = (esp = {}, qtd = 1) => puro(Itens.montar('vedacoes', { qtd, esp: { ...VED, ...esp } }));
const mm = (t, un) => Itens.lerComprimento(t, un).mm;
const med = (t, un) => Itens.lerMedida(t, un);

test('comprimento vira milímetro inteiro, sem conta com ponto flutuante', () => {
  for (const [t, un, n] of [['1,50', 'm', 1500], ['1.5', 'm', 1500], ['0,1', 'm', 100], ['0,29', 'm', 290], ['1,005', 'm', 1005], ['2,675', 'm', 2675], ['12', 'm', 12000], ['1500', 'mm', 1500]])
    assert.equal(mm(t, un), n, t + ' ' + un);
  for (let n = 1; n < 10000; n += 7) assert.equal(mm(Itens.metros(n).replace(' m', ''), 'm'), n);
  // Três cortes de 0,1 m somam 0,30 m, e um milhão de cortes de 9.999,999 m não perde nada.
  assert.equal(Itens.totais([['mangueiras', m({ comp_mm: 100 }, 3)]]).mm, 300);
  assert.match(Itens.quantidade('mangueiras', m({ comp_mm: 9999999 }, 999999)), /total 9999989000,001 m/);
});
test('comprimento ilegível, zero, negativo ou fino demais é recusado', () => {
  for (const t of ['', ' ', '0', '0,000', '-1', '1,2345', 'abc', '1e3', '1,5,2', '٣', '∞', '10000000']) assert.equal(mm(t, 'm'), undefined, JSON.stringify(t));
});
test('medida guarda a escrita: decimal em mm, decimal ou fração em polegada', () => {
  assert.equal(med('50,80', 'mm').v, '50.8');
  assert.equal(med('2 1/2', 'pol').v, '2 1/2');
  assert.equal(med('2.1/2', 'pol')?.v ?? med('2-1/2', 'pol').v, '2 1/2');
  for (const [t, un] of [['1.250', 'mm'], ['0', 'mm'], ['-5', 'mm'], ['1/2', 'mm'], ['5/2', 'pol'], ['1/0', 'pol'], ['1,23456', 'pol'], ['x', 'mm']]) assert.equal(med(t, un).v, undefined, t + ' ' + un);
  assert.equal(Itens.razao('0.5'), Itens.razao('1/2'));
  assert.equal(Itens.razao('2/4'), Itens.razao('1/2'));
  assert.notEqual(Itens.razao('0.3333'), Itens.razao('1/3'));
});
test('só soma o que é a mesma compra', () => {
  const linhas = (cat, itens) => Pedidos.consolidar([{ categoria: cat, itens }]).map((i) => i.qtd);
  assert.deepEqual(puro(linhas('mangueiras', [m({}, 2), m({ ref: 'r2-08', bitola: ' 1/2"' }, 3)])), [5]);
  for (const x of [{ comp_mm: 1501 }, { ref: 'R2-10' }, { familia: 'R1AT' }, { bitola: '5/8"' }, { aplicacao: 'Concha' }, { conferir: true }]) assert.equal(linhas('mangueiras', [m(), m(x)]).length, 2, JSON.stringify(x));
  const mt = (x) => m({ ...MONTADA, ...x });
  for (const x of [{ lado_a: 'Outro' }, { lado_b: 'Outro' }, { lado_a: MONTADA.lado_b, lado_b: MONTADA.lado_a }, { angulo: 90 }, { angulo: 0 }]) assert.equal(linhas('mangueiras', [mt({}), mt(x)]).length, 2, JSON.stringify(x));
  assert.equal(linhas('mangueiras', [m(), mt({})]).length, 2, 'cortada e montada nunca juntam');
  assert.deepEqual(puro(linhas('vedacoes', [v({ un: 'pol', di: '1/2', de: '1', alt: '1/4' }), v({ un: 'pol', di: '0.5', de: '1', alt: '0.25' })])), [2]);
  for (const x of [{ tipo: 'raspador' }, { perfil: 'V' }, { material: 'NBR' }, { aplicacao: 'pistao' }, { medida: 'alojamento' }, { un: 'pol' }, { di: '50.1' }, { alt2: '12' }, { conferir: true, duvida: 'x' }]) assert.equal(linhas('vedacoes', [v(), v(x)]).length, 2, JSON.stringify(x));
  // Engates: a Ref. repete em produtos diferentes do catálogo.
  assert.equal(linhas('engates', [{ forn: '1', cod: 'A', qtd: 1 }, { forn: '1', cod: 'B', qtd: 1 }]).length, 2);
});
test('todo produto de engates tem identidade própria', () => {
  const p = JSON.parse(fs.readFileSync('app-src/engates-catalogo.json', 'utf8')).produtos;
  const chaves = new Set(p.map((x) => Itens.chave('engates', { forn: x.ref || x.codigo || x.cod, cod: x.codigo || x.cod, desc: x.nome || x.desc })));
  assert.equal(chaves.size, p.length);
});
test('totais: peças e metros nunca viram um número só', () => {
  const t = Itens.totais([['terminais', { qtd: 3 }], ['mangueiras', m({}, 2)], ['mangueiras', m(MONTADA, 4)], ['vedacoes', v({}, 5)]]);
  assert.deepEqual([t.pecas, t.cortes, t.mm, t.texto], [12, 2, 3000, '12 peças e 2 cortes, 3,00 m']);
});
test('texto hostil sai limpo e cabe no contrato antigo', () => {
  const ruim = 'A\u202eB\u200b\u0000\n\t<b onx="1">\ud800 ' + '😀'.repeat(60);
  for (const [cat, i] of [['mangueiras', m({ ...MONTADA, ref: ruim, familia: ruim, bitola: ruim, lado_a: ruim, lado_b: ruim, aplicacao: ruim, conferir: true, duvida: ruim })], ['vedacoes', v({ perfil: ruim, ref: ruim, material: ruim, conferir: true, duvida: ruim })]]) {
    assert.equal(Itens.erroItem(cat, i), '');
    assert.ok(i.forn.length <= 40 && i.desc.length <= 200, i.forn.length + ' ' + i.desc.length);
    const j = JSON.stringify(i);
    assert.doesNotMatch(j, /[\u202e\u200b]|\\u0000|\\n|\\ud[89a-f]/i);
    assert.match(i.desc, /^\[A CONFERIR\]/);
  }
});
test('apps antigos leem código, medida essencial e quantidade', () => {
  const a = m({}, 7), b = v({ un: 'pol', di: '1 1/2', de: '2', alt: '1/4' });
  assert.match(a.forn, /^R2-08 1\/2" 1,50m ~[0-9a-z]{4}$/);
  assert.match(a.desc, /1,50 m/);
  assert.match(b.forn, /1 1\/2"x2"x1\/4" ~/);
  assert.match(b.desc, /int\. 1 1\/2" x ext\. 2" x alt\. 1\/4"/);
  // Código igual em item diferente faria o app antigo somar: a marca muda junto com a especificação.
  const marcas = new Set([{}, { aplicacao: 'X' }, { conferir: true }, { ref: 'r2-08 ' }].map((x) => m(x).forn.slice(-4)));
  assert.equal(marcas.size, 3);
  // Item de versões antigas continua valendo e somando.
  const velho = { forn: '100FJ-06-06', nosso: 'FJ 06-06', desc: 'Fêmea', qtd: '3' };
  assert.equal(Itens.erroItem('terminais', velho), '');
  assert.equal(Pedidos.consolidar([{ categoria: 'terminais', itens: [velho, { ...velho, qtd: 2 }] }])[0].qtd, 5);
  assert.notEqual(Itens.erroItem('terminais', { forn: a.forn, desc: a.desc, qtd: 1 }), '', 'mangueira não vira terminal');
});
test('item desconhecido ou estragado não derruba textos nem soma', () => {
  for (const [cat, i] of [['novidade', { forn: 'x', qtd: 1, esp: { a: 1 } }], ['mangueiras', { forn: 'x', qtd: 1 }], ['mangueiras', { forn: 'x', qtd: 1, esp: {} }], ['vedacoes', { forn: 'x', qtd: 1, esp: { v: 9 } }], [undefined, { qtd: 1 }]]) {
    for (const f of ['chave', 'detalhe', 'quantidade', 'linha', 'nome']) assert.doesNotThrow(() => Itens[f](cat, i), f);
    assert.doesNotThrow(() => Itens.totais([[cat, i]]));
  }
});

// Aplicativo e banco: a mesma decisão e o mesmo motivo.
test('paridade com o banco em milhares de itens', async (t) => {
  const b = await banco();
  t.after(() => b.db.close());
  let s = 20261228;
  const sorte = (l) => l[(s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) % l.length];
  const TROCAS = {
    mangueiras: {
      v: [2, '1', null], forma: ['montada', 'corte', '', null, 'x'], ref: ['', null, 'x'.repeat(40), 'x'.repeat(41), ' a', 'a  b', 'a\nb', 'a\u200bb', 5, {}], familia: ['', null, 'F'.repeat(41), []],
      bitola: ['', null, '1/2"', 'x'.repeat(21)], comp_mm: [1, 9999999, 10000000, 0, -5, 1.5, '1500', null, true], lado_a: ['', null, 'JIC', 'x'.repeat(61)], lado_b: ['', 'BSP', 7],
      angulo: [0, 359, 360, -1, 1.5, '90', null], aplicacao: ['', 'x'.repeat(61), 'Concha'], conferir: [true, false, null, 'true', 1], duvida: ['', 'x'.repeat(121), 'bitola'], extra: [1, null],
    },
    vedacoes: {
      v: [0, null], tipo: ['raspador', 'anel', null], perfil: ['', null, 'V', 'x'.repeat(41)], ref: ['', null, 'R-1', 3], material: ['', null, 'x'.repeat(41)], aplicacao: ['', 'pistao', 'x'.repeat(61)],
      medida: ['alojamento', '', null, 'x'], un: ['pol', 'mm', null, 'cm'], di: ['', null, '60', '61', '59.999', '0', '050', '50.0', '50,8', '1/2', '1 1/2', '3/2', '2/4', '0.1234', '0.12345', 50, '99999'], de: ['', null, '50', '2', '1.75', '70.125'],
      alt: ['', null, '10.5', '1/4', 'x'], alt2: ['', '12', '1/0'], conferir: [true, null, 0], duvida: ['', 'altura', 'x'.repeat(121)], comp_mm: [1],
    },
  };
  const casos = [];
  for (let n = 0; n < 6000; n++) {
    const cat = sorte(['mangueiras', 'vedacoes']), item = cat === 'mangueiras' ? m(sorte([{}, MONTADA, { conferir: true, duvida: 'x' }])) : v(sorte([{}, { un: 'pol', di: '1 1/2', de: '2', alt: '1/4' }, { perfil: '', ref: 'R-1' }, { alt: '', conferir: true }]));
    const trocas = sorte([1, 1, 1, 2, 2, 3]);
    for (let k = trocas; k--; ) { const campo = sorte(Object.keys(TROCAS[cat])), valor = sorte(TROCAS[cat][campo]); if (sorte([0, 0, 0, 0, 1])) delete item.esp[campo]; else item.esp[campo] = valor; }
    if (sorte([...Array(30).fill(0), 1])) Object.assign(item, sorte([{ qtd: 0 }, { qtd: '2' }, { qtd: 1.5 }, { qtd: 1000000 }, { esp: null }, { esp: [] }, { forn: '' }, { forn: 'x'.repeat(41) }, { desc: 'x'.repeat(201) }]));
    casos.push([sorte([...Array(20).fill(cat), 'terminais']), item, trocas === 1]);
  }
  for (const i of [{ forn: 'T', qtd: 1 }, { forn: 'T', qtd: '7' }, { forn: 'T', qtd: '07' }, { forn: ' ', qtd: 1 }, { forn: 5, qtd: 1 }, { forn: 'T', qtd: null }, { forn: 'T', qtd: 1, desc: null }, { forn: 'T', qtd: 1, nosso: 'x'.repeat(61) }, { forn: 'T ~ab12', qtd: 1 }, { forn: 'T', qtd: 1, esp: null }]) casos.push(['terminais', i], ['engates', i]);
  const { rows } = await b.db.query("select n, public.itens_erro(c->>0, jsonb_build_array(c->1)) e from jsonb_array_elements($1::jsonb) with ordinality x(c, n) order by n", [JSON.stringify(casos.map((c) => c.slice(0, 2)))]);
  let aceitos = 0;
  casos.forEach(([cat, i, um], n) => {
    const js = Itens.erroItem(cat, puro(i)), bd = rows[n].e, onde = cat + ' ' + JSON.stringify(i) + '\n app: ' + js + '\n banco: ' + bd;
    assert.equal(!js, !bd, onde);
    if (!js) aceitos++;
    else if (um && /^Item 1: /.test(bd)) // com um erro só, o motivo também é o mesmo
      assert.equal(bd.slice(8), js, onde);
  });
  assert.ok(aceitos > 500 && aceitos < casos.length - 500, 'amostra com os dois lados: ' + aceitos);
});
