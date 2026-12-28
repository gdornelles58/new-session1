/* Aba "Engates / Pinos": catálogo Hidrauservice (engates-catalogo.json), busca,
   filtro por categoria, quantidade no card, identificação pela foto (ler-foto,
   modo "engates") e pedido salvo na tabela pedidos com categoria "engates".
   O app.js chama window.Engates({...}) passando só o que a aba precisa (nada do app
   fica em window) e recebe { open }. */
window.Engates = function (A) {
  const { $, esc, msg, show, view, sb } = A;
  const CATS_EG = ['Engates Rápidos', 'Entalhados', 'Luvas Adaptadoras', 'Eixos de Tração', 'Engrenagens', 'Flanges', 'Acessórios para Comando', 'Adaptadores TRW', 'Cilindros'];
  let CAT = null;          // catálogo carregado
  const VERSAO = new URL(document.querySelector('script[src*="engates.js"]')?.src || location.href).search; // a mesma ?v= dos outros arquivos
  let filtro = 'Todos';
  let leitura = 0, removido = null; // removido: { id, q, pos }
  const sel = new Map();   // id -> qtd

  // termos que o pessoal usa no balcão -> o que aparece no catálogo
  const SINON = {
    jd: 'john deere', 'john': 'john deere', deere: 'john deere', mf: 'massey', massey: 'massey', ferguson: 'massey',
    valtra: 'valtra', valmet: 'valtra', tatu: 'tatu', baldan: 'baldan', nh: 'new holland', holland: 'new holland',
    estria: 'estria', estrias: 'estria', estriado: 'estria', entalhado: 'entalhad', entalhada: 'entalhad',
    engate: 'engate', engates: 'engate', pino: 'pino', pinos: 'pino', eixo: 'eixo', eixos: 'eixo', luva: 'luva', luvas: 'luva',
    flange: 'flange', flanges: 'flange', cilindro: 'cilindro', cilindros: 'cilindro', engrenagem: 'engrenag', engrenagens: 'engrenag',
    macho: 'macho', femea: 'femea', 'fêmea': 'femea', npt: 'npt', bsp: 'bsp', unf: 'unf', orfs: 'orfs', trw: 'trw',
  };
  const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[”″“"]/g, '"').replace(/×/g, 'x').replace(/\s+/g, ' ').trim();
  const soDig = s => String(s ?? '').replace(/\D/g, '');

  function indexar(p) {
    p._h = norm([p.nome, p.categoria, p.ref, p.codigo, p.marca, p.termos].filter(Boolean).join(' ')).replace(/"/g, '');
    p._d = soDig(p.ref) + ' ' + soDig(p.codigo);
    return p;
  }
  function casa(p, tokens) {
    return tokens.every(t => {
      const tt = (SINON[t] || t).replace(/"/g, '');
      if (p._h.includes(tt)) return true;
      const d = soDig(t);
      return d.length >= 3 && d.length === t.replace(/[\s.\-/]/g, '').length && p._d.includes(d); // número de Ref./Cód. com ou sem pontos
    });
  }
  function buscar() {
    const q = norm($('egBusca').value).replace(/"/g, '');
    const tokens = q ? q.split(' ').filter(Boolean) : [];
    return CAT.filter(p => (filtro === 'Todos' || p.categoria === filtro || filtro==='Favoritos' && A.fav('eg:'+p.id)) && casa(p, tokens));
  }

  const PH = '<svg viewBox="0 0 64 40" aria-hidden="true"><rect x="4" y="14" width="22" height="12" rx="2" fill="#cfd6dc"/><rect x="24" y="9" width="16" height="22" rx="3" fill="#9aa6b1"/><rect x="40" y="16" width="20" height="8" rx="4" fill="#cfd6dc"/></svg>';
  const ESTRELA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/></svg>';
  function foto(p) {
    return p.imagem ? `<button type="button" class="foto-ver" data-ver-foto aria-label="Ampliar foto de ${chama(p)}"><img src="${esc(p.imagem)}" alt="" loading="lazy" decoding="async"></button>` : PH;
  }
  function fotosComVolta(root) {
    root.querySelectorAll('.eg-foto img').forEach(img => {
      const volta = () => { img.closest('.eg-foto').innerHTML = PH; };
      if (img.complete && !img.naturalWidth) volta(); else img.addEventListener('error', volta, { once: true });
    });
  }
  // Nome, Ref. e código vão no rótulo: há produtos diferentes com a mesma Ref. e outros com o mesmo código.
  const chama = p => esc(p.nome + (p.ref ? ', Ref. ' + p.ref : '') + (p.codigo ? ', cód. ' + p.codigo : ''));
  function stepper(p) {
    const q = sel.get(p.id) || 0;
    return sel.has(p.id) ? `<div class="qtd-step eg-step"><button type="button" data-m="${esc(p.id)}" aria-label="Diminuir quantidade de ${chama(p)}">−</button><input type="number" min="1" max="999999" inputmode="numeric" value="${q}" data-v="${esc(p.id)}" aria-label="Quantidade de ${chama(p)}"><button type="button" data-p="${esc(p.id)}" aria-label="Aumentar quantidade de ${chama(p)}">+</button></div>`
      : `<button type="button" class="eg-add" data-p="${esc(p.id)}" aria-label="Adicionar ${chama(p)}">Adicionar</button>`;
  }
  function card(p, extra = '') {
    return `<article class="eg-card${sel.has(p.id) ? ' no-pedido' : ''}" data-id="${esc(p.id)}">
      <div class="eg-foto">${foto(p)}</div>
      <button type="button" class="eg-fav" data-fav="${esc(p.id)}" aria-pressed="${A.fav('eg:'+p.id)}" aria-label="Favorito: ${chama(p)}">${ESTRELA}</button>
      <div class="eg-info">
        ${extra}
        <h3>${esc(p.nome)}</h3>
        <span class="eg-cat">${esc(p.categoria)}${p.marca ? ' · ' + esc(p.marca) : ''}</span>
        <div class="eg-cods"><span>Ref.: <b>${esc(p.ref || '—')}</b></span><span>Cód.: <b>${esc(p.codigo || '—')}</b></span></div>
        <div class="eg-acao" data-acao="${esc(p.id)}">${stepper(p)}</div>
      </div>
    </article>`;
  }

  function desenharPilulas() {
    const cont = { Todos: CAT.length };
    CAT.forEach(p => { cont[p.categoria] = (cont[p.categoria] || 0) + 1; });
    cont.Favoritos=CAT.filter(p=>A.fav('eg:'+p.id)).length;
    const cats = ['Todos','Favoritos', ...CATS_EG.filter(c => cont[c]), ...Object.keys(cont).filter(c => c !== 'Todos' && c!=='Favoritos' && !CATS_EG.includes(c))];
    $('egCats').innerHTML = cats.map(c => `<button type="button" aria-pressed="${c === filtro}" class="${c === filtro ? 'on' : ''}" data-c="${esc(c)}">${esc(c)} <small>${cont[c] || 0}</small></button>`).join('');
    Mov.marcador($('egCats'), '.on');
  }
  const LEVA = 24;
  let mostrados = LEVA;
  function desenharGrade(mais) {
    const lista = buscar(), antes = mais ? mostrados : 0, grade = $('egGrade');
    mostrados = antes + LEVA;
    const novos = lista.slice(antes, mostrados).map(p => card(p)).join('')
      + (lista.length > mostrados ? `<button type="button" class="eg-mais" data-mais-eg>Mostrar mais ${Math.min(LEVA, lista.length - mostrados)}</button>` : '');
    if (mais) { grade.querySelector('[data-mais-eg]')?.remove(); grade.insertAdjacentHTML('beforeend', novos); grade.querySelectorAll('.eg-card')[antes]?.querySelector('button, input')?.focus(); }
    else grade.innerHTML = novos || `<p class="mute eg-vazio">Nada encontrado${$('egBusca').value ? ` para “${esc($('egBusca').value)}”` : ''}. Tente outro termo ou fotografe o produto.</p>`;
    $('egQtdRes').textContent = `${lista.length} ${lista.length === 1 ? 'produto' : 'produtos'}`;
    fotosComVolta(grade);
  }
  const produto = id => CAT.find(x => x.id === id);
  function atualizarAcoes(id) {
    const p = produto(id); if (!p) return;
    document.querySelectorAll(`#egGrade [data-acao="${CSS.escape(id)}"], #egIaLista [data-acao="${CSS.escape(id)}"]`).forEach(el => {
      const foco = el.contains(document.activeElement) && document.activeElement.dataset;
      el.closest('.eg-card').classList.toggle('no-pedido', sel.has(id));
      const campo = el.querySelector('[data-v]');
      if (campo && sel.has(id)) { if (campo !== document.activeElement) campo.value = sel.get(id); return; }
      el.innerHTML = stepper(p);
      if (foco) (el.querySelector(foco.m ? '[data-p]' : '[data-v]') || el.querySelector('[data-p]')).focus();
      if (foco && !foco.m) el.querySelector('[data-v]')?.select(); // digitar troca o 1
    });
  }
  function totais() {
    let pecas = 0; sel.forEach(q => { pecas += q; });
    return { itens: sel.size, pecas };
  }
  const invalida = () => [...sel.values()].some(q => !Pedidos.qtd(q));
  function barra() {
    const t = totais();
    A.salvar([...sel].filter(([, q]) => Pedidos.qtd(q)));
    for (const id of ['egVer', 'egEnviar']) if ($(id)) $(id).disabled = invalida() || !t.itens;
    if ($('egBarra')) show($('egBarra'), t.itens > 0);
    $('egLimpar').hidden = !t.itens;
    $('egTot').innerHTML = `<span></span> ${t.pecas === 1 ? 'peça' : 'peças'}`;
    Mov.numero($('egTot').firstChild, t.pecas, 'egTot');
    $('egTot2').textContent = t.itens + (t.itens === 1 ? ' item' : ' itens'); $('egTot2').parentNode.classList.remove('erro');
  }
  function mudar(id, q) {
    q = Math.max(0, Math.min(999999, q | 0));
    const novo = !sel.has(id);
    if (q) { sel.set(id, q); if (removido?.id === id) removido = null; }
    else { tirar(id); msg($('egRevMsg'), ''); } // o recado do item que saiu deixa de valer
    atualizarAcoes(id);
    if (novo || !q) desenharPedido(); else mudarLinha(id);
    if (q && novo) Mov.entrou?.(linhaDo(id));
    barra();
  }
  const linhaDo = id => $('egRevLista').querySelector(`[data-id="${CSS.escape(id)}"]`);
  function tirar(id) {
    if (!sel.has(id)) return;
    removido = { id, q: Pedidos.qtd(sel.get(id)) || 1, pos: [...sel.keys()].indexOf(id) };
    sel.delete(id);
  }

  async function carregar() {
    if (CAT) return true;
    try {
      const r = await fetch('engates-catalogo.json' + VERSAO, { cache: 'no-cache' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      CAT = (Array.isArray(j) ? j : j.produtos || []).filter(p => p && p.id && p.nome).map(indexar);
      return true;
    } catch (e) {
      msg($('egMsg'), 'Não foi possível abrir o catálogo de engates. Verifique a conexão e abra esta aba de novo.');
      return false;
    }
  }

  async function openEngates() {
    view('engates'); msg($('egMsg'), '');
    const token=leitura;
    if (!(await carregar())||token!==leitura||!A.ativo()) return;
    desenharPilulas(); desenharGrade(); desenharPedido(); barra();
  }

  /* ---------- eventos da grade ---------- */
  $('egBusca').addEventListener('input', () => { if (CAT) desenharGrade(); });
  $('egCats').addEventListener('click', e => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    filtro = b.dataset.c; desenharPilulas(); desenharGrade();
    const nova = $('egCats').querySelector(`[data-c="${CSS.escape(filtro)}"]`);
    nova?.focus({ preventScroll: true });
    nova?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  });
  const cliqueQtd = e => {
    const fv=e.target.closest('[data-fav]');
    if(fv){
      const id=fv.dataset.fav,pos=[...$('egGrade').querySelectorAll('[data-fav]')].indexOf(fv);A.fav('eg:'+id,true);desenharPilulas();
      if(filtro==='Favoritos'){
        desenharGrade();
        const l=$('egGrade').querySelectorAll('[data-fav]');(l[Math.min(Math.max(pos,0),l.length-1)]||$('egCats').querySelector('[aria-pressed="true"]'))?.focus();
      }
      document.querySelectorAll(`#v-engates [data-fav="${CSS.escape(id)}"]`).forEach(b=>b.setAttribute('aria-pressed',String(A.fav('eg:'+id))));
      return;
    }
    const ver = e.target.closest('[data-ver-foto]'); if (ver) return Operacao.ampliar(ver.firstChild.src);
    const p = e.target.closest('[data-p]'), m = e.target.closest('[data-m]');
    if (p) { const havia = sel.has(p.dataset.p); mudar(p.dataset.p, (sel.get(p.dataset.p) || 0) + 1); if (havia) Mov.somou?.(linhaDo(p.dataset.p)); }
    else if (m) mudar(m.dataset.m, (sel.get(m.dataset.m) || 0) - 1);
  };
  const digitarQtd = e => {
    const v = e.target.dataset.v; if (v == null) return;
    const n = Pedidos.qtd(e.target.value);
    e.target.toggleAttribute('aria-invalid', !n);
    Mov.recado(e.target, n ? '' : 'Use de 1 a 999999');
    if (n) { sel.set(v, n); mudarLinha(v, e.target); atualizarAcoes(v); msg($('egRevMsg'), ''); barra(); return; }
    msg($('egRevMsg'), 'Use uma quantidade inteira de 1 a 999999. Para tirar o item, use Remover.');
    for (const id of ['egVer', 'egEnviar']) if ($(id)) $(id).disabled = true;
    $('egTot2').textContent = 'Corrija a quantidade'; $('egTot2').parentNode.classList.add('erro');
  };
  // Quantidade inválida não fica no campo: volta a última que valia.
  const sairQtd = e => {
    const v = e.target.dataset?.v; if (v == null || !e.target.hasAttribute('aria-invalid')) return;
    e.target.removeAttribute('aria-invalid'); e.target.value = sel.get(v) ?? ''; Mov.recado(e.target, 'Voltou para ' + sel.get(v), 'warn');
    msg($('egRevMsg'), 'Quantidade inválida. Voltou para ' + sel.get(v) + '.', 'warn'); barra();
  };
  $('egGrade').addEventListener('click', e => { if (e.target.closest('[data-mais-eg]')) desenharGrade(true); });
  for (const id of ['egGrade', 'egIaLista']) {
    $(id).addEventListener('click', cliqueQtd);
    $(id).addEventListener('input', digitarQtd);
    $(id).addEventListener('focusout', sairQtd);
  }
  if ($('egBack')) $('egBack').onclick = () => A.voltar();

  /* ---------- identificar pela foto ---------- */
  $('egFotoCam').addEventListener('change', e => identificar(e.target));
  $('egFotoGal').addEventListener('change', e => identificar(e.target));
  async function identificar(input) {
    const file = input.files && input.files[0]; input.value = '';
    if (!file || !CAT) return;const token=++leitura;
    const box = $('egIa'); show(box, true);
    box.style.scrollMarginTop = document.querySelector('#v-engates .eg-topo').offsetHeight + 8 + 'px'; // a busca fica presa no alto
    box.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    $('egIaLista').innerHTML = ''; msg($('egIaMsg'), 'Analisando a foto…', 'warn');
    try {
      const f = await window.prepararFoto(file);if(token!==leitura)return;
      $('egIaFoto').innerHTML = `<button type="button" class="foto-ver" aria-label="Ampliar a foto enviada"><img src="${f.thumb}" alt=""></button>`;
      $('egIaFoto').firstChild.onclick = () => Operacao.ampliar('data:image/jpeg;base64,' + f.b64);
      const { data, error } = await sb.functions.invoke('ler-foto', { body: { imagem: f.b64, tipo: 'image/jpeg', modo: 'engates' } });
      if(token!==leitura)return;
      if (error) { let t = 'Não foi possível analisar a foto.'; try { t = (await error.context.json()).erro || t; } catch {} throw new Error(t); }
      const res = (data && data.resultados || []).map(r => ({ ...r, p: CAT.find(x => x.id === r.id) })).filter(r => r.p);
      if (!res.length) { msg($('egIaMsg'), (data && data.observacao) || 'Não achei nada parecido no catálogo. Tente outra foto ou busque pelo nome.', 'warn'); return; }
      msg($('egIaMsg'), (data.observacao || 'Itens mais parecidos com a foto. Confira antes de adicionar.'), 'ok');
      $('egIaLista').innerHTML = res.map(r => card(r.p, `<div class="eg-match"><b class="${r.semelhanca >= 80 ? 'alta' : r.semelhanca >= 55 ? 'media' : 'baixa'}">${r.semelhanca}% parecido</b><small>${esc(r.motivo)}</small></div>`)).join('');
      fotosComVolta($('egIaLista'));
    } catch (err) {
      if(token!==leitura)return;
      msg($('egIaMsg'), A.tr(err));
    }
  }
  $('egIaFechar').onclick = () => show($('egIa'), false);

  /* ---------- pedido ao lado, revisão e envio ---------- */
  const itemPedido = (p, qtd) => ({ forn: String(p.ref || p.codigo).slice(0, 40), ref: p.ref || '', cod: p.codigo || '', desc: String(p.nome).slice(0, 200), marca: p.marca || '', qtd });
  const bancada = $('v-engates').querySelector('.bancada'); // formato novo: lista e pedido na mesma tela
  const codigos = p => ['Ref. ' + (p.ref || '-'), 'cód. ' + (p.codigo || '-'), p.marca].filter(Boolean).join(', ');
  function desenharPedido() {
    const linhas = [...sel].map(([id, q]) => { const p = produto(id); return `<li class="item-pedido" data-id="${esc(id)}"><div class="item-txt"><b class="item-nome">${esc(p.nome)}</b><span class="item-det">${esc(codigos(p))}</span></div>${stepper(p)}<div class="item-acoes"><button type="button" class="mini" data-tirar="${esc(id)}" aria-label="Remover ${chama(p)}">Remover</button></div></li>`; });
    if (removido) linhas.splice(removido.pos, 0, `<li class="item-pedido removido"><span>${esc(produto(removido.id)?.nome)} removido.</span><button type="button" class="link" data-desfazer>Desfazer</button></li>`);
    $('egRevLista').innerHTML = linhas.length ? `<ol class="itens-pedido">${linhas.join('')}</ol>` : '<div class="vazio"><b>Nenhum item ainda</b><p>Busque o produto e toque em Adicionar.</p></div>';
    if ($('egRevTot')) { const t = totais(); $('egRevTot').textContent = `${t.itens} ${t.itens === 1 ? 'item' : 'itens'}, ${t.pecas} ${t.pecas === 1 ? 'peça' : 'peças'}`; }
  }
  function mudarLinha(id, origem) {
    const c = $('egRevLista').querySelector(`[data-v="${CSS.escape(id)}"]`);
    if (c && c !== origem) c.value = sel.get(id);
  }
  const verPedido = () => bancada ? (window.Nav?.tela ? Nav.tela(bancada, 'pedido') : (bancada.dataset.tela = 'pedido')) : view('egpedido');
  $('egRevLista').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const { p, m, tirar: x } = b.dataset;
    if (p) mudar(p, (sel.get(p) || 0) + 1);
    else if (m) mudar(m, Math.max(1, (sel.get(m) || 0) - 1));
    else if (x) { mudar(x, 0); $('egRevLista').querySelector('[data-desfazer]')?.focus(); }
    else if ('desfazer' in b.dataset && removido) {
      const { id, q, pos } = removido, pares = [...sel]; removido = null;
      pares.splice(pos, 0, [id, q]); sel.clear(); for (const [k, v] of pares) sel.set(k, v);
      desenharPedido(); atualizarAcoes(id); barra(); $('egRevLista').querySelector(`[data-v="${CSS.escape(id)}"]`)?.focus();
    }
  });
  $('egRevLista').addEventListener('input', digitarQtd);
  $('egRevLista').addEventListener('focusout', sairQtd);
  function revisar() {
    if (!sel.size || invalida()) return;
    const t = totais(), obs = $('egObs').value.trim();
    Operacao.abrir('Revisar pedido de engates e pinos', `<div class="revisao"><p class="revisao-resumo">${t.itens} ${t.itens === 1 ? 'item' : 'itens'}, ${t.pecas} ${t.pecas === 1 ? 'peça' : 'peças'}</p>
      <ul class="itens">${[...sel].map(([id, q]) => { const p = produto(id); return `<li><span class="itens-txt"><b>${esc(p.nome)}</b><small>${esc(codigos(p))}</small></span><span class="itens-qtd"><b>${q}</b> un.</span></li>`; }).join('')}</ul>
      ${obs ? `<p class="obs">Observação: ${esc(obs)}</p>` : ''}<p class="msg err" data-r-msg role="alert"></p>
      <div class="painel-acoes"><button type="button" class="pri" data-t="enviar">Enviar pedido</button><button type="button" data-t="voltar">Voltar e corrigir</button></div></div>`);
    const raiz = $('conteudo').firstElementChild, aberta = Date.now();
    raiz.onclick = e => {
      const a = e.target.closest('[data-t]')?.dataset.t;
      if (a === 'voltar') $('painel').close();
      if (a === 'enviar' && Date.now() - aberta > 350) enviarPedido(); // a tecla que abriu a revisão não envia
    };
    raiz.querySelector('[data-t="enviar"]').focus();
  }
  let ocupado = false;
  async function enviarPedido() {
    if (ocupado || !sel.size) return; ocupado = true;
    const token = leitura, recado = document.createElement('p');
    try {
      $('painel').close();
      const foi = await A.enviar('engates', [...sel].map(([id, q]) => itemPedido(produto(id), q)), $('egObs').value.trim(), recado);
      if (token !== leitura) return;
      if (!foi) { revisar(); const m = $('conteudo').querySelector('[data-r-msg]'); if (m) m.textContent = recado.textContent; return; }
      const ids = [...sel.keys()]; removido = null; sel.clear(); $('egObs').value = '';
      ids.forEach(atualizarAcoes); desenharPedido(); barra(); show($('egIa'), false);
      if (bancada) bancada.dataset.tela = 'montar';
    } finally { ocupado = false; }
  }
  $('egVer').onclick = () => bancada ? revisar() : (view('egpedido'), msg($('egRevMsg'), ''), desenharPedido());
  if ($('egEnviar')) $('egEnviar').onclick = revisar;
  if ($('egRevVoltar')) $('egRevVoltar').onclick = () => A.voltar();
  $('egObs').oninput = barra;
  // Pelo teclado, o cartão em foco nunca fica atrás da busca fixa nem da barra de baixo.
  $('egGrade').addEventListener('focusin', e => {
    const el = e.target;
    if (!el.matches(':focus-visible')) return;
    requestAnimationFrame(() => {
      if (document.activeElement !== el) return;
      const r = el.getBoundingClientRect(), topo = document.querySelector('#v-engates .eg-topo').getBoundingClientRect().bottom + 8, falta = topo - r.top;
      if (falta > 0) scrollBy({ top: -falta, behavior: 'instant' });
    });
  });
  $('egLimpar').onclick = async () => {
    const t = totais();
    if (!await Mov.confirmar(`Limpar este pedido?\n${t.itens === 1 ? 'O item' : 'Os ' + t.itens + ' itens'} e a observação saem do rascunho.`, { ok: 'Limpar pedido', perigo: true })) return;
    const ids = [...sel.keys()]; removido = null; sel.clear(); $('egObs').value = '';
    ids.forEach(atualizarAcoes); desenharPedido(); barra();
    const alvo = [$('egBusca'), ...$('v-engates').querySelectorAll('h1, h2')].find(x => x.getClientRects().length);
    if (alvo && alvo !== $('egBusca')) alvo.tabIndex = -1;
    alvo?.focus({ preventScroll: true });
  };
  return {
    open: openEngates,
    reset() {
      leitura++; removido = null; sel.clear(); filtro = 'Todos';
      for (const id of ['egObs', 'egBusca']) $(id).value = '';
      for (const id of ['egIaLista', 'egIaFoto', 'egRevLista', 'egGrade', 'egIaMsg', 'egRevMsg', 'egTot', 'egTot2', 'egRevTot', 'egCats']) $(id)?.replaceChildren();
      $('egIaFoto').onclick = null; show($('egIa'), false); if ($('egBarra')) show($('egBarra'), false);
      if (bancada) bancada.dataset.tela = 'montar';
    },
    // Rascunho: linhas [id, qtd]. Repetir ou corrigir: itens de um pedido; devolve true quando entraram.
    async restaurar(linhas, obs, repetir = false) {
      const token = leitura;
      if (!await carregar() || token !== leitura || !A.ativo()) return false;
      const pares = repetir ? linhas.map(i => [CAT.find(p => String(p.ref || p.codigo) === i.forn && (!i.cod || p.codigo === i.cod) && (!i.desc || String(p.nome).slice(0, 200) === i.desc))?.id ?? CAT.find(p => String(p.ref || p.codigo) === i.forn && (!i.cod || p.codigo === i.cod))?.id, i.qtd]) : linhas.filter(Array.isArray);
      if (repetir) {
        if (!pares.some(([id, q]) => id && Pedidos.qtd(q))) { Mov.aviso('Os produtos deste pedido não estão mais no catálogo. Faça o pedido escolhendo os itens.', 'err'); return false; }
        if (sel.size && (!await Mov.confirmar(`Trocar o pedido de engates em montagem?\n${sel.size === 1 ? '1 item do rascunho sai' : sel.size + ' itens do rascunho saem'} e os itens deste pedido entram no lugar.`, { ok: 'Trocar pedido' }) || token !== leitura || !A.ativo())) return false;
      }
      const fora = pares.filter(([id, q]) => !produto(id) || !Pedidos.qtd(q)).length;
      removido = null; sel.clear();
      for (const [id, q] of pares) if (produto(id) && Pedidos.qtd(q)) sel.set(id, Pedidos.qtd(q) + (repetir ? sel.get(id) || 0 : 0));
      $('egObs').value = obs || ''; desenharPedido(); barra();
      if (repetir) { await openEngates(); verPedido(); msg($('egRevMsg'), fora ? `${fora} de ${pares.length} itens não puderam ser copiados. Confira antes de enviar.` : 'Itens copiados. Confira antes de enviar.', 'warn'); }
      return !fora;
    },
  };
};
