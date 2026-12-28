/* Leitura de várias fotos de terminais de uma vez.
   Usado pelo protótipo e pela versão com servidor.
   Lote({ root, read, onAdd, convert, corrigir, associar })
     read(foto) -> Promise<{codigo, origem, confianca, observacao}>   foto = {blob, b64}
     onAdd(itens) recebe [{nosso, forn, desc, qtd}] */
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const css = `
.lote-btns{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr));gap:10px}
.lote-btns label{margin:0}
.lote-btns span{display:flex;align-items:center;justify-content:center;gap:8px;min-height:52px;padding:0 14px;border-radius:999px;font-weight:600;cursor:pointer;border:var(--hair,1px) solid var(--line);background:var(--card);color:var(--ink);text-align:center}
.lote-btns label:first-child span{background:var(--acc);border-color:var(--acc);color:var(--accInk,#fff)}
.lote-btns label:focus-within span{outline:3px solid var(--acc);outline-offset:1px}
.lote-btns svg{width:22px;height:22px;flex:none}
.lote-drop{border:2px dashed var(--line);border-radius:18px;padding:14px;margin-top:12px;text-align:center;color:var(--mute);font-size:15px}
.lote-drop.over{border-color:var(--acc)}
.lote-list{display:grid;gap:12px;margin-top:14px}
.lote-item{display:grid;grid-template-columns:72px minmax(0,1fr);gap:10px 12px;padding:12px;border:var(--hair,1px) solid var(--line);border-radius:18px;background:var(--tile,var(--bg))}
.lote-item img,.lote-item .noimg{width:72px;height:72px;object-fit:cover;border-radius:10px;background:var(--card);display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--mute);text-align:center}
.lote-item .st{font-size:14px;font-weight:600;margin-bottom:4px}
.lote-item .st.ok{color:var(--ok)}.lote-item .st.warn{color:var(--warn)}.lote-item .st.err{color:var(--bad)}
.lote-item .forn{font-family:var(--sans,system-ui);font-size:22px;font-weight:700;letter-spacing:-.015em;line-height:1.2;font-variant-numeric:tabular-nums}
.lote-item .desc{font-size:14px;color:var(--mute)}
.lote-item .aviso{font-size:14px;color:var(--warn);margin-top:2px}
.lote-item .linha{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:end}.lote-item .linha>div:first-child{grid-column:1/-1}@media(min-width:620px){.lote-item .linha{grid-template-columns:minmax(0,1fr) 164px auto}.lote-item .linha>div:first-child{grid-column:auto}}
.lote-item .linha label{margin:0 0 2px;font-size:13px}
.lote-item .rm{min-height:46px;padding:6px 12px;font-size:14px}
.lote-foot{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:14px}
@keyframes lotegira{to{transform:rotate(360deg)}}
.lote-item .gira{display:inline-block;width:12px;height:12px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:lotegira .8s linear infinite;vertical-align:-1px;margin-right:6px}
@media(prefers-reduced-motion:reduce){.lote-item .gira{animation:none}}`;
  if (!document.getElementById('lote-css')) { const st = document.createElement('style'); st.id = 'lote-css'; st.textContent = css; document.head.appendChild(st); }

  const CAM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
  const GAL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-9 8"/></svg>';
  const TXT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';

  async function preparar(file) {
    const url = URL.createObjectURL(file);
    const img = new Image(); img.src = url;
    try { await img.decode(); } catch { URL.revokeObjectURL(url); throw new Error('Imagem inválida'); }
    const sc = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    const b64 = c.toDataURL('image/jpeg', 0.85).split(',')[1];
    const t = document.createElement('canvas'); const ts = 168 / Math.max(c.width, c.height);
    t.width = Math.round(c.width * ts); t.height = Math.round(c.height * ts); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
    return { blob, b64, canvas:c, thumb: t.toDataURL('image/jpeg', 0.7) };
  }

  window.prepararFoto = preparar; // usado também pela aba Engates / Pinos
  window.Lote = function ({ root, read, onAdd, convert, corrigir = () => {}, associar = () => null, aoMudar = () => {} }) {
    let seq = 0, barras=false;
    let sessao = 0;
    const vistas=new Set();
    const items = []; // {id, foto, thumb, estado, codigo, info, qtd}
    root.innerHTML = `
      <div class="lote-btns">
        <label><span>${CAM}Tirar foto</span><input type="file" accept="image/*" capture="environment" class="so-leitor" data-cam></label>
        <label><span>${GAL}Escolher fotos da galeria</span><input type="file" accept="image/*" multiple class="so-leitor" data-gal></label>
        <button type="button" data-man>${TXT}Digitar código</button>
        <button type="button" data-barras><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5v14M8 5v14M11 5v14M15 5v14M17.5 5v14M20 5v14"/></svg>Código de barras</button>
      </div>
      <div class="lote-drop" data-drop>Ou arraste as fotos para cá.</div>
      <div class="lote-list" data-list></div>
      <div class="lote-foot"><button type="button" class="pri" data-addall disabled>Adicionar ao pedido</button><button type="button" data-clear hidden>Limpar lista</button><span class="mute" data-resumo role="status"></span></div>`;
    const $ = s => root.querySelector(s);
    const list = $('[data-list]');

    function addFiles(files) {
      for (const f of files) {
        if (!f.type.startsWith('image/')) continue;
        const it = { id: ++seq, barras, file: f, estado: 'fila', codigo: '', qtd: '' };
        items.push(it); draw(it, true);
      }
      pump(); foot();
    }
    let rodando = 0;
    async function pump() {
      while (rodando < 2) {
        const it = items.find(x => x.estado === 'fila'); if (!it) return;
        it.estado = 'lendo'; rodando++; draw(it);
        (async () => {
          try {
            if (!it.foto) { it.foto = await preparar(it.file); if(!items.includes(it)) throw Error(); it.thumb = it.foto.thumb; draw(it); }
            const chave=(it.barras?'b':'f')+it.foto.b64;
            if(vistas.has(chave))throw Error('Esta foto já está na lista.');
            vistas.add(chave); it.chave=chave;
            let r = it.barras ? await Operacao.barras(it.foto.canvas) : await read(it.foto);
            if(!items.includes(it))throw Error();
            if(it.barras&&r?.codigo){
              it.barra=r.codigo;
              const associado=associar(it.barra);
              if(associado)r={...r,codigo:associado};
            }
            for(const extra of (r?.etiquetas||[]).slice(1,20)){
              const outra={id:++seq,estado:'lido',codigo:extra.codigo,info:extra,thumb:it.thumb,foto:it.foto,qtd:''};
              items.push(outra);draw(outra);
            }
            it.info = r || {};delete it.foto.canvas;
            if (r?.codigo && !it.editado) it.codigo = r.codigo;
            it.estado = r?.codigo ? 'lido' : 'naolido';
          } catch (e) { if(it.foto)delete it.foto.canvas;it.estado = 'erro'; it.erro = e?.message || 'Não foi possível ler.'; }
          rodando--; if (items.includes(it)) draw(it); foot(); pump();
        })();
      }
    }

    function status(it) {
      if (it.estado === 'fila') return ['', 'Na fila…'];
      if (it.estado === 'lendo') return ['', '<span class="gira"></span>Lendo a foto…'];
      if (it.estado === 'manual') return ['', it.codigo ? 'Confira o código e a quantidade.' : 'Digite o código da caixinha ou o do fornecedor.'];
      if (it.estado === 'erro') return ['err', esc(it.erro) + ' Digite o código.'];
      if (it.estado === 'naolido') return ['warn', 'Não consegui ler. ' + esc(it.info?.observacao || '') + ' Digite o código.'];
      if(it.barra)return ['ok','Código de barras · '+esc(it.barra)+(it.barra===it.codigo && convert(it.codigo)?.err?' · informe o código do terminal':'')];
      const pct = Math.round((it.info?.confianca || 0) * 100);
      return [pct >= 85 ? 'ok' : pct>=70?'warn':'err', `${it.info?.origem === 'peca' ? 'Identificado pela peça' : 'Lido da etiqueta'} · confiança ${pct}%${pct < 70 ? '. Confira!' : ''}`];
    }
    function convHtml(it) {
      const r = convert(it.codigo);
      if (!r) return '';
      if (r.err) return `<div class="aviso">${esc(r.err)}</div>`;
      return `<div class="forn">${esc(r.forn)}</div><div class="desc">${esc(r.desc)}</div>${r.noCatalogo ? '' : `<div class="aviso">Medida não aparece no catálogo.${r.sugestoes.length ? ' Parecidas: ' + r.sugestoes.map(esc).join(', ') : ''}</div>`}`;
    }
    function draw(it, novo) {
      let el = list.querySelector(`[data-id="${it.id}"]`);
      if (!el) {
        el = document.createElement('div'); el.className = 'lote-item'; el.dataset.id = it.id;
        el.innerHTML = `<div data-img></div><div>
          <div class="st" data-st></div><div data-cv></div></div>
          <div class="linha"><div><label for="lc${it.id}">Código na caixinha</label><input id="lc${it.id}" data-cod autocomplete="off" placeholder="Ex.: FJ 06-06"></div>
          <div><label for="lq${it.id}">Quantidade</label><div class="qtd-step"><button type="button" data-step="-1" aria-label="Diminuir quantidade desta peça">−</button><input id="lq${it.id}" data-qtd type="number" min="1" step="1" inputmode="numeric" placeholder="0"><button type="button" data-step="1" aria-label="Aumentar quantidade desta peça">+</button></div></div>
          <button type="button" class="rm" data-rm aria-label="Remover esta peça da lista">Remover</button></div>`;
        list.appendChild(el);
      }
      el.querySelector('[data-img]').innerHTML = it.thumb ? `<img src="${it.thumb}" alt="Foto do terminal">` : `<div class="noimg">${it.file ? 'Preparando' : 'Sem foto'}</div>`;
      const [k, t] = status(it); const st = el.querySelector('[data-st]'); st.className = 'st ' + k; st.innerHTML = t;
      const cod = el.querySelector('[data-cod]'); if (document.activeElement !== cod) cod.value = it.codigo;
      el.querySelector('[data-cv]').innerHTML = convHtml(it);
    }
    const lendo = it => it.estado === 'fila' || it.estado === 'lendo';
    const pronto = it => { const r = convert(it.codigo); return !!r && !r.err && !!Pedidos.qtd(it.qtd) && !lendo(it); };
    const validos = () => items.filter(pronto);
    function foot() {
      const v = validos().length, espera = items.filter(lendo).length;
      const falta = items.filter(it => { const r = convert(it.codigo); return r && !r.err && !Pedidos.qtd(it.qtd); });
      const semQtd = falta.filter(it => !String(it.qtd).trim()).length, ruins = falta.length - semQtd;
      const b = $('[data-addall]'); b.disabled = !v; b.hidden = !items.length; b.textContent = v ? `Adicionar ${v} ${v > 1 ? 'itens' : 'item'} ao pedido` : 'Adicionar ao pedido';
      $('[data-clear]').hidden = !items.length;
      $('[data-resumo]').textContent = [espera ? `Lendo ${espera} ${espera > 1 ? 'fotos' : 'foto'}` : '', semQtd ? `${semQtd} sem quantidade` : '', ruins ? `${ruins} com quantidade inválida` : ''].filter(Boolean).join('. ');
      aoMudar();
    }

    list.addEventListener('input', e => {
      const el = e.target.closest('.lote-item'); if (!el) return; const it = items.find(x => x.id == el.dataset.id); if (!it) return;
      if (e.target.matches('[data-cod]')) { it.codigo = e.target.value; it.editado = true; el.querySelector('[data-cv]').innerHTML = convHtml(it); }
      if (e.target.matches('[data-qtd]')) it.qtd = e.target.value;
      foot();
    });
    // Enter no código vai para a quantidade; na quantidade, adiciona o que está pronto.
    list.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.isComposing) return;
      const el = e.target.closest('.lote-item');
      if (e.target.matches('[data-cod]')) { e.preventDefault(); el.querySelector('[data-qtd]').focus(); }
      if (e.target.matches('[data-qtd]')) { e.preventDefault(); if (Pedidos.qtd(e.target.value)) adicionar(); }
    });
    list.addEventListener('click', e => {
      const st = e.target.closest('[data-step]');
      if (st) {
        const el = st.closest('.lote-item'), it = items.find(x => x.id == el.dataset.id), q = el.querySelector('[data-qtd]');
        const v = Math.min(999999, Math.max(0, (parseInt(q.value, 10) || 0) + Number(st.dataset.step)));
        q.value = v || ''; if (it) it.qtd = q.value; foot(); return;
      }
      if (!e.target.closest('[data-rm]')) return; const el = e.target.closest('.lote-item');
      const i = items.findIndex(x => x.id == el.dataset.id); if(i>=0){vistas.delete(items[i].chave);items.splice(i,1)} el.remove(); foot();
    });
    $('[data-cam]').onchange = e => { addFiles(e.target.files); barras=false; e.target.value = ''; };
    $('[data-cam]').oncancel=()=>{barras=false};
    $('[data-gal]').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
    $('[data-man]').onclick = () => { manual(); list.lastElementChild.querySelector('[data-cod]').focus(); };
    const drop = $('[data-drop]');
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); addFiles(e.dataTransfer.files); };
    $('[data-barras]').onclick = () => { barras = true; $('[data-cam]').click(); };
    let perguntando = false;
    $('[data-addall]').onclick = adicionar;
    // Devolve true quando os itens prontos entraram no pedido.
    async function adicionar() {
      if (perguntando) return false; perguntando = true;
      try { return await incluir(); } finally { perguntando = false; }
    }
    async function incluir() {
      const v = validos(); if (!v.length) return false;
      const incerta = it => it.info?.codigo && !(it.info.confianca >= .7);
      for (const it of v) {
        const r = convert(it.codigo);
        if ((incerta(it) || !r.noCatalogo) && !await Mov.confirmar('Adicionar ' + r.forn + ' (' + it.qtd + ' un.)?\n' + (!r.noCatalogo ? 'Medida fora do catálogo. ' : '') + (incerta(it) ? 'Leitura com baixa confiança. ' : '') + 'Confira a peça antes de adicionar.', { ok: 'Conferi, adicionar' })) return false;
      }
      if (v.some(it => !items.includes(it) || !pronto(it))) return false;
      if (!onAdd(v.map(it => { const r = convert(it.codigo); return { nosso: r.nosso, forn: r.forn, desc: r.desc, qtd: Pedidos.qtd(it.qtd) }; }), v.map(it => it.thumb))) return false;
      // Entrou no pedido: sai da lista na hora, antes de qualquer outra pergunta.
      for (const it of v) { items.splice(items.indexOf(it), 1); list.querySelector(`[data-id="${it.id}"]`)?.remove(); }
      if (!items.length) vistas.clear();
      foot();
      for (const it of v) if (!it.barras && it.info?.codigo && it.info.codigo !== it.codigo) { try { corrigir(it.info, it.codigo); } catch {} }
      const da = sessao;
      for (const it of v) if (it.barra && it.editado && it.codigo !== it.barra && await Mov.confirmar('Lembrar este código de barras?\nNas próximas leituras neste aparelho, ' + it.barra + ' vai virar ' + it.codigo + '.', { ok: 'Lembrar' }) && da === sessao) { try { associar(it.barra, it.codigo); } catch {} }
      return true;
    }
    function esvaziar() { vistas.clear(); barras = false; items.length = 0; list.innerHTML = ''; foot(); }
    $('[data-clear]').onclick = async () => { if (items.length < 2 || await Mov.confirmar(`Limpar a lista?\n${items.length} peças ainda não entraram no pedido e serão tiradas da lista.`, { ok: 'Limpar lista', perigo: true })) esvaziar(); };
    list.addEventListener('click',e=>{
      if(!e.target.matches('[data-img] img'))return;
      const it=items.find(x=>x.id==e.target.closest('[data-id]').dataset.id);
      if(it?.foto)Operacao.ampliar('data:image/jpeg;base64,'+it.foto.b64);
    });
    function manual(codigo = '', qtd = '') { const it = { id: ++seq, estado: 'manual', codigo, qtd, editado: !!codigo }; items.push(it); draw(it, true); const q = list.lastElementChild.querySelector('[data-qtd]'); q.value = qtd; foot(); return q; }
    return {
      addFiles, adicionar,
      reset() { sessao++; esvaziar(); },
      camera(scan) { barras = scan; $('[data-cam]').click(); },
      manual(codigo) { manual(codigo).focus(); list.lastElementChild.scrollIntoView({ block: 'nearest' }); },
      // O que está na lista e ainda não entrou no pedido.
      pendentes: () => ({ total: items.length, prontos: validos().length, lendo: items.filter(lendo).length, fotos: items.filter(it => it.file || it.foto).length }),
      focar() { const it = items.find(x => !pronto(x)) || items[0]; const el = it && list.querySelector(`[data-id="${it.id}"]`); if (el) (el.querySelector(convert(it.codigo)?.err || !it.codigo ? '[data-cod]' : '[data-qtd]')).focus(); },
      // Códigos e quantidades sobrevivem ao fechar o app; as fotos não.
      soltos: () => items.filter(it => String(it.codigo).trim()).map(it => ({ codigo: String(it.codigo), qtd: String(it.qtd ?? '') })),
      restaurar(v) { for (const x of Array.isArray(v) ? v : []) if (x && typeof x.codigo === 'string') manual(x.codigo.slice(0, 60), String(x.qtd ?? '').slice(0, 6)); },
    };
  };
})();
