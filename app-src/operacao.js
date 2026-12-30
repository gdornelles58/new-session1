'use strict';
window.Operacao = (() => {
  // A mesma versão (?v=) deste arquivo vale para a biblioteca carregada sob demanda.
  const VERSAO = document.currentScript?.src.match(/\?.*$/)?.[0] || '';
  const el = (id) => document.getElementById(id);
  // Coluna que não cabe (celular estreito, letra grande): os números descem para baixo do item, com o nome da coluna,
  // porque número cortado engana na compra. Vale para toda tabela da tela, também a que aparece ou se refaz depois.
  const medidor = window.ResizeObserver && new ResizeObserver((lista) => {
    for (const { target: t } of lista) if (t.isConnected && t.parentElement.scrollWidth > t.parentElement.clientWidth + 1) t.classList.add('apertada');
  });
  const vigiadas = new Set();
  function vigiar() {
    for (const t of vigiadas) if (!t.isConnected) vigiadas.delete(t), medidor.unobserve(t);
    for (const t of document.querySelectorAll('.rolagem > table')) {
      if (vigiadas.has(t)) continue;
      const nomes = [...(t.tHead?.rows[0]?.cells || [])].map((c) => c.textContent);
      for (const td of t.querySelectorAll('td.n')) td.dataset.coluna = nomes[td.cellIndex] || '';
      vigiadas.add(t);
      medidor.observe(t);
    }
  }
  if (medidor) new MutationObserver(vigiar).observe(document.body, { childList: true, subtree: true });
  let vezPainel = 0; // cada janela pedida ou aberta: a resposta atrasada de uma anterior não abre por cima
  function abrir(titulo, html) {
    vezPainel++;
    const refeito = el('painel').open && el('conteudo').contains(document.activeElement);
    el('titulo').textContent = titulo;
    el('conteudo').innerHTML = html;
    if (!el('painel').open) el('painel').showModal();
    el('conteudo').scrollTop = 0;
    // Salvou e o painel foi refeito: o botão usado não existe mais, então o teclado vai para o título.
    if (refeito) {
      el('titulo').tabIndex = -1;
      el('titulo').focus({ preventScroll: true });
    }
  }
  function ampliar(src) {
    abrir('Conferir peça', '<img alt="Detalhe" class="ampliada">');
    el('conteudo').firstChild.src = src;
  }
  let carregando;
  function biblioteca() {
    if (!carregando)
      carregando = new Promise((ok, fail) => {
        const script = document.createElement('script');
        script.src = 'vendor/recursos.js' + VERSAO;
        script.onload = ok;
        script.onerror = () => {
          carregando = null;
          fail(Error('Recursos indisponíveis'));
        };
        document.head.append(script);
      });
    return carregando;
  }
  async function barras(canvas) {
    await biblioteca();
    try {
      const codigo = Recursos.decodificar(canvas);
      return { codigo, origem: 'etiqueta', confianca: 1 };
    } catch {
      throw Error('Código de barras ilegível. Fotografe de perto ou digite o código.');
    }
  }
  function erro(tipo) {
    try {
      const log = JSON.parse(localStorage.getItem('falhas') || '[]');
      log.unshift(new Date().toISOString() + ' · ' + tipo);
      localStorage.setItem('falhas', JSON.stringify(log.slice(0, 30)));
    } catch {}
  }
  addEventListener('error', () => erro('interface'));
  addEventListener('unhandledrejection', () => erro('operação assíncrona'));
  const numero = (id) => String(id).slice(0, 8).toUpperCase();
  const plural = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);

  /* ---------- compra: soma por especificação, separa por unidade e pelo que falta conferir ---------- */
  const GRUPOS = [
    ['terminais', 'Terminais', (c) => c === 'terminais'],
    ['corte', 'Mangueiras, metro cortado', (c, i) => c === 'mangueiras' && i.esp?.forma !== 'montada'],
    ['montada', 'Mangueiras montadas', (c, i) => c === 'mangueiras' && i.esp?.forma === 'montada'],
    ['vedacoes', 'Gaxetas e raspadores', (c) => c === 'vedacoes'],
    ['engates', 'Engates / Pinos', (c) => c === 'engates'],
    ['outros', 'Outros', () => true],
  ];
  function agrupar(itens) {
    const resto = [...itens],
      grupos = [];
    for (const [id, titulo, cabe] of GRUPOS) {
      const linhas = resto.filter((i) => cabe(i.categoria, i));
      for (const i of linhas) resto.splice(resto.indexOf(i), 1);
      linhas.sort((a, b) => Itens.nome(a.categoria, a).localeCompare(Itens.nome(b.categoria, b), 'pt-BR', { numeric: true }));
      if (linhas.length) grupos.push({ id, titulo, linhas, totais: Itens.totais(linhas.map((i) => [i.categoria, i])) });
    }
    return grupos;
  }
  function compra(pedidos) {
    const itens = Pedidos.consolidar(pedidos);
    return { pedidos: pedidos.length, grupos: agrupar(itens.filter((i) => !Itens.conferir(i))), conferir: agrupar(itens.filter((i) => Itens.conferir(i))) };
  }
  const listar = (grupos) => {
    let n = 0;
    return grupos
      .map((g) => g.titulo.toUpperCase() + '\n' + g.linhas.map((i) => String(++n).padStart(2, '0') + '. ' + Itens.linha(i.categoria, i)).join('\n') + (g.linhas.length > 1 ? '\nTotal: ' + g.totais.texto : ''))
      .join('\n\n');
  };
  // Texto do fornecedor: só o que está confirmado.
  const textoCompra = (c) => 'Compra Dorneles Mango Hidráulica, ' + new Date().toLocaleDateString('pt-BR') + '\n\n' + listar(c.grupos);
  const textoConferir = (c) => 'A conferir antes de comprar\n\n' + listar(c.conferir);

  /* ---------- histórico: o que mudou, em frases ---------- */
  function mudancas(h) {
    const antes = h.antes,
      depois = h.depois,
      linhas = (o, rotulo) => (o?.itens || []).map((i) => rotulo + Itens.linha(o.categoria, i));
    if (h.acao === 'INSERT') return linhas(depois, '').concat(depois?.obs ? 'Observação: ' + depois.obs : []);
    if (h.acao === 'DELETE') return linhas(antes, '').concat(antes?.obs ? 'Observação: ' + antes.obs : []);
    const r = [];
    if (antes.etapa !== depois.etapa) r.push('Etapa: de ' + Pedidos.estados[antes.etapa] + ' para ' + Pedidos.estados[depois.etapa]);
    const mapa = (o) => new Map(Pedidos.consolidar([{ categoria: o.categoria, itens: o.itens }]).map((i) => [Itens.chave(o.categoria, i), i]));
    const a = mapa(antes),
      d = mapa(depois);
    for (const [k, i] of a) if (!d.has(k)) r.push('Saiu: ' + Itens.linha(antes.categoria, i));
    for (const [k, i] of d)
      if (!a.has(k)) r.push('Entrou: ' + Itens.linha(depois.categoria, i));
      else if (a.get(k).qtd !== i.qtd) r.push('Quantidade: ' + [Itens.nome(depois.categoria, i), Itens.detalhe(depois.categoria, i), i.esp?.duvida && 'a conferir: ' + i.esp.duvida].filter(Boolean).join(', ') + ', de ' + Itens.quantidade(antes.categoria, a.get(k)) + ' para ' + Itens.quantidade(depois.categoria, i));
    if ((antes.obs || '') !== (depois.obs || '')) r.push('Observação: de "' + (antes.obs || 'vazia') + '" para "' + (depois.obs || 'vazia') + '"');
    if (antes.user_id && !depois.user_id) r.push('A conta de quem pediu foi removida');
    return r.length ? r : ['Salvo sem mudança'];
  }

  function iniciar({ sb, esc, $, estado, orders, filtro, renderPedidos, renderAdmin, fmtDate, aoMudarEtapa, aoNovidade }) {
    const COLUNAS = 'id,user_id,autor_nome,categoria,itens,obs,criado_em,editado_em,editado_por,etapa';
    let ultima,
      maisNovo = null,
      marcas,
      token = 0;
    const selecao = new Map();
    const norm = (s) =>
      String(s ?? '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/×/g, 'x');
    $('fecharPainel').onclick = () => $('painel').close();
    const consulta = (f) =>
      filtrar(f, COLUNAS, { count: 'exact' }).order('criado_em', { ascending: false }).order('id', { ascending: false });
    function filtrar(f, campos, opcoes) {
      let q = sb.from('pedidos').select(campos, opcoes);
      if (f.user) q = q.eq('user_id', f.user);
      if (f.cat) q = q.eq('categoria', f.cat);
      if (f.etapa === 'abertos') q = q.lt('etapa', 4);
      else if (f.etapa !== '' && f.etapa != null) q = q.eq('etapa', Number(f.etapa));
      if (f.de) q = q.gte('criado_em', f.de + 'T00:00:00-03:00');
      if (f.ate) {
        const fim = new Date(f.ate + 'T00:00:00-03:00');
        fim.setUTCDate(fim.getUTCDate() + 1);
        q = q.lt('criado_em', fim.toISOString());
      }
      return q;
    }
    // Todos os pedidos do filtro, lidos em blocos (a busca por texto acontece aqui no aparelho).
    // O resultado sem a busca fica na memória: digitar ou trocar de página não baixa tudo de novo.
    // Antes de usar a memória, confere no servidor se algum pedido entrou, mudou ou saiu.
    const BLOCO = 500,
      MAX_BLOCOS = 40;
    let memoria = null;
    const invalidar = () => (memoria = null);
    const alvos = new WeakMap(); // pedido -> texto de busca
    // Em categoria com dois tipos de peça, só vale o nome do tipo pedido: "gaxeta" não traz pedido só com raspador.
    const TIPOS = { vedacoes: { gaxeta: 'gaxetas', raspador: 'raspadores' }, engates: { engate: 'engates', pino: 'pinos' } };
    function palavras(o) {
      const tipos = TIPOS[o.categoria];
      if (!tipos) return [Itens.nomeCategoria(o.categoria)];
      const txt = norm((o.itens || []).map((i) => (i.esp ? i.esp.tipo : i.desc)).join(' '));
      return Object.keys(tipos)
        .filter((t) => txt.includes(t))
        .map((t) => tipos[t]);
    }
    function alvo(o) {
      if (!alvos.has(o))
        alvos.set(
          o,
          norm(
            [o.id, o.autor_nome, o.obs, ...palavras(o)]
              .concat((o.itens || []).flatMap((i) => [Itens.linha(o.categoria, i), String(i.forn ?? '').replace(/[\s-]/g, ''), String(i.nosso ?? '').replace(/[\s-]/g, ''), i.forn, i.nosso, i.cod, i.ref, i.desc, i.marca, ...Object.values(i.esp || {}).filter((v) => typeof v !== 'boolean')]))
              .filter((v) => v != null && v !== '')
              .join(' ')
          )
        );
      return alvos.get(o);
    }
    async function baixar(f) {
      const mapa = new Map();
      for (let b = 0; b < MAX_BLOCOS; b++) {
        const res = await consulta(f).range(b * BLOCO, b * BLOCO + BLOCO - 1);
        if (res.error) {
          erro('histórico de pedidos');
          return res;
        }
        for (const o of res.data || []) mapa.set(o.id, o);
        if ((res.data || []).length < BLOCO) break;
      }
      return { data: [...mapa.values()], error: null };
    }
    // Quantos pedidos há no filtro, qual é o mais novo e qual foi alterado por último.
    async function sinal(f) {
      const [novo, mudado] = await Promise.all([
        filtrar(f, 'id', { count: 'exact' }).order('criado_em', { ascending: false }).order('id', { ascending: false }).limit(1),
        filtrar(f, 'id,editado_em').not('editado_em', 'is', null).order('editado_em', { ascending: false }).limit(1),
      ]);
      return novo.error || mudado.error ? null : JSON.stringify([novo.count, novo.data?.[0]?.id, mudado.data?.[0]]);
    }
    // fresco: exportar lê tudo de novo, sempre.
    async function todos(f, { fresco = false } = {}) {
      const { busca, ...resto } = f,
        chave = JSON.stringify([estado()?.uid, resto]);
      const serve = async () => {
        const m = memoria;
        if (fresco || m?.chave !== chave) return false;
        if (Date.now() - m.quando < 1500) return true; // ainda digitando
        const s = await sinal(resto);
        if (s === null) return null;
        if (s !== (await m.sinal) || memoria !== m) return false;
        m.quando = Date.now();
        return true;
      };
      const ok = await serve();
      if (ok === null) return { data: null, error: { message: 'sem conexão' } };
      if (!ok) {
        // O sinal é lido antes: se algo mudar durante a leitura, a próxima busca percebe.
        const s = sinal(resto),
          nova = { chave, quando: Date.now(), sinal: s, leitura: s.then(() => baixar(resto)) };
        memoria = nova;
        nova.leitura.then((r) => r.error && memoria === nova && invalidar());
      }
      const res = await memoria.leitura;
      if (res.error) return res;
      const termos = norm(busca).trim().split(/\s+/).filter(Boolean);
      return { data: res.data.filter((o) => termos.every((t) => alvo(o).includes(t.replace(/^#/, '')) || (/[a-z]/.test(t) && /\d-/.test(t) && alvo(o).includes(t.replace(/-/g, ''))))), error: null };
    }
    async function pagina(f, n) {
      if (f.busca && f.busca.trim()) {
        const res = await todos(f);
        if (res.error) return res;
        return { data: res.data.slice(n * 30, n * 30 + 30), error: null, count: res.data.length };
      }
      const res = await consulta(f).range(n * 30, n * 30 + 29);
      if (res.error) erro('histórico de pedidos');
      return res;
    }
    // Lê de novo os pedidos marcados: quem marcou há uma hora não compra com quantidade velha.
    async function reler(lista) {
      const ids = lista.map((o) => o.id),
        lidos = new Map();
      for (let n = 0; n < ids.length; n += 100) {
        const { data, error } = await consulta({}).in('id', ids.slice(n, n + 100));
        if (error) return { data: lista, error };
        for (const o of data || []) lidos.set(o.id, o);
      }
      const igual = (a, b) => JSON.stringify([a.itens, a.obs, a.etapa]) === JSON.stringify([b.itens, b.obs, b.etapa]);
      const data = lista.filter((o) => lidos.has(o.id)).map((o) => lidos.get(o.id));
      for (const o of lista) if (lidos.has(o.id)) selecao.has(o.id) && selecao.set(o.id, lidos.get(o.id));
      return { data, error: null, sumiram: lista.length - data.length, mudaram: lista.filter((o) => lidos.has(o.id) && !igual(o, lidos.get(o.id))).length };
    }
    // Seleção marcada ou, sem seleção, tudo o que está no filtro.
    async function escolhidos() {
      const atual = estado(),
        marcados = selecao.size > 0;
      const { data, error, sumiram } = marcados ? await reler([...selecao.values()]) : await todos(filtro(), { fresco: true });
      if (estado() !== atual) return null; // saiu da conta no meio da leitura
      if (error && !marcados) {
        Mov.aviso('Não foi possível consultar os pedidos. Verifique a conexão.', 'err');
        return null;
      }
      if (error) Mov.aviso('Sem conexão para conferir a seleção. Usei os dados que estavam na tela.', 'warn');
      if (sumiram) Mov.aviso(plural(sumiram, 'pedido marcado foi excluído', 'pedidos marcados foram excluídos') + ' e não entrou.', 'warn');
      return data;
    }
    const caixa = (o) =>
      '<input type="checkbox" class="sel" data-sel="' +
      esc(o.id) +
      '" aria-label="Selecionar pedido ' +
      esc(numero(o.id)) +
      '"' +
      (selecao.has(o.id) ? ' checked' : '') +
      '>';
    function etapa(o, admin) {
      if (!admin) return Mov.trilha(o.etapa, Pedidos.estados);
      return (
        '<select class="fase-' +
        o.etapa +
        '" aria-label="Etapa do pedido" data-etapa="' +
        esc(o.id) +
        '">' +
        Pedidos.estados
          .map(
            (e, i) =>
              '<option value="' + i + '" ' + (i === o.etapa ? 'selected' : '') + '>' + e + '</option>'
          )
          .join('') +
        '</select>'
      );
    }
    function abas(valor = '') {
      for (const b of $('pdEtapas').querySelectorAll('[data-et]'))
        b.setAttribute('aria-pressed', String(b.dataset.et === valor));
      Mov.marcador($('pdEtapas'), '[aria-pressed="true"]');
    }
    $('pdEtapas').onclick = (e) => {
      const b = e.target.closest('[data-et]');
      if (!b) return;
      $('pdEtapa').value = b.dataset.et;
      b.scrollIntoView({ inline: 'center', block: 'nearest' });
      renderPedidos(false);
    };
    function marcarPagina() {
      const cx = [...$('pdLista').querySelectorAll('[data-sel]')];
      const n = cx.filter((c) => c.checked).length;
      $('selPagina').disabled = !cx.length;
      $('selPagina').checked = !!n && n === cx.length;
      $('selPagina').indeterminate = !!n && n < cx.length;
      for (const c of cx) c.closest('tr, .mesa-item')?.classList.toggle('marcado', c.checked);
    }
    $('selPagina').onchange = () => {
      for (const c of $('pdLista').querySelectorAll('[data-sel]')) {
        const o = orders().find((x) => x.id === c.dataset.sel);
        c.checked = $('selPagina').checked;
        if (c.checked && o) selecao.set(o.id, o);
        else selecao.delete(c.dataset.sel);
      }
      atualizar();
    };
    $('selLimpar').onclick = () => {
      for (const c of $('pdLista').querySelectorAll('[data-sel]')) c.checked = false;
      limparSelecao();
    };
    function atualizar() {
      $('barraSel').hidden = !selecao.size;
      marcarPagina();
      const pagina = new Set(orders().map((o) => o.id)),
        fora = [...selecao.keys()].filter((id) => !pagina.has(id)).length;
      $('selecionados').textContent = selecao.size
        ? plural(selecao.size, 'selecionado', 'selecionados') + (fora ? ', ' + fora + ' fora desta página' : '')
        : '';
      $('agrupar').disabled = !selecao.size;
      if ($('loteEtapa')) $('loteEtapa').disabled = !selecao.size;
      if ($('aplicarEtapa')) $('aplicarEtapa').disabled = !selecao.size;
    }
    /* ---------- etapa ----------
       Só grava se o pedido ainda está na etapa que a tela mostrava. */
    const CAMPOS_ETAPA = 'id,etapa,editado_em,editado_por';
    function gravou(o, linha, nova) {
      Object.assign(o, { etapa: nova, editado_em: linha.editado_em, editado_por: linha.editado_por });
      if (selecao.has(o.id)) selecao.set(o.id, { ...selecao.get(o.id), etapa: nova, editado_em: linha.editado_em, editado_por: linha.editado_por });
      ultima?.set(o.id, nova); // a própria mudança não volta como novidade
    }
    // '' quando gravou; senão o motivo. Se outra pessoa mudou antes, o pedido recebido fica com a etapa atual.
    async function mudarEtapa(o, nova) {
      const { data, error } = await sb.from('pedidos').update({ etapa: nova }).eq('id', o.id).eq('etapa', o.etapa).select(CAMPOS_ETAPA);
      if (error) return 'Não foi possível mudar a etapa. Verifique a conexão.';
      invalidar();
      if (data?.length) {
        gravou(o, data[0], nova);
        dashboard();
        return '';
      }
      const atual = await sb.from('pedidos').select(CAMPOS_ETAPA).eq('id', o.id);
      if (atual.error) return 'Não foi possível mudar a etapa. Atualize os pedidos.';
      if (!atual.data?.length) return 'Este pedido foi excluído.';
      gravou(o, atual.data[0], atual.data[0].etapa);
      return 'Outra pessoa já tinha mudado este pedido. Agora ele está em "' + Pedidos.estados[o.etapa] + '".';
    }
    // Muda vários de uma vez. Devolve os que mudaram, com a etapa anterior de cada um, e os que foram excluídos.
    async function mudarVarios(lista, nova) {
      const feitos = new Map();
      let falha = false;
      for (const antiga of new Set(lista.map((o) => o.etapa))) {
        if (antiga === nova) continue;
        const grupo = lista.filter((o) => o.etapa === antiga);
        for (let n = 0; n < grupo.length; n += 100) {
          const { data, error } = await sb
            .from('pedidos')
            .update({ etapa: nova })
            .in('id', grupo.slice(n, n + 100).map((o) => o.id))
            .eq('etapa', antiga)
            .select(CAMPOS_ETAPA);
          if (error) falha = true;
          for (const linha of data || []) {
            feitos.set(linha.id, antiga);
            const na = orders().find((o) => o.id === linha.id) || selecao.get(linha.id);
            if (na) gravou(na, linha, nova);
          }
        }
      }
      if (feitos.size) {
        invalidar();
        aoMudarEtapa?.([...feitos.keys()]);
        for (const id of feitos.keys()) {
          const sel = $('pdLista').querySelector(`select[data-etapa="${CSS.escape(id)}"]`);
          if (sel) Object.assign(sel, { value: String(nova), className: 'fase-' + nova });
        }
        dashboard();
      }
      // Quem ficou de fora foi mudado por outra pessoa: mostra a etapa atual.
      const ficaram = lista.filter((o) => o.etapa !== nova && !feitos.has(o.id)).map((o) => o.id),
        sumiram = [],
        jaEstavam = []; // a mudança tinha chegado, só a resposta se perdeu; ou alguém fez a mesma
      for (let n = 0; !falha && n < ficaram.length; n += 100) {
        const bloco = ficaram.slice(n, n + 100),
          { data, error } = await sb.from('pedidos').select(CAMPOS_ETAPA).in('id', bloco);
        if (!error) sumiram.push(...bloco.filter((id) => !data?.some((o) => o.id === id)));
        for (const linha of data || []) {
          const na = orders().find((o) => o.id === linha.id) || selecao.get(linha.id);
          if (na) gravou(na, linha, linha.etapa);
          if (linha.etapa === nova) jaEstavam.push(linha.id);
        }
        aoMudarEtapa?.((data || []).map((o) => o.id));
      }
      return { feitos, falha, sumiram, jaEstavam };
    }
    $('aplicarEtapa').onclick = async () => {
      const lista = [...selecao.values()],
        nova = Number($('loteEtapa').value),
        nomeEtapa = Pedidos.estados[nova],
        atual = estado();
      const mudam = lista.filter((o) => o.etapa !== nova),
        voltam = mudam.filter((o) => o.etapa > nova).length;
      if (!mudam.length) return Mov.aviso('Os pedidos marcados já estão em "' + nomeEtapa + '".', 'warn');
      if (
        !(await Mov.confirmar(
          `Mudar ${plural(mudam.length, 'pedido', 'pedidos')} para "${nomeEtapa}"?` + (voltam ? `\n${plural(voltam, 'pedido volta', 'pedidos voltam')} para uma etapa anterior.` : ''),
          { ok: 'Mudar etapa' }
        )) ||
        estado() !== atual
      )
        return;
      Mov.ocupado($('aplicarEtapa'), true);
      const { feitos, falha, sumiram, jaEstavam } = await mudarVarios(mudam, nova);
      Mov.ocupado($('aplicarEtapa'), false);
      if (estado() !== atual) return;
      const nomes = (ids) => ids.slice(0, 3).map(numero).join(', ') + (ids.length > 3 ? ` e mais ${ids.length - 3}` : '');
      const outros = mudam.map((o) => o.id).filter((id) => !feitos.has(id) && !sumiram.includes(id) && !jaEstavam.includes(id)),
        ficaram = outros.length + sumiram.length;
      for (const id of sumiram) selecao.delete(id);
      if (feitos.size || jaEstavam.length) {
        for (const c of $('pdLista').querySelectorAll('input[data-sel]')) c.checked = false;
        limparSelecao();
      } else atualizar();
      const texto = [
        feitos.size ? `${plural(feitos.size, 'pedido', 'pedidos')} em "${nomeEtapa}".` : !jaEstavam.length && 'Nenhum pedido mudou.',
        jaEstavam.length && plural(jaEstavam.length, 'pedido já estava', 'pedidos já estavam') + ` em "${nomeEtapa}".`,
        sumiram.length && plural(sumiram.length, 'pedido já tinha sido excluído', 'pedidos já tinham sido excluídos') + `: ${nomes(sumiram)}.`,
        outros.length && (falha ? `Sem resposta sobre ${plural(outros.length, 'pedido', 'pedidos')}. Verifique a conexão e confira a etapa.` : `Outra pessoa já tinha alterado ${plural(outros.length, 'pedido', 'pedidos')}: ${nomes(outros)}.`),
      ]
        .filter(Boolean)
        .join(' ');
      // Só diz que voltou o que o servidor confirmou.
      const desfazer = async (lista = feitos) => {
        const faltam = new Map(lista);
        let caiu = false;
        for (const antiga of new Set(lista.values())) {
          const r = await mudarVarios([...lista].filter(([, e]) => e === antiga).map(([id]) => ({ id, etapa: nova })), antiga);
          for (const id of [...r.feitos.keys(), ...r.jaEstavam]) faltam.delete(id);
          caiu ||= r.falha;
        }
        if (estado() !== atual) return;
        const voltaram = lista.size - faltam.size,
          ids = [...faltam.keys()];
        if (!ids.length) return Mov.aviso('Etapa anterior de volta.');
        Mov.aviso(
          (voltaram ? `${plural(voltaram, 'pedido voltou', 'pedidos voltaram')} à etapa anterior. ` : 'A etapa não voltou. ') +
            (caiu ? `${plural(ids.length, 'pedido continua', 'pedidos continuam')} em "${nomeEtapa}" até onde sabemos. Verifique a conexão.` : `Outra pessoa já tinha alterado ${plural(ids.length, 'pedido', 'pedidos')}: ${nomes(ids)}.`),
          caiu ? 'err' : 'warn',
          caiu ? { acao: () => desfazer(faltam), rotulo: 'Tentar de novo' } : {}
        );
      };
      Mov.aviso(texto, ficaram ? 'warn' : 'ok', feitos.size ? { acao: () => desfazer(), rotulo: 'Desfazer' } : {});
    };
    // Pedido excluído ou que saiu da lista: deixa de contar na seleção.
    function tirar(id) {
      selecao.delete(id);
      invalidar();
      atualizar();
    }
    function limparSelecao() {
      selecao.clear();
      atualizar();
    }
    $('pdLista').onchange = async (e) => {
      const b = e.target,
        { sel, etapa } = b.dataset;
      const o = orders().find((x) => x.id === (sel || etapa));
      if (!o) return;
      if (sel) {
        if (b.checked) selecao.set(sel, o);
        else selecao.delete(sel);
        atualizar();
        return;
      }
      const atual = estado();
      b.disabled = true;
      Mov.ocupado(b, true);
      const falha = await mudarEtapa(o, Number(b.value));
      b.disabled = false;
      Mov.ocupado(b, false);
      if (estado() !== atual) return;
      b.value = o.etapa;
      b.className = 'fase-' + o.etapa;
      Mov.aviso(falha || 'Pedido ' + numero(o.id) + ' agora está em "' + Pedidos.estados[o.etapa] + '".', falha ? 'err' : 'ok');
    };
    function marcarPeriodo(dias) {
      $('rapidos')
        .querySelectorAll('[data-dias]')
        .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.dias === dias)));
    }
    $('pdLimpar').addEventListener('click', () => marcarPeriodo());
    for (const id of ['pdDe', 'pdAte']) $(id).addEventListener('change', () => marcarPeriodo());
    $('rapidos').onclick = (e) => {
      const n = e.target.dataset.dias;
      if (n == null) return;
      marcarPeriodo(n);
      const dia = (delta) => new Date(Date.now() - 10800000 + delta * 86400000).toISOString().slice(0, 10);
      $('pdDe').value = dia(n < 0 ? -1 : Math.min(0, 1 - n));
      $('pdAte').value = dia(n < 0 ? -1 : 0);
      renderPedidos(false);
    };
    let pessoas;
    async function dashboard(users = pessoas) {
      pessoas = users;
      const t = ++token;
      const { data: d, error } = await sb.rpc('resumo_compras');
      if (t !== token) return;
      if (error || !d) {
        $('metricas').textContent = 'Indicadores indisponíveis.';
        return;
      }
      // Servidor antigo não informa metros nem itens a conferir: a linha não aparece.
      const cards = [
        [d.hoje, 'Pedidos hoje', 'hoje'],
        [d.pendentes, 'Em aberto', 'abertos'],
        d.a_conferir > 0 && [d.a_conferir, 'Itens a conferir', 'conferir'],
        [estado().aguardando, 'Cadastros aguardando', 'aguardando'],
      ].filter(Boolean);
      const inteiro = (n) => Number(n || 0).toLocaleString('pt-BR');
      const grafico = (titulo, lista, valor, mostra) => {
        const max = Math.max(1, ...(lista || []).map(valor));
        return (
          '<section><h3>' +
          titulo +
          '</h3>' +
          ((lista || [])
            .map((x) => '<div>' + esc(/^\d{4}-\d\d$/.test(x.nome) ? x.nome.slice(5) + '/' + x.nome.slice(0, 4) : String(x.nome || 'Sem nome').replace(/ ~[0-9a-z]{4}$/, '')) + ' · ' + mostra(x) + '<progress value="' + valor(x) + '" max="' + max + '"></progress></div>')
            .join('') || '<p class="mute">Nada neste período.</p>') +
          '</section>'
        );
      };
      const ativos = users?.filter((p) => p.ativo && !p.voce && p.tipo === 'pessoa').length;
      const celula = (v, texto = inteiro) => '<td class="n">' + (Number(v) ? texto(v) : '<span class="mute">0</span>') + '</td>';
      const categorias = d.categorias
        ? '<section class="razao-grupo"><div class="razao-cab"><h3>Por categoria, 30 dias</h3></div><div class="rolagem"><table class="razao"><thead><tr><th scope="col">Categoria</th><th scope="col" class="n">Pedidos</th><th scope="col" class="n">Peças</th><th scope="col" class="n">Cortado</th></tr></thead><tbody>' +
          d.categorias.map((c) => '<tr><th scope="row">' + esc(Itens.nomeCategoria(c.categoria)) + '</th>' + celula(c.pedidos) + celula(c.pecas) + celula(c.mm, (v) => Itens.metros(v)) + '</tr>').join('') +
          '</tbody></table></div></section>'
        : '';
      const consumoAberto = $('metricas').querySelector('details')?.open;
      $('metricas').innerHTML =
        '<div class="numeros">' +
        cards.map(([v, k, a]) => '<button type="button" data-kpi="' + a + '"><b data-n="' + esc(v) + '"></b>' + k + '</button>').join('') +
        '</div><details class="consumo"' +
        (consumoAberto ? ' open' : '') +
        '><summary>Consumo: ' +
        inteiro(d.pecas) +
        ' peças' +
        (d.mm ? ' e ' + Itens.metros(d.mm) + ' de mangueira' : '') +
        ' em 30 dias</summary>' +
        categorias +
        '<div class="graficos">' +
        grafico('Peças mais pedidas, 30 dias', d.produtos, (x) => x.valor, (x) => inteiro(x.valor) + (x.categoria ? ' <small class="mute">' + esc(Itens.nomeCategoria(x.categoria)) + '</small>' : '')) +
        (d.mangueiras ? grafico('Mangueira mais pedida, 30 dias', d.mangueiras, (x) => x.mm, (x) => Itens.metros(x.mm) + ' em ' + plural(x.cortes, 'corte', 'cortes')) : '') +
        grafico('Peças por mês', d.meses, (x) => x.valor, (x) => inteiro(x.valor)) +
        (d.mangueiras ? grafico('Metros de mangueira por mês', d.meses?.filter((x) => x.mm), (x) => x.mm, (x) => Itens.metros(x.mm)) : '') +
        grafico('Pedidos por funcionário, 30 dias', d.pessoas, (x) => x.valor, (x) => inteiro(x.valor)) +
        '</div>' +
        (ativos == null ? '' : '<p class="mute">' + plural(ativos, 'funcionário ativo', 'funcionários ativos') + '.</p>') +
        '</details>';
      $('metricas').querySelectorAll('[data-n]').forEach((b) => Mov.numero(b, b.dataset.n, 'kpi' + b.parentNode.dataset.kpi));
      contarEtapas(t);
      $('metricas').onclick = (e) => {
        const k = e.target.closest('[data-kpi]')?.dataset.kpi;
        if (!k) return;
        if (k === 'hoje') $('rapidos').querySelector('[data-dias="0"]')?.click();
        else if (k === 'abertos' || k === 'conferir') {
          $('pdEtapa').value = 'abertos';
          if (k === 'conferir') $('pdBusca').value = 'a conferir';
          renderPedidos(false);
        } else if (k === 'aguardando') {
          if (renderAdmin) renderAdmin();
          else document.querySelector('[data-ir-admin]')?.click();
        }
      };
    }
    // Quantos pedidos há em cada etapa aberta (mostrado nas abas).
    async function contarEtapas(t) {
      const { data, error } = await sb.from('pedidos').select('etapa').lt('etapa', 4).limit(1000);
      if (t !== token) return;
      const ok = !error && data;
      // Acima de 1000 abertos a lista vem cortada: pede só a contagem de cada etapa.
      const contas = !ok || data.length < 1000 ? null : await Promise.all([0, 1, 2, 3].map((e) => sb.from('pedidos').select('id', { count: 'exact', head: true }).eq('etapa', e)));
      if (t !== token) return;
      const na = (e) => (contas ? contas[e].count || 0 : data.filter((o) => o.etapa === e).length);
      for (const b of $('pdEtapas').querySelectorAll('[data-et]')) {
        const v = b.dataset.et,
          s = b.querySelector('small');
        if (v === '' || v === '4') continue;
        if (ok) Mov.numero(s, v === 'abertos' ? [0, 1, 2, 3].reduce((soma, e) => soma + na(e), 0) : na(Number(v)), 'aba' + v);
        else s.textContent = '';
      }
      Mov.marcador($('pdEtapas'), '[aria-pressed="true"]');
    }
    async function notificar() {
      const atual = estado();
      if (!atual?.ativo || !navigator.onLine) return;
      const { data, error } = await sb
        .from('pedidos')
        .select('id,etapa,criado_em,editado_em')
        .order('editado_em', { ascending: false, nullsFirst: false })
        .limit(50);
      if (error || atual !== estado()) return;
      const novos = await sb
        .from('pedidos')
        .select('id,etapa,criado_em')
        .order('criado_em', { ascending: false })
        .limit(30);
      if (novos.error || atual !== estado()) return;
      // Pedido novo, editado ou excluído em outro aparelho: a lista e a ficha abertas se atualizam.
      const agora = JSON.stringify([data.map((o) => [o.id, o.editado_em, o.etapa]), novos.data.map((o) => o.id)]);
      if (marcas && marcas !== agora) {
        invalidar();
        aoNovidade?.();
      }
      marcas = agora;
      const mapa = new Map([...data, ...novos.data].map((o) => [o.id, o.etapa]));
      // Novo é o que foi feito depois do mais recente já visto: excluir ou editar traz pedidos antigos para a leitura, e eles não são novos.
      const data0 = maisNovo,
        chegou = new Set(novos.data.filter((o) => data0 !== null && !ultima?.has(o.id) && Date.parse(o.criado_em) > data0).map((o) => o.id));
      maisNovo = Math.max(maisNovo ?? 0, ...novos.data.map((o) => Date.parse(o.criado_em)));
      if (ultima) {
        const avisos = [];
        for (const [id, v] of mapa) {
          if (ultima.has(id) && ultima.get(id) !== v)
            avisos.push('Pedido ' + numero(id) + ': ' + Pedidos.estados[v]);
          else if (chegou.has(id) && atual.admin) avisos.push('Novo pedido ' + numero(id));
        }
        if (avisos.length) {
          invalidar();
          Mov.aviso(avisos.slice(0, 3).join('. ') + (avisos.length > 3 ? '. E mais ' + (avisos.length - 3) + '.' : '.'));
        }
      }
      ultima = mapa;
    }
    async function exportar(tipo, dados) {
      const atual = estado();
      try {
        await biblioteca();
        if (atual !== estado()) return;
        const nome = await Recursos.salvar(tipo, dados);
        Mov.aviso(nome ? 'Arquivo salvo em Downloads: ' + nome + '.' : tipo === 'excel' ? 'Planilha pronta.' : 'PDF pronto.');
      } catch (e) {
        erro('exportação');
        Mov.aviso('Não foi possível gerar o arquivo. Tente de novo.', 'err');
      }
    }
    async function copiar(botao, texto) {
      try {
        await navigator.clipboard.writeText(texto);
        Mov.copiado(botao);
        return true;
      } catch {
        return false;
      }
    }
    for (const tipo of ['excel', 'pdf'])
      $(tipo).onclick = async () => {
        Mov.ocupado($(tipo), true);
        const lista = await escolhidos();
        if (lista && !lista.length) Mov.aviso('Nenhum pedido no filtro.', 'warn');
        else if (lista) await exportar(tipo, lista);
        Mov.ocupado($(tipo), false);
      };
    /* ---------- compra consolidada ---------- */
    const numeros = (ids = []) => ids.slice(0, 3).map(numero).join(', ') + (ids.length > 3 ? ' e mais ' + (ids.length - 3) : '');
    function tabela(g) {
      const metros = g.id === 'corte',
        un = (n) => (metros ? (n === 1 ? 'corte' : 'cortes') : ['montada', 'vedacoes'].includes(g.id) ? (n === 1 ? 'peça' : 'peças') : 'un.');
      const celulas = (qtd, mm) => '<td class="n">' + qtd + ' <span class="un">' + un(qtd) + '</span></td>' + (metros ? '<td class="n">' + esc(Itens.metros(mm)).replace(' m', ' <span class="un">m</span>') + '</td>' : '');
      const linha = (i) => {
        const c = i.categoria,
          eng = c === 'engates' || (!i.esp && i.cod);
        const nome = eng ? (i.ref ? 'Ref. ' + i.ref : 'Cód. ' + (i.cod || i.forn)) : Itens.nome(c, i);
        const det = [
          eng && i.ref && i.cod && 'Cód. ' + i.cod,
          metros && i.esp?.comp_mm && 'corte de ' + Itens.metros(i.esp.comp_mm),
          g.id === 'montada' && 'comprimento ' + Itens.metros(i.esp.comp_mm),
          Itens.detalhe(c, i),
          i.esp?.duvida && 'dúvida: ' + i.esp.duvida,
        ].filter(Boolean);
        // No celular a coluna Pedidos não cabe: os números vão para baixo do item.
        return '<tr><th scope="row"><b class="cod">' + Itens.tela(nome) + '</b><small>' + Itens.tela(det.join(' · ')) + '</small><small class="so-estreito">Pedidos: ' + esc(numeros(i.pedidos)) + '</small></th>' + celulas(i.qtd, metros ? i.qtd * (i.esp?.comp_mm || 0) : 0) + '<td class="so-largo">' + esc(numeros(i.pedidos)) + '</td></tr>';
      };
      const total = metros ? celulas(g.totais.cortes, g.totais.mm) : celulas(g.totais.pecas);
      return (
        '<div class="razao-cab"><h3>' +
        g.titulo +
        '</h3><p>' +
        plural(g.linhas.length, 'linha', 'linhas') +
        ' · ' +
        g.totais.texto +
        '</p></div><div class="rolagem"><table class="razao"><thead><tr><th scope="col">Item</th><th scope="col" class="n">Quantidade</th>' +
        (metros ? '<th scope="col" class="n">Metros</th>' : '') +
        '<th scope="col" class="so-largo">Pedidos</th></tr></thead><tbody>' +
        g.linhas.map(linha).join('') +
        '</tbody><tfoot><tr><th scope="row">Total</th>' +
        total +
        '<td class="so-largo"></td></tr></tfoot></table></div>'
      );
    }
    function mostrarCompra(lista, aviso = '') {
      const c = compra(lista),
        adiantados = lista.filter((o) => o.etapa >= 2).length,
        vazio = !c.grupos.length;
      abrir(
        'Compra de ' + plural(c.pedidos, 'pedido', 'pedidos'),
        (aviso ? '<p class="msg warn" role="status">' + esc(aviso) + '</p>' : '') +
          (adiantados ? '<p class="msg warn">' + plural(adiantados, 'pedido já passou', 'pedidos já passaram') + ' de "Em análise". Confira para não comprar duas vezes.</p>' : '') +
          (vazio ? '<div class="vazio"><b>Nada confirmado para comprar</b><p>Todos os itens marcados estão a conferir.</p></div>' : c.grupos.map((g) => '<section class="razao-grupo">' + tabela(g) + '</section>').join('')) +
          (c.conferir.length
            ? '<section class="razao-grupo conferir"><h3>A conferir antes de comprar</h3><p>Estes itens não entram no texto, na mensagem nem no PDF do fornecedor.</p>' +
              c.conferir.map((g) => '<div class="razao-grupo">' + tabela(g) + '</div>').join('') +
              '<button type="button" id="copiarConferir">Copiar lista a conferir</button></section>'
            : '') +
          (vazio ? '' : '<details id="textoGrupo"><summary>Texto para o fornecedor</summary><pre>' + Itens.tela(textoCompra(c)) + '</pre></details>') +
          '<div class="painel-acoes"><button class="pri" id="copiarGrupo"' +
          (vazio ? ' disabled' : '') +
          '>Copiar compra</button><button id="waGrupo"' +
          (vazio ? ' disabled' : '') +
          '>WhatsApp</button><button id="xlsxGrupo">Excel</button><button id="pdfGrupo"' +
          (vazio ? ' disabled' : '') +
          '>PDF</button></div>'
      );
      const manual = () => {
        $('textoGrupo').open = true;
        Mov.aviso('Não foi possível copiar sozinho. Selecione o texto e copie.', 'warn');
      };
      $('copiarGrupo').onclick = async () => (await copiar($('copiarGrupo'), textoCompra(c))) || manual();
      if (c.conferir.length) $('copiarConferir').onclick = async () => (await copiar($('copiarConferir'), textoConferir(c))) || Mov.aviso('Não foi possível copiar.', 'err');
      $('waGrupo').onclick = () => {
        const t = textoCompra(c);
        if (t.length > 6000) return Mov.aviso('A compra não cabe em uma mensagem do WhatsApp. Copie o texto ou envie o PDF.', 'warn');
        window.abrirExterno('https://wa.me/?text=' + encodeURIComponent(t));
      };
      $('xlsxGrupo').onclick = () => exportar('excel', c);
      $('pdfGrupo').onclick = () => exportar('pdf', c);
    }
    // Abre na hora com o que está marcado e confere no servidor se algum pedido mudou depois.
    $('agrupar').onclick = async () => {
      const lista = [...selecao.values()];
      if (!lista.length) return;
      mostrarCompra(lista);
      const esperado = pedirPainel();
      const { data, error, sumiram, mudaram } = await reler(lista);
      if (!esperado() || !$('painel').open) return;
      if (error) return mostrarCompra(lista, 'Sem conexão para conferir se os pedidos mudaram depois de marcados.');
      if (!sumiram && !mudaram) return;
      if (!data.length) return abrir('Compra', '<div class="vazio"><b>Os pedidos marcados foram excluídos</b><p>Atualize a lista e marque de novo.</p></div>');
      mostrarCompra(data, [mudaram && plural(mudaram, 'pedido mudou', 'pedidos mudaram') + ' depois de marcado. As quantidades já são as atuais.', sumiram && plural(sumiram, 'pedido foi excluído', 'pedidos foram excluídos') + ' e saiu da compra.'].filter(Boolean).join(' '));
    };

    /* ---------- estoque ----------
       Peças em "estoque"; mangueira em "estoque_mangueiras", sempre em milímetros inteiros. */
    const CAT_ESTOQUE = [
      ['terminais', 'Terminais'],
      ['mangueiras', 'Mangueiras'],
      ['vedacoes', 'Gaxetas e raspadores'],
      ['engates', 'Engates / Pinos'],
    ];
    // Devolve se a janela ainda é esperada: mesma conta, mesma tela e nada mais aberto ou pedido desde então.
    const pedirPainel = () => {
      const atual = estado(),
        vez = ++vezPainel;
      return () => estado() === atual && vez === vezPainel && !$('v-pedidos')?.classList.contains('hide');
    };
    async function abrirEstoque(aviso = '', tipo = 'ok') {
      const atual = estado(),
        esperado = pedirPainel();
      const [a, b] = await Promise.all([
        sb.from('estoque').select('*').order('fornecedor').order('codigo'),
        sb.from('estoque_mangueiras').select('*').order('fornecedor').order('codigo'),
      ]);
      // O resultado de quem salvou ou removeu nunca se perde: se a janela já não está aqui, sai em um aviso.
      if (aviso && estado() === atual && (!esperado() || !$('painel').open || a.error)) return Mov.aviso(aviso, tipo);
      if (!esperado()) return;
      if (a.error) return Mov.aviso('Não foi possível carregar o estoque. Verifique a conexão.', 'err');
      const itens = [
        ...a.data,
        ...(b.error ? [] : b.data).filter((p) => Number.isInteger(p.saldo_mm)).map((p) => ({ categoria: 'mangueiras', codigo: p.codigo, fornecedor: p.fornecedor, saldo: p.saldo_mm, minimo: p.minimo_mm })),
      ].map((p) => ({ ...p, repor: Math.max(0, p.minimo - p.saldo) }));
      const emMetros = (cat) => cat === 'mangueiras';
      const mostra = (cat, n) => (emMetros(cat) ? Itens.metros(n) : n + ' un.');
      const cats = CAT_ESTOQUE.filter(([c]) => !(emMetros(c) && b.error));
      abrir(
        'Estoque e reposição',
        `<details id="saldoCaixa"${itens.length ? '' : ' open'}><summary>Adicionar item ou mudar saldo</summary>
      <p class="mute">Informe o que há na prateleira depois de cada entrada ou saída. Os pedidos não descontam o estoque sozinhos.</p>
      <form id="saldoForm" novalidate>
      <label>Categoria<select name="categoria">${cats.map(([c, n]) => `<option value="${c}">${n}</option>`).join('')}</select></label>
      <label>Código ou referência<input name="codigo" required maxlength="40" autocomplete="off" autocapitalize="characters"></label>
      <label>Fornecedor<input name="fornecedor" required maxlength="100" autocomplete="off"></label>
      <div class="row"><label><span data-un="Saldo">Saldo</span><input name="saldo" required autocomplete="off"></label><label><span data-un="Mínimo">Mínimo</span><input name="minimo" required autocomplete="off"></label></div>
      <div id="saldoMsg" class="msg" role="alert"></div>
      <div class="row"><button class="pri">Salvar saldo</button><button type="button" class="perigo" id="saldoRemover" hidden>Remover do estoque</button></div></form></details>
      <div class="est-filtros">
        <input id="estBusca" type="search" placeholder="Código ou fornecedor" aria-label="Buscar no estoque">
        <label class="chk"><input type="checkbox" id="estRepor"> Só o que falta repor</label>
        <button type="button" id="estCopiar">Copiar reposição</button>
      </div>
      <div id="estMsg" class="msg" aria-live="polite"></div>
      <div id="estLista"></div>`
      );
      const form = $('saldoForm'),
        campo = (n) => form.elements.namedItem(n),
        naTela = () => form.isConnected && $('painel').open,
        dizer = (id, t, k = 'err') => {
          if (!naTela()) return Mov.aviso(t, k);
          $(id).className = 'msg ' + k;
          $(id).textContent = t;
        };
      if (aviso) dizer('estMsg', aviso, tipo);
      const concluir = (t, k) => (naTela() ? abrirEstoque(t, k) : Mov.aviso(t, k));
      const unidade = () => {
        const m = emMetros(campo('categoria').value);
        for (const x of form.querySelectorAll('[data-un]')) x.textContent = x.dataset.un + (m ? ' em metros' : ' em peças');
        for (const n of ['saldo', 'minimo']) campo(n).inputMode = m ? 'decimal' : 'numeric';
      };
      campo('categoria').onchange = unidade;
      unidade();
      const visiveis = () => {
        const termos = norm($('estBusca').value).trim().split(/\s+/).filter(Boolean);
        return itens.filter((p) => (!$('estRepor').checked || p.repor > 0) && termos.every((t) => norm([p.fornecedor, p.codigo, Itens.nomeCategoria(p.categoria)].join(' ')).includes(t)));
      };
      const desenhar = () => {
        const lista = visiveis();
        $('estLista').innerHTML =
          CAT_ESTOQUE.map(([c, nome]) => {
            const l = lista.filter((p) => p.categoria === c),
              falta = l.filter((p) => p.repor > 0).length;
            if (!l.length) return '';
            return (
              `<section class="razao-grupo"><div class="razao-cab"><h3>${nome}</h3><p>${plural(l.length, 'item', 'itens')}${falta ? ', ' + falta + ' para repor' : ''}</p></div>
            <div class="rolagem"><table class="razao"><thead><tr><th scope="col">Item</th><th scope="col" class="n">Saldo</th><th scope="col" class="n">Repor</th></tr></thead><tbody>` +
              l
                .map((p) => {
                  const n = itens.indexOf(p);
                  return `<tr class="${p.repor ? 'falta' : ''}"><th scope="row"><button type="button" class="link cod" data-saldo="${n}" aria-label="Mudar saldo de ${esc(p.codigo)}">${esc(p.codigo)}</button><small>${esc(p.fornecedor)}, mínimo <span class="nq">${mostra(c, p.minimo)}</span></small></th><td class="n">${mostra(c, p.saldo)}</td><td class="n">${p.repor ? mostra(c, p.repor) : 'nada'}</td></tr>`;
                })
                .join('') +
              '</tbody></table></div></section>'
            );
          }).join('') || `<div class="vazio"><b>Nenhum item encontrado</b><p>${itens.length ? 'Mude a busca ou o filtro.' : 'Adicione o primeiro item acima.'}</p></div>`;
      };
      desenhar();
      $('estBusca').oninput = desenhar;
      $('estRepor').onchange = desenhar;
      // Copia o que está na tela: a busca e o filtro valem.
      $('estCopiar').onclick = async () => {
        const repor = visiveis().filter((p) => p.repor > 0);
        if (!repor.length) return dizer('estMsg', 'Nenhum item da lista precisa de reposição.', 'ok');
        const txt = 'Reposição de estoque, ' + new Date().toLocaleDateString('pt-BR') + '\n\n' + repor.map((p) => `${p.fornecedor}, ${p.codigo} (${Itens.nomeCategoria(p.categoria)}): repor ${mostra(p.categoria, p.repor)}`).join('\n');
        if (await copiar($('estCopiar'), txt)) dizer('estMsg', plural(repor.length, 'item copiado', 'itens copiados') + '.', 'ok');
        else dizer('estMsg', 'Não foi possível copiar a lista.');
      };
      const tabelaDe = (cat) => (emMetros(cat) ? 'estoque_mangueiras' : 'estoque');
      const linhaDe = (p) => (emMetros(p.categoria) ? { codigo: p.codigo, fornecedor: p.fornecedor, saldo_mm: p.saldo, minimo_mm: p.minimo } : { categoria: p.categoria, codigo: p.codigo, fornecedor: p.fornecedor, saldo: p.saldo, minimo: p.minimo });
      const editando = (p) => {
        form.dataset.editando = p ? p.categoria + ' ' + p.codigo : '';
        $('saldoRemover').hidden = !p;
      };
      for (const n of ['categoria', 'codigo']) campo(n).addEventListener('input', () => editando(null));
      const onde = (q, p) => (emMetros(p.categoria) ? q.eq('codigo', p.codigo) : q.eq('categoria', p.categoria).eq('codigo', p.codigo));
      $('estLista').onclick = (e) => {
        const muda = itens[e.target.closest('[data-saldo]')?.dataset.saldo];
        if (!muda) return;
        campo('categoria').value = muda.categoria;
        unidade();
        for (const k of ['codigo', 'fornecedor']) campo(k).value = muda[k];
        for (const k of ['saldo', 'minimo']) campo(k).value = emMetros(muda.categoria) ? Itens.metros(muda[k]).replace(' m', '') : muda[k];
        editando(muda);
        $('saldoMsg').textContent = '';
        $('saldoCaixa').open = true;
        form.scrollIntoView({ block: 'nearest' });
        campo('saldo').select();
      };
      $('saldoRemover').onclick = async () => {
        const p = itens.find((x) => x.categoria + ' ' + x.codigo === form.dataset.editando);
        if (!p || !(await Mov.confirmar(`Remover ${p.codigo} do estoque?\n${p.fornecedor}, saldo ${mostra(p.categoria, p.saldo)}.`, { ok: 'Remover', perigo: true })) || estado() !== atual) return;
        const botao = form.querySelector('#saldoRemover');
        Mov.ocupado(botao, true);
        const { error } = await onde(sb.from(tabelaDe(p.categoria)).delete(), p);
        if (estado() !== atual) return;
        if (!error) return concluir(p.codigo + ' removido do estoque.');
        Mov.ocupado(botao, false);
        dizer('saldoMsg', error.code === '42501' ? 'O servidor ainda não permite remover itens do estoque. Avise quem cuida do servidor.' : `Não foi possível remover ${p.codigo}. Verifique a conexão.`);
      };
      const ler = (cat, txt) => {
        if (!emMetros(cat)) return /^\d{1,9}$/.test(txt.trim()) ? Number(txt) : null;
        return /^0+([.,]0+)?$/.test(txt.trim()) ? 0 : (Itens.lerComprimento(txt).mm ?? null);
      };
      form.onsubmit = async (e) => {
        e.preventDefault();
        const p = { categoria: campo('categoria').value, codigo: Itens.limpo(campo('codigo').value, 40).toUpperCase(), fornecedor: Itens.limpo(campo('fornecedor').value, 100) };
        const falta = !p.codigo ? ['codigo', 'Informe o código ou a referência.'] : !p.fornecedor ? ['fornecedor', 'Informe o fornecedor.'] : null;
        for (const k of ['saldo', 'minimo']) p[k] = ler(p.categoria, campo(k).value);
        const ruim = falta || (p.saldo == null ? ['saldo'] : p.minimo == null ? ['minimo'] : null);
        if (ruim) {
          dizer('saldoMsg', ruim[1] || (ruim[0] === 'saldo' ? 'Confira o saldo: ' : 'Confira o mínimo: ') + (emMetros(p.categoria) ? 'use metros, por exemplo 12,50.' : 'use um número inteiro de peças.'));
          return campo(ruim[0]).focus();
        }
        const existe = itens.find((x) => x.categoria === p.categoria && x.codigo === p.codigo);
        // Digitou como novo um código que já existe: mostra o saldo atual antes de trocar.
        if (existe && form.dataset.editando !== p.categoria + ' ' + p.codigo && !(await Mov.confirmar(`${p.codigo} já está no estoque.\n${existe.fornecedor}, saldo ${mostra(p.categoria, existe.saldo)}. Trocar para ${mostra(p.categoria, p.saldo)}?`, { ok: 'Trocar saldo' }))) return;
        if (estado() !== atual) return;
        const tab = sb.from(tabelaDe(p.categoria)),
          botao = form.querySelector('.pri');
        Mov.ocupado(botao, true);
        // Só troca se o saldo ainda é o que estava na tela.
        const { data, error } = await (existe ? onde(tab.update(linhaDe(p)), p).eq(emMetros(p.categoria) ? 'saldo_mm' : 'saldo', existe.saldo).select('codigo') : tab.insert(linhaDe(p)).select('codigo'));
        Mov.ocupado(botao, false);
        if (estado() !== atual) return;
        if (error?.code === '23505' || (!error && !data?.length)) return concluir('Outra pessoa mudou ' + p.codigo + ' agora há pouco. Nada foi trocado. Veja o saldo atual.', 'warn');
        if (error) return dizer('saldoMsg', error.code === '23514' ? 'O servidor ainda não aceita esta categoria no estoque.' : `Não foi possível salvar o saldo de ${p.codigo}. Verifique a conexão.`);
        concluir(p.codigo + ' salvo com saldo de ' + mostra(p.categoria, p.saldo).replace('un.', p.saldo === 1 ? 'peça' : 'peças') + '.');
      };
    }
    $('estoque').onclick = () => abrirEstoque();

    // Um pedido como está agora no servidor. data null: foi excluído. Servidor mudo não prende a tela.
    const umPedido = (id) => !navigator.onLine ? Promise.resolve({ error: true }) : Promise.race([sb.from('pedidos').select(COLUNAS).eq('id', id).maybeSingle(), new Promise((ok) => setTimeout(() => ok({ error: true }), 6000))]);
    const historico = (id) => sb.from('historico_pedido').select('*').eq('pedido', id).order('seq', { ascending: false }).limit(50);
    $('eventos').onclick = async () => {
      const atual = estado(),
        esperado = pedirPainel();
      let ultimo = null;
      const ler = () => {
        let q = sb.from('historico_pedido').select('*').order('seq', { ascending: false }).limit(50);
        return ultimo ? q.lt('seq', ultimo) : q;
      };
      const frases = (l) => l.map((t) => '<small>' + Itens.tela(t) + '</small>').join('');
      const bloco = (h) => {
        const l = mudancas(h);
        return (
          '<li><div class="itens-txt"><b class="cod">' + numero(h.pedido) + '</b> ' +
          esc((({ INSERT: 'criado', UPDATE: 'alterado', DELETE: 'excluído' })[h.acao] || h.acao) + (h.autor ? ' por ' + h.autor : '')) +
          frases(l.slice(0, 4)) +
          (l.length > 4 ? '<details><summary>Ver mais ' + (l.length - 4) + '</summary>' + frases(l.slice(4)) + '</details>' : '') +
          '</div><small class="un data">' + esc(fmtDate(h.momento)) + '</small></li>'
        );
      };
      const mais = async (botao) => {
        Mov.ocupado(botao, true);
        const { data, error } = await ler();
        Mov.ocupado(botao, false);
        if (ultimo ? estado() !== atual || !botao.isConnected : !esperado()) return;
        if (error) return Mov.aviso('Não foi possível carregar o histórico. Verifique a conexão.', 'err');
        if (!ultimo) abrir('Histórico de alterações', data.length ? '<ul class="itens" id="evLista"></ul><button type="button" id="evMais">Ver mais antigas</button>' : '<div class="vazio"><b>Nenhuma alteração ainda</b></div>');
        if (!data.length) return ultimo && ($('evMais').hidden = true);
        ultimo = data.at(-1).seq;
        $('evLista').insertAdjacentHTML('beforeend', data.map(bloco).join(''));
        $('evMais').hidden = data.length < 50;
        $('evMais').onclick = () => mais($('evMais'));
      };
      mais($('eventos'));
    };
    $('qualidade').onclick = async () => {
      const esperado = pedirPainel();
      const { data, error } = await sb.from('correcoes_leitura').select('*').order('seq', { ascending: false }).limit(50);
      if (!esperado()) return;
      let falhas = [];
      try {
        falhas = JSON.parse(localStorage.getItem('falhas') || '[]');
      } catch {}
      abrir(
        'Diagnóstico',
        '<h3>Leituras de foto corrigidas</h3>' +
          (error
            ? '<p>Não foi possível carregar.</p>'
            : data.map((i) => '<p>' + esc(i.sugerido) + ' foi corrigido para ' + esc(i.corrigido) + (i.confianca == null ? '' : ' (certeza de ' + Math.round(i.confianca * 100) + '%)') + '</p>').join('') || '<p>Nenhuma correção.</p>') +
          '<h3>Falhas neste aparelho</h3><pre>' +
          esc(Array.isArray(falhas) && falhas.length ? falhas.join('\n') : 'Nenhuma falha registrada') +
          '</pre>'
      );
    };
    return {
      pagina,
      etapa,
      caixa,
      abas,
      marcarPagina,
      atualizar,
      escolhidos,
      limparSelecao,
      tirar,
      dashboard,
      notificar,
      mudarEtapa,
      historico,
      reler: umPedido,
      mudancas,
      invalidar,
      reset() {
        token++;
        pessoas = null;
        ultima = maisNovo = null;
        marcas = '';
        invalidar();
        limparSelecao();
      },
    };
  }
  return { iniciar, abrir, ampliar, barras, erro, compra, textoCompra, textoConferir, mudancas };
})();
