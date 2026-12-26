'use strict';
window.Operacao = (() => {
  const el = (id) => document.getElementById(id);
  function abrir(titulo, html) {
    el('titulo').textContent = titulo;
    el('conteudo').innerHTML = html;
    if (!el('painel').open) el('painel').showModal();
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
        script.src = 'vendor/recursos.js';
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
  function iniciar({ sb, esc, $, estado, orders, renderPedidos, fmtDate }) {
    let ultima,
      token = 0;
    const selecao = new Map();
    $('fecharPainel').onclick = () => $('painel').close();
    const texto = (itens) =>
      itens
        .map((i) => i.qtd + ' × ' + i.forn + (i.cod ? ' / ' + i.cod : '') + ' · ' + (i.desc || ''))
        .join('\n');
    async function pagina(f, n) {
      let q = sb
        .from('pedidos')
        .select('id,user_id,autor_nome,categoria,itens,obs,criado_em,editado_em,editado_por,etapa', {
          count: 'exact',
        })
        .order('criado_em', { ascending: false })
        .order('id', { ascending: false });
      if (f.user) q = q.eq('user_id', f.user);
      if (f.de) q = q.gte('criado_em', f.de + 'T00:00:00-03:00');
      if (f.ate) {
        const fim = new Date(f.ate + 'T00:00:00-03:00');
        fim.setUTCDate(fim.getUTCDate() + 1);
        q = q.lt('criado_em', fim.toISOString());
      }
      const res = await q.range(n * 30, n * 30 + 29);
      if (res.error) erro('histórico de pedidos');
      return res;
    }
    function etapa(o, admin) {
      if (!admin)
        return '<strong class="etapa fase-' + o.etapa + '">' + Pedidos.estados[o.etapa] + '</strong>';
      return (
        '<label class="chk"><input type="checkbox" data-sel="' +
        esc(o.id) +
        '" ' +
        (selecao.has(o.id) ? 'checked' : '') +
        '> Selecionar</label><select class="fase-' +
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
    function atualizar() {
      $('selecionados').textContent = selecao.size
        ? selecao.size + (selecao.size === 1 ? ' selecionado' : ' selecionados')
        : '';
      $('agrupar').disabled = !selecao.size;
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
      const { error, data } = await sb
        .from('pedidos')
        .update({ etapa: Number(b.value) })
        .eq('id', etapa)
        .eq('etapa', o.etapa)
        .select('id');
      if (estado() !== atual) return;
      if (error || !data?.length) {
        b.disabled = false;
        b.value = o.etapa;
        $('pdMsg').textContent = 'Não foi possível mudar a etapa. Atualize os pedidos.';
        return;
      }
      o.etapa = Number(b.value);
      b.className = 'fase-' + o.etapa;
      b.disabled = false;
      $('pdMsg').textContent = 'Etapa atualizada.';
      dashboard();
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
      renderPedidos();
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
      const cards = [
        [d.hoje, 'Pedidos hoje'],
        [d.pecas, 'Peças em 30 dias'],
        [d.pendentes, 'Em aberto'],
        [
          users?.filter((p) => p.ativo && !p.voce && p.tipo === 'pessoa').length ?? '—',
          'Funcionários ativos',
        ],
        [estado().aguardando, 'Cadastros aguardando'],
      ];
      const grafico = (titulo, lista = []) =>
        '<section><h3>' +
        titulo +
        '</h3>' +
        ((lista || [])
          .map(
            (x) =>
              '<div>' +
              esc(x.nome) +
              ' · ' +
              x.valor +
              '<progress value="' +
              x.valor +
              '" max="' +
              Math.max(...lista.map((y) => y.valor)) +
              '"></progress></div>'
          )
          .join('') || 'Sem pedidos') +
        '</section>';
      $('metricas').innerHTML =
        '<div class="numeros">' +
        cards.map(([v, k]) => '<div><b>' + v + '</b>' + k + '</div>').join('') +
        '</div><details class="card"><summary>Consumo e pedidos</summary><div class="graficos">' +
        grafico('Mais solicitados · 30 dias', d.produtos) +
        grafico('Peças solicitadas por mês', d.meses) +
        grafico('Pedidos por funcionário · 30 dias', d.pessoas) +
        '</div></details>';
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
      const mapa = new Map([...data, ...novos.data].map((o) => [o.id, o.etapa]));
      if (ultima) {
        const avisos = [];
        for (const [id, v] of mapa) {
          if (ultima.has(id) && ultima.get(id) !== v)
            avisos.push(id.slice(0, 8) + ' · ' + Pedidos.estados[v]);
          else if (!ultima.has(id) && atual.admin) avisos.push('Novo pedido ' + id.slice(0, 8));
        }
        if (avisos.length) $('noticia').textContent = avisos.join(' | ');
      }
      ultima = mapa;
    }
    async function exportar(tipo, lista) {
      const atual = estado();
      try {
        if (!lista.length) throw Error('Selecione pedidos.');
        await biblioteca();
        if (atual !== estado()) return;
        await Recursos.salvar(tipo, lista);
      } catch (e) {
        alert('Falha na exportação. ' + e.message);
      }
    }
    for (const tipo of ['excel', 'pdf'])
      $(tipo).onclick = () => exportar(tipo, selecao.size ? [...selecao.values()] : orders());
    $('agrupar').onclick = () => {
      const itens = Pedidos.consolidar([...selecao.values()]);
      abrir(
        'Compra consolidada',
        '<p>' +
          selecao.size +
          ' pedidos · ' +
          itens.length +
          ' itens</p><pre>' +
          esc(texto(itens)) +
          '</pre><div class="row"><button id="copiarGrupo">Copiar</button><button id="xlsxGrupo">Excel</button><button id="pdfGrupo">PDF</button></div>'
      );
      $('copiarGrupo').onclick = async () => {
        try {
          await navigator.clipboard.writeText(texto(itens));
          $('copiarGrupo').textContent = 'Copiado';
        } catch {
          alert('Selecione e copie o texto.');
        }
      };
      $('xlsxGrupo').onclick = () => exportar('excel', [{ itens }]);
      $('pdfGrupo').onclick = () => exportar('pdf', [{ itens }]);
    };

    $('estoque').onclick = async () => {
      const atual = estado();
      const { data, error } = await sb.from('estoque').select('*').order('fornecedor').order('codigo');
      if (estado() !== atual) return;
      if (error) return alert('Falha ao carregar estoque.');
      abrir(
        'Estoque e reposição',
        `<p>Informe o saldo físico após cada entrada ou saída. A sugestão cobre a diferença até o mínimo.</p>
      <form id="saldoForm">
      <label>Categoria<select name="categoria"><option>terminais</option><option>engates</option></select></label>
      <label>Código do fornecedor<input name="codigo" required maxlength="40"></label>
      <label>Fornecedor<input name="fornecedor" required maxlength="100"></label>
      <div class="row"><label>Saldo<input name="saldo" type="number" min="0" required></label><label>Mínimo<input name="minimo" type="number" min="0" required></label></div>
      <button class="pri">Salvar saldo</button></form><h3>Itens por fornecedor</h3>` +
          data
            .map(
              (p, i) =>
                '<p><button data-saldo="' +
                i +
                '">' +
                esc(p.fornecedor) +
                ' · ' +
                esc(p.codigo) +
                ' (' +
                p.categoria +
                ')</button> ' +
                p.saldo +
                ' / ' +
                p.minimo +
                ' · <b>Repor ' +
                Math.max(0, p.minimo - p.saldo) +
                '</b></p>'
            )
            .join('')
      );
      const form = $('saldoForm');
      $('conteudo')
        .querySelectorAll('[data-saldo]')
        .forEach(
          (b) =>
            (b.onclick = () => {
              for (const [k, v] of Object.entries(data[b.dataset.saldo]))
                form.elements.namedItem(k).value = v;
              form.scrollIntoView();
            })
        );
      form.onsubmit = async (e) => {
        e.preventDefault();
        const p = Object.fromEntries(new FormData(form));
        p.codigo = p.codigo.trim().toUpperCase();
        p.fornecedor = p.fornecedor.trim();
        const { error } = await sb.from('estoque').upsert(p, { onConflict: 'categoria,codigo' });
        if (estado() !== atual) return;
        if (error) alert('Não foi possível atualizar o saldo.');
        else $('estoque').click();
      };
    };
    $('eventos').onclick = async () => {
      const atual = estado();
      const { data, error } = await sb
        .from('historico_pedido')
        .select('*')
        .order('seq', { ascending: false })
        .limit(100);
      if (estado() !== atual) return;
      if (error) return alert('Histórico indisponível.');
      const resumo = (o) =>
        o ? Pedidos.estados[o.etapa] + '\n' + texto(o.itens) + '\n' + (o.obs || '') : '—';
      abrir(
        'Últimas 100 alterações',
        data
          .map(
            (h) =>
              '<details><summary>' +
              esc(
                fmtDate(h.momento) +
                  ' · ' +
                  h.autor +
                  ' · ' +
                  h.pedido.slice(0, 8) +
                  ' · ' +
                  { INSERT: 'Criação', UPDATE: 'Alteração', DELETE: 'Exclusão' }[h.acao]
              ) +
              '</summary><b>Antes</b><pre>' +
              esc(resumo(h.antes)) +
              '</pre><b>Depois</b><pre>' +
              esc(resumo(h.depois)) +
              '</pre></details>'
          )
          .join('') || 'Sem alterações.'
      );
    };
    $('qualidade').onclick = async () => {
      const atual = estado();
      const { data, error } = await sb
        .from('correcoes_leitura')
        .select('*')
        .order('seq', { ascending: false })
        .limit(50);
      if (estado() !== atual) return;
      abrir(
        'Diagnóstico',
        '<h3>Correções de leitura recentes</h3>' +
          (error
            ? 'Indisponíveis'
            : data
                .map(
                  (i) =>
                    '<p>' +
                    esc(i.sugerido) +
                    ' → ' +
                    esc(i.corrigido) +
                    ' · ' +
                    Math.round(i.confianca * 100) +
                    '%</p>'
                )
                .join('') || 'Sem correções') +
          '<h3>Falhas neste aparelho</h3><pre>' +
          esc(JSON.parse(localStorage.getItem('falhas') || '[]').join('\n') || 'Sem falhas registradas') +
          '</pre>'
      );
    };
    return {
      pagina,
      etapa,
      limparSelecao,
      dashboard,
      notificar,
      reset() {
        token++;
        pessoas = null;
        ultima = null;
        limparSelecao();
      },
    };
  }
  return { iniciar, abrir, ampliar, barras, erro };
})();
