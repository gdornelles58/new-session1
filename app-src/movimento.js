/* Movimento e avisos do app.
   Adaptado para JavaScript puro a partir de duas bibliotecas (licenças em LICENCAS-DESIGN.md):
   - transitions.dev: abas deslizantes, número que muda, janela, aviso, confirmação de sucesso,
     botão ocupado, copiar, item que entra e sai da lista
   - React Bits: aviso que sai arrastando (SwipeToast), lista que entra em sequência (AnimatedList),
     etapas (Stepper), estado do envio (StatusMark), escolha que desliza (GlideSelect),
     lente na foto (FocusLens, sem distorção)
   Tudo pode ser interrompido e respeita "reduzir movimento" do sistema (ver base.css). */
'use strict';
window.Mov = (() => {
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  /* ---------- marcador que desliza até o item ativo ---------- */
  const parado = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const marcadores = new WeakMap();
  const aoMudarTamanho =
    typeof ResizeObserver === 'function' ? new ResizeObserver((l) => l.forEach((e) => posicionar(e.target, false))) : null;
  function posicionar(caixa, animar) {
    const m = marcadores.get(caixa);
    const alvo = m && caixa.querySelector(m.seletor);
    if (!m) return;
    if (!m.el.isConnected) caixa.prepend(m.el);
    if (!alvo || !alvo.offsetWidth) {
      m.el.style.opacity = '0';
      m.visto = false;
      return;
    }
    const por = () => {
      m.el.style.transform = `translate(${alvo.offsetLeft}px, ${alvo.offsetTop}px)`;
      m.el.style.width = alvo.offsetWidth + 'px';
      m.el.style.height = alvo.offsetHeight + 'px';
      m.el.style.opacity = '1';
    };
    if (animar && m.visto) return por();
    m.el.style.transition = 'none';
    por();
    void m.el.offsetWidth;
    m.el.style.transition = '';
    m.visto = true;
  }
  // Pode ser chamada de novo depois de redesenhar os botões: o marcador parte de onde estava.
  function marcador(caixa, seletor) {
    if (!caixa) return;
    if (!marcadores.has(caixa)) {
      const el = document.createElement('span');
      el.className = 'mov-marca';
      el.setAttribute('aria-hidden', 'true');
      marcadores.set(caixa, { el, seletor, visto: false });
      caixa.classList.add('tem-marca');
      aoMudarTamanho?.observe(caixa);
    }
    const m = marcadores.get(caixa);
    if (!m.el.isConnected && m.visto) {
      caixa.prepend(m.el);
      void m.el.offsetWidth;
    }
    posicionar(caixa, true);
  }

  /* ---------- número que muda ---------- */
  const valores = new Map();
  function numero(el, valor, chave = el.id) {
    const novo = String(valor),
      antes = valores.get(chave);
    valores.set(chave, novo);
    if (antes === undefined || antes === novo) {
      el.textContent = novo;
      return;
    }
    el.style.setProperty('--dir', Number(novo) >= Number(antes) ? '1' : '-1');
    el.setAttribute('aria-label', novo);
    el.replaceChildren(
      ...[...novo].map((c, i) => {
        if (antes.length === novo.length && antes[i] === c) return c;
        const s = document.createElement('span');
        s.className = 'mov-digito';
        s.textContent = c;
        return s;
      })
    );
  }

  /* ---------- lista ---------- */
  function entrada(caixa, seletor) {
    caixa.querySelectorAll(seletor).forEach((el, i) => {
      if (i > 9) return;
      el.style.setProperty('--i', i);
      el.classList.add('mov-entra');
      el.addEventListener('animationend', () => el.classList.remove('mov-entra'), { once: true });
    });
  }
  const esqueleto = (n = 4) =>
    '<div class="esqueleto" role="status" aria-label="Carregando pedidos">' + '<div><i></i><i></i><i></i></div>'.repeat(n) + '</div>';

  /* Linha nova: abre o espaço e aparece. Linha tirada: apaga e depois fecha o espaço.
     Linha somada: brilha uma vez para mostrar onde a quantidade mudou. */
  function entrou(li) {
    if (!li?.animate || parado()) return;
    const h = li.offsetHeight;
    li.animate([{ height: 0, opacity: 0, overflow: 'hidden', paddingBlock: 0 }, { height: h + 'px', opacity: 0.4, overflow: 'hidden' }, { height: h + 'px', opacity: 1, overflow: 'hidden' }], {
      duration: 260,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    });
    li.scrollIntoView?.({ block: 'nearest' });
  }
  function somou(li) {
    if (!li) return;
    li.classList.remove('mov-brilha');
    void li.offsetWidth;
    li.classList.add('mov-brilha');
    li.addEventListener('animationend', () => li.classList.remove('mov-brilha'), { once: true });
    li.scrollIntoView?.({ block: 'nearest' });
  }

  /* ---------- botão ocupado: trava na hora, gira só se passar de 300 ms ---------- */
  const esperas = new WeakMap();
  const semFoco = () => !document.activeElement || document.activeElement === document.body;
  function ocupado(botao, sim, texto) {
    if (!botao) return;
    const antes = esperas.get(botao);
    if (sim) {
      if (antes) return;
      const e = { filhos: null, relogio: 0, foco: document.activeElement === botao };
      esperas.set(botao, e);
      botao.setAttribute('aria-busy', 'true');
      e.relogio = setTimeout(() => {
        botao.style.minWidth = botao.offsetWidth + 'px';
        if (texto) {
          e.filhos = [...botao.childNodes];
          botao.replaceChildren(texto);
          botao.dataset.ocupado = '';
        }
        botao.dataset.gira = '';
      }, 300);
      return;
    }
    botao.removeAttribute('aria-busy');
    if (!antes) return;
    clearTimeout(antes.relogio);
    esperas.delete(botao);
    if (antes.filhos && botao.dataset.ocupado === '') botao.replaceChildren(...antes.filhos);
    delete botao.dataset.ocupado;
    // Desativado durante a espera, o botão perde o foco para a página: devolve, se ninguém o levou para outro lugar.
    if (antes.foco && semFoco()) botao.focus({ preventScroll: true });
    delete botao.dataset.gira;
    botao.style.minWidth = '';
  }

  /* ---------- foco que não se perde: o controle usado sumiu da tela (barra de seleção, menu que fechou, botão que só
     aparecia com filtro). Vai, nesta ordem, para o botão que abre o menu, para o alvo em data-foco-depois ou para o título
     mais próximo. Só age quando ninguém levou o foco para outro lugar; nunca abre o teclado do celular. ---------- */
  // Janela e aviso fechando ainda aparecem durante a animação de saída, mas já não contam.
  const saindo = 'dialog:not([open]), .aviso-flut:not(.aberto)';
  const visivel = (e) => e?.isConnected && !e.closest(saindo) && (e.checkVisibility ? e.checkVisibility({ visibilityProperty: true }) : e.getClientRects().length > 0);
  const origens = new WeakMap(); // janela -> controle em uso antes de ela abrir
  let usado = null, conferindo = 0, teclado = false, provisorio = null; // provisorio: a lista está sendo refeita, o foco espera no título
  // Vários alvos: na ordem escrita, o primeiro que já está na tela; se nenhum estiver, o primeiro da lista.
  function alvo(seletores) {
    for (const s of seletores.split(',')) {
      const l = [...document.querySelectorAll(s)].filter((x) => visivel(x) && !x.disabled);
      if (l.length) return l.find((x) => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }) || l[0];
    }
    return null;
  }
  function destino([el, ...acima]) {
    const janela = [el, ...acima].find((a) => a.matches('.avisos') || (a.matches('dialog') && !a.open));
    if (janela) {
      // Quem chega ao aviso pelo teclado passa pelo fim da página: volta para o que fazia quando ele apareceu.
      const antes = (teclado && [el, ...acima].find((a) => a._usado)?._usado) || origens.get(janela);
      return !antes ? alvo('main h1') : visivel(antes[0]) && !antes[0].disabled ? antes[0] : destino(antes);
    }
    const menu = acima.find((a) => a.matches('details.menu') && visivel(a));
    if (menu && menu !== el.parentElement) return menu.querySelector('summary');
    for (const a of [el, ...acima]) {
      const s = a.dataset?.focoDepois, d = s && alvo(s);
      if (d && !d.matches(s.split(',')[0])) provisorio = { titulo: d, lista: s.split(',')[0], ate: Date.now() + 4000 };
      if (d) return d;
    }
    for (const a of [...acima, document.querySelector('main')]) if (visivel(a)) for (const t of a.querySelectorAll('h1, h2, h3')) if (visivel(t)) return t;
    return null;
  }
  function conferirFoco() {
    conferindo = 0;
    if (!usado || visivel(usado[0]) || !(semFoco() || document.activeElement === usado[0])) return;
    provisorio = null;
    const d = destino(usado);
    usado = null;
    if (d) focar(d);
  }
  function focar(d) {
    if (/^H\d$/.test(d.tagName) && !d.hasAttribute('tabindex')) d.tabIndex = -1;
    d.focus({ preventScroll: true });
    if (teclado) d.scrollIntoView?.({ block: 'nearest' }); // com mouse ou dedo a página não pode pular
  }
  document.addEventListener('focusin', (e) => {
    const janela = e.target.closest('dialog, .avisos');
    if (janela && usado && !usado.includes(janela)) origens.set(janela, usado);
    usado = [];
    for (let a = e.target; a && a !== document.body; a = a.parentElement) usado.push(a);
  });
  // Clique fora de qualquer controle tira o foco por vontade da pessoa: aí não há o que devolver.
  document.addEventListener('pointerdown', (e) => {
    teclado = false;
    provisorio = null;
    if (usado && !usado[0].contains(e.target) && !e.target.closest('.avisos')) usado = null;
  }, true);
  document.addEventListener('keydown', () => { teclado = true; provisorio = null; }, true);
  if (typeof MutationObserver === 'function')
    new MutationObserver(() => {
      if (provisorio) {
        const { titulo, lista, ate } = provisorio, d = document.activeElement === titulo && Date.now() < ate ? alvo(lista) : null;
        if (d || document.activeElement !== titulo) provisorio = null;
        if (d) focar(d);
      }
      if (usado && !conferindo && !visivel(usado[0])) conferindo = setTimeout(conferirFoco, 60);
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class', 'open', 'style'] });
  // O leitor de tela ouve; quem enxerga vê no próprio botão.
  let voz;
  function falar(texto) {
    if (!voz) {
      voz = document.createElement('p');
      voz.className = 'so-leitor';
      voz.setAttribute('role', 'status');
      document.body.append(voz);
    }
    voz.textContent = '';
    setTimeout(() => (voz.textContent = texto), 30);
  }
  const copias = new WeakMap();
  function copiado(botao, texto = 'Copiado') {
    if (!botao) return;
    const antes = copias.get(botao);
    clearTimeout(antes?.relogio);
    const c = antes || { filhos: [...botao.childNodes] };
    if (!antes) botao.style.minWidth = botao.offsetWidth + 'px';
    botao.replaceChildren(texto);
    botao.dataset.copiado = '';
    c.relogio = setTimeout(() => {
      copias.delete(botao);
      delete botao.dataset.copiado;
      botao.replaceChildren(...c.filhos);
      botao.style.minWidth = '';
    }, 1800);
    copias.set(botao, c);
    falar(texto);
  }

  /* ---------- toque duplo ----------
     Quando a tela troca depois de um toque, o segundo toque cairia no que apareceu no mesmo lugar. */
  let anteparo,
    relogioAnteparo = 0;
  function escudo(ms = 700) {
    if (!anteparo) {
      anteparo = document.createElement('div');
      anteparo.className = 'escudo';
      anteparo.setAttribute('aria-hidden', 'true');
      anteparo.onmousedown = (e) => e.preventDefault(); // o foco fica onde estava
    }
    document.body.append(anteparo);
    clearTimeout(relogioAnteparo);
    relogioAnteparo = setTimeout(() => anteparo.remove(), ms);
  }

  // Recado preso ao campo de quantidade, sem empurrar a lista. Vazio tira. Quem usa leitor ouve o recado do pedido.
  function recado(campo, texto, tipo = 'err') {
    const casa = campo?.closest('.qtd-step');
    if (!casa) return;
    casa.querySelector('.qtd-recado')?.remove();
    if (!texto) return;
    const r = document.createElement('span');
    r.className = 'qtd-recado ' + tipo;
    r.setAttribute('aria-hidden', 'true');
    r.textContent = texto;
    casa.append(r);
    if (tipo !== 'err') setTimeout(() => r.remove(), 5000);
  }

  /* ---------- estado do envio: um só desenho que muda de forma ----------
     guardado (tracejado), enviando (arco girando), recebido (fecha e marca), falha (fecha e cruza). */
  const marca = (estado) =>
    `<svg class="marca-sinal" data-estado="${esc(estado)}" viewBox="0 0 24 24" aria-hidden="true"><circle class="ms-anel" cx="12" cy="12" r="9"/><path class="ms-certo" pathLength="1" d="M7.5 12.25L10.5 15.25L16.75 8.75"/><path class="ms-erro" pathLength="1" d="M8.5 8.5L15.5 15.5M15.5 8.5L8.5 15.5"/></svg>`;

  /* ---------- avisos ---------- */
  let pilha;
  function aviso(texto, tipo = 'ok', { acao, rotulo } = {}) {
    if (!texto) return;
    if (!pilha) {
      pilha = document.createElement('div');
      pilha.className = 'avisos';
      pilha.setAttribute('popover', 'manual');
      document.body.append(pilha);
    }
    // Reabre para ficar por cima de janelas abertas.
    try {
      if (pilha.matches(':popover-open')) pilha.hidePopover();
      pilha.showPopover();
    } catch {}
    while (pilha.children.length > 2) pilha.firstChild.remove();
    const el = document.createElement('div');
    el.className = 'aviso-flut ' + tipo;
    el.setAttribute('role', tipo === 'err' ? 'alert' : 'status');
    el.innerHTML =
      `<span>${esc(texto)}</span>` +
      (acao ? `<button type="button" data-acao>${esc(rotulo)}</button>` : '') +
      '<button type="button" data-fechar aria-label="Fechar aviso">✕</button>';
    pilha.append(el);
    el._desde = Date.now();
    el._acao = !!acao;
    el._usado = usado?.find((a) => a._usado)?._usado || (usado?.includes(pilha) ? null : usado);
    void el.offsetWidth;
    el.classList.add('aberto');
    prazo = Date.now() + 700;
    desviar();
    // A barra de baixo pode aparecer ou sumir (teclado do celular) e empurrar o aviso sem haver rolagem.
    vigia ||= setInterval(() => (pilha.children.length ? desviarJa() : (vigia = clearInterval(vigia))), 250);
    let relogio;
    const fechar = () => {
      clearTimeout(relogio);
      el.classList.remove('aberto');
      // Quem usou um botão do aviso volta para onde estava antes dele.
      if (el.contains(document.activeElement)) conferirFoco();
      setTimeout(() => el.remove(), 260);
    };
    const contar = () => {
      clearTimeout(relogio);
      relogio = setTimeout(fechar, tipo === 'err' || acao ? 8000 : 4500);
    };
    contar();
    el.onpointerenter = () => clearTimeout(relogio);
    el.onpointerleave = contar;
    el.onclick = (e) => {
      if (e.target.closest('[data-acao]')) acao();
      if (e.target.closest('button')) fechar();
    };
    el._fechar = fechar;
    let x0 = null;
    el.onpointerdown = (e) => {
      if (e.target.closest('button')) return;
      x0 = e.clientX;
      el.setPointerCapture?.(e.pointerId);
      el.style.transition = 'none';
    };
    el.onpointermove = (e) => {
      if (x0 !== null) el.style.translate = e.clientX - x0 + 'px 0';
    };
    el.onpointerup = el.onpointercancel = (e) => {
      if (x0 === null) return;
      const dx = e.clientX - x0;
      x0 = null;
      el.style.transition = '';
      if (Math.abs(dx) > 70) {
        el.style.translate = Math.sign(dx) * 420 + 'px 0';
        fechar();
      } else el.style.translate = '';
    };
    return fechar;
  }

  // O aviso nunca cobre o campo ou o botão em uso: se cobriria, vai para o alto da tela.
  // Se não há lugar livre (tela baixa, aviso longo), fica onde sobra mais espaço e a página rola até o campo
  // aparecer na faixa livre: entre o aviso e as barras de baixo, ou entre o alto da tela e o aviso.
  let prazo = 0; // só logo depois do aviso ou do foco: passado isso, a rolagem é da pessoa
  function desviar() {
    if (!pilha?.children.length) return;
    pilha.classList.remove('no-alto');
    const a = document.activeElement;
    if (!a || a === document.body || pilha.contains(a)) return;
    const blocos = [a.closest('.campo, .qtd-step') || a, a].map((e) => e.getBoundingClientRect()),
      c = blocos[0].height < innerHeight * 0.4 ? blocos[0] : blocos[1];
    if (c.height >= innerHeight / 2) return;
    const bate = (p, acima, abaixo) => c.bottom > p.top - acima && c.top < p.bottom + abaixo && c.right > p.left && c.left < p.right;
    const baixo = pilha.getBoundingClientRect();
    if (!bate(baixo, 24, 12)) return;
    pilha.classList.add('no-alto');
    const alto = pilha.getBoundingClientRect();
    if (!bate(alto, 0, 0)) return;
    const fundo = Math.min(innerHeight, ...[...document.querySelectorAll('.barra-pedido, .barra-sel, #pill')].filter((b) => !b.contains(a) && b.offsetHeight && getComputedStyle(b).position === 'fixed').map((b) => b.getBoundingClientRect().top)),
      emCima = fundo - alto.bottom < baixo.top; // sobra mais espaço acima do aviso, com ele embaixo
    if (emCima) pilha.classList.remove('no-alto');
    if (Date.now() > prazo) return;
    const [de, ate] = emCima ? [8, baixo.top - 8] : [alto.bottom + 8, fundo - 8],
      r = blocos.find((b) => b.height <= ate - de) || blocos[1],
      passo = r.top < de || r.height > ate - de ? r.top - de : r.bottom > ate ? r.bottom - ate : 0;
    if (passo) scrollBy({ top: passo, behavior: 'instant' });
  }
  let desvio = 0, vigia;
  const desviarJa = () => {
    if (window.requestAnimationFrame && pilha?.children.length && !desvio) desvio = requestAnimationFrame(() => ((desvio = 0), desviar()));
  };
  document.addEventListener('focusin', () => ((prazo = Date.now() + 700), desviarJa()));
  document.addEventListener('scroll', desviarJa, { passive: true, capture: true });
  addEventListener('resize', desviarJa);

  // Ao trocar de tela, tira os avisos da tarefa anterior. Fica o que acabou de sair e o que tem ação.
  function arrumar(tudo) {
    for (const el of [...(pilha?.children || [])]) if (tudo || (!el._acao && Date.now() - el._desde > 1200)) el._fechar?.();
  }

  /* ---------- pergunta ---------- */
  let janela;
  /* Devolve Promise<boolean>. `exigir`: palavra que a pessoa precisa digitar. */
  function confirmar(texto, { ok = 'Confirmar', perigo = false, exigir = '' } = {}) {
    if (!janela) {
      janela = document.createElement('dialog');
      janela.id = 'pergunta';
      janela.setAttribute('aria-labelledby', 'perguntaTit');
      document.body.append(janela);
    }
    const [titulo, ...resto] = String(texto).split(/\n+/);
    janela.innerHTML =
      `<form><h2 id="perguntaTit">${esc(titulo)}</h2>` +
      resto.map((p) => `<p>${esc(p)}</p>`).join('') +
      (exigir ? `<label for="perguntaTxt">Para confirmar, digite ${esc(exigir)}</label><input id="perguntaTxt" autocomplete="off">` : '') +
      `<div class="row"><button type="button" data-nao>Cancelar</button><button type="submit" class="pri${perigo ? ' destroi' : ''}">${esc(ok)}</button></div></form>`;
    return new Promise((resolve) => {
      let resposta = false;
      const antes = document.activeElement;
      const campo = janela.querySelector('input'),
        enviar = janela.querySelector('[type=submit]');
      if (campo) {
        enviar.disabled = true;
        campo.oninput = () => (enviar.disabled = campo.value.trim().toUpperCase() !== exigir);
      }
      janela.querySelector('[data-nao]').onclick = () => janela.close();
      janela.querySelector('form').onsubmit = (e) => {
        e.preventDefault();
        if (enviar.disabled) return;
        resposta = true;
        escudo(400);
        janela.close();
      };
      janela.onclick = (e) => {
        if (e.target === janela) janela.close(); // sem devolver false, que cancelaria o clique nos botões
      };
      janela.onclose = () => {
        if (antes?.isConnected) antes.focus({ preventScroll: true });
        resolve(resposta);
      };
      janela.showModal();
      (campo || (perigo ? janela.querySelector('[data-nao]') : enviar)).focus();
    });
  }
  // Fecha o que estiver aberto (fim da sessão): a pergunta conta como "não".
  function fecharTudo() {
    if (janela?.open) janela.close();
    pilha?.replaceChildren();
    valores.clear();
  }

  /* ---------- etapas do pedido (funcionário) ---------- */
  const trilha = (etapa, nomes) =>
    `<div class="trilha fase-${etapa}" role="img" aria-label="Etapa ${etapa + 1} de ${nomes.length}: ${esc(nomes[etapa])}">` +
    nomes.map((_, i) => `<i class="${i <= etapa ? 'feita' : ''}"></i>`).join('') +
    `</div><p class="etapa-nome">${esc(nomes[etapa])} <small>etapa ${etapa + 1} de ${nomes.length}</small></p>`;

  const feito =
    '<span class="feito" aria-hidden="true"><svg viewBox="0 0 48 48" fill="none"><circle cx="24" cy="24" r="22"/><path d="M15 25l6.5 6.5L34 18"/></svg></span>';

  /* ---------- controles segmentados ---------- */
  function ligarAbas(t) {
    if (marcadores.has(t)) return;
    const ligar = () => marcador(t, '[aria-selected="true"], [aria-checked="true"]');
    new MutationObserver(ligar).observe(t, { subtree: true, attributes: true, attributeFilter: ['aria-selected', 'aria-checked'] });
    ligar();
  }
  document.querySelectorAll('.tabs').forEach(ligarAbas);

  /* Seletor com rádio nativo: o CSS já pinta a opção marcada; aqui só o deslize entre a antiga e a nova.
     Se a pessoa mudar de novo no meio, o marcador segue de onde está. */
  const escolhas = new WeakMap();
  const marcada = (caixa) => caixa.querySelector('input:checked')?.closest('label');
  const lembrar = (e) => {
    const caixa = e.target.closest?.('.seletor');
    if (caixa) escolhas.set(caixa, { ...escolhas.get(caixa), antes: marcada(caixa) });
  };
  document.addEventListener('pointerdown', lembrar, true);
  document.addEventListener('keydown', lembrar, true);
  document.addEventListener('change', (e) => {
    const caixa = e.target.type === 'radio' && e.target.closest('.seletor');
    if (!caixa || parado()) return;
    const c = escolhas.get(caixa),
      para = marcada(caixa),
      de = c?.antes;
    if (!para?.offsetWidth || !de || de === para) return;
    const por = (el, alvo) => {
      el.style.transform = `translate(${alvo.offsetLeft}px, ${alvo.offsetTop}px)`;
      el.style.width = alvo.offsetWidth + 'px';
      el.style.height = alvo.offsetHeight + 'px';
    };
    let el = c.el;
    if (!el?.isConnected) {
      el = document.createElement('span');
      el.className = 'mov-marca';
      el.setAttribute('aria-hidden', 'true');
      el.style.transition = 'none';
      por(el, de);
      caixa.append(el);
      void el.offsetWidth;
      el.style.transition = '';
    }
    caixa.classList.add('desliza');
    por(el, para);
    clearTimeout(c.relogio);
    escolhas.set(caixa, {
      antes: para,
      el,
      relogio: setTimeout(() => {
        caixa.classList.remove('desliza');
        el.remove();
      }, 230),
    });
  });

  /* ---------- lente na foto ampliada: mostra o código da etiqueta de perto, sem deformar ---------- */
  let lente;
  const AUMENTO = 2.4;
  function verLente(e) {
    const img = e.target.closest?.('img.ampliada');
    if (!img || (e.pointerType !== 'mouse' && e.type === 'pointermove' && !e.buttons)) return lente?.remove();
    const r = img.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom || !img.naturalWidth) return lente?.remove();
    if (!lente) {
      lente = document.createElement('span');
      lente.className = 'lente';
      lente.setAttribute('aria-hidden', 'true');
    }
    if (!lente.isConnected) img.closest('dialog, body').append(lente);
    // A imagem cabe inteira na caixa (contain): desconta a sobra dos lados.
    const f = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight),
      w = img.naturalWidth * f,
      h = img.naturalHeight * f,
      x = e.clientX - r.left - (r.width - w) / 2,
      y = e.clientY - r.top - (r.height - h) / 2,
      raio = 95,
      acima = e.pointerType === 'mouse' ? 0 : 120; // no toque, sai de baixo do dedo
    lente.style.backgroundImage = `url("${img.currentSrc || img.src}")`;
    lente.style.backgroundSize = `${w * AUMENTO}px ${h * AUMENTO}px`;
    lente.style.backgroundPosition = `${raio - x * AUMENTO}px ${raio - y * AUMENTO}px`;
    lente.style.left = e.clientX - raio + 'px';
    lente.style.top = Math.max(8, e.clientY - raio - acima) + 'px';
  }
  document.addEventListener('pointermove', verLente);
  document.addEventListener('pointerdown', verLente);
  for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, (e) => e.pointerType !== 'mouse' && lente?.remove());

  return { marcador, numero, entrada, entrou, somou, esqueleto, ocupado, copiado, falar, marca, aviso, arrumar, escudo, recado, confirmar, fecharTudo, trilha, feito, ligarAbas };
})();
