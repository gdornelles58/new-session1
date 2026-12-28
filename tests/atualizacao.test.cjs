const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { JSDOM } = require('jsdom');
const { conferir, chavePublica } = require('../scripts/conferir-assinatura.cjs');

const BASE = 'https://raw.githubusercontent.com/gdornelles58/new-session1/main/dist/android/Pedidos-Dorneles-';
const espera = (ms = 15) => new Promise((r) => setTimeout(r, ms));
// App Android simulado: `servidor` é o manifesto publicado e `instalar`, a parte nativa.
async function abrir(t, { versao = '1.4.0', servidor, instalar = async () => {}, trabalho = [], confirmar = async () => true }) {
  const w = new JSDOM(fs.readFileSync('app-src/index.html', 'utf8'), { runScripts: 'outside-only', url: 'https://localhost' }).window;
  t.after(() => w.close());
  const pedidos = [], $ = (id) => w.document.getElementById(id);
  w.setTimeout = (f, ms) => setTimeout(f, ms > 2000 && ms < 3000 ? 0 : ms).unref?.();
  w.fetch = async () => { const s = servidor(); if (s instanceof Error) throw s; return { ok: true, json: async () => s }; };
  w.Capacitor = { isNativePlatform: () => true, Plugins: { Atualizador: { info: async () => ({ versao }), instalar: async (p) => (pedidos.push(p), instalar(p)) } } };
  w.trabalhoAberto = () => trabalho;
  w.Mov = { confirmar };
  w.eval(fs.readFileSync('app-src/atualizacao.js', 'utf8'));
  await espera();
  return { $, pedidos, w };
}
const manifesto = (v) => ({ versao: v, notas: 'Notas ' + v, url: BASE + v + '.apk', sha256: 'a'.repeat(64) });

test('aviso antigo na tela instala a versão publicada agora, não a de quando apareceu', async (t) => {
  let atual = manifesto('1.5.0');
  const { $, pedidos } = await abrir(t, { servidor: () => atual });
  assert.equal($('atuBar').hidden, false);
  assert.match($('atuTit').textContent, /1\.5\.0/);
  atual = { ...manifesto('1.5.1'), sha256: 'b'.repeat(64) };
  $('atuOk').click();
  await espera();
  assert.deepEqual({ ...pedidos[0] }, { url: BASE + '1.5.1.apk', sha256: 'b'.repeat(64) });
  assert.equal(pedidos.length, 1);
  assert.match($('atuTit').textContent, /1\.5\.1/);
});
test('atualizar com trabalho aberto pergunta antes e recusar não baixa nada', async (t) => {
  let pergunta = '';
  const { $, pedidos } = await abrir(t, { servidor: () => manifesto('1.5.0'), trabalho: ['a edição de um pedido', 'fotos ainda não adicionadas ao pedido'], confirmar: async (x) => ((pergunta = x), false) });
  $('atuOk').click();
  await espera();
  assert.match(pergunta, /a edição de um pedido e fotos ainda não adicionadas/);
  assert.deepEqual(pedidos, []);
  assert.equal($('atuOk').disabled, false);
});
test('falhas viram frase em português, sem erro técnico, e dá para tentar de novo', async (t) => {
  let falha = Object.assign(new Error('HTTP 404'), {});
  const { $, pedidos } = await abrir(t, { servidor: () => manifesto('1.5.0'), instalar: async () => { if (falha) throw falha; } });
  const tocar = async () => { $('atuOk').click(); await espera(); return $('atuTxt').textContent; };
  assert.match(await tocar(), /Não deu para baixar/);
  assert.doesNotMatch($('atuTxt').textContent, /HTTP|404/);
  falha = Object.assign(new Error('x'), { code: 'PERMISSAO' });
  assert.match(await tocar(), /Permitir desta fonte/);
  falha = Object.assign(new Error('x'), { code: 'ARQUIVO' });
  assert.match(await tocar(), /não passou na conferência/);
  falha = null;
  assert.match(await tocar(), /Confirme em "Atualizar"/);
  assert.equal(pedidos.length, 4);
});
test('não oferece versão igual, menor, de outro endereço nem quando não sabe a instalada', async (t) => {
  for (const [versao, m] of [['1.5.0', manifesto('1.5.0')], ['1.5.0', manifesto('1.4.9')], ['1.4.0', { ...manifesto('1.5.0'), url: 'https://exemplo.com/a.apk' }], ['', manifesto('1.5.0')], ['1.4.0', new Error('sem rede')]]) {
    const { $ } = await abrir(t, { versao, servidor: () => m });
    assert.equal($('atuBar').hidden, true, versao + ' ' + (m.versao || m.message));
  }
});
test('assinatura do instalador: aceita a certa, recusa arquivo trocado e outra chave', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const id = Buffer.from('12345678'), arquivo = Buffer.from('instalador de teste');
  const assinar = (dados, chave = privateKey) => {
    const s = crypto.sign(null, crypto.createHash('blake2b512').update(dados).digest(), chave), nota = 'timestamp:1\tfile:teste.exe';
    return Buffer.from(['untrusted comment: x', Buffer.concat([Buffer.from('ED'), id, s]).toString('base64'), 'trusted comment: ' + nota, crypto.sign(null, Buffer.concat([s, Buffer.from(nota)]), chave).toString('base64'), ''].join('\n')).toString('base64');
  };
  const publica = { id, chave: publicKey };
  assert.match(conferir(arquivo, assinar(arquivo), publica), /teste\.exe/);
  assert.throws(() => conferir(Buffer.from('trocado'), assinar(arquivo), publica), /não confere/);
  assert.throws(() => conferir(arquivo, assinar(arquivo, crypto.generateKeyPairSync('ed25519').privateKey), publica), /não confere/);
  assert.throws(() => conferir(arquivo, assinar(arquivo)), /outra chave/);
  assert.equal(chavePublica().id.length, 8);
});
