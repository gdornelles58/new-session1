/* Conversa com o app instalado pela porta de depuração do WebView (só em máquina de teste).
   node webview.mjs <porta> gravar                 grava dados de exemplo
   node webview.mjs <porta> conferir-versao <versao> o app aberto é o desta versão
   node webview.mjs <porta> conferir <versao>      os dados continuam lá e o app abre nesta versão
   node webview.mjs <porta> avisar <manifesto.json> entrega este manifesto no lugar do publicado (Android) e toca em Atualizar
   node webview.mjs <porta> atualizar <versao>     espera o aviso desta versão e toca em Atualizar (Windows)
   Sem login: nada vai para o servidor da empresa. */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const [porta, acao, arg] = process.argv.slice(2);
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
async function ate(f, texto, limite = 60000) {
  const fim = Date.now() + limite;
  for (;;) {
    const v = await Promise.resolve().then(f).catch(() => null);
    if (v) return v;
    if (Date.now() > fim) throw new Error('Não aconteceu a tempo: ' + texto);
    await pausa(500);
  }
}
// Rascunho, fila e favoritos de uma conta inventada, nos formatos que a 1.3.0 já usa.
const DADOS = {
  'dorneles:conta-de-teste:terminais': JSON.stringify({ itens: [{ nosso: 'FJ 06-06', forn: '100FJ-06-06', desc: 'Exemplo', qtd: 7 }], obs: 'dado de teste' }),
  'dorneles:conta-de-teste:favoritos': JSON.stringify(['100FJ-06-06']),
  'dorneles:fila:conta-de-teste': JSON.stringify([{ p_usuario: 'conta-de-teste', p_categoria: 'terminais', p_itens: [{ nosso: 'FJ 06-06', forn: '100FJ-06-06', desc: 'Exemplo', qtd: 2 }], p_obs: '', p_chave: '00000000-0000-4000-8000-000000000001' }]),
};

const esperando = new Map(), ouvintes = [];
let ws = null, n = 0;
// A página pode trocar enquanto o app abre: a conexão cai, e a próxima pergunta conecta de novo.
async function conectar() {
  if (ws?.readyState === WebSocket.OPEN) return;
  const alvo = await ate(async () => (await (await fetch(`http://127.0.0.1:${porta}/json`)).json()).find((x) => x.type === 'page' && /localhost/.test(x.url)), 'a janela do app abrir');
  const este = (ws = new WebSocket(alvo.webSocketDebuggerUrl));
  este.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const [ok, nao] = esperando.get(m.id) || []; esperando.delete(m.id); m.error ? nao?.(new Error(m.error.message)) : ok?.(m.result); } else for (const o of ouvintes) o(m);
  };
  await new Promise((ok, nao) => { este.onopen = ok; este.onerror = este.onclose = () => nao(new Error('Sem conexão com o WebView.')); });
  este.onclose = () => { for (const [, nao] of esperando.values()) nao(new Error('A conexão com o WebView caiu.')); esperando.clear(); };
}
async function cmd(method, params = {}) {
  await conectar();
  const id = ++n;
  let relogio;
  const r = new Promise((ok, nao) => {
    esperando.set(id, [ok, nao]);
    relogio = setTimeout(() => { esperando.delete(id); nao(new Error('O WebView não respondeu a ' + method)); ws.close(); }, 20000);
  });
  ws.send(JSON.stringify({ id, method, params }));
  return r.finally(() => clearTimeout(relogio));
}
async function js(expression) {
  const r = await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
await ate(() => js("document.readyState === 'complete' && !!window.Pedidos"), 'os scripts do app carregarem');
const aviso = () => js("(() => { const b = document.getElementById('atuBar'); return b && !b.hidden ? document.getElementById('atuTit').textContent + ' | ' + document.getElementById('atuTxt').textContent : ''; })()");

if (acao === 'gravar') {
  await js(`for (const [k, v] of Object.entries(${JSON.stringify(DADOS)})) localStorage.setItem(k, v)`);
  console.log('Dados gravados em', await js('location.origin'));
  await pausa(8000); // o WebView leva alguns segundos para gravar em disco
} else if (acao.startsWith('conferir')) {
  if (acao === 'conferir') {
    const lidos = await js(`Object.fromEntries(${JSON.stringify(Object.keys(DADOS))}.map((k) => [k, localStorage.getItem(k)]))`);
    assert.deepEqual(lidos, DADOS, 'os dados gravados antes da atualização continuam iguais');
  }
  const versao = await js("window.__TAURI__ ? window.__TAURI__.app.getVersion() : window.Capacitor.Plugins.Atualizador.info().then((i) => i.versao)");
  assert.equal(versao, arg);
  assert.equal(await js("[...document.querySelectorAll('main > section')].filter((s) => s.offsetParent).length"), 1, 'uma tela visível');
  console.log('Versão', versao, acao === 'conferir' ? 'aberta, com os dados anteriores.' : 'aberta.');
} else if (acao === 'avisar' || acao === 'atualizar') {
  if (acao === 'avisar') {
    const corpo = readFileSync(arg);
    ouvintes.push((m) => m.method === 'Fetch.requestPaused' && cmd('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Content-Type', value: 'application/json' }], body: corpo.toString('base64') }));
    await cmd('Fetch.enable', { patterns: [{ urlPattern: '*/dist/atualizacao/android.json*' }] });
  }
  await js("document.getElementById('verBtn').click()");
  const versao = acao === 'avisar' ? JSON.parse(readFileSync(arg)).versao : arg;
  assert.match(await ate(aviso, 'o aviso de atualização'), new RegExp(versao.replaceAll('.', '\\.')));
  console.log('Aviso na tela:', await aviso());
  await js("document.getElementById('atuOk').click()");
  // No Windows a janela fecha durante a instalação; no Android a resposta fica no aviso.
  let ultimo = '';
  for (let i = 0; i < 120; i++) {
    const t = await Promise.race([aviso().catch(() => null), pausa(3000).then(() => null)]);
    if (t === null) break;
    if (t !== ultimo) console.log('  ', (ultimo = t));
    if (/Confirme em|Não deu|não passou|Permit/.test(t)) break;
    await pausa(500);
  }
  if (/Não deu|não passou/.test(ultimo)) process.exitCode = 1;
} else throw new Error('Ação desconhecida: ' + acao);
// Sai de vez: uma pergunta ainda pendente poderia reconectar ao app já reaberto e segurar o teste.
process.exit();
