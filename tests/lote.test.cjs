const { test } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const fs = require('node:fs');
test('lote com duas etiquetas, duplicata e confiança baixa requer confirmação', async (t) => {
  const win = new JSDOM('<div id="lote"></div>', { runScripts: 'outside-only' }).window;
  t.after(() => win.close());
  win.URL.createObjectURL = () => 'blob:foto';
  win.URL.revokeObjectURL = () => {};
  win.Image = class {
    naturalWidth = 500;
    naturalHeight = 500;
    async decode() {}
  };
  Object.assign(win.HTMLCanvasElement.prototype, {
    getContext: () => ({ drawImage() {} }),
    toBlob: (cb) => cb({}),
    toDataURL: () => 'data:image/jpeg;base64,QUJD',
  });
  for (const p of ['catalogo', 'pedidos', 'lote'])
    win.eval(fs.readFileSync('app-src/' + p + '.js', 'utf8'));
  let leituras = 0,
    adicionados = [],
    confirmacoes = 0;
  const root = win.document.querySelector('#lote');
  const etiquetas = [
    { codigo: 'FJ 06-06', confianca: 0.69 },
    { codigo: 'FJ 08-08', confianca: 0.99 },
  ];
  const lote = win.Lote({
    root,
    read: async () => {
      leituras++;
      return { ...etiquetas[0], etiquetas };
    },
    onAdd: (itens) => {
      adicionados = itens;
      return true;
    },
    convert: win.CATALOGO.convert,
  });
  const foto = { type: 'image/jpeg' };
  lote.addFiles([foto, foto]);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(leituras, 1);
  assert.match(root.textContent, /Foto repetida/);
  for (const input of root.querySelectorAll('[data-qtd]')) {
    input.value = '3';
    input.dispatchEvent(new win.Event('input', { bubbles: true }));
  }
  win.confirm = () => {
    confirmacoes++;
    return false;
  };
  root.querySelector('[data-addall]').click();
  assert.equal(confirmacoes, 1);
  assert.equal(adicionados.length, 0);
  win.confirm = () => true;
  root.querySelector('[data-addall]').click();
  assert.equal(adicionados.length, 2);
  lote.addFiles([foto]);
  lote.reset();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(root.querySelectorAll('.lote-item').length, 0);
});
