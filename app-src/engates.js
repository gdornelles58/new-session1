/* Aba "Engates / Pinos": catálogo Hidrauservice (engates-catalogo.json), busca,
   filtro por categoria, quantidade no card, identificação pela foto (ler-foto,
   modo "engates") e pedido salvo na tabela pedidos com categoria "engates".
   O app.js chama window.Engates({...}) passando só o que a aba precisa (nada do app
   fica em window) e recebe { open }. */
window.Engates = function (A) {
  const { $, esc, msg, show, view, sb, tr, loadOrders, showDone, route } = A;
  const CATS_EG = ['Engates Rápidos', 'Entalhados', 'Luvas Adaptadoras', 'Eixos de Tração', 'Engrenagens', 'Flanges', 'Acessórios para Comando', 'Adaptadores TRW', 'Cilindros'];
  let CAT = null;          // catálogo carregado
  let filtro = 'Todos';
  let leitura=0,removido;
  function undo(valor){
    removido=valor;
    $('egDesfazer').hidden=$('egRevDesfazer').hidden=!valor;
  }
  $('egDesfazer').onclick=$('egRevDesfazer').onclick=()=>{
    if(!removido)return;
    const [id,q]=removido;undo(null);mudar(id,q);desenharRevisao();
  };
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
  const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[”″“"]/g, '"').replace(/\s+/g, ' ').trim();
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
    return p.imagem ? `<img src="${esc(p.imagem)}" alt="" loading="lazy" decoding="async">` : PH;
  }
  function fotosComVolta(root) {
    root.querySelectorAll('.eg-foto img').forEach(img => {
      const volta = () => { img.parentNode.innerHTML = PH; };
      if (img.complete && !img.naturalWidth) volta(); else img.addEventListener('error', volta, { once: true });
    });
  }
  function stepper(p) {
    const q = sel.get(p.id) || 0;
    return sel.has(p.id) ? `<div class="qtd-step eg-step"><button type="button" data-m="${esc(p.id)}" aria-label="Diminuir">−</button><input type="number" min="0" inputmode="numeric" value="${q}" data-v="${esc(p.id)}" aria-label="Quantidade"><button type="button" data-p="${esc(p.id)}" aria-label="Aumentar">+</button></div>`
      : `<button type="button" class="eg-add" data-p="${esc(p.id)}">+ Adicionar</button>`;
  }
  function card(p, extra = '') {
    return `<article class="eg-card${sel.has(p.id) ? ' no-pedido' : ''}" data-id="${esc(p.id)}">
      <div class="eg-foto">${foto(p)}</div>
      <button type="button" class="eg-fav" data-fav="${esc(p.id)}" aria-pressed="${A.fav('eg:'+p.id)}" aria-label="Favorito: ${esc(p.nome)}">${ESTRELA}</button>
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
    $('egCats').innerHTML = cats.map(c => `<button type="button" role="tab" aria-selected="${c === filtro}" class="${c === filtro ? 'on' : ''}" data-c="${esc(c)}">${esc(c)} <small>${cont[c] || 0}</small></button>`).join('');
    Mov.marcador($('egCats'), '.on');
  }
  function desenharGrade() {
    const lista = buscar();
    $('egGrade').innerHTML = lista.length ? lista.map(p => card(p)).join('')
      : `<p class="mute eg-vazio">Nada encontrado${$('egBusca').value ? ` para “${esc($('egBusca').value)}”` : ''}. Tente outro termo ou use “Identificar pela foto”.</p>`;
    $('egQtdRes').textContent = `${lista.length} ${lista.length === 1 ? 'produto' : 'produtos'}`;
    fotosComVolta($('egGrade'));
  }
  function atualizarAcoes(id) {
    const p = CAT.find(x => x.id === id); if (!p) return;
    document.querySelectorAll(`#v-engates [data-acao="${CSS.escape(id)}"]`).forEach(el => {
      const foco = el.contains(document.activeElement);
      el.innerHTML = stepper(p);
      el.closest('.eg-card')?.classList.toggle('no-pedido', sel.has(id));
      if (foco) el.querySelector('[data-p]')?.focus();
    });
    barra();
  }
  function totais() {
    let pecas = 0; sel.forEach(q => { pecas += q; });
    return { itens: sel.size, pecas };
  }
  function barra() {
    const t = totais();
    A.salvar([...sel].filter(([, q]) => Pedidos.qtd(q)));
    $('egVer').disabled=[...sel.values()].some(v=>!Pedidos.qtd(v));
    show($('egBarra'), t.itens > 0);
    $('egTot').innerHTML = `<span></span> ${t.pecas === 1 ? 'peça' : 'peças'}`;
    Mov.numero($('egTot').firstChild, t.pecas, 'egTot');
    $('egTot2').textContent = `${t.itens} ${t.itens === 1 ? 'item' : 'itens'} no pedido`;
  }
  function mudar(id, q) {
    q = Math.max(0, Math.min(999999, q | 0));
    if (q){sel.set(id,q);if(removido?.[0]===id)undo(null)}
    else {if(sel.get(id))undo([id,sel.get(id)]);sel.delete(id)}
    atualizarAcoes(id);
  }

  async function carregar() {
    if (CAT) return true;
    try {
      const r = await fetch('engates-catalogo.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      CAT = (Array.isArray(j) ? j : j.produtos || []).filter(p => p && p.id && p.nome).map(indexar);
      return true;
    } catch (e) {
      msg($('egMsg'), 'Não foi possível abrir o catálogo de engates. Feche e abra o app de novo.');
      return false;
    }
  }

  async function openEngates() {
    view('engates'); msg($('egMsg'), '');
    const token=leitura;
    if (!(await carregar())||token!==leitura||!A.ativo()) return;
    desenharPilulas(); desenharGrade(); barra();
  }

  /* ---------- eventos da grade ---------- */
  $('egBusca').addEventListener('input', () => { if (CAT) desenharGrade(); });
  $('egCats').addEventListener('click', e => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    filtro = b.dataset.c; desenharPilulas(); desenharGrade();
    b.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  });
  const cliqueQtd = e => {
    const fv=e.target.closest('[data-fav]');
    if(fv){
      const id=fv.dataset.fav;A.fav('eg:'+id,true);desenharPilulas();
      if(filtro==='Favoritos')desenharGrade();
      document.querySelectorAll(`#v-engates [data-fav="${CSS.escape(id)}"]`).forEach(b=>b.setAttribute('aria-pressed',String(A.fav('eg:'+id))));
      return;
    }
    if(e.target.closest('.eg-foto img'))return Operacao.ampliar(e.target.src);
    const p = e.target.closest('[data-p]'), m = e.target.closest('[data-m]');
    if (p) mudar(p.dataset.p, (sel.get(p.dataset.p) || 0) + 1);
    else if (m) mudar(m.dataset.m, (sel.get(m.dataset.m) || 0) - 1);
  };
  const digitarQtd = e => {
    const v = e.target.dataset.v; if (v == null) return;
    const n = Pedidos.qtd(e.target.value);
    sel.set(v,n); e.target.setCustomValidity(n?'':'Use um inteiro de 1 a 999999 ou remova pelo botão −.');barra();
    $('egEnviar').disabled=[...sel.values()].some(q=>!q);
    if(!n)e.target.reportValidity();
  };
  const sairQtd = e => {
    const v=e.target.dataset.v;if(v==null)return;
    document.querySelectorAll('[data-v]').forEach(input=>{if(input.dataset.v===v&&input!==e.target)input.value=sel.get(v)});
  };
  for (const id of ['egGrade', 'egIaLista']) {
    $(id).addEventListener('click', cliqueQtd);
    $(id).addEventListener('input', digitarQtd);
    $(id).addEventListener('focusout', sairQtd);
  }
  $('egBack').onclick = () => route();

  /* ---------- identificar pela foto ---------- */
  $('egFotoCam').addEventListener('change', e => identificar(e.target));
  $('egFotoGal').addEventListener('change', e => identificar(e.target));
  async function identificar(input) {
    const file = input.files && input.files[0]; input.value = '';
    if (!file || !CAT) return;const token=++leitura;
    const box = $('egIa'); show(box, true); box.scrollIntoView({ block: 'start', behavior: 'smooth' });
    $('egIaLista').innerHTML = ''; msg($('egIaMsg'), 'Analisando a foto…', 'warn');
    try {
      const f = await window.prepararFoto(file);if(token!==leitura)return;
      $('egIaFoto').onclick=()=>Operacao.ampliar('data:image/jpeg;base64,'+f.b64);
      $('egIaFoto').innerHTML = `<img src="${f.thumb}" alt="Foto enviada">`;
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
      msg($('egIaMsg'), err.message || 'Não foi possível analisar a foto.');
    }
  }
  $('egIaFechar').onclick = () => show($('egIa'), false);

  /* ---------- revisar e enviar o pedido (sem imagens) ---------- */
  const itemPedido = (p, qtd) => ({ forn: String(p.ref || p.codigo).slice(0, 40), ref: p.ref || '', cod: p.codigo || '', desc: String(p.nome).slice(0, 200), marca: p.marca || '', qtd });
  function desenharRevisao() {
    const ids = [...sel.keys()];
    if (!ids.length) { $('egRevTot').textContent='0 peças'; $('egRevLista').innerHTML = '<p class="mute">Nenhum item. Volte e escolha os produtos.</p>'; $('egEnviar').disabled = true; return; }
    $('egEnviar').disabled = [...sel.values()].some(q=>!Pedidos.qtd(q));
    $('egRevLista').innerHTML = `<ol class="eg-rev">${ids.map((id, n) => {
      const p = CAT.find(x => x.id === id), q = sel.get(id);
      return `<li><div class="eg-foto">${foto(p)}</div><div class="eg-rev-txt"><b>${String(n + 1).padStart(2, '0')}.</b> Ref.: ${esc(p.ref || '—')} | Cód.: ${esc(p.codigo || '—')}<br><span>${esc(p.nome)}</span> <b class="eg-un">(${q} ${q === 1 ? 'unidade' : 'unidades'})</b></div>
        <div class="eg-acao" data-acao="${esc(id)}">${stepper(p)}</div></li>`;
    }).join('')}</ol>`;
    const t = totais(); $('egRevTot').textContent = `${t.itens} ${t.itens === 1 ? 'item' : 'itens'} · ${t.pecas} ${t.pecas === 1 ? 'peça' : 'peças'}`;
    fotosComVolta($('egRevLista'));
  }
  $('egVer').onclick = () => { view('egpedido'); msg($('egRevMsg'), ''); desenharRevisao(); };
  $('egRevVoltar').onclick = () => { view('engates'); desenharGrade(); barra(); };
  $('egRevLista').addEventListener('click', e => { cliqueQtd(e); if (e.target.closest('[data-p],[data-m]')) desenharRevisao(); });
  $('egRevLista').addEventListener('input', e => { digitarQtd(e); });
  $('egRevLista').addEventListener('focusout',sairQtd);
  $('egRevLista').addEventListener('input',e=>{
    const t=totais();$('egRevTot').textContent=t.itens+(t.itens===1?' item · ':' itens · ')+t.pecas+(t.pecas===1?' peça':' peças');
    const q=sel.get(e.target.dataset.v);
    e.target.closest('li').querySelector('.eg-un').textContent=q?'('+q+(q===1?' unidade)':' unidades)'):'Quantidade inválida';
  });
  $('egEnviar').onclick = async () => {
    if (!sel.size) return;
    const itens = [...sel.entries()].map(([id, q]) => itemPedido(CAT.find(x => x.id === id), q));
    if(A.enviar('engates',itens,$('egObs').value.trim(),$('egRevMsg'))){
      const offline = !navigator.onLine;
      undo(null);sel.clear(); $('egObs').value='';barra();show($('egIa'),false);
      await openEngates();
      if(offline) msg($('egMsg'), 'Sem internet: pedido salvo na fila deste aparelho. Será enviado quando a conexão voltar.', 'warn');
    }
  };
  $('egObs').oninput=barra;
  return {open:openEngates,reset(){
    leitura++;undo(null);sel.clear();filtro='Todos';
    for(const id of ['egObs','egBusca'])$(id).value='';
    for(const id of ['egIaLista','egIaFoto','egRevLista','egGrade','egIaMsg','egRevMsg'])$(id).replaceChildren();
    $('egIaFoto').onclick=null;show($('egIa'),false);show($('egBarra'),false);
    for(const id of ['egTot','egTot2','egRevTot','egCats'])$(id).replaceChildren();
  },async restaurar(linhas,obs,repetir=false){
    const token=leitura;
    if(!await carregar()||token!==leitura||!A.ativo())return;
    const pares=repetir?linhas.map(i=>[CAT.find(p=>String(p.ref||p.codigo)===i.forn && (!i.cod||p.codigo===i.cod))?.id,i.qtd]):linhas;
    if(repetir){
      if(pares.some(([id])=>!CAT.some(p=>p.id===id)))return Mov.aviso('Um produto deste pedido não está mais no catálogo. Faça o pedido escolhendo os itens.','err');
      if(sel.size&&(!await Mov.confirmar('Substituir o carrinho atual?\nOs engates que estão no carrinho serão trocados pelos deste pedido.',{ok:'Substituir'})||token!==leitura||!A.ativo()))return;
      undo(null);sel.clear();for(const [id,q] of pares)sel.set(id,Pedidos.qtd(q));
    } else {
      const validas=pares.filter(([id,q])=>CAT.some(p=>p.id===id)&&Pedidos.qtd(q));
      undo(null);sel.clear();for(const [id,q] of validas)sel.set(id,Pedidos.qtd(q));
    }
    $('egObs').value=obs||'';barra();desenharGrade();if(repetir)$('egVer').click();
  }};

};
