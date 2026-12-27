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
  function iniciar({ sb, esc, $, estado, orders, renderPedidos, renderAdmin, fmtDate }) {
    let ultima,
      token = 0;
    const selecao = new Map();
    const norm = (s) =>
      String(s ?? '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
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
      if (f.cat) q = q.eq('categoria', f.cat);
      if (f.etapa === 'abertos') q = q.lt('etapa', 4);
      else if (f.etapa !== '' && f.etapa != null) q = q.eq('etapa', Number(f.etapa));
      if (f.de) q = q.gte('criado_em', f.de + 'T00:00:00-03:00');
      if (f.ate) {
        const fim = new Date(f.ate + 'T00:00:00-03:00');
        fim.setUTCDate(fim.getUTCDate() + 1);
        q = q.lt('criado_em', fim.toISOString());
      }
      if (f.busca && f.busca.trim()) {
        const termos = norm(f.busca).trim().split(/\s+/).filter(Boolean);
        const res = await q.range(0, 499);
        if (res.error) {
          erro('histórico de pedidos');
          return res;
        }
        const filtrados = (res.data || []).filter((o) => {
          const alvo = norm(
            [
              o.id,
              o.id?.slice(0, 8),
              o.autor_nome,
              o.obs,
              o.categoria,
              ...(o.itens || []).flatMap((i) => [i.forn, i.nosso, i.cod, i.ref, i.desc, i.marca]),
            ]
              .filter(Boolean)
              .join(' ')
          );
          return termos.every((t) => alvo.includes(t));
        });
        return { data: filtrados.slice(n * 30, n * 30 + 30), error: null, count: filtrados.length };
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
      if ($('loteEtapa')) $('loteEtapa').disabled = !selecao.size;
      if ($('aplicarEtapa')) $('aplicarEtapa').disabled = !selecao.size;
    }
    if ($('aplicarEtapa')) {
      $('aplicarEtapa').onclick = async () => {
        const ids = [...selecao.keys()];
        if (!ids.length) return;
        const nova = Number($('loteEtapa').value);
        const nomeEtapa = Pedidos.estados[nova];
        if (!confirm(`Mudar ${ids.length} ${ids.length === 1 ? 'pedido' : 'pedidos'} para "${nomeEtapa}"?`)) return;
        const atual = estado();
        $('aplicarEtapa').disabled = true;
        const { error, data } = await sb.from('pedidos').update({ etapa: nova }).in('id', ids).select('id');
        if (estado() !== atual) return;
        if (error || !data?.length) {
          atualizar();
          $('pdMsg').className = 'msg err';
          $('pdMsg').textContent = 'Não foi possível atualizar a etapa dos pedidos selecionados.';
          return;
        }
        const atualizados = new Set(data.map((x) => x.id));
        for (const o of orders()) {
          if (!atualizados.has(o.id)) continue;
          o.etapa = nova;
          const sel = $('pdLista').querySelector(`select[data-etapa="${CSS.escape(o.id)}"]`);
          if (sel) {
            sel.value = String(nova);
            sel.className = 'fase-' + nova;
          }
        }
        $('pdLista').querySelectorAll('input[data-sel]').forEach((chk) => {
          chk.checked = false;
        });
        limparSelecao();
        $('pdMsg').className = 'msg ok';
        $('pdMsg').textContent = `${data.length} ${data.length === 1 ? 'pedido atualizado' : 'pedidos atualizados'} para "${nomeEtapa}".`;
        dashboard();
      };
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
      const cards = [
        [d.hoje, 'Pedidos hoje', 'hoje'],
        [d.pecas, 'Peças em 30 dias', ''],
        [d.pendentes, 'Em aberto', 'abertos'],
        [
          users?.filter((p) => p.ativo && !p.voce && p.tipo === 'pessoa').length ?? '—',
          'Funcionários ativos',
          '',
        ],
        [estado().aguardando, 'Cadastros aguardando', 'aguardando'],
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
        cards
          .map(([v, k, a]) =>
            a
              ? '<button type="button" class="kpi-btn" data-kpi="' + a + '"><b>' + v + '</b>' + k + '</button>'
              : '<div><b>' + v + '</b>' + k + '</div>'
          )
          .join('') +
        '</div><details class="card"><summary>Consumo e pedidos</summary><div class="graficos">' +
        grafico('Mais solicitados · 30 dias', d.produtos) +
        grafico('Peças solicitadas por mês', d.meses) +
        grafico('Pedidos por funcionário · 30 dias', d.pessoas) +
        '</div></details>';
      $('metricas').onclick = (e) => {
        const k = e.target.closest('[data-kpi]')?.dataset.kpi;
        if (!k) return;
        if (k === 'hoje') $('rapidos').querySelector('[data-dias="0"]')?.click();
        else if (k === 'abertos') {
          if ($('pdEtapa')) $('pdEtapa').value = 'abertos';
          renderPedidos(false);
        } else if (k === 'aguardando' && estado().aguardando > 0) {
          if (renderAdmin) renderAdmin();
          else document.querySelector('[data-ir-admin]')?.click();
        }
      };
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
      <button class="pri">Salvar saldo</button></form>
      <h3>Itens por fornecedor</h3>
      <div class="est-filtros">
        <input id="estBusca" type="search" placeholder="Filtrar por código ou fornecedor" aria-label="Filtrar estoque">
        <label class="chk"><input type="checkbox" id="estRepor"> Somente itens para repor</label>
        <button type="button" id="estCopiar">Copiar reposição</button>
      </div>
      <div id="estMsg" class="msg" aria-live="polite"></div>
      <div id="estLista"></div>`
      );
      const form = $('saldoForm');
      const estLista = $('estLista');
      const estMsg = $('estMsg');
      const desenharEstoque = () => {
        const termos = norm($('estBusca').value).trim().split(/\s+/).filter(Boolean);
        const soRepor = $('estRepor').checked;
        const filtrados = data
          .map((p, i) => ({ p, i, repor: Math.max(0, p.minimo - p.saldo) }))
          .filter(({ p, repor }) => {
            if (soRepor && repor <= 0) return false;
            if (!termos.length) return true;
            const alvo = norm([p.fornecedor, p.codigo, p.categoria].join(' '));
            return termos.every((t) => alvo.includes(t));
          });
        estLista.innerHTML = filtrados.length
          ? filtrados
              .map(
                ({ p, i, repor }) =>
                  '<p class="est-item"><button type="button" data-saldo="' +
                  i +
                  '">' +
                  esc(p.fornecedor) +
                  ' · ' +
                  esc(p.codigo) +
                  ' (' +
                  esc(p.categoria) +
                  ')</button> <span>' +
                  p.saldo +
                  ' / ' +
                  p.minimo +
                  ' · <b>' +
                  (repor > 0 ? 'Repor ' + repor : 'OK') +
                  '</b></span> <button type="button" class="mini perigo" data-del-est="' +
                  i +
                  '">Remover</button></p>'
              )
              .join('')
          : '<p class="mute">Nenhum item encontrado.</p>';
      };
      desenharEstoque();
      $('estBusca').oninput = desenharEstoque;
      $('estRepor').onchange = desenharEstoque;
      $('estCopiar').onclick = async () => {
        const repor = data.filter((p) => p.minimo > p.saldo);
        if (!repor.length) {
          estMsg.className = 'msg ok';
          estMsg.textContent = 'Nenhum item precisa de reposição.';
          return;
        }
        const txt =
          'LISTA DE REPOSIÇÃO DE ESTOQUE\n\n' +
          repor
            .map(
              (p) =>
                `${p.fornecedor} · ${p.codigo} (${p.categoria}): repor ${p.minimo - p.saldo} un. (saldo ${p.saldo}/${p.minimo})`
            )
            .join('\n');
        try {
          await navigator.clipboard.writeText(txt);
          estMsg.className = 'msg ok';
          estMsg.textContent = `Lista de reposição copiada (${repor.length} ${repor.length === 1 ? 'item' : 'itens'}).`;
        } catch {
          estMsg.className = 'msg err';
          estMsg.textContent = 'Não foi possível copiar a lista.';
        }
      };
      estLista.onclick = async (e) => {
        const editBtn = e.target.closest('[data-saldo]');
        if (editBtn) {
          const item = data[editBtn.dataset.saldo];
          if (item) {
            for (const [k, v] of Object.entries(item)) {
              const c = form.elements.namedItem(k);
              if (c) c.value = v;
            }
            form.scrollIntoView();
          }
          return;
        }
        const delBtn = e.target.closest('[data-del-est]');
        if (!delBtn) return;
        const p = data[delBtn.dataset.delEst];
        if (!p || !confirm(`Remover ${p.fornecedor} · ${p.codigo} (${p.categoria}) do estoque?`)) return;
        delBtn.disabled = true;
        const { error: delErr } = await sb
          .from('estoque')
          .delete()
          .eq('categoria', p.categoria)
          .eq('codigo', p.codigo);
        if (estado() !== atual) return;
        if (delErr) {
          delBtn.disabled = false;
          estMsg.className = 'msg err';
          estMsg.textContent =
            delErr.code === '42501' || /permission|policy/i.test(delErr.message || '')
              ? 'Servidor precisa da migração 004 (supabase/migrations/004_melhorias_operacao.sql) para excluir itens do estoque.'
              : 'Não foi possível remover o item.';
          return;
        }
        $('estoque').click();
      };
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
