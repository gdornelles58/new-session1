'use strict';
window.Pedidos = (() => {
  function qtd(v) {
    return /^[1-9]\d{0,5}$/.test(String(v)) ? Number(v) : 0;
  }
  function consolidar(lista) {
    const mapa = new Map();
    for (const o of lista)
      for (const i of o.itens) {
        const chave = JSON.stringify([o.categoria, i.forn, i.cod || '']);
        if (!mapa.has(chave)) mapa.set(chave, { ...i, categoria: o.categoria, qtd: 0 });
        mapa.get(chave).qtd += Number(i.qtd);
      }
    return [...mapa.values()];
  }
  function validar(itens) {
    if (!itens.length || itens.length > 300) return 'Use de 1 a 300 itens por pedido.';
    const n = itens.findIndex((i) => !qtd(i.qtd));
    return n < 0 ? '' : 'Item ' + (n + 1) + ': use uma quantidade inteira de 1 a 999999.';
  }
  const estados = ['Solicitado', 'Em análise', 'Enviado ao fornecedor', 'Aguardando entrega', 'Recebido'];
  function data(d = new Date()) {
    return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }
  function fila(sb, uid, atual, aviso, feito) {
    const chave = 'dorneles:fila:' + uid;
    const erros = new Map();
    const ler = () => {
      try {
        const v = JSON.parse(localStorage.getItem(chave) || '[]');
        return Array.isArray(v) ? v : [];
      } catch {
        return [];
      }
    };
    let rodando = false;
    async function sincronizar() {
      if (rodando || !atual()) return;
      rodando = true;
      try {
        while (atual() && ler().length) {
          const item = ler()[0];
          if (!navigator.onLine) break;
          const { data, error } = await sb.rpc('registrar_pedido', item);
          if (!atual()) return;
          if (error || !data) {
            erros.set(item.p_chave, error?.message || 'Falha no envio');
            aviso(
              error?.code === 'PGRST202'
                ? 'Servidor precisa da migração 003. Envio pendente.'
                : 'Pedido pendente. Verifique a conexão e a liberação da conta.'
            );
            return;
          }
          erros.delete(item.p_chave);
          localStorage.setItem(chave, JSON.stringify(ler().filter((x) => x.p_chave !== item.p_chave)));
          feito(data);
        }
        if (atual()) aviso(ler().length ? 'Sem conexão. Pedido guardado neste aparelho.' : '');
      } catch {
        if (atual()) aviso('Falha ao sincronizar. Confira os envios pendentes.');
      } finally {
        rodando = false;
      }
    }
    function remover(p_chave) {
      erros.delete(p_chave);
      localStorage.setItem(chave, JSON.stringify(ler().filter((x) => x.p_chave !== p_chave)));
      if (atual()) aviso('');
    }
    function incluir(cat, itens, obs) {
      const erro = validar(itens);
      if (erro) throw Error(erro);
      const p = { p_usuario: uid, p_categoria: cat, p_itens: itens, p_obs: obs };
      const fila = ler();
      if (fila.some(({ p_chave, ...x }) => JSON.stringify(x) === JSON.stringify(p)))
        throw Error('Já existe um envio idêntico na fila.');
      p.p_chave = crypto.randomUUID();
      localStorage.setItem(chave, JSON.stringify([...fila, p]));
      return p.p_chave;
    }
    return { incluir, sincronizar, ler, remover, erro: (k) => erros.get(k) || '' };
  }
  return { qtd, validar, consolidar, estados, data, fila };
})();
