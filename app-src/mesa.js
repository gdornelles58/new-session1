'use strict';
/* Mesa de pedidos: índice compacto e ficha do pedido escolhido ao lado.
   Usada pelo administrador (Pedidos) e pelo funcionário (Meus pedidos).
   No computador as duas partes ficam na tela; no celular a ficha abre no lugar da lista
   e o Voltar devolve a lista como estava (filtro, busca, rolagem, seleção e foco).
   Mudar etapa, copiar ou marcar altera só a linha e a ficha, nunca a lista inteira.

   Mesa(A, ids) => { carregar, atualizar, pedidos, mudou, fechar, mostrar, reset, focarBusca }
     A:   { $, esc, admin(), conta(), pagina(filtro, n), filtro(), caixa(pedido), marcar(),
            mudarEtapa(pedido, nova), historico(id), texto(pedido), acoes, espera(), confirmar(), aoCarregar(info) }
     ids: { lista, paginas, ficha, busca, secao, admin } */
window.Mesa = (A, ids) => {
  const { $, esc } = A;
  const POR_PAGINA = 30;
  const estreita = () => !!window.matchMedia?.('(max-width: 899.98px)').matches;
  const numero = (id) => String(id).slice(0, 8).toUpperCase();
  const lista = $(ids.lista),
    paginas = $(ids.paginas),
    secao = $(ids.secao);
  const ficha = $(ids.ficha) || criarFicha();
  function criarFicha() {
    const f = document.createElement('aside');
    f.id = ids.ficha;
    f.className = 'mesa-ficha';
    f.setAttribute('aria-label', 'Pedido escolhido');
    paginas.after(f);
    return f;
  }

  let pedidos = [],
    n = 0, // página
    total = 0,
    vez = 0, // só a resposta mais nova vale
    aberto = null, // id do pedido na ficha
    lidoEm = 0,
    velha = false, // chegou pedido novo: atualizar na próxima oportunidade
    fichaVista = '', // o que a ficha mostra agora
    chaveFiltro = '',
    largar = null, // cancela o passo do Voltar
    rolagem = 0;

  /* ---------- textos ---------- */
  const hora = (t) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  function quando(t) {
    const d = new Date(t),
      dia = (x) => Pedidos.data(x),
      hoje = new Date();
    if (dia(d) === dia(hoje)) return 'hoje, ' + hora(d);
    if (dia(d) === dia(new Date(+hoje - 86400000))) return 'ontem, ' + hora(d);
    const outroAno = d.getFullYear() !== hoje.getFullYear();
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', ...(outroAno && { year: '2-digit' }) }) + ', ' + hora(d);
  }
  const completa = (t) => new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const itensDe = (o) => (Array.isArray(o.itens) ? o.itens : []);
  function resumo(cat, itens) {
    const mais = itens.length - 1;
    return (
      `<b class="mesa-cat">${esc(Itens.nomeCategoria(cat))}</b> <span class="mesa-item1">${itens.length ? Itens.tela(Itens.curto(cat, itens[0])) : 'sem itens'}</span>` +
      (mais > 0 ? ` <span class="mesa-mais">e mais ${mais} ${mais === 1 ? 'item' : 'itens'}</span>` : '')
    );
  }
  const temDuvida = (o) => itensDe(o).filter(Itens.conferir).length;
  const etapaTxt = (o) => Pedidos.estados[o.etapa] || 'Sem etapa';

  /* ---------- índice ---------- */
  function linha(o, i) {
    const eAberto = o.id === aberto;
    return `<li class="mesa-item${eAberto ? ' aberto' : ''}" data-id="${esc(o.id)}">${
      ids.admin ? `<label class="mesa-caixa">${A.caixa(o)}</label>` : ''
    }<button type="button" class="mesa-abrir" data-abrir="${esc(o.id)}" aria-current="${eAberto}" tabindex="${i ? -1 : 0}">
      <span class="mesa-num">${esc(numero(o.id))}</span>${ids.admin ? `<span class="mesa-quem">${esc(o.autor_nome)}</span>` : ''}
      <time class="mesa-quando" datetime="${esc(new Date(o.criado_em).toISOString())}">${esc(quando(o.criado_em))}</time>
      <span class="mesa-resumo">${resumo(o.categoria, itensDe(o))}</span>
      <span class="mesa-marcas">${temDuvida(o) ? '<span class="mesa-conferir">A conferir</span>' : ''}<span class="mesa-etapa fase-${esc(o.etapa)}">${esc(etapaTxt(o))}</span></span>
    </button></li>`;
  }
  const ESPERA = { guardado: 'Aguardando envio', falha: 'Aguardando envio', enviando: 'Enviando', recusado: 'Não enviado' };
  /* Envio sem resposta e, na lista do servidor, um pedido igual feito agora há pouco. Pode ser ele ou outro
     igual: só a chave do envio diz, e ela fica no servidor. Então a tela não afirma nada; pede a confirmação já. */
  const mesmos = (cat, a, b) => JSON.stringify(a.map((i) => [Itens.chave(cat, i), Number(i.qtd)])) === JSON.stringify(b.map((i) => [Itens.chave(cat, i), Number(i.qtd)]));
  const talvezChegou = (p) =>
    p.tentado &&
    pedidos.find((o) => o.user_id === A.conta()?.uid && o.categoria === p.p_categoria && +new Date(o.criado_em) > (p.em || 0) - 600000 && (o.obs || '') === (p.p_obs || '') && mesmos(o.categoria, itensDe(o), p.p_itens));
  function linhaEspera(p) {
    return `<li class="mesa-item pendente${p.p_chave === aberto ? ' aberto' : ''}" data-id="${esc(p.p_chave)}">
      <button type="button" class="mesa-abrir" data-abrir="${esc(p.p_chave)}" aria-current="${p.p_chave === aberto}">
      <span class="mesa-num">Neste aparelho</span>
      <span class="mesa-resumo">${resumo(p.p_categoria, p.p_itens)}</span>
      <span class="mesa-marcas"><span class="estado ${p.estado === 'recusado' ? 'recusado' : 'pendente'}">${p.incerto && p.estado !== 'recusado' && p.estado !== 'enviando' ? 'Aguardando envio, sem confirmação' : ESPERA[p.estado] || ESPERA.guardado}</span></span>
    </button></li>`;
  }
  const botoes = () => [...lista.querySelectorAll('.mesa-abrir')];
  const botao = (id) => lista.querySelector(`[data-abrir="${CSS.escape(id)}"]`);
  // Um só botão da lista entra na ordem do Tab; as setas andam entre eles.
  function pousar(b) {
    for (const x of botoes()) x.tabIndex = x === b ? 0 : -1;
  }

  function vazio(f) {
    if (Object.values(f).some(Boolean))
      return '<div class="vazio"><b>Nenhum pedido com esse filtro</b><p>Mude a etapa ou limpe os filtros para ver outros pedidos.</p></div>';
    return ids.admin
      ? '<div class="vazio"><b>Nenhum pedido ainda</b><p>Os pedidos dos funcionários aparecem aqui assim que chegam.</p></div>'
      : '<div class="vazio"><b>Você ainda não fez pedidos</b><p>Escolha uma categoria para fazer o primeiro.</p></div>';
  }
  function desenhar(f) {
    const espera = A.espera?.() || [];
    const antes = lista.contains(document.activeElement) ? document.activeElement.dataset?.abrir : null;
    lista.innerHTML =
      (espera.length ? `<ol class="mesa-lista mesa-espera" aria-label="Pedidos guardados neste aparelho">${espera.map(linhaEspera).join('')}</ol>` : '') +
      (pedidos.length
        ? `<ol class="mesa-lista" aria-label="Pedidos">${pedidos.map(linha).join('')}</ol>` +
          `<p class="mesa-dica teclas"><kbd>↑</kbd> <kbd>↓</kbd> mudam de pedido, <kbd>Enter</kbd> abre a ficha${ids.admin ? ', <kbd>Espaço</kbd> marca' : ''}, <kbd>/</kbd> busca</p>`
        : vazio(f));
    if (antes) botao(antes)?.focus({ preventScroll: true });
    A.marcar?.();
    if (espera.some(talvezChegou)) A.confirmar?.();
  }
  function navegacao() {
    const ultima = Math.max(1, Math.ceil(total / POR_PAGINA));
    if (!paginas.querySelector('[data-pag]'))
      paginas.innerHTML =
        '<button type="button" data-pag="-1">Anterior</button><span role="status"></span><button type="button" data-pag="1">Próxima</button>';
    paginas.hidden = total <= POR_PAGINA;
    paginas.querySelector('span').textContent = `Página ${n + 1} de ${ultima}`;
    const [volta, vai] = paginas.querySelectorAll('[data-pag]');
    const foco = document.activeElement;
    volta.disabled = !n;
    vai.disabled = n + 1 >= ultima;
    if (foco === volta && volta.disabled) vai.focus();
    if (foco === vai && vai.disabled) volta.focus();
  }
  function aviso(texto) {
    lista.querySelector('.mesa-antigo')?.remove();
    if (!texto) return;
    const p = document.createElement('p');
    p.className = 'antigo mesa-antigo';
    p.setAttribute('role', 'status');
    p.append(texto + ' ');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'link';
    b.textContent = 'Tentar de novo';
    b.onclick = () => carregar({ pagina: n });
    p.append(b);
    lista.prepend(p);
  }

  /* pagina: qual página abrir. discreto: atualização de fundo, sem apagar o que está na tela. */
  async function carregar({ pagina = 0, discreto = false } = {}) {
    const minha = ++vez,
      f = A.filtro(),
      chave = JSON.stringify(f),
      mesmo = chave === chaveFiltro && pagina === n;
    if (!discreto) {
      // A lista anterior continua visível, sem aceitar toques, até a nova chegar.
      if (lista.querySelector('.mesa-item')) {
        lista.dataset.atualizando = '';
        if (!lista.contains(document.activeElement)) lista.inert = true;
      } else lista.innerHTML = Mov.esqueleto(6);
      refazerEspera(); // o que está guardado neste aparelho não espera o servidor
      A.aoCarregar?.({ carregando: true, filtro: f });
    }
    const conta = A.conta();
    const { data, error, count } = await A.pagina(f, pagina);
    if (minha !== vez || conta !== A.conta()) return;
    delete lista.dataset.atualizando;
    lista.inert = false;
    if (error) {
      if (discreto || (mesmo && lidoEm)) {
        aviso(`Lista das ${hora(lidoEm)}. Não deu para atualizar.`);
        A.aoCarregar?.({ total, filtro: f, antiga: true });
        return;
      }
      pedidos = [];
      total = 0;
      lidoEm = 0;
      mostrarFicha(null);
      navegacao();
      desenhar(f);
      lista.querySelector('.vazio')?.remove();
      lista.insertAdjacentHTML(
        'beforeend',
        `<div class="falha" role="alert"><b>Não foi possível carregar os pedidos</b><p>${navigator.onLine ? 'O servidor não respondeu.' : 'Este aparelho está sem internet.'} Os pedidos guardados aqui não se perdem.</p><button type="button">Tentar de novo</button></div>`
      );
      lista.querySelector('.falha button').onclick = () => carregar({ pagina });
      A.aoCarregar?.({ total: 0, filtro: f, falhou: true });
      return;
    }
    if (pagina && !data.length) return carregar({ pagina: pagina - 1 });
    const outra = !mesmo,
      igual = discreto && mesmo && !lista.querySelector('.mesa-antigo') && JSON.stringify(data) === JSON.stringify(pedidos);
    pedidos = data;
    total = count ?? data.length;
    n = pagina;
    lidoEm = Date.now();
    velha = false;
    chaveFiltro = chave;
    if (igual) return A.aoCarregar?.({ total, filtro: f });
    if (!pedidos.some((o) => o.id === aberto) && !emEspera(aberto)) {
      // Na ficha aberta no celular o pedido continua na tela mesmo fora do filtro.
      if (!naFicha()) aberto = null;
    }
    if (!aberto && !estreita() && pedidos.length) aberto = pedidos[0].id;
    desenhar(f);
    navegacao();
    if (outra && !discreto) Mov.entrada(lista, '.mesa-item');
    if (!naFicha() || pedidoAberto()) mostrarFicha(aberto);
    if (aberto && botao(aberto)) pousar(botao(aberto));
    A.aoCarregar?.({ total, filtro: f });
  }
  paginas.onclick = async (e) => {
    const b = e.target.closest('[data-pag]');
    if (!b) return;
    await carregar({ pagina: n + Number(b.dataset.pag) });
    lista.scrollIntoView({ block: 'start' });
  };

  /* ---------- ficha ---------- */
  const emEspera = (id) => (A.espera?.() || []).find((p) => p.p_chave === id);
  const pedidoAberto = () => pedidos.find((o) => o.id === aberto);
  const naFicha = () => secao.classList.contains('na-ficha');
  const itemHtml = (cat, i) => {
    const det = cat === 'engates' ? i.desc || '' : Itens.detalhe(cat, i);
    const nome = cat === 'engates' ? 'Ref. ' + (i.ref || i.forn) + (i.cod ? ', cód. ' + i.cod : '') : Itens.nome(cat, i);
    const q = i.esp ? `<b>${Itens.tela(Itens.quantidade(cat, i))}</b>` : `<b>${esc(i.qtd)}</b> un.`;
    return `<li${Itens.conferir(i) ? ' class="conferir"' : ''}><span class="itens-txt"><b class="cod">${Itens.tela(nome)}</b>${det ? `<small>${Itens.tela(det)}</small>` : ''}${
      Itens.conferir(i) ? `<span class="a-conferir">A conferir${i.esp.duvida ? ': ' + esc(i.esp.duvida) : ''}</span>` : ''
    }</span><span class="itens-qtd">${q}</span></li>`;
  };
  const totalTxt = (cat, itens) =>
    itens.length + (itens.length === 1 ? ' item, ' : ' itens, ') + Itens.totais(itens.map((i) => [cat, i])).texto;

  function fichaPedido(o) {
    const itens = itensDe(o),
      d = temDuvida(o);
    return `<button type="button" class="ficha-voltar">Voltar à lista</button>
      <header class="ficha-topo"><h2 id="${ids.ficha}Tit" tabindex="-1">Pedido ${esc(numero(o.id))}</h2>
        <p class="ficha-quem">${ids.admin ? esc(o.autor_nome) + ', ' : ''}${esc(completa(o.criado_em))}${
          o.editado_em ? ` <small>Alterado em ${esc(completa(o.editado_em))}${o.editado_por ? ' por ' + esc(o.editado_por) : ''}</small>` : ''
        }</p></header>
      <div data-etapas>${etapas(o)}</div>
      ${d ? `<p class="ficha-aviso">${d === 1 ? '1 item a conferir' : d + ' itens a conferir'} antes de comprar.</p>` : ''}
      <h3 class="ficha-cat">${esc(Itens.nomeCategoria(o.categoria))}</h3>
      <ul class="itens ficha-itens">${itens.map((i) => itemHtml(o.categoria, i)).join('')}</ul>
      <p class="ficha-total">${Itens.tela(totalTxt(o.categoria, itens))}</p>
      ${o.obs ? `<p class="ficha-obs"><b>Observação</b> ${esc(o.obs)}</p>` : ''}
      <div class="ficha-acoes"><button type="button" class="pri" data-acao="copiar">Copiar texto</button><button type="button" data-acao="wa">WhatsApp</button><button type="button" data-acao="repetir">Repetir pedido</button>${
        ids.admin ? '<button type="button" data-acao="editar">Editar</button><button type="button" class="perigo" data-acao="excluir">Excluir pedido</button>' : ''
      }</div>
      ${ids.admin ? '<details class="ficha-hist"><summary>Histórico do pedido</summary><div data-hist></div></details>' : ''}`;
  }
  function etapas(o) {
    if (!ids.admin) return Mov.trilha(o.etapa, Pedidos.estados);
    return `<div class="ficha-etapas" role="group" aria-label="Etapa do pedido">${Pedidos.estados
      .map((e, i) => `<button type="button" class="fase-${i}" data-para="${i}" aria-pressed="${i === o.etapa}">${esc(e)}</button>`)
      .join('')}</div>`;
  }
  function situacao(p) {
    if (p.estado === 'recusado') return 'O servidor não aceitou. ' + p.erro;
    if (p.estado === 'enviando') return 'Enviando agora.';
    return 'Guardado neste aparelho. O app envia sozinho quando houver conexão. ' + (p.erro || '');
  }
  function fichaEspera(p) {
    return `<button type="button" class="ficha-voltar">Voltar à lista</button>
      <header class="ficha-topo"><h2 id="${ids.ficha}Tit" tabindex="-1">${p.estado === 'recusado' ? 'Pedido não enviado' : 'Pedido aguardando envio'}</h2>
        <p class="ficha-quem">${esc(situacao(p))}</p></header>
      <h3 class="ficha-cat">${esc(Itens.nomeCategoria(p.p_categoria))}</h3>
      <ul class="itens ficha-itens">${p.p_itens.map((i) => itemHtml(p.p_categoria, i)).join('')}</ul>
      <p class="ficha-total">${Itens.tela(totalTxt(p.p_categoria, p.p_itens))}</p>
      ${p.p_obs ? `<p class="ficha-obs"><b>Observação</b> ${esc(p.p_obs)}</p>` : ''}
      <div class="ficha-acoes"><button type="button" class="pri" data-acao="${p.estado === 'recusado' ? 'corrigir' : 'enviar'}">${p.estado === 'recusado' ? 'Corrigir pedido' : 'Enviar agora'}</button><button type="button" class="perigo" data-acao="descartar">Descartar</button></div>`;
  }
  function focarFicha(d) {
    const igual = d.acao ? `[data-acao="${CSS.escape(d.acao)}"]` : d.para ? `[data-para="${CSS.escape(d.para)}"]` : null,
      alvo = (igual && [...ficha.querySelectorAll(igual)].find((x) => !x.disabled)) || ficha.querySelector('h2, h3');
    if (alvo?.matches('h2, h3')) alvo.tabIndex = -1;
    alvo?.focus({ preventScroll: true });
  }
  function mostrarFicha(id) {
    const o = pedidos.find((x) => x.id === id),
      p = !o && emEspera(id),
      novo = JSON.stringify(o || p || null);
    aberto = o || p ? id : null;
    // Atualização de fundo sem mudança não refaz a ficha: foco e histórico aberto ficam.
    if (novo === fichaVista && ficha.firstChild) return;
    fichaVista = novo;
    // Quem estava em um botão da ficha continua nele depois que ela é refeita.
    const ativo = ficha.contains(document.activeElement) ? document.activeElement.dataset : null;
    const mesmo = ficha.dataset.pedido === aberto,
      lendo = mesmo && ficha.querySelector('.ficha-hist[open] [data-hist]')?.innerHTML,
      altura = [ficha.scrollTop, scrollY];
    ficha.dataset.pedido = aberto || '';
    ficha.classList.toggle('vazia', !aberto);
    ficha.innerHTML = o
      ? fichaPedido(o)
      : p
        ? fichaEspera(p)
        : `<div class="vazio"><b>Nenhum pedido escolhido</b><p>Toque em um pedido da lista para ver os itens.</p></div>`;
    if (aberto) ficha.setAttribute('aria-labelledby', ids.ficha + 'Tit');
    else ficha.removeAttribute('aria-labelledby');
    // O histórico que estava aberto continua aberto, com o que já se lia até a versão nova chegar, e a leitura não sai do lugar.
    const h = lendo && ficha.querySelector('.ficha-hist');
    if (h) { h.querySelector('[data-hist]').innerHTML = lendo; h.open = true; }
    ficha.scrollTop = mesmo ? altura[0] : 0;
    if (mesmo && scrollY !== altura[1]) scrollTo(0, altura[1]);
    if (ativo) focarFicha(ativo);
    for (const li of lista.querySelectorAll('.mesa-item')) {
      const sim = li.dataset.id === aberto;
      li.classList.toggle('aberto', sim);
      li.querySelector('.mesa-abrir').setAttribute('aria-current', String(sim));
    }
  }
  // foco: leva o leitor de tela e o teclado para a ficha. No celular a ficha toma o lugar da lista.
  function abrir(id, foco) {
    mostrarFicha(id);
    if (!aberto) return;
    if (estreita() && !naFicha()) {
      rolagem = scrollY;
      secao.classList.add('na-ficha');
      largar = Voltar.passo(voltarLista);
      scrollTo(0, 0);
      foco = true;
    }
    if (foco) $(ids.ficha + 'Tit').focus({ preventScroll: true });
  }
  function voltarLista() {
    if (!naFicha()) return focarLinha();
    secao.classList.remove('na-ficha');
    largar?.();
    largar = null;
    scrollTo(0, rolagem);
    focarLinha();
  }
  function focarLinha() {
    const b = aberto && botao(aberto);
    if (!b) return;
    pousar(b);
    b.focus({ preventScroll: true });
  }

  /* ---------- toques e teclas ---------- */
  lista.addEventListener('click', (e) => {
    const b = e.target.closest('.mesa-abrir');
    if (!b) return;
    pousar(b);
    abrir(b.dataset.abrir, e.detail === 0); // detail 0: veio do teclado ou do leitor de tela
  });
  lista.addEventListener('keydown', (e) => {
    const b = e.target.closest('.mesa-abrir');
    if (!b || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === ' ' && ids.admin) {
      const cx = b.closest('.mesa-item').querySelector('[data-sel]');
      if (!cx) return;
      e.preventDefault();
      if (!e.repeat) cx.click();
      return;
    }
    const todos = botoes(),
      i = todos.indexOf(b),
      para = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: todos.length - 1 }[e.key];
    if (para === undefined) return;
    e.preventDefault();
    const alvo = todos[para];
    if (!alvo) return;
    pousar(alvo);
    alvo.focus();
    alvo.scrollIntoView({ block: 'nearest' });
    if (!estreita()) mostrarFicha(alvo.dataset.abrir);
  });
  // O navegador clica no botão ao soltar o Espaço; aqui o Espaço só marca.
  lista.addEventListener('keyup', (e) => {
    if (e.key === ' ' && ids.admin && e.target.closest('.mesa-abrir')) e.preventDefault();
  });
  $(ids.busca)?.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown') return;
    const b = botoes()[0];
    if (!b) return;
    e.preventDefault();
    pousar(b);
    b.focus();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.altKey || e.metaKey || secao.classList.contains('hide') || naFicha()) return;
    if (e.target.closest?.('input,textarea,select,dialog')) return;
    e.preventDefault();
    $(ids.busca)?.focus();
    $(ids.busca)?.select();
  });
  ficha.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.target.closest('details.menu[open]')) naFicha() ? Voltar.voltar() : focarLinha();
  });
  ficha.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.classList.contains('ficha-voltar')) return Voltar.voltar();
    const o = pedidoAberto();
    if (b.dataset.para !== undefined && o) return trocarEtapa(o, Number(b.dataset.para), b);
    const acao = b.dataset.acao;
    if (!acao) return;
    if (!o) {
      const p = emEspera(aberto);
      if (p) await A.acoes[acao]?.(p, b);
      return;
    }
    if (acao === 'excluir') return A.acoes.excluir(o, b);
    // O que sai daqui (texto, cópia, edição) parte do pedido como está no servidor, não da tela.
    Mov.ocupado(b, true);
    const novo = await releitura(o);
    if (b.isConnected) Mov.ocupado(b, false);
    if (!novo) return;
    const botaoAgora = b.isConnected ? b : ficha.querySelector(`[data-acao="${acao}"]`);
    if (acao === 'copiar') return copiar(novo, botaoAgora);
    await A.acoes[acao]?.(novo, botaoAgora);
  });
  // Pedido atual do servidor. null: foi excluído. Sem resposta: o da tela, com aviso.
  async function releitura(o) {
    const conta = A.conta(),
      { data, error } = await A.reler(o.id);
    if (conta !== A.conta()) return null;
    if (error) {
      Mov.aviso(`Sem resposta do servidor. Usei o pedido como estava às ${hora(lidoEm)}; ele pode ter mudado.`, 'warn');
      return o;
    }
    if (!data) {
      Mov.aviso(`O pedido ${numero(o.id)} foi excluído.`, 'warn');
      if (naFicha()) voltarLista();
      carregar({ pagina: n, discreto: true });
      return null;
    }
    const mudouItens = JSON.stringify([data.itens, data.obs || '']) !== JSON.stringify([o.itens, o.obs || '']);
    if (JSON.stringify(data) !== JSON.stringify(o)) {
      const pos = pedidos.findIndex((x) => x.id === o.id);
      if (pos >= 0) {
        const foco = ficha.contains(document.activeElement) && document.activeElement.dataset.acao;
        pedidos[pos] = data;
        const li = lista.querySelector(`.mesa-item[data-id="${CSS.escape(o.id)}"]`);
        if (li) {
          li.outerHTML = linha(data, 1);
          A.marcar?.();
        }
        if (aberto === o.id) mostrarFicha(o.id);
        if (li && botao(o.id)) pousar(botao(o.id));
        if (foco) ficha.querySelector(`[data-acao="${foco}"]`)?.focus({ preventScroll: true });
      }
    }
    if (mudouItens) Mov.aviso('Este pedido tinha mudado. Agora vale a versão atual, que está na ficha.', 'warn');
    return data;
  }
  async function copiar(o, b) {
    try {
      await navigator.clipboard.writeText(A.texto(o));
      Mov.copiado ? Mov.copiado(b) : Mov.aviso('Texto do pedido copiado.');
    } catch {
      Operacao.abrir('Texto do pedido', '<p>Não foi possível copiar sozinho. Selecione o texto e copie.</p><pre></pre>');
      $('conteudo').querySelector('pre').textContent = A.texto(o);
    }
  }
  async function trocarEtapa(o, nova, b) {
    if (nova === o.etapa) return;
    const antes = o.etapa,
      conta = A.conta();
    Mov.ocupado(b, true);
    const erro = await A.mudarEtapa(o, nova);
    Mov.ocupado(b, false);
    if (conta !== A.conta()) return;
    // Com outra pessoa mexendo, o pedido já volta com a etapa atual.
    mudou(o.id);
    if (erro) return Mov.aviso(erro, 'err');
    Mov.aviso(`Pedido ${numero(o.id)}: ${Pedidos.estados[nova]}.`, 'ok', {
      rotulo: 'Desfazer',
      acao: async () => {
        if (conta !== A.conta()) return;
        const falha = await A.mudarEtapa(o, antes);
        mudou(o.id);
        if (falha) Mov.aviso(falha, 'err');
      },
    });
  }
  let leitura = 0;
  ficha.addEventListener(
    'toggle',
    async (e) => {
      if (!e.target.matches?.('.ficha-hist') || !e.target.open) return;
      const caixa = e.target.querySelector('[data-hist]'),
        o = pedidoAberto();
      if (!o) return;
      if (!caixa.querySelector('ol')) caixa.textContent = 'Carregando o histórico.';
      const vez = ++leitura; // resposta atrasada de uma leitura anterior não apaga a mais nova
      const { data, error } = await A.historico(o.id);
      if (vez !== leitura || !caixa.isConnected) return;
      caixa.innerHTML = error
        ? '<p role="alert">Não foi possível carregar o histórico. Feche e abra de novo para tentar.</p>'
        : `<ol>${data.map((h) => `<li><time>${esc(completa(h.momento))}</time> <b>${esc(h.autor || 'Sem nome')}</b> ${FEITO[h.acao] || ''}${h.acao === 'UPDATE' ? `<ul>${Operacao.mudancas(h).map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ol>`;
    },
    true
  );
  const FEITO = { INSERT: 'fez o pedido', UPDATE: 'alterou', DELETE: 'excluiu' };

  /* ---------- para o resto do app ---------- */
  // Um pedido mudou (etapa): refaz só a linha dele e a etapa da ficha.
  function mudou(...quais) {
    for (const id of quais.flat()) {
      const o = pedidos.find((x) => x.id === id),
        li = lista.querySelector(`.mesa-item[data-id="${CSS.escape(id)}"]`);
      if (!o || !li) continue;
      const e = li.querySelector('.mesa-etapa');
      e.className = 'mesa-etapa fase-' + o.etapa;
      e.textContent = etapaTxt(o);
      if (id !== aberto) continue;
      fichaVista = JSON.stringify(o);
      ficha.querySelector('.ficha-hist[open]')?.dispatchEvent(new Event('toggle')); // a mudança entra no histórico aberto
      const cx = ficha.querySelector('[data-etapas]');
      if (!ids.admin) cx.innerHTML = etapas(o);
      else for (const b of cx.querySelectorAll('[data-para]')) b.setAttribute('aria-pressed', String(Number(b.dataset.para) === o.etapa));
    }
  }
  function refazerEspera() {
    if (secao.classList.contains('hide')) return;
    const espera = A.espera?.() || [],
      bloco = lista.querySelector('.mesa-espera'),
      html = espera.map(linhaEspera).join('');
    if (!espera.length) bloco?.remove();
    else if (bloco) bloco.dataset.v !== html && ((bloco.dataset.v = html), (bloco.innerHTML = html));
    else lista.insertAdjacentHTML('afterbegin', `<ol class="mesa-lista mesa-espera" aria-label="Pedidos guardados neste aparelho">${html}</ol>`);
    if (aberto && !pedidoAberto()) {
      if (emEspera(aberto)) mostrarFicha(aberto);
      else if (naFicha()) fechar();
      else mostrarFicha(pedidos[0]?.id);
    }
  }
  function fechar() {
    if (naFicha()) voltarLista();
  }
  return {
    carregar,
    mudou,
    fechar,
    pedidos: () => pedidos,
    // Depois de excluir: o teclado segue no pedido que ficou aberto, ou no título da tela.
    focarAberto() {
      const alvo = (aberto && botao(aberto)) || botoes()[0] || secao.querySelector('h1');
      if (alvo?.matches('h1')) alvo.tabIndex = -1;
      alvo?.focus();
    },
    // A fila deste aparelho mudou: refaz só o bloco de pedidos guardados.
    esperaMudou: refazerEspera,
    // Quem voltou para a tela vê a lista como deixou; se passou tempo, ela se atualiza sem piscar.
    conferir(limite = 20000) {
      refazerEspera(); // sem internet a lista não recarrega, mas o que está guardado aqui aparece
      if (lidoEm && (velha || Date.now() - lidoEm > limite)) carregar({ pagina: n, discreto: true });
    },
    recarregar: () => carregar({ pagina: n, discreto: true }),
    vencer: () => (velha = true),
    pronta: () => lidoEm > 0,
    reset() {
      vez++;
      pedidos = [];
      n = total = lidoEm = rolagem = 0;
      aberto = null;
      velha = false;
      chaveFiltro = fichaVista = '';
      largar?.();
      largar = null;
      secao.classList.remove('na-ficha');
      lista.inert = false;
      delete lista.dataset.atualizando;
      for (const el of [lista, paginas, ficha]) el.replaceChildren();
    },
  };
};
