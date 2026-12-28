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
  assert.match(root.textContent, /Esta foto já está na lista/);
  for (const input of root.querySelectorAll('[data-qtd]')) {
    input.value = '3';
    input.dispatchEvent(new win.Event('input', { bubbles: true }));
  }
  win.Mov = {
    confirmar: async () => {
      confirmacoes++;
      return false;
    },
  };
  root.querySelector('[data-addall]').click();
  await new Promise((r) => setTimeout(r));
  assert.equal(confirmacoes, 1);
  assert.equal(adicionados.length, 0);
  win.Mov.confirmar = async () => true;
  root.querySelector('[data-addall]').click();
  await new Promise((r) => setTimeout(r));
  assert.equal(adicionados.length, 2);
  lote.addFiles([foto]);
  lote.reset();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(root.querySelectorAll('.lote-item').length, 0);
});

test('editar código lido pela IA aciona corrigir e limpa o item do lote', async (t) => {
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
    toDataURL: () => 'data:image/jpeg;base64,REVGRw==',
  });
  for (const p of ['catalogo', 'pedidos', 'lote'])
    win.eval(fs.readFileSync('app-src/' + p + '.js', 'utf8'));
  const correcoes = [];
  let adicionados = [];
  const root = win.document.querySelector('#lote');
  const lote = win.Lote({
    root,
    read: async () => ({ codigo: 'FJ 06-06', origem: 'etiqueta', confianca: 0.95 }),
    corrigir: (info, codigo) => correcoes.push({ sugerido: info.codigo, corrigido: codigo }),
    associar: () => null,
    onAdd: (itens) => {
      adicionados = itens;
      return true;
    },
    convert: win.CATALOGO.convert,
  });
  lote.addFiles([{ type: 'image/jpeg' }]);
  await new Promise((r) => setTimeout(r, 30));
  const codInput = root.querySelector('[data-cod]');
  codInput.value = 'FJ 08-08';
  codInput.dispatchEvent(new win.Event('input', { bubbles: true }));
  const qtdInput = root.querySelector('[data-qtd]');
  qtdInput.value = '2';
  qtdInput.dispatchEvent(new win.Event('input', { bubbles: true }));
  root.querySelector('[data-addall]').click();
  assert.equal(adicionados.length, 1);
  assert.equal(adicionados[0].forn, '100FJ-08-08');
  assert.deepEqual(correcoes, [{ sugerido: 'FJ 06-06', corrigido: 'FJ 08-08' }]);
  assert.equal(root.querySelectorAll('.lote-item').length, 0);
});

test('código de barras consulta e salva associação sem ReferenceError', async (t) => {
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
    toDataURL: () => 'data:image/jpeg;base64,QkFS',
  });
  win.Operacao = {
    barras: async () => ({ codigo: '7891234567890', origem: 'etiqueta', confianca: 1 }),
  };
  win.Mov = { confirmar: async () => true };
  for (const p of ['catalogo', 'pedidos', 'lote'])
    win.eval(fs.readFileSync('app-src/' + p + '.js', 'utf8'));
  const associacoes = new Map();
  const root = win.document.querySelector('#lote');
  const lote = win.Lote({
    root,
    read: async () => ({ codigo: null }),
    associar: (barra, codigo) => {
      if (codigo) associacoes.set(barra, codigo);
      return associacoes.get(barra);
    },
    corrigir: () => {},
    onAdd: () => true,
    convert: win.CATALOGO.convert,
  });
  lote.camera(true);
  const cam = root.querySelector('[data-cam]');
  Object.defineProperty(cam, 'files', { configurable: true, value: [{ type: 'image/jpeg' }] });
  cam.dispatchEvent(new win.Event('change'));
  await new Promise((r) => setTimeout(r, 30));
  const codInput = root.querySelector('[data-cod]');
  assert.equal(codInput.value, '7891234567890');
  codInput.value = 'FJ 06-06';
  codInput.dispatchEvent(new win.Event('input', { bubbles: true }));
  const qtdInput = root.querySelector('[data-qtd]');
  qtdInput.value = '4';
  qtdInput.dispatchEvent(new win.Event('input', { bubbles: true }));
  root.querySelector('[data-addall]').click();
  await new Promise((r) => setTimeout(r));
  assert.equal(associacoes.get('7891234567890'), 'FJ 06-06');
  assert.equal(root.querySelectorAll('.lote-item').length, 0);
});
