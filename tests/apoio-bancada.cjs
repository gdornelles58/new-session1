// Monta a página real em jsdom com um armazenamento por conta, para testar as abas da bancada.
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const app = (p) => fs.readFileSync('app-src/' + p, 'utf8');
const espera = (ms = 0) => new Promise((ok) => setTimeout(ok, ms));

function abrir({ abas = ['mangueiras'], enviar, salvarEdicao, gravar } = {}) {
  const w = new JSDOM(app('index.html'), { runScripts: 'outside-only', url: 'https://localhost', pretendToBeVisual: true }).window;
  // O que o jsdom não tem e o Chromium tem.
  w.structuredClone = (v) => w.JSON.parse(w.JSON.stringify(v));
  w.CSS = { escape: (s) => s };
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    if (!this.open) return;
    this.open = false;
    this.onclose?.();
  };
  w.Element.prototype.getClientRects = function () {
    return this.closest('[hidden], .hide') ? [] : [{}];
  };
  w.Element.prototype.scrollIntoView = () => {};
  for (const p of ['catalogo', 'itens', 'pedidos', 'movimento', 'operacao', 'bancada', ...abas]) w.eval(app(p + '.js'));

  const ctx = { uid: 'conta-a', guardado: new Map(), envios: [], edicoes: [], telas: [], voltas: 0 };
  const $ = (id) => w.document.getElementById(id);
  const A = {
    $,
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
    view: (v) => {
      ctx.telas.push(v);
      w.document.querySelectorAll('main > section').forEach((s) => s.classList.toggle('hide', s.id !== 'v-' + v));
    },
    route: () => ctx.voltas++,
    ativo: () => !!ctx.uid,
    salvar: (k, v) => {
      if (!ctx.uid) return;
      if (gravar && !gravar(k, v)) return;
      ctx.guardado.set(ctx.uid + ':' + k, w.JSON.stringify(v));
    },
    ler: (k, padrao) => {
      const t = ctx.guardado.get(ctx.uid + ':' + k);
      return t ? w.JSON.parse(t) : padrao;
    },
    enviar: async (cat, itens, obs, el) => {
      const r = enviar ? await enviar(cat, itens, obs, el) : true;
      if (r) ctx.envios.push(JSON.parse(JSON.stringify({ cat, itens, obs })));
      return r;
    },
    salvarEdicao: async (pedido, itens, obs) => {
      const erro = salvarEdicao ? await salvarEdicao(pedido, itens, obs) : '';
      if (!erro) ctx.edicoes.push(JSON.parse(JSON.stringify({ id: pedido.id, itens, obs })));
      return erro;
    },
  };
  const bancadas = Object.fromEntries(abas.map((a) => [a, w[a === 'mangueiras' ? 'Mangueiras' : 'Vedacoes'](A)]));
  const sec = $('v-' + abas[0]),
    form = sec.querySelector('form');
  const q = (s) => sec.querySelector(s),
    todos = (s) => [...sec.querySelectorAll(s)];
  const evento = (el, tipo, extra = {}) => el.dispatchEvent(new w[/^key/.test(tipo) ? 'KeyboardEvent' : 'Event'](tipo, { bubbles: true, cancelable: true, ...extra }));
  function por(nome, valor) {
    const c = [...form.elements].filter((x) => x.name === nome);
    if (c[0].type === 'radio') c.find((x) => x.value === valor).checked = true;
    else if (c[0].type === 'checkbox') c[0].checked = valor;
    else c[0].value = valor;
    evento(c[0], 'input');
  }
  const preencher = (o) => Object.entries(o).forEach(([k, v]) => por(k, v));
  const adicionar = () => evento(form, 'submit');
  const textos = (s) => todos(s).map((e) => e.textContent.trim());
  const botao = (raiz, t) => [...raiz.querySelectorAll('button')].find((b) => b.textContent.trim() === t && !b.closest('[hidden]') && !b.hidden);
  // Responde à pergunta do app (Mov.confirmar).
  async function responder(sim) {
    await espera();
    const d = $('pergunta');
    if (!d?.open) throw Error('nenhuma pergunta aberta');
    if (sim) evento(d.querySelector('form'), 'submit');
    else d.querySelector('[data-nao]').click();
    await espera();
    await espera();
  }
  return { w, $, A, ctx, b: bancadas[abas[0]], bancadas, sec, form, q, todos, textos, por, preencher, adicionar, evento, botao, responder, espera, foco: () => w.document.activeElement };
}
module.exports = { abrir, espera };
