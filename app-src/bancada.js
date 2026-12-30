'use strict';
/* Motor comum das abas Mangueiras e Gaxetas e raspadores.
   De um lado a ficha do item; do outro o pedido sendo montado (no celular, uma tela de cada vez).
   A aba informa os campos e as regras (tipo); aqui ficam rascunho por conta, junção de itens iguais,
   edição, remoção com desfazer, revisão, envio e a alteração de um pedido já feito (administrador).
   O item ainda não adicionado também é guardado, para não perder digitação. */
window.Bancada = (() => {
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const MAX_ITENS = 300,
    MAX_QTD = 999999,
    MAX_OBS = 500,
    MAX_USADOS = 12;
  const plural = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
  const num = (id) => String(id).slice(0, 8).toUpperCase();
  const frase = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  // Dúvida que o próprio app percebeu na ficha. Vai no fim do motivo, com esta marca, e é refeita a cada edição.
  const DO_APP = ' (aviso do app)';
  const motivos = (avisos) =>
    avisos
      .filter((a) => a.tipo !== 'info')
      .map((a) => a.motivo || a.texto)
      .join(', ')
      .replace(/;/g, ',');
  const semMotivos = (t) => String(t || '').replace(/(?:^|; )[^;]* \(aviso do app\)$/, '');
  function comMotivos(esp, t) {
    if (!t) return esp;
    if (!esp.conferir) return { ...esp, conferir: true, duvida: Itens.limpo(t, 120 - DO_APP.length) + DO_APP };
    const junto = [esp.duvida, t + DO_APP].filter(Boolean).join('; ');
    return junto.length <= 120 ? { ...esp, duvida: junto } : esp;
  }

  /* ---------- peças de formulário iguais nas duas abas ---------- */
  // `un` é o que vai colado ao campo (unidade ou seletor); `passo` põe os botões − e +.
  function campo({ nome, rotulo, opcional, ajuda, max = 60, modo, un, passo, lista, exemplo, id = nome, valor = '', classe = '' }) {
    const i = `<input id="${esc(id)}" name="${esc(nome)}" type="text" maxlength="${max}" value="${esc(valor)}" autocomplete="off" autocapitalize="off" spellcheck="false"${modo ? ` inputmode="${esc(modo)}"` : ''}${exemplo ? ` placeholder="${esc(exemplo)}"` : ''}${lista ? ` list="${esc(id)}-lista"` : ''}>`;
    return `<div class="campo${classe ? ' ' + esc(classe) : ''}" data-campo="${esc(nome)}"><label for="${esc(id)}">${esc(rotulo)}${opcional ? ' <span class="opc">opcional</span>' : ''}</label>
      ${passo ? `<div class="qtd-step"><button type="button" data-passo="-1" aria-label="Menos um">−</button>${i}<button type="button" data-passo="1" aria-label="Mais um">+</button></div>` : un ? `<div class="campo-caixa">${i}${un}</div>` : i}${lista ? `<datalist id="${esc(id)}-lista" data-lista="${esc(nome)}"></datalist>` : ''}
      ${ajuda ? `<p class="campo-ajuda" id="${esc(id)}-ajuda">${esc(ajuda)}</p>` : ''}<p class="campo-aviso" data-aviso="${esc(nome)}" hidden></p><p class="campo-erro" data-erro="${esc(nome)}" hidden></p></div>`;
  }
  // Rádio nativo: setas, leitor de tela e formulário funcionam sem código extra. Opção: [valor, texto, apoio].
  function escolha({ nome, rotulo, opcoes, valor = opcoes[0][0], id = nome, compacto }) {
    return `<fieldset class="seletor${compacto ? ' compacto' : ''}" data-campo="${esc(nome)}"><legend>${esc(rotulo)}</legend>${opcoes
      .map(
        ([v, t, apoio]) =>
          `<label><input type="radio" name="${esc(nome)}" id="${esc(id)}-${esc(v)}" value="${esc(v)}"${v === valor ? ' checked' : ''}><span>${esc(t)}${apoio ? `<small>${esc(apoio)}</small>` : ''}</span></label>`
      )
      .join('')}</fieldset>`;
  }

  function criar(A, tipo) {
    const cat = tipo.categoria,
      sec = A.$('v-' + tipo.secao),
      id = (s) => cat + '-' + s,
      nomePedido = tipo.nomePedido || 'Pedido de ' + tipo.titulo.toLowerCase(),
      novoItem = tipo.novo || 'Novo item';
    sec.innerHTML = `
<header class="tela-cab"><div><h1 tabindex="-1">${esc(tipo.titulo)}</h1>${tipo.ajuda ? `<p>${esc(tipo.ajuda)}</p>` : ''}</div></header>
<p class="faixa" data-faixa hidden><span>Editando pedido Nº <b data-faixa-num></b><span data-faixa-quem></span></span> <button type="button" class="link" data-a="sair-edicao">Cancelar edição</button></p>
<div class="bancada" data-tela="montar">
  <form class="bancada-montar" id="${id('ficha')}" novalidate autocomplete="off" aria-labelledby="${id('novo')}">
    <h2 id="${id('novo')}" data-ficha-tit tabindex="-1">${esc(novoItem)}</h2>
    <p class="editando-aviso" data-editando hidden></p>
    ${tipo.formulario()}
    <div class="ficha-fecho">
      <p class="msg" data-msg-ficha role="status"></p>
      <output class="efeito vazio" data-efeito></output>
      <div class="acoes"><button type="submit" class="pri" data-adicionar></button><button type="button" data-a="cancelar-item" aria-label="Cancelar edição do item" hidden>Cancelar</button></div>
    </div>
    <div class="acoes"><button type="button" class="link" data-a="limpar-ficha">Limpar campos</button></div>
    <p class="teclas"><kbd>Enter</kbd> adiciona <kbd>Ctrl</kbd> <kbd>Enter</kbd> revisa o pedido</p>
  </form>
  <aside class="bancada-lado">
    <section class="bancada-pedido" aria-labelledby="${id('ped')}">
      <div class="pedido-cab"><h2 id="${id('ped')}" data-ped-tit tabindex="-1">${esc(nomePedido)}</h2><span class="estado" data-estado></span></div>
      <div class="vazio" data-vazio><b>Nenhum item ainda</b><p>Preencha a ficha e adicione o primeiro item.</p></div>
      <ol class="itens-pedido" data-itens></ol>
      <div class="campo"><label for="${id('obs')}">Observação <span class="opc">opcional</span></label><textarea id="${id('obs')}" data-obs maxlength="${MAX_OBS}" rows="2" aria-describedby="${id('obs-conta')}"></textarea><p class="campo-ajuda" id="${id('obs-conta')}" data-obs-conta hidden></p></div>
      <div class="acoes"><button type="button" class="link so-celular" data-ver="montar">Adicionar outro item</button><button type="button" class="link" data-a="limpar-pedido" hidden>Limpar pedido</button></div>
    </section>
    <p class="msg" data-msg-pedido role="status"></p>
    <div class="barra-pedido" data-barra>
      <button type="button" class="barra-total" data-ver="pedido"><b class="num-g" data-total></b><small data-apoio></small></button>
      <button type="submit" class="barra-add so-celular" form="${id('ficha')}" data-barra-add hidden>Adicionar</button>
      <button type="button" class="pri" data-a="revisar">Revisar pedido</button>
    </div>
  </aside>
</div>
<p class="so-leitor" data-fala role="status"></p>`;

    const q = (s) => sec.querySelector(s),
      form = q('form'),
      area = q('.bancada'),
      ol = q('[data-itens]'),
      painel = () => A.$('painel');
    let itens = [], // [{ id, item }]
      obs = '',
      editando = null, // id do item que está na ficha
      aceitos = '', // avisos do app que a pessoa já tinha conferido no item em edição
      espera = null, // ficha guardada enquanto um item é editado
      removido = null, // { item, pos } ou { tudo: { itens, obs } }
      modo = 'rascunho',
      pedido = null,
      original = '',
      proprio = null, // rascunho da própria pessoa enquanto altera um pedido
      base = {}, // campos da ficha logo depois de limpar, adicionar ou abrir um item
      tentou = false,
      ocupado = false,
      mudo = true, // sem gravar enquanto monta ou desmonta a tela
      pronta = false, // depois do primeiro desenho, itens novos entram com movimento
      seq = 0,
      sessao = 0,
      relogioFala = 0;
    const tocados = new Set();
    // No celular troca a tela; no computador as duas estão sempre à vista.
    const tela = (t) => (window.Nav?.tela ? Nav.tela(area, t) : (area.dataset.tela = t));

    /* ---------- ficha ---------- */
    const nomes = () => [...new Set([...form.elements].map((c) => c.name).filter(Boolean))];
    const controles = (nome) => [...form.elements].filter((c) => c.name === nome);
    const texto = (c) => !['radio', 'checkbox', 'submit', 'button', 'hidden', 'select-one', 'fieldset', 'output'].includes(c.type);
    function campos() {
      const o = {};
      for (const c of form.elements) {
        if (!c.name) continue;
        if (c.type === 'checkbox') o[c.name] = c.checked;
        else if (c.type === 'radio') {
          if (c.checked) o[c.name] = c.value;
        } else o[c.name] = c.value;
      }
      return o;
    }
    function porCampos(o) {
      for (const c of form.elements) {
        if (!c.name || !o || !(c.name in o)) continue;
        if (c.type === 'checkbox') c.checked = !!o[c.name];
        else if (c.type === 'radio') c.checked = c.value === o[c.name];
        else c.value = String(o[c.name] ?? '');
      }
    }
    const estadoFicha = () => (tipo.estado ? tipo.estado(form) : campos());
    const porEstado = (o) => (tipo.repor ? tipo.repor(form, o) : porCampos(o));
    // Há algo digitado que ainda não está no pedido?
    function pendente() {
      if (editando) return JSON.stringify(campos()) !== JSON.stringify(base);
      return [...form.elements].some((c) => c.name && texto(c) && c.value.trim() && c.value.trim() !== String(base[c.name] ?? '').trim());
    }
    const acertar = () => tipo.ajustar?.(form);
    // Liga cada campo à sua ajuda, ao seu aviso e ao seu erro, mesmo que a aba não tenha posto os ids.
    function preparar() {
      for (const nome of nomes()) {
        const cs = controles(nome),
          casa = cs.at(-1).closest(cs[0].type === 'radio' ? '.campo, fieldset' : '.campo, fieldset, label') || cs.at(-1).parentElement;
        for (const attr of ['aviso', 'erro']) {
          let p = form.querySelector(`[data-${attr}="${nome}"]`);
          if (!p) {
            p = document.createElement('p');
            p.dataset[attr] = nome;
            p.hidden = true;
            if (casa.matches('label')) casa.after(p);
            else casa.append(p);
          }
          p.className ||= 'campo-' + attr;
          p.id ||= id(nome + '-' + attr);
        }
        const ids = [form.querySelector(`[data-aviso="${nome}"]`).id, form.querySelector(`[data-erro="${nome}"]`).id];
        for (const c of cs) {
          const ajuda = c.id && sec.querySelector('#' + CSS.escape(c.id + '-ajuda'));
          c.setAttribute('aria-describedby', [...new Set([...(c.getAttribute('aria-describedby') || '').split(/\s+/), ajuda?.id, ...ids].filter(Boolean))].join(' '));
        }
      }
      const efeitos = form.querySelectorAll('[data-efeito]');
      if (efeitos.length > 1) q('.ficha-fecho [data-efeito]').remove(); // a aba pôs o seu em outro lugar
      efeitos.forEach((x) => x.setAttribute('aria-live', 'off')); // falado depois da pausa, não a cada tecla
    }
    const trocar = (el, html) => {
      if (el && el._html !== html) el.innerHTML = el._html = html;
    };
    function mostrar(r) {
      for (const nome of nomes()) {
        const e = r.erros.find((x) => x.campo === nome),
          a = r.avisos.find((x) => x.campo === nome),
          ver = !!e && (tentou || (!e.falta && tocados.has(nome))),
          pe = form.querySelector(`[data-erro="${nome}"]`),
          pa = form.querySelector(`[data-aviso="${nome}"]`);
        trocar(pe, ver ? esc(e.texto) + (e.marcar ? ` <button type="button" class="link" data-marcar="${esc(e.marcar)}">Marcar A conferir</button>` : '') : '');
        pe.hidden = !ver;
        const marca = a && a.tipo !== 'info' && !r.conferir;
        trocar(pa, a ? esc(a.texto) + (marca ? ' O item vai como A conferir.' : '') : '');
        pa.hidden = !a;
        pa.classList.toggle('info', a?.tipo === 'info');
        // O aviso toma o lugar da ajuda: a ficha não cresce nem empurra os botões enquanto se digita.
        const ajuda = controles(nome).map((c) => c.id && sec.querySelector('#' + CSS.escape(c.id + '-ajuda'))).find(Boolean);
        if (ajuda) ajuda.hidden = ver || !!a;
        for (const c of controles(nome)) ver ? c.setAttribute('aria-invalid', 'true') : c.removeAttribute('aria-invalid');
      }
      const ef = form.querySelector('[data-efeito]');
      if (!ef) return;
      const html = r.efeito || esc(tipo.efeitoVazio || 'Preencha os campos para conferir o item.');
      ef.classList.toggle('vazio', !r.efeito);
      if (ef._html === html) return;
      trocar(ef, html);
      clearTimeout(relogioFala);
      if (r.efeito && form.contains(document.activeElement)) relogioFala = setTimeout(() => falar(ef.innerText || ef.textContent), 900);
    }
    const ler = () => {
      const r = tipo.ler(form) || {};
      return { ...r, item: r.item || null, erros: r.erros || [], avisos: r.avisos || [], conferir: !!form.elements.conferir?.checked };
    };
    function mudou() {
      if (ocupado) return;
      acertar();
      dizerFicha(); // a confirmação do item anterior não fica na tela do próximo
      const r = ler();
      mostrar(r);
      desenharBarra(r);
      salvar();
    }
    // Texto do botão que põe o item no pedido; a aba pode dizer o tipo ("Adicionar gaxeta").
    const rotuloAdicionar = () => tipo.rotuloAdicionar?.(form) || 'Adicionar ao pedido';
    const visivel = (el) => !!el && el.getClientRects().length > 0;
    function focarCampo(nome) {
      const cs = nome ? controles(nome) : [];
      const c = cs.find((x) => x.type !== 'radio' || x.checked) || cs[0] || [...form.elements].find((x) => x.name && texto(x) && visivel(x));
      c?.focus();
      if (c && texto(c) && c.value) c.select?.();
    }
    const dizer = (sel) => (t = '', k = 'ok') => {
      const m = q(sel);
      m.className = 'msg ' + k;
      if (m.textContent !== t) m.textContent = t;
    };
    const dizerFicha = dizer('[data-msg-ficha]'),
      dizerPedido = dizer('[data-msg-pedido]');
    function falar(t) {
      const el = q('[data-fala]');
      el.textContent = '';
      clearTimeout(relogioFala);
      relogioFala = setTimeout(() => (el.textContent = t), 30);
    }
    // Ficha pronta para outro item. Com `manter`, a aba decide o que fica preenchido e devolve o campo do foco.
    function fichaNova(manter) {
      let foco;
      if (manter && tipo.depois) foco = tipo.depois(form);
      else tipo.limpar(form);
      acertar();
      tentou = false;
      tocados.clear();
      base = campos();
      return foco;
    }
    function porFicha(f) {
      if (!f?.campos) return void fichaNova();
      porEstado(f.campos);
      acertar();
      base = f.base || campos();
      tentou = false;
      tocados.clear();
    }
    function fimDaEdicao() {
      editando = null;
      porFicha(espera);
      espera = null;
    }

    /* ---------- valores já usados nesta conta, neste aparelho ---------- */
    const usados = (nome) => {
      const l = A.ler('usados', {})?.[cat]?.[nome];
      return Array.isArray(l) ? l.filter((x) => typeof x === 'string') : [];
    };
    function lembrar(esp) {
      if (!tipo.lembrar?.length || modo === 'editar') return;
      const tudo = A.ler('usados', {}) || {},
        meu = { ...tudo[cat] };
      for (const k of tipo.lembrar)
        if (esp[k]) meu[k] = [esp[k], ...usados(k).filter((x) => x.toUpperCase() !== esp[k].toUpperCase())].slice(0, MAX_USADOS);
      A.salvar('usados', { ...tudo, [cat]: meu });
      listas();
    }
    function listas() {
      form.querySelectorAll('datalist[data-lista]').forEach((d) => {
        const k = d.dataset.lista;
        trocar(d, [...new Set([...usados(k), ...(tipo.sugestoes?.[k] || [])])].map((v) => `<option value="${esc(v)}"></option>`).join(''));
      });
    }

    /* ---------- rascunho ---------- */
    const instantaneo = () => ({
      itens: itens.map((x) => x.item),
      obs,
      ficha: { campos: estadoFicha(), base, editando: itens.findIndex((x) => x.id === editando), espera },
    });
    function situacao(classe, t) {
      const el = q('[data-estado]');
      el.className = 'estado ' + classe;
      if (el.textContent !== t) el.textContent = t;
      el.hidden = !t;
    }
    function salvar() {
      if (mudo) return;
      if (modo === 'editar') return situacao('rascunho', mudouPedido() || pendente() ? 'Alterações não salvas' : '');
      if (!A.ativo()) return;
      const d = instantaneo();
      A.salvar(cat, d);
      // Só diz que guardou depois de ler de volta o que foi gravado.
      if (JSON.stringify(A.ler(cat, null)) !== JSON.stringify(d)) situacao('recusado', 'Rascunho não guardado: aparelho sem espaço');
      else situacao('rascunho', itens.length || obs.trim() || pendente() ? 'Rascunho guardado neste aparelho' : '');
    }
    function carregar(d) {
      const lista = Array.isArray(d.itens) ? d.itens : [],
        boas = lista.filter((i) => !Itens.erroItem(cat, i));
      itens = boas.map((item) => ({ id: 'i' + ++seq, item }));
      obs = String(d.obs || '').slice(0, MAX_OBS);
      removido = null;
      const f = d.ficha;
      editando = f?.editando >= 0 && boas.length === lista.length ? itens[f.editando]?.id || null : null;
      espera = editando ? f.espera || null : null;
      if (f?.editando >= 0 && !editando) porFicha(f.espera);
      else porFicha(f);
      porObs();
      dizerFicha();
      dizerPedido(boas.length < lista.length ? plural(lista.length - boas.length, 'item do rascunho não pôde ser aberto', 'itens do rascunho não puderam ser abertos') + ' nesta versão. Confira o pedido.' : '', 'warn');
      mudo = false;
      desenhar();
    }
    function porObs() {
      const t = q('[data-obs]'),
        c = q('[data-obs-conta]');
      if (t.value !== obs) t.value = obs;
      c.hidden = obs.length < MAX_OBS - 100;
      c.textContent = c.hidden ? '' : obs.length + ' de ' + MAX_OBS + ' letras';
    }

    /* ---------- pedido ---------- */
    const assinatura = () => JSON.stringify([itens.map((x) => [Itens.chave(cat, x.item), Number(x.item.qtd)]), obs.trim()]);
    const mudouPedido = () => modo === 'editar' && assinatura() !== original;
    const duvida = (i) => (Itens.conferir(i) ? `<span class="a-conferir">A conferir${i.esp.duvida ? ': ' + esc(i.esp.duvida) : ''}</span>` : '');
    // O mesmo item, sem a dúvida. Só vale quando a ficha está completa.
    const semDuvida = (i) => ({ ...i, ...Itens.montar(cat, { qtd: i.qtd, esp: { ...i.esp, conferir: false, duvida: '' } }) });
    const podeConferir = (i) => Itens.conferir(i) && !Itens.erroItem(cat, semDuvida(i));
    function linhaItem(x) {
      const i = x.item,
        nome = esc(Itens.nome(cat, i)),
        det = Itens.detalhe(cat, i),
        na = x.id === editando;
      return `<div class="item-txt"><b class="item-nome">${Itens.tela(Itens.nome(cat, i))}</b>${det ? `<span class="item-det">${Itens.tela(det)}</span>` : ''}${duvida(i)}${!na && podeConferir(i) ? `<button type="button" class="link" data-conferi aria-label="Já conferi ${nome}">Já conferi</button>` : ''}</div>
        ${na ? '<span class="estado rascunho">Editando</span>' : `<div class="qtd-step"><button type="button" data-mais="-1" aria-label="Diminuir quantidade de ${nome}">−</button><input type="number" min="1" max="${MAX_QTD}" step="1" inputmode="numeric" data-qtd aria-label="Quantidade de ${nome}"><button type="button" data-mais="1" aria-label="Aumentar quantidade de ${nome}">+</button></div>`}
        <span class="item-total" data-item-total></span>
        <div class="item-acoes"><button type="button" class="mini" data-editar aria-label="Editar ${nome}"${na ? ' disabled' : ''}>Editar</button><button type="button" class="mini" data-remover aria-label="Remover ${nome}">Remover</button></div>`;
    }
    const linhaRemovida = () =>
      `<span>${removido.tudo ? 'Pedido limpo.' : 'Removido: ' + esc(Itens.nome(cat, removido.item)) + ', ' + esc(Itens.quantidade(cat, removido.item)) + '.'}</span><button type="button" class="link" data-a="desfazer">Desfazer</button>`;
    // Só troca o que mudou: foco e rolagem ficam no lugar.
    function desenharLista() {
      const tem = new Map([...ol.children].map((li) => [li.dataset.id, li])),
        quer = itens.map((x) => ({ x, id: x.id, html: linhaItem(x), classe: 'item-pedido' + (Itens.conferir(x.item) ? ' conferir' : '') + (x.id === editando ? ' em-edicao' : '') }));
      if (removido) quer.splice(Math.min(removido.pos ?? 0, quer.length), 0, { id: 'removido', html: linhaRemovida(), classe: 'item-pedido removido' });
      quer.forEach((w, n) => {
        let li = tem.get(w.id);
        const novo = !li;
        if (novo) {
          li = document.createElement('li');
          li.dataset.id = w.id;
          li.tabIndex = -1;
        }
        tem.delete(w.id);
        if (li.className !== w.classe) li.className = w.classe;
        trocar(li, w.html);
        if (w.x) porQuantidade(li, w.x);
        if (ol.children[n] !== li) ol.insertBefore(li, ol.children[n] || null);
        if (novo && pronta && w.x) Mov.entrou?.(li);
      });
      tem.forEach((li) => li.remove());
      ol.hidden = !ol.children.length;
    }
    function porQuantidade(li, x) {
      const c = li.querySelector('[data-qtd]'),
        t = li.querySelector('[data-item-total]'),
        novo = Itens.quantidade(cat, x.item);
      if (c && c !== document.activeElement && c.value !== String(x.item.qtd)) c.value = x.item.qtd;
      if (t.textContent !== novo) t.innerHTML = Itens.tela(novo);
    }
    function desenharBarra(r) {
      const p = pendente(),
        t = Itens.totais(itens.map((x) => [cat, x.item])),
        apoio = q('[data-apoio]'),
        invalida = !!ol.querySelector('[data-qtd][aria-invalid]');
      q('[data-total]').textContent = itens.length ? plural(itens.length, 'item', 'itens') : 'Pedido vazio';
      q('.barra-total').classList.toggle('erro', invalida);
      apoio.textContent = invalida ? 'Corrija a quantidade' : p ? (r.item ? 'Na ficha: ' + Itens.quantidade(cat, r.item).split(' · ')[0] : 'Na ficha: item incompleto') : itens.length ? t.texto : '';
      const add = q('[data-barra-add]');
      add.hidden = !p;
      add.textContent = editando ? 'Salvar item' : tipo.rotuloAdicionar ? rotuloAdicionar() : 'Adicionar';
      q('[data-adicionar]').textContent = editando ? 'Salvar item' : rotuloAdicionar();
      q('[data-barra]').classList.toggle('com-item', p);
      const rev = q('[data-a="revisar"]');
      if (!ocupado) {
        rev.textContent = modo === 'editar' ? 'Salvar alterações' : 'Revisar pedido';
        rev.disabled = invalida || (!itens.length && !p); // nada no pedido nem na ficha
      }
      q('[data-a="limpar-pedido"]').hidden = modo === 'editar' || !(itens.length || obs.trim());
      q('[data-vazio]').hidden = itens.length > 0 || !!removido;
    }
    function desenhar() {
      const edita = modo === 'editar',
        x = itens.find((i) => i.id === editando);
      desenharLista();
      form.classList.toggle('editando', !!x);
      q('[data-editando]').hidden = !x;
      trocar(q('[data-editando]'), x ? 'Editando: <b>' + esc(Itens.nome(cat, x.item)) + '</b>' : '');
      q('[data-ficha-tit]').textContent = x ? 'Editar item' : novoItem;
      q('[data-a="cancelar-item"]').hidden = !x;
      q('[data-a="limpar-ficha"]').hidden = !!x;
      q('[data-faixa]').hidden = !edita;
      q('[data-faixa-num]').textContent = edita ? num(pedido.id) : '';
      q('[data-faixa-quem]').textContent = edita && pedido.autor_nome ? ', feito por ' + pedido.autor_nome : '';
      q('[data-ped-tit]').textContent = edita ? 'Pedido Nº ' + num(pedido.id) : nomePedido;
      const r = ler();
      mostrar(r);
      desenharBarra(r);
      salvar();
      pronta = true;
    }
    function focarItem(idItem) {
      const li = [...ol.children].find((l) => l.dataset.id === idItem);
      if (visivel(li)) li.focus();
      else focarCampo();
    }

    /* ---------- ações ---------- */
    function somar(alvo, qtd, erro) {
      const soma = Number(alvo.item.qtd) + Number(qtd);
      if (soma > MAX_QTD) return erro('Já existe um item igual e a soma passa de ' + MAX_QTD + '. Diminua a quantidade.', 'err'), false;
      alvo.item = { ...alvo.item, qtd: soma };
      return true;
    }
    const igualA = (item, menos) => itens.find((x) => x !== menos && Itens.chave(cat, x.item) === Itens.chave(cat, item));
    function adicionar() {
      if (ocupado) return false;
      const r = ler();
      if (r.erros.length || !r.item) {
        tentou = true;
        dizerFicha();
        mostrar(r);
        const ordem = nomes(),
          e = [...r.erros].sort((a, b) => ordem.indexOf(a.campo) - ordem.indexOf(b.campo))[0];
        tela('montar');
        if (e) focarCampo(e.campo);
        return false;
      }
      const antes = itens.find((x) => x.id === editando),
        visto = motivos(r.avisos),
        // O que a pessoa já marcou como conferido não volta a ser dúvida se o aviso é o mesmo.
        esp = visto === aceitos && antes && !r.conferir ? r.item.esp : comMotivos(r.item.esp, visto),
        item = Itens.montar(cat, { ...r.item, esp }),
        erro = Itens.erroItem(cat, item),
        igual = igualA(item, antes);
      if (erro) return dizerFicha(frase(erro), 'err'), false;
      let alvo, fala;
      if (igual) {
        if (!somar(igual, item.qtd, dizerFicha)) return false;
        if (antes) itens = itens.filter((x) => x !== antes);
        alvo = igual;
        fala = 'Já havia um item igual. Somei as quantidades: ' + Itens.quantidade(cat, igual.item) + '.';
      } else if (antes) {
        antes.item = { ...antes.item, ...item };
        alvo = antes;
        fala = 'Item alterado: ' + Itens.nome(cat, item) + ', ' + Itens.quantidade(cat, item) + '.';
      } else {
        if (itens.length >= MAX_ITENS) return dizerFicha('O pedido chegou a ' + MAX_ITENS + ' itens. Envie este e continue em outro.', 'err'), false;
        alvo = { id: 'i' + ++seq, item };
        itens.push(alvo);
        fala = 'Adicionado: ' + Itens.nome(cat, item) + ', ' + Itens.quantidade(cat, item) + '.';
      }
      if (esp !== r.item.esp) fala += ' Ficou como A conferir: ' + item.esp.duvida + '.';
      lembrar(item.esp);
      removido = null;
      let foco;
      if (antes) fimDaEdicao();
      else foco = fichaNova(true);
      desenhar();
      dizerPedido();
      const li = [...ol.children].find((l) => l.dataset.id === alvo.id);
      if (igual) Mov.somou?.(li);
      if (visivel(li)) li.scrollIntoView?.({ block: 'nearest' });
      if (antes) {
        tela('pedido');
        dizerPedido(fala);
        focarItem(alvo.id);
      } else {
        // No celular a ficha rola para o próximo campo e o recado ficaria atrás da barra: vai em um aviso.
        if (visivel(ol)) dizerFicha(fala);
        else Mov.aviso(fala, esp !== r.item.esp ? 'warn' : 'ok');
        focarCampo(foco);
      }
      return true;
    }
    async function editar(idItem) {
      const x = itens.find((i) => i.id === idItem),
        s = sessao;
      if (!x || ocupado || editando === idItem) return;
      if (editando && pendente() && (!(await Mov.confirmar('Descartar a mudança no outro item?\nVocê estava alterando um item e ainda não salvou.', { ok: 'Descartar mudança' })) || s !== sessao || !itens.includes(x))) return;
      if (!editando) espera = { campos: estadoFicha(), base };
      editando = idItem;
      tipo.limpar(form);
      const escrita = semMotivos(x.item.esp?.duvida);
      tipo.preencher(form, escrita === (x.item.esp?.duvida || '') ? x.item : { ...x.item, esp: { ...x.item.esp, duvida: escrita, conferir: !!escrita } });
      acertar();
      tentou = false;
      tocados.clear();
      base = campos();
      aceitos = Itens.conferir(x.item) ? '' : motivos(ler().avisos);
      dizerFicha();
      dizerPedido();
      desenhar();
      tela('montar');
      form.scrollIntoView?.({ block: 'nearest' });
      focarCampo();
    }
    function cancelarItem() {
      if (!editando) return;
      const era = editando;
      fimDaEdicao();
      dizerFicha();
      desenhar();
      tela('pedido');
      focarItem(era);
    }
    // Tira a dúvida de um item sem abrir a ficha.
    function conferido(idItem) {
      const x = itens.find((i) => i.id === idItem),
        s = sessao;
      if (!x || ocupado || !podeConferir(x.item)) return;
      const antes = itens.map((i) => ({ ...i })),
        item = semDuvida(x.item),
        igual = igualA(item, x);
      let alvo = x;
      if (igual) {
        if (!somar(igual, item.qtd, dizerPedido)) return;
        itens = itens.filter((i) => i !== x);
        alvo = igual;
      } else x.item = item;
      removido = null;
      dizerPedido();
      desenhar();
      focarItem(alvo.id);
      const depois = assinatura();
      Mov.aviso((igual ? 'Conferido e somado ao item igual: ' : 'Conferido: ') + Itens.nome(cat, item) + '.', 'ok', {
        rotulo: 'Desfazer',
        acao() {
          if (s !== sessao || ocupado || assinatura() !== depois) return Mov.aviso('O pedido já mudou. Edite o item para marcar de novo.', 'warn');
          itens = antes;
          desenhar();
          focarItem(idItem);
        },
      });
    }
    function remover(idItem) {
      const pos = itens.findIndex((x) => x.id === idItem);
      if (pos < 0 || ocupado) return;
      const [x] = itens.splice(pos, 1);
      removido = { item: x.item, pos };
      if (editando === idItem) fimDaEdicao();
      dizerPedido();
      desenhar();
      falar('Item removido: ' + Itens.nome(cat, x.item) + '. O botão Desfazer está na lista.');
      const prox = itens[pos] || itens[pos - 1];
      if (prox) focarItem(prox.id);
      else ol.querySelector('[data-a="desfazer"]')?.focus();
    }
    function desfazer() {
      if (!removido || ocupado) return;
      let alvo;
      if (removido.tudo) {
        // O que foi posto depois de limpar continua no pedido.
        for (const item of removido.tudo.itens) {
          const igual = igualA(item);
          if (!igual) itens.push({ id: 'i' + ++seq, item });
          else if (!somar(igual, item.qtd, dizerPedido)) return;
        }
        obs ||= removido.tudo.obs;
        porObs();
        alvo = itens[0];
      } else {
        const { item, pos } = removido;
        alvo = igualA(item);
        if (alvo) {
          if (!somar(alvo, item.qtd, dizerPedido)) return;
        } else itens.splice(Math.min(pos, itens.length), 0, (alvo = { id: 'i' + ++seq, item }));
      }
      removido = null;
      dizerPedido();
      desenhar();
      falar('Desfeito. ' + plural(itens.length, 'item', 'itens') + ' no pedido.');
      if (alvo) focarItem(alvo.id);
      else q('[data-obs]').focus();
    }
    async function limparPedido() {
      const s = sessao;
      if (ocupado || modo === 'editar' || !(itens.length || obs.trim())) return;
      const oQue = [itens.length ? plural(itens.length, 'item', 'itens') : '', obs.trim() ? 'a observação' : ''].filter(Boolean).join(' e ');
      if (!(await Mov.confirmar('Limpar este pedido?\nVai sair do rascunho: ' + oQue + '.', { ok: 'Limpar pedido', perigo: true })) || s !== sessao) return;
      const tudo = { itens: itens.map((x) => x.item), obs };
      esvaziar();
      removido = { tudo };
      desenhar();
      falar('Pedido limpo. O botão Desfazer está na lista.');
      ol.querySelector('[data-a="desfazer"]')?.focus();
    }
    // Tira itens e observação; o que está digitado na ficha continua lá.
    function esvaziar() {
      if (editando) fimDaEdicao();
      itens = [];
      obs = '';
      removido = null;
      porObs();
      dizerPedido();
      dizerFicha();
      desenhar();
    }

    /* ---------- revisão, envio e alteração de pedido ---------- */
    function avisoPendente(r) {
      if (!pendente()) return '';
      const t = editando
        ? 'A mudança no item que está na ficha ainda não foi salva.'
        : r.item
          ? 'Falta adicionar o item que está na ficha: ' + Itens.nome(cat, r.item) + ', ' + Itens.quantidade(cat, r.item) + '.'
          : 'Há um item incompleto na ficha. Ele não vai neste pedido.';
      return `<div class="msg warn"><p>${esc(t)}</p><button type="button" data-r="pendente">${r.item ? esc(editando ? 'Salvar item' : rotuloAdicionar()) : 'Completar item'}</button></div>`;
    }
    function revisar(erro = '') {
      if (ocupado) return;
      const edita = modo === 'editar',
        r = ler();
      if (!itens.length && !pendente()) {
        dizerPedido('Adicione pelo menos um item para revisar o pedido.', 'warn');
        tela('montar');
        return focarCampo();
      }
      if (!itens.length && !r.item) return void adicionar(); // só a ficha incompleta: mostra o que falta
      const n = itens.filter((x) => Itens.conferir(x.item)).length;
      Operacao.abrir(
        edita ? 'Conferir alterações' : 'Revisar ' + nomePedido.toLowerCase(),
        `<div class="revisao"><p class="revisao-resumo">${itens.length ? esc(plural(itens.length, 'item', 'itens') + ' · ' + Itens.totais(itens.map((x) => [cat, x.item])).texto) : 'Nenhum item no pedido ainda.'}</p>
        ${avisoPendente(r)}
        ${n ? `<p class="msg warn">${n === 1 ? '1 item está' : n + ' itens estão'} como A conferir. O pedido pode ser enviado e a dúvida vai junto.</p>` : ''}
        <ul class="itens">${itens
          .map((x) => {
            const det = Itens.detalhe(cat, x.item);
            return `<li${Itens.conferir(x.item) ? ' class="conferir"' : ''}><span class="itens-txt"><b>${Itens.tela(Itens.nome(cat, x.item))}</b>${det ? `<small>${Itens.tela(det)}</small>` : ''}${duvida(x.item)}</span><span class="itens-qtd">${Itens.tela(Itens.quantidade(cat, x.item))}</span></li>`;
          })
          .join('')}</ul>
        ${obs.trim() ? `<p class="obs">Observação: ${esc(obs.trim())}</p>` : ''}
        <p class="msg err" data-r-msg role="alert">${esc(erro)}</p>
        <div class="painel-acoes"><button type="button" class="pri" data-r="enviar"${itens.length ? '' : ' disabled'}>${edita ? 'Salvar alterações' : 'Enviar pedido'}</button><button type="button" data-r="voltar">Voltar e corrigir</button></div></div>`
      );
      const raiz = painel().querySelector('.revisao'),
        aberta = Date.now();
      raiz.onclick = (e) => {
        const a = e.target.closest('[data-r]')?.dataset.r;
        if (a === 'voltar') painel().close();
        if (a === 'pendente') {
          painel().close();
          if (adicionar()) revisar();
        }
        // A mesma tecla que abriu a revisão não pode enviar.
        if (a === 'enviar' && Date.now() - aberta > 350) edita ? salvarPedido() : enviar();
      };
      raiz.querySelector(pendente() && itens.length ? '[data-r="pendente"]' : itens.length ? '[data-r="enviar"]' : '[data-r="pendente"]').focus();
    }
    function conferirTudo() {
      const lista = itens.map((x) => x.item),
        n = lista.findIndex((i) => Itens.erroItem(cat, i));
      return Pedidos.validar(lista) || (n >= 0 ? 'Item ' + (n + 1) + ': ' + Itens.erroItem(cat, lista[n]) : '');
    }
    async function enviar() {
      if (ocupado) return;
      const erro = conferirTudo();
      if (erro) return (painel().querySelector('[data-r-msg]').textContent = erro);
      const s = sessao,
        recado = document.createElement('p');
      ocupado = true;
      painel().close(); // antes do envio: a tela de confirmação precisa receber o foco
      let foi = false;
      try {
        foi = await A.enviar(cat, structuredClone(itens.map((x) => x.item)), obs.trim(), recado);
      } catch {
        recado.textContent = 'Não foi possível guardar o pedido. Tente de novo.';
      }
      if (s !== sessao) return;
      ocupado = false;
      if (foi) {
        esvaziar();
        area.dataset.tela = 'montar';
      } else revisar(recado.textContent || 'O pedido não foi enviado. Ele continua no rascunho.');
    }
    async function salvarPedido() {
      const aberto = painel().open;
      if (pendente() && !aberto) return revisar();
      const recado = (t, k) => {
        const m = aberto && painel().open && painel().querySelector('[data-r-msg]'); // a revisão pode ter sido fechada enquanto salvava
        if (m) m.textContent = t;
        else dizerPedido(t, k);
      };
      const falta = itens.length ? conferirTudo() : 'O pedido precisa de pelo menos um item. Para apagar o pedido inteiro, use Excluir na lista de pedidos.';
      if (falta) return recado(falta, 'err');
      if (!mudouPedido()) return recado('Nada mudou neste pedido.', 'warn');
      const s = sessao,
        b = aberto ? painel().querySelector('[data-r="enviar"]') : q('[data-a="revisar"]');
      ocupado = true;
      b.disabled = true;
      Mov.ocupado(b, true, 'Salvando');
      let erro;
      try {
        erro = await A.salvarEdicao(pedido, structuredClone(itens.map((x) => x.item)), obs.trim());
      } catch {
        erro = 'Não foi possível salvar. Verifique a conexão e tente de novo.';
      }
      if (b.isConnected) {
        b.disabled = false;
        Mov.ocupado(b, false);
      }
      if (s !== sessao) return;
      ocupado = false;
      if (erro) return recado(erro, 'err');
      if (aberto && painel().open && painel().querySelector('.revisao')) painel().close();
      Mov.escudo?.();
      sairEdicao();
    }
    function sairEdicao() {
      const d = proprio;
      modo = 'rascunho';
      pedido = proprio = null;
      original = '';
      area.dataset.tela = 'montar';
      carregar(d || {});
    }
    const podeDescartar = async () =>
      !(mudouPedido() || pendente()) ||
      Mov.confirmar('Descartar as alterações do pedido Nº ' + num(pedido.id) + '?\nO pedido continua como estava.', { ok: 'Descartar alterações', perigo: true });
    async function cancelarPedido() {
      const s = sessao;
      if (ocupado || modo !== 'editar' || !(await podeDescartar()) || s !== sessao || modo !== 'editar') return;
      sairEdicao();
      A.voltar ? A.voltar() : A.route();
    }

    /* ---------- eventos ---------- */
    // Mensagem que surge ao sair do campo empurra a tela: espera o clique em curso terminar no lugar certo.
    let apertado = false,
      relogioClique = 0,
      guardadas = [];
    function semMover(fn) {
      if (apertado) guardadas.push(fn);
      else fn();
    }
    function soltar() {
      clearTimeout(relogioClique);
      apertado = false;
      for (const fn of guardadas.splice(0)) fn();
    }
    sec.addEventListener('pointerdown', () => {
      clearTimeout(relogioClique);
      apertado = true;
    }, true);
    // No toque o campo perde o foco depois do pointerup; se não houver clique, solta sozinho.
    document.addEventListener('pointerup', () => {
      if (apertado) relogioClique = setTimeout(soltar, 350);
    });
    document.addEventListener('pointercancel', soltar);
    document.addEventListener('click', soltar);
    const acoes = {
      'sair-edicao': cancelarPedido,
      'cancelar-item': cancelarItem,
      'limpar-ficha': () => {
        const havia = pendente(),
          antes = { campos: estadoFicha(), base },
          s = sessao;
        fichaNova();
        dizerFicha();
        desenhar();
        focarCampo();
        if (havia)
          Mov.aviso('Campos limpos.', 'ok', {
            rotulo: 'Desfazer',
            acao() {
              if (s !== sessao || editando || ocupado) return;
              if (pendente()) return Mov.aviso('A ficha já tem outro item. Nada foi trocado.', 'warn');
              porFicha(antes);
              desenhar();
              focarCampo();
            },
          });
      },
      revisar: () => (modo === 'editar' ? salvarPedido() : revisar()),
      'limpar-pedido': limparPedido,
      desfazer,
    };
    sec.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const li = b.closest('.item-pedido')?.dataset.id,
        d = b.dataset;
      if (d.a) return void acoes[d.a]?.();
      if (d.passo) {
        const c = b.parentElement.querySelector('input'),
          n = Pedidos.qtd(c.value) || 0;
        c.value = Math.min(MAX_QTD, Math.max(1, n + Number(d.passo)));
        return mudou();
      }
      if ('editar' in d) return void editar(li);
      if ('remover' in d) return remover(li);
      if ('conferi' in d) return conferido(li);
      if (d.mais) {
        const x = itens.find((i) => i.id === li);
        if (x && !ocupado) mudarQtd(b.closest('li'), x, Math.min(MAX_QTD, Math.max(1, Number(x.item.qtd) + Number(d.mais))), true);
      }
      if (d.marcar) {
        const c = controles(d.marcar)[0];
        if (c) c.checked = true;
        mudou();
        focarCampo([...form.elements].find((x) => x.name && x.hasAttribute('aria-invalid'))?.name || d.marcar);
      }
    });
    function mudarQtd(li, x, qtd, escrever) {
      x.item = { ...x.item, qtd };
      const c = li.querySelector('[data-qtd]');
      if (escrever) c.value = qtd;
      c.removeAttribute('aria-invalid');
      Mov.recado?.(c, '');
      porQuantidade(li, x);
      dizerPedido();
      desenharBarra(ler());
      salvar();
    }
    ol.addEventListener('input', (e) => {
      if (!e.target.matches('[data-qtd]')) return;
      const li = e.target.closest('li'),
        x = itens.find((i) => i.id === li.dataset.id),
        n = Pedidos.qtd(e.target.value);
      if (!x) return;
      if (n) return mudarQtd(li, x, n);
      e.target.setAttribute('aria-invalid', 'true');
      Mov.recado?.(e.target, 'Use de 1 a ' + MAX_QTD);
      desenharBarra(ler());
      dizerPedido('Use uma quantidade inteira de 1 a ' + MAX_QTD + '. Para tirar o item, use Remover.', 'err');
    });
    // Quantidade inválida não fica no campo: volta a última que valia.
    ol.addEventListener('focusout', (e) => {
      if (!e.target.matches('[data-qtd][aria-invalid]')) return;
      const x = itens.find((i) => i.id === e.target.closest('li').dataset.id);
      e.target.removeAttribute('aria-invalid');
      if (!x) return;
      e.target.value = x.item.qtd;
      Mov.recado?.(e.target, 'Voltou para ' + x.item.qtd, 'warn');
      desenharBarra(ler());
      semMover(() => itens.includes(x) && dizerPedido('Quantidade inválida. Voltou para ' + x.item.qtd + '.', 'warn'));
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      adicionar();
    });
    form.addEventListener('input', mudou);
    form.addEventListener('change', mudou);
    form.addEventListener('focusout', (e) => {
      if (!e.target.name || !String(e.target.value ?? '').trim() || tocados.has(e.target.name)) return;
      semMover(() => {
        tocados.add(e.target.name);
        mostrar(ler());
      });
    });
    form.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.isComposing || !e.target.name || !texto(e.target)) return;
      // Enter leva ao campo que falta; com tudo preenchido, adiciona.
      const { erros } = ler();
      if (tentou || !erros.length || !erros.every((x) => x.falta) || erros.some((x) => x.campo === e.target.name)) return;
      const alvo = [...form.elements].find((c) => erros.some((x) => x.campo === c.name) && visivel(c));
      if (!alvo) return;
      e.preventDefault();
      focarCampo(alvo.name);
    });
    sec.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && editando) {
        e.preventDefault();
        cancelarItem();
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.repeat) {
        e.preventDefault();
        acoes.revisar();
      }
    });
    q('[data-obs]').addEventListener('input', (e) => {
      obs = e.target.value;
      porObs();
      desenharBarra(ler());
      salvar();
    });

    preparar();
    tipo.ligar?.(form, { mudou, usados });
    fichaNova();
    desenhar();

    return {
      abrir() {
        mudo = false;
        A.view(tipo.secao);
        listas();
        desenhar();
        if (modo === 'editar') q('h1').focus({ preventScroll: true });
        else if (window.matchMedia?.('(pointer: fine)').matches) focarCampo(ler().erros[0]?.campo);
      },
      // Fim da sessão: nada desta conta fica na tela nem na memória, e o rascunho gravado não é tocado.
      reset() {
        sessao++;
        clearTimeout(relogioFala);
        mudo = true;
        ocupado = false;
        modo = 'rascunho';
        pedido = proprio = espera = editando = removido = null;
        original = obs = '';
        itens = [];
        pronta = false;
        area.dataset.tela = 'montar';
        form.querySelectorAll('datalist').forEach((d) => trocar(d, ''));
        q('[data-fala]').textContent = '';
        porObs();
        dizerFicha();
        dizerPedido();
        situacao('', '');
        fichaNova();
        desenhar();
      },
      // Devolve true só quando os itens entraram no pedido em montagem.
      async restaurar(lista, texto = '', { modo: m = 'rascunho', pedido: ped } = {}) {
        const s = sessao;
        lista = Array.isArray(lista) ? lista : [];
        if (m === 'rascunho') {
          carregar({ itens: lista, obs: texto, ficha: A.ler(cat, null)?.ficha });
          return itens.length === lista.length;
        }
        if (ocupado) return false;
        mudo = false;
        if (modo === 'editar') {
          if (m === 'editar' && ped?.id === pedido.id && (mudouPedido() || pendente())) {
            this.abrir(); // a alteração em andamento deste mesmo pedido continua
            return true;
          }
          if (!(await podeDescartar()) || s !== sessao) return false;
          sairEdicao();
        }
        const boas = structuredClone(lista.filter((i) => !Itens.erroItem(cat, i)));
        if (m === 'editar') {
          if (!boas.length || boas.length !== lista.length) return Mov.aviso('Este pedido tem itens que esta versão não sabe alterar. Atualize o app.', 'err'), false;
          proprio = instantaneo();
          modo = 'editar';
          pedido = ped;
          carregar({ itens: boas, obs: texto });
          original = assinatura();
          desenhar();
          this.abrir();
          tela('pedido');
          return true;
        }
        if (!boas.length) return Mov.aviso('Os itens deste pedido não podem ser repetidos. Preencha a ficha.', 'err'), false;
        if (itens.length || obs.trim()) {
          const oQue = itens.length ? plural(itens.length, 'item do rascunho sai', 'itens do rascunho saem') : 'A observação do rascunho sai';
          if (!(await Mov.confirmar('Trocar o pedido em montagem?\n' + oQue + ' e os itens do pedido repetido entram no lugar.', { ok: 'Trocar pedido' })) || s !== sessao) return false;
        }
        // O que estava digitado na ficha continua lá.
        const f = editando ? espera : instantaneo().ficha;
        carregar({ itens: boas, obs: texto, ficha: { ...f, editando: -1, espera: null } });
        this.abrir();
        tela('pedido');
        dizerPedido(boas.length === lista.length ? 'Itens copiados do pedido anterior. Confira antes de enviar.' : lista.length - boas.length + ' de ' + lista.length + ' itens não puderam ser copiados. Confira antes de enviar.', 'warn');
        return boas.length === lista.length;
      },
      vazio: () => modo !== 'editar' && !itens.length && !obs.trim() && !pendente(),
      editando: () => modo === 'editar',
    };
  }
  return Object.assign(criar, { campo, escolha });
})();
