/* Movimento e avisos do app.
   Adaptado para JavaScript puro a partir de duas bibliotecas (licenças em LICENCAS-DESIGN.md):
   - transitions.dev: abas deslizantes, número que muda, janela, aviso, confirmação de sucesso
   - React Bits: aviso que sai arrastando (SwipeToast), lista que entra em sequência (AnimatedList),
     etapas (Stepper)
   Tudo respeita "reduzir movimento" do sistema (ver movimento.css). */
'use strict';
window.Mov = (() => {
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  /* ---------- marcador que desliza até o item ativo ---------- */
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

  /* ---------- botão ocupado ---------- */
  function ocupado(botao, sim) {
    if (!botao) return;
    if (sim) botao.setAttribute('aria-busy', 'true');
    else botao.removeAttribute('aria-busy');
  }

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
    void el.offsetWidth;
    el.classList.add('aberto');
    let relogio;
    const fechar = () => {
      clearTimeout(relogio);
      el.classList.remove('aberto');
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
    `</div><strong class="etapa-nome">${esc(nomes[etapa])}</strong>`;

  const feito =
    '<span class="feito" aria-hidden="true"><svg viewBox="0 0 48 48" fill="none"><circle cx="24" cy="24" r="22"/><path d="M15 25l6.5 6.5L34 18"/></svg></span>';

  /* ---------- controles segmentados: o marcador acompanha aria-selected ---------- */
  document.querySelectorAll('.tabs').forEach((t) => {
    const ligar = () => marcador(t, '[aria-selected="true"]');
    new MutationObserver(ligar).observe(t, { subtree: true, attributes: true, attributeFilter: ['aria-selected'] });
    ligar();
  });

  return { marcador, numero, entrada, esqueleto, ocupado, aviso, confirmar, fecharTudo, trilha, feito };
})();
