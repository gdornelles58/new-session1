const { test } = require('node:test');
const assert = require('node:assert/strict');
const { unzipSync, strFromU8 } = require('fflate');
const fs = require('node:fs');
const vm = require('node:vm');
const ctx = {
  console,
  setInterval,
  clearInterval,
  TextEncoder,
  TextDecoder,
  Uint8Array,
  Uint8ClampedArray,
  ArrayBuffer,
  atob,
  btoa,
  setTimeout,
  clearTimeout,
};
ctx.self = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('app-src/vendor/recursos.js', 'utf8'), ctx);
ctx.window = ctx;
for (const f of ['catalogo', 'itens', 'pedidos']) vm.runInContext(fs.readFileSync('app-src/' + f + '.js', 'utf8'), ctx);
Object.assign(ctx, { document: { currentScript: null }, addEventListener() {} });
vm.runInContext(fs.readFileSync('app-src/operacao.js', 'utf8'), ctx);
const { Recursos: R, Itens, Operacao } = ctx;

const corte = (qtd, comp_mm, mais = {}) => Itens.montar('mangueiras', { qtd, esp: { forma: 'corte', ref: 'R2AT-08', familia: 'R2AT', bitola: '1/2"', comp_mm, aplicacao: '', ...mais } });
const montada = Itens.montar('mangueiras', { qtd: 2, esp: { forma: 'montada', ref: 'R2AT-08', familia: 'R2AT', bitola: '1/2"', comp_mm: 1200, lado_a: 'Fêmea JIC 7/8″', lado_b: 'Macho ≤ NPT 1/2', angulo: 90, aplicacao: '' } });
const gaxeta = Itens.montar('vedacoes', { qtd: 3, esp: { tipo: 'gaxeta', perfil: 'U', ref: '', material: 'PU', aplicacao: 'haste', medida: 'peca', un: 'mm', di: '50', de: '60.5', alt: '10', alt2: '' } });
const duvidosa = Itens.montar('vedacoes', { qtd: 1, esp: { tipo: 'raspador', perfil: '', ref: '', material: '', aplicacao: 'haste', medida: 'peca', un: 'pol', di: '1 1/2', de: '', alt: '', alt2: '', conferir: true, duvida: 'altura' } });
const pedido = (id, categoria, itens, mais = {}) => ({ id: id + '-0000-4000-8000-000000000000', autor_nome: 'Conta de teste', criado_em: '2026-05-04T15:00:00Z', etapa: 0, categoria, itens, obs: '', ...mais });
const lista = [
  pedido('aaaaaaaa', 'engates', [{ forn: '001234', cod: '00077', desc: 'A & B', qtd: 7 }], { obs: 'Urgente' }),
  pedido('bbbbbbbb', 'mangueiras', [corte(3, 1500), corte(2, 1500), montada]),
  pedido('cccccccc', 'vedacoes', [gaxeta, duvidosa]),
];

// Lê a folha como tabela: [{ titulo: valor }], número como número.
function ler(bytes, n = 1) {
  const folha = strFromU8(unzipSync(bytes)['xl/worksheets/sheet' + n + '.xml']);
  const linhas = [...folha.matchAll(/<row>(.*?)<\/row>/gs)].map((l) =>
    [...l[1].matchAll(/<c(?:\/>|[^>]*>(.*?)<\/c>)/gs)].map((c) => {
      const num = c[1]?.match(/<v>(.*)<\/v>/),
        txt = c[1]?.match(/<t[^>]*>(.*)<\/t>/s);
      return num ? Number(num[1]) : txt ? txt[1] : '';
    })
  );
  return linhas.slice(1).map((l) => Object.fromEntries(linhas[0].map((t, k) => [t, l[k]])));
}
test('Excel: código com zeros é texto; quantidade, comprimento e metros são números separados', () => {
  const l = ler(R.gerar('excel', lista));
  assert.equal(l.length, 6);
  assert.equal(l[0]['Referência'], '001234');
  assert.equal(l[0]['Código'], '00077');
  assert.equal(l[0]['Descrição'], 'A &amp; B');
  assert.equal(l[0].Quantidade, 7);
  assert.equal(l[0]['Observação do pedido'], 'Urgente');
  assert.equal(l[0].Data, 46146); // 04/05/2026 na contagem do Excel
  assert.deepEqual([l[1].Quantidade, l[1].Unidade, l[1]['Comprimento de cada (m)'], l[1]['Total de metros cortados']], [3, 'cortes', 1.5, 4.5]);
  assert.deepEqual([l[3].Unidade, l[3]['Comprimento de cada (m)'], l[3]['Total de metros cortados'], l[3]['Orientação (graus)']], ['peças', 1.2, '', 90]);
  assert.deepEqual([l[4].Interno, l[4].Externo, l[4]['Unidade da medida']], [50, 60.5, 'mm']);
  assert.deepEqual([l[5].Interno, l[5]['Situação'], l[5]['Dúvida']], ['1 1/2', 'A conferir', 'altura']);
  assert.doesNotMatch(JSON.stringify(l), / ~[0-9a-z]{4}"/, 'a marca interna não aparece');
});
test('Excel: quantidade inválida de pedido antigo não corrompe a planilha', () => {
  const bytes = R.gerar('excel', [pedido('dddddddd', 'terminais', [{ forn: 'T1', qtd: 'x' }, { forn: 'T2' }, { forn: '=1+1', desc: '\u0000\uffff<b>', qtd: 1 }])]);
  const folha = strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']);
  assert.doesNotMatch(folha, /NaN|undefined|<f>|[\u0000\uffff]/);
  assert.match(ler(bytes)[0].Quantidade, /quantidade inválida/);
  assert.equal(ler(bytes)[2]['Referência'], '=1+1');
});
test('Compra: soma o igual, separa metros de peças e tira do fornecedor o que falta conferir', () => {
  const c = Operacao.compra(lista);
  const cortes = c.grupos.find((g) => g.id === 'corte');
  assert.equal(cortes.linhas.length, 1);
  assert.equal(cortes.linhas[0].qtd, 5);
  assert.equal(cortes.totais.mm, 7500);
  assert.equal(c.grupos.find((g) => g.id === 'montada').totais.pecas, 2);
  assert.equal(c.conferir.length, 1);
  const texto = Operacao.textoCompra(c);
  assert.match(texto, /5 cortes de 1,50 m · total 7,50 m/);
  assert.doesNotMatch(texto, /A CONFERIR|\bRaspador\b/i);
  assert.match(Operacao.textoConferir(c), /Raspador/);
  const x = R.gerar('excel', c);
  assert.equal(ler(x).length, 4);
  assert.equal(ler(x, 2).length, 1);
  assert.equal(ler(x, 2)[0]['Situação'], 'A conferir');
  const p = Buffer.from(R.gerar('pdf', c)).toString('latin1');
  assert.doesNotMatch(p, /\bRaspador\b|conferir/i);
  assert.match(p, /Gaxeta/);
});
test('PDF: símbolos fora da fonte viram texto legível, sem corromper a linha', () => {
  const p = Buffer.from(R.gerar('pdf', [lista[1], pedido('eeeeeeee', 'terminais', [{ forn: 'T→1', desc: 'Ø 12 ½ 3⅝ − ação 😀', qtd: 1 }])])).toString('latin1');
  assert.match(p, /JIC 7\/8"/);
  assert.match(p, /Macho <= NPT/);
  assert.match(p, /T->1/);
  assert.ok(p.includes('\xd8 12 \xbd 3 5/8 - a\xe7\xe3o ?'));
  assert.doesNotMatch(p, /\0/);
});
test('PDF: várias páginas numeradas e texto longo inteiro', () => {
  const longo = pedido('ffffffff', 'terminais', [{ forn: 'T9', desc: 'palavra '.repeat(24).trim(), qtd: 1 }], { obs: 'X'.repeat(500) });
  const p = Buffer.from(R.gerar('pdf', [longo, ...Array(60).fill(lista[0])])).toString('latin1');
  assert.match(p, /^%PDF/);
  const paginas = p.match(/\/Type \/Page\b/g).length;
  assert.ok(paginas > 1);
  assert.ok(p.includes('P\xe1gina ' + paginas + ' de ' + paginas));
  assert.equal(p.match(/X/g).length >= 500, true);
  assert.equal(p.match(/palavra/g).length, 24);
});
test('decodifica foto sintética de código de barras EAN-13', () => {
  const L = [
    '0001101',
    '0011001',
    '0010011',
    '0111101',
    '0100011',
    '0110001',
    '0101111',
    '0111011',
    '0110111',
    '0001011',
  ];
  const inverter = (s) => s.replace(/[01]/g, (b) => (b === '1' ? '0' : '1'));
  const barras =
    '000000000000101' +
    [0, 1, 2, 3, 4, 5].map((i) => L[i]).join('') +
    '01010' +
    [6, 7, 8, 9, 0, 5].map((i) => inverter(L[i])).join('') +
    '101000000000000';
  const width = barras.length * 3,
    height = 100,
    data = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < width * height; p++)
    if (barras[Math.floor((p % width) / 3)] === '0') data.fill(255, p * 4, p * 4 + 4);
  const valor = R.decodificar({ width, height, getContext: () => ({ getImageData: () => ({ data }) }) });
  assert.ok(['0012345678905', '012345678905'].includes(valor));
});
