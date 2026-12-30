/* Menu: trilho à esquerda no computador; barra com as cinco partes do dia a dia no celular.
   No celular, o que não é pedido (funcionários, dados, privacidade, sair) fica no botão da conta, no alto.
   Nav.render([{k, label, icon, go, badge}], ativo): só redesenha quando os itens mudam, para não perder o foco.
   Nav.tela(bancada, 'pedido' | 'montar'): no celular, troca entre a ficha e o pedido. */
'use strict';
(function () {
  const P = (d) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    home: P('<path d="M4 10.5L12 4l8 6.5V20H4z"/><path d="M9.5 20v-6h5v6"/>'),
    list: P('<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M8 8.5h8M8 12.5h8M8 16.5h4.5"/>'),
    box: P('<path d="M2 9h3.5v6H2zM5.5 6.5h5v11h-5zM10.5 9H17v6h-6.5z"/><path d="M17 10h5v4h-5M19.5 10v4M12.7 9v6M14.9 9v6"/>'),
    mangueira: P('<path d="M3 17.5h3.5c3 0 3-11 6.5-11h4"/><path d="M3 21h4.5C11.5 21 11 10 14 10h3"/><path d="M17 4.8h2.2v7H17M19.2 6.3H22v4h-2.8"/>'),
    vedacao: P('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 3.500v4M12 16.500v4"/>'),
    engate: P('<path d="M2.5 9.500h4v5h-4zM6.5 7h5v10h-5z"/><path d="M14.5 9.500h2.500v5h-2.500zM17 11h4.500v2H17z"/>'),
    building: P('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-4 3-6 6.5-6s5.9 2 6.5 6"/><path d="M15.5 4.800a3.5 3.5 0 0 1 0 6.400M17.5 14.500c2.3.7 3.6 2.5 4 5.5"/>'),
    user: P('<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4.5 3.6-7 8-7s7.2 2.5 8 7"/>'),
    link: P('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>'),
    shield: P('<path d="M12 3l7.5 3v5.500c0 4.5-3.1 7.8-7.5 9.5-4.4-1.7-7.5-5-7.5-9.500V6z"/>'),
    login: P('<path d="M14 4h5v16h-5"/><path d="M4 12h11M11 8l4 4-4 4"/>'),
    logout: P('<path d="M10 4H5v16h5"/><path d="M9.5 12H20M16 8l4 4-4 4"/>'),
  };
  // No celular, com a letra aumentada, o nome quebra em sílaba em vez de sair da tela.
  const SILABAS = { Terminais: 'Termi\u00adnais', Mangueiras: 'Man\u00adguei\u00adras', Gaxetas: 'Gaxe\u00adtas', Engates: 'Enga\u00adtes', Pedidos: 'Pedi\u00addos' };
  const CURTO = { vedacoes: 'Gaxetas', engates: 'Engates', admin: 'Equipe' };
  const PARTES = ['term', 'mangueiras', 'vedacoes', 'engates'];
  const NA_BARRA = ['home', 'pedidos', 'link', ...PARTES];
  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  let itens = [],
    ativo = '';
  const ir = (k) => itens.find((i) => i.k === k)?.go();
  const selo = (n) => (n ? `<b class="nav-badge" aria-label="${esc(n)} aguardando">${esc(n)}</b>` : '');
  function botao(i, classe = '') {
    const c = CURTO[i.k];
    return `<button type="button" data-k="${esc(i.k)}"${classe ? ` class="${classe}"` : ''}${c ? ` aria-label="${esc(i.label)}${i.badge ? ', ' + esc(i.badge) + ' aguardando' : ''}"` : ''}>${ICON[i.icon] || ''}<span class="nav-longo">${esc(i.label)}</span><span class="nav-curto">${esc(SILABAS[c || i.label] || c || i.label)}</span>${selo(i.badge)}</button>`;
  }
  const naBarra = () => itens.filter((i) => NA_BARRA.includes(i.k));
  const naConta = () => itens.filter((i) => !NA_BARRA.includes(i.k));

  function lateral() {
    let antes = '';
    return itens
      .map((i) => {
        const parte = PARTES.includes(i.k);
        const titulo = parte && !PARTES.includes(antes) ? '<p class="nav-grupo" id="navPartes">Fazer pedido</p>' : '';
        const classe = i.k === 'politica' ? 'nav-fim' : !parte && PARTES.includes(antes) ? 'nav-separa' : '';
        antes = i.k;
        return titulo + botao(i, classe);
      })
      .join('');
  }
  function marcar(caixa, sel) {
    if (!caixa) return;
    for (const b of caixa.querySelectorAll('[data-k]')) {
      const sim = b.dataset.k === ativo;
      b.classList.toggle('on', sim);
      if (sim) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    if (sel) Mov.marcador(caixa, '.on');
  }

  let desenhado = '';
  function render(lista, k) {
    const mudou = k !== ativo;
    itens = lista;
    ativo = k;
    document.body.classList.remove('abrindo');
    document.body.classList.toggle('fora', !itens.some((i) => i.k === 'sair'));
    const chave = JSON.stringify(itens.map((i) => [i.k, i.label, i.badge || 0]));
    if (chave !== desenhado) {
      desenhado = chave;
      const foco = document.activeElement?.closest?.('#side, #pill')?.contains(document.activeElement) && document.activeElement.dataset.k;
      const onde = foco && document.activeElement.closest('nav')?.id;
      $('sideNav').innerHTML = lateral();
      $('pillNav').innerHTML = naBarra().map((i) => botao(i)).join('');
      const conta = $('topoConta');
      if (conta) {
        const n = naConta().reduce((s, i) => s + Number(i.badge || 0), 0);
        conta.innerHTML = ICON.user + selo(n);
        conta.setAttribute('aria-label', 'Conta e outras telas' + (n ? `, ${n} aguardando` : ''));
        conta.hidden = !naConta().length;
      }
      if (foco) $(onde)?.querySelector(`[data-k="${CSS.escape(foco)}"]`)?.focus();
    }
    marcar($('sideNav'), true);
    marcar($('pillNav'), true);
    if (mudou) Mov.arrumar();
  }
  for (const id of ['sideNav', 'pillNav'])
    $(id).addEventListener('click', (e) => {
      const b = e.target.closest('[data-k]');
      if (b) ir(b.dataset.k);
    });
  $('topoConta')?.addEventListener('click', () => {
    const quem = $('whoami').textContent;
    Operacao.abrir(quem || 'Conta', '<nav id="extras" aria-label="Conta e outras telas">' + naConta().map((i) => botao(i)).join('') + '</nav>');
    marcar($('extras'));
    $('extras').onclick = (e) => {
      const b = e.target.closest('[data-k]');
      if (!b) return;
      $('painel').close();
      ir(b.dataset.k);
    };
  });

  /* ---------- ficha e pedido no celular ---------- */
  const estreita = () => !!window.matchMedia?.('(max-width: 899.98px)').matches;
  const largar = new WeakMap(); // cancela o passo do Voltar
  function tela(bancada, nova) {
    if (!bancada || bancada.dataset.tela === nova) return;
    const pedido = nova === 'pedido';
    if (pedido && estreita()) {
      const y = scrollY,
        foco = document.activeElement;
      const desistir = window.Voltar?.passo(() => tela(bancada, 'montar'));
      largar.set(bancada, { y, foco, desistir });
    }
    bancada.dataset.tela = nova;
    if (!estreita()) return;
    if (pedido) {
      scrollTo(0, 0);
      const t = bancada.querySelector('.pedido-cab h2, .bancada-pedido h2');
      if (t) {
        t.tabIndex = -1;
        t.focus({ preventScroll: true });
      }
      return;
    }
    const antes = largar.get(bancada);
    antes?.desistir?.();
    largar.delete(bancada);
    scrollTo(0, antes?.y || 0);
    if (antes?.foco?.isConnected) antes.foco.focus({ preventScroll: true });
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-ver]');
    if (b) tela(b.closest('.bancada'), b.dataset.ver);
  });

  /* ---------- menus curtos (<details class="menu">): fecham ao escolher, com Esc e ao tocar fora ---------- */
  const abertos = () => document.querySelectorAll('details.menu[open]');
  document.addEventListener('click', (e) => {
    for (const m of abertos()) if (!m.contains(e.target) || e.target.closest?.('details.menu > div button, details.menu > div a')) m.open = false;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    for (const m of abertos()) {
      m.open = false;
      if (m.contains(document.activeElement)) m.querySelector('summary').focus();
      e.preventDefault();
    }
  });

  /* ---------- abas: as setas trocam de aba, como em qualquer programa ---------- */
  document.addEventListener('keydown', (e) => {
    const b = e.target.closest?.('.tabs [role="tab"], .tabs [role="radio"]');
    const passo = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!b || !passo) return;
    e.preventDefault();
    const todos = [...b.closest('.tabs').querySelectorAll('[role="tab"], [role="radio"]')];
    const novo = todos[(todos.indexOf(b) + passo + todos.length) % todos.length];
    novo.click();
    novo.focus(); // depois do clique: a tela de entrada leva o foco ao primeiro campo
  });

  /* ---------- teclado do celular aberto: a barra de baixo sai para não cobrir o campo ---------- */
  let alto = 0,
    largo = 0;
  function teclado() {
    const h = window.visualViewport?.height || innerHeight;
    if (innerWidth !== largo) [largo, alto] = [innerWidth, 0];
    alto = Math.max(alto, h, innerHeight);
    const campo = document.activeElement?.matches?.('input:not([type=checkbox], [type=radio], [type=file]), textarea');
    document.documentElement.toggleAttribute('data-teclado', !!campo && h < alto - 150);
  }
  (window.visualViewport || window).addEventListener('resize', teclado);
  document.addEventListener('focusout', () => setTimeout(teclado, 50));

  // Com a letra do aparelho muito grande a barra de baixo cresce: o resto da tela acompanha a altura real dela.
  // Vale para o menu e para a barra do pedido; o que ficaria atrás delas rola para a parte visível.
  const medirBarras = () => {
    const raiz = document.documentElement.style,
      barra = [...document.querySelectorAll('.barra-pedido')].find((b) => b.offsetHeight && getComputedStyle(b).position === 'fixed');
    raiz.setProperty('--pillH', $('pill').offsetHeight + 'px');
    raiz.setProperty('--barraReal', (barra?.offsetHeight || 0) + 'px');
    mostrarCampo(barra);
  };
  // A barra está por cima do campo em uso (cresceu, ou o toque foi em um campo meio coberto): ele sobe só o necessário.
  const mostrarCampo = (barra = [...document.querySelectorAll('.barra-pedido')].find((b) => b.offsetHeight && getComputedStyle(b).position === 'fixed')) => {
    const a = document.activeElement;
    if (!barra || barra.contains(a) || !a?.matches('input, textarea, select')) return;
    const c = a.getBoundingClientRect(), topo = barra.getBoundingClientRect().top;
    if (c.top < innerHeight && c.bottom > topo && c.height < topo) scrollBy({ top: c.bottom - topo + 8, behavior: 'instant' });
  };
  if (window.ResizeObserver) {
    const barras = new ResizeObserver(medirBarras);
    barras.observe($('pill'));
    // Cada tela monta a sua barra depois do menu.
    const vistas = new Set();
    const achar = () => {
      for (const b of document.querySelectorAll('.barra-pedido')) if (!vistas.has(b)) vistas.add(b), barras.observe(b);
    };
    achar();
    new MutationObserver(achar).observe(document.body, { childList: true, subtree: true });
    addEventListener('resize', medirBarras);
    for (const ev of ['focusin', 'input']) document.addEventListener(ev, () => requestAnimationFrame(() => mostrarCampo()));
  }

  // Régua de letra: um texto de verdade a 100 px, comparado com a mesma letra medida fora da página. O Android aumenta só o
  // texto: medida em `em` ou `px` não muda. Letra bem maior, ou aumentada em tela estreita, passa as fichas para uma coluna (.letra-grande).
  const regua = document.createElement('span');
  regua.className = 'regua-letra';
  regua.setAttribute('aria-hidden', 'true');
  regua.textContent = 'mm';
  document.body.append(regua);
  const folha = document.createElement('canvas').getContext?.('2d');
  if (folha) folha.font = '400 100px monospace';
  const normal = folha?.measureText('mm').width || Infinity;
  const medirLetra = () => {
    const vezes = regua.offsetWidth / normal;
    document.documentElement.classList.toggle('letra-grande', vezes > 1.35 || (vezes > 1.05 && innerWidth / vezes < 305));
  };
  medirLetra();
  if (window.ResizeObserver) new ResizeObserver(medirLetra).observe(regua);
  addEventListener('resize', medirLetra);

  window.Nav = { render, tela };
})();

/* Tabelas no celular: cada célula ganha o nome da coluna como rótulo (usado pelo CSS .stack). */
new MutationObserver(() => {
  for (const c of document.querySelectorAll('.stack td:not([data-l])')) {
    let i = 0,
      p = c;
    while ((p = p.previousElementSibling)) i += p.colSpan;
    c.dataset.l = c.closest('table').rows[0].cells[i]?.textContent || '';
  }
}).observe(document, { childList: true, subtree: true });
