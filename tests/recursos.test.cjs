const { test } = require('node:test');
const assert = require('node:assert/strict');
const { unzipSync, strFromU8 } = require('fflate');
const fs = require('node:fs');
const vm = require('node:vm');
const ctx = {
  console,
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
vm.runInNewContext(fs.readFileSync('app-src/vendor/recursos.js', 'utf8'), ctx);
const R = ctx.Recursos;
const lista = [{ itens: [{ forn: '001234', desc: 'A & B', qtd: 7, categoria: 'engates' }] }];
test('Excel preserva zeros iniciais e gera quantidades numéricas', () => {
  const arquivos = unzipSync(R.gerar('excel', lista));
  const folha = strFromU8(arquivos['xl/worksheets/sheet1.xml']);
  assert.match(folha, /<t>001234<\/t>/);
  assert.match(folha, /<v>7<\/v>/);
  assert.match(folha, /A &amp; B/);
});
test('PDF de várias páginas', () => {
  const pdf = Buffer.from(R.gerar('pdf', Array(50).fill(lista[0]))).toString('latin1');
  assert.match(pdf, /^%PDF/);
  assert.ok(pdf.match(/\/Type \/Page\b/g).length > 1);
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
