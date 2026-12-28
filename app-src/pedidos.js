'use strict';
window.Pedidos = (() => {
  function qtd(v) {
    return /^[1-9]\d{0,5}$/.test(String(v)) ? Number(v) : 0;
  }
  // Só soma o que é a mesma compra (Itens.chave). Com pedidos de verdade, guarda de onde veio cada linha.
  function consolidar(lista) {
    const mapa = new Map();
    for (const o of lista)
      for (const i of o.itens || []) {
        const categoria = o.categoria || i.categoria,
          chave = Itens.chave(categoria, i);
        if (!mapa.has(chave)) mapa.set(chave, { ...i, categoria, qtd: 0, ...(o.id ? { pedidos: [] } : {}) });
        const linha = mapa.get(chave);
        linha.qtd += qtd(i.qtd); // quantidade inválida de versão antiga aparece como 0, nunca como NaN
        if (o.id && !linha.pedidos?.includes(o.id)) (linha.pedidos ??= []).push(o.id);
      }
    return [...mapa.values()];
  }
  // Com a categoria, confere também código e especificação de cada item.
  function validar(itens, cat) {
    if (!Array.isArray(itens) || !itens.length || itens.length > 300) return 'Use de 1 a 300 itens por pedido.';
    for (const [n, i] of itens.entries()) {
      const erro = cat ? Itens.erroItem(cat, i) : qtd(i?.qtd) ? '' : 'use uma quantidade inteira de 1 a 999999.';
      if (erro) return 'Item ' + (n + 1) + ': ' + erro;
    }
    return '';
  }
  const estados = ['Solicitado', 'Em análise', 'Enviado ao fornecedor', 'Aguardando entrega', 'Recebido'];
  function data(d = new Date()) {
    return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  /* ---------- fila de envio ----------
     Cada envio tem uma chave própria. O servidor grava uma vez por chave, então repetir é seguro.
     Um envio só sai da fila com a resposta do servidor ou quando a pessoa descarta.
     Situações (estado): guardado, enviando, falha (tenta de novo sozinho), recusado (precisa corrigir). */
  const falhou = (texto, code) => Object.assign(Error(texto), { code });
  // Caracteres que o banco nunca aceita em texto: nulo e metade de um emoji.
  const semLixo = (_, v) =>
    typeof v === 'string' ? v.replace(/\u0000|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '') : v;
  const valido = (x) =>
    !!x && typeof x.p_chave === 'string' && typeof x.p_categoria === 'string' && Array.isArray(x.p_itens) && x.p_itens.every((i) => i && typeof i === 'object');

  // Resposta do servidor -> { texto, final: não adianta repetir, parar: vale para todos os envios }
  // `mudo`: não houve resposta clara, então o servidor pode ter gravado.
  function motivo({ error, status } = {}, cat) {
    const code = error?.code || '',
      txt = error?.message || '';
    if (!code && !(status >= 400)) return { texto: 'Sem resposta do servidor. Tentamos de novo em seguida.', parar: true, mudo: true };
    if (status === 401 || /^PGRST30\d$/.test(code)) return { texto: 'A sessão terminou. Entre de novo para enviar.', parar: true };
    if (code === '42501' || /não liberada|não foi liberada/.test(txt))
      return { texto: 'Sua conta está sem liberação para pedir. Fale com o administrador.', parar: true };
    if (code === 'PGRST202') return { texto: 'O servidor ainda não está pronto para receber pedidos. Avise o administrador.', parar: true };
    // Servidor ainda sem as categorias novas: guarda e tenta depois, sem travar os outros.
    if (code === 'P0001' && txt === 'Confira os itens' && ['mangueiras', 'vedacoes'].includes(cat))
      return { texto: 'O servidor ainda não recebe ' + Itens.nomeCategoria(cat) + '. O pedido será enviado quando ele for atualizado.' };
    if (code === '22023') return { texto: txt, final: true };
    if (code === 'P0001' && txt === 'Confira os itens') return { texto: 'Confira os códigos e as quantidades.', final: true };
    if (/^(22|23)/.test(code) || [400, 413, 422].includes(status)) return { texto: 'O servidor não aceitou os dados deste pedido.', final: true };
    return { texto: 'O servidor não conseguiu gravar agora. Tentamos de novo em seguida.', parar: [429, 502, 503, 504].includes(status), mudo: !code };
  }

  function fila(sb, uid, atual, aviso, feito, { limite = 20000 } = {}) {
    const chave = 'dorneles:fila:' + uid,
      copia = 'dorneles:fila-danificada:' + uid,
      recado = 'dorneles:fila-aviso:' + uid; // fica até a pessoa dizer que leu
    const erros = new Map(), // p_chave -> texto da última falha
      falhas = new Map(), // p_chave -> quantas vezes falhou, para não segurar os outros
      prontos = new Set(); // recebidos pelo servidor, mesmo que o aparelho não deixe apagar da fila
    let enviando = '',
      rodando = null,
      denovo = false,
      ultimo = null,
      danos = '';

    // Cada pedido tem a sua gaveta. Numa lista única, duas janelas abertas regravavam a lista inteira
    // e uma apagava o pedido que a outra tinha acabado de guardar.
    const gaveta = (k) => chave + ':' + k;
    const semEspaco = () => falhou('Não foi possível guardar neste aparelho. Libere espaço e tente de novo. O pedido continua na tela.', 'ARMAZENAMENTO');
    function gravar(x) {
      const texto = JSON.stringify(x);
      try {
        localStorage.setItem(gaveta(x.p_chave), texto);
        if (localStorage.getItem(gaveta(x.p_chave)) === texto) return;
      } catch {}
      throw semEspaco();
    }
    function apagar(k) {
      localStorage.removeItem(gaveta(k));
      // Sem espaço para mudar de formato, o pedido ainda está na lista antiga: sai dela também.
      const texto = localStorage.getItem(chave);
      if (texto?.includes(k)) {
        const resto = listaAntiga(texto).bons.filter((x) => x.p_chave !== k);
        if (resto.length) localStorage.setItem(chave, JSON.stringify(resto));
        else localStorage.removeItem(chave);
      }
      if (localStorage.getItem(gaveta(k)) !== null || localStorage.getItem(chave)?.includes(k)) throw semEspaco();
    }
    // Aproveita os envios completos de um texto cortado no meio.
    function aproveitar(texto) {
      for (let i = texto.lastIndexOf('}'), n = 0; i > 0 && n < 2000; i = texto.lastIndexOf('}', i - 1), n++)
        try {
          const v = JSON.parse(texto.slice(0, i + 1) + ']');
          if (Array.isArray(v)) return v;
        } catch {}
      return [];
    }
    function listaAntiga(texto) {
      let v;
      try {
        v = JSON.parse(texto);
      } catch {}
      const bons = (Array.isArray(v) ? v : aproveitar(texto)).filter(valido);
      return { bons, inteira: Array.isArray(v) && bons.length === v.length };
    }
    // Guarda à parte o texto original do que não deu para ler inteiro. Só anota o recado:
    // avisar daqui redesenha a tela, que lê a fila de novo e volta para cá sem parar.
    function separar(texto, bons) {
      let antigas = [];
      try {
        antigas = JSON.parse(localStorage.getItem(copia) || '[]');
      } catch {}
      if (!Array.isArray(antigas)) antigas = [];
      danos =
        'Um pedido guardado neste aparelho estava danificado e pode não ter sido enviado. ' +
        (bons === 1 ? 'Outro pedido foi recuperado. ' : bons ? `Outros ${bons} pedidos foram recuperados. ` : '') +
        'Confira na lista de pedidos se falta algum.';
      try {
        localStorage.setItem(recado, danos);
      } catch {}
      if (!antigas.includes(texto)) localStorage.setItem(copia, JSON.stringify([...antigas, texto].slice(-5)));
    }
    // Lista única das versões 1.4.0 e anteriores: cada pedido vai para a sua gaveta antes de a lista sair.
    // Sem espaço para mudar agora, ela fica onde está e os pedidos dela continuam valendo.
    function mudarFormato() {
      let texto = null;
      try {
        texto = localStorage.getItem(chave);
      } catch {}
      if (texto === null) return [];
      const { bons, inteira } = listaAntiga(texto);
      try {
        if (!inteira) separar(texto, bons.length);
        bons.forEach((x, n) => {
          if (localStorage.getItem(gaveta(x.p_chave)) === null) gravar({ ...x, em: x.em || n + 1 });
        });
        localStorage.removeItem(chave);
        return [];
      } catch {
        return bons;
      }
    }
    function ler() {
      const bons = mudarFormato();
      let nomes = [];
      try {
        nomes = Object.keys(localStorage).filter((k) => k.startsWith(chave + ':'));
      } catch {}
      for (const nome of nomes) {
        const texto = localStorage.getItem(nome);
        if (texto === null) continue; // outra janela acabou de enviar
        let x;
        try {
          x = JSON.parse(texto);
        } catch {}
        if (valido(x) && nome === gaveta(x.p_chave)) {
          if (!bons.some((b) => b.p_chave === x.p_chave)) bons.push(x);
        } else
          try {
            separar(texto, 0);
            localStorage.removeItem(nome);
          } catch {}
      }
      return bons.filter((x) => !prontos.has(x.p_chave)).sort((a, b) => (a.em || 0) - (b.em || 0) || (a.n || 0) - (b.n || 0));
    }
    const achar = (k) => ler().find((x) => x.p_chave === k);
    // Só muda o que ainda está guardado: o que outra janela já enviou não volta para a fila.
    function mudar(k, campos) {
      const x = achar(k);
      if (x) gravar({ ...x, ...campos });
    }

    // Chama o servidor com tempo limite: sem ele, um pedido sem resposta prenderia a fila para sempre.
    async function enviar({ p_usuario, p_chave, p_categoria, p_itens, p_obs }) {
      const corte = new AbortController();
      let relogio;
      try {
        let r = sb.rpc('registrar_pedido', { p_usuario, p_chave, p_categoria, p_itens, p_obs });
        if (r.abortSignal) r = r.abortSignal(corte.signal);
        return await Promise.race([
          r,
          new Promise((ok) => {
            relogio = setTimeout(() => ok({ error: {}, status: 0 }), limite);
          }),
        ]);
      } catch {
        return { error: {}, status: 0 };
      } finally {
        clearTimeout(relogio);
        corte.abort();
      }
    }
    async function rodada(forcar) {
      const vistos = new Set();
      for (;;) {
        if (!atual()) return;
        // Quem falhou antes vai para o fim; entre iguais, vale a ordem de chegada.
        const item = ler()
          .filter((x) => !x.recusado && !vistos.has(x.p_chave))
          .sort((a, b) => (falhas.get(a.p_chave) || 0) - (falhas.get(b.p_chave) || 0))[0];
        if (!item || (!forcar && !navigator.onLine)) break;
        vistos.add(item.p_chave);
        // Marca antes de enviar: se o app fechar no meio, ninguém sabe se o servidor gravou.
        const primeira = !item.tentado;
        try {
          if (primeira) mudar(item.p_chave, { tentado: 1 });
        } catch {}
        enviando = item.p_chave;
        aviso(resumo());
        const r = await enviar(item);
        enviando = '';
        if (r?.data) {
          prontos.add(item.p_chave);
          erros.delete(item.p_chave);
          falhas.delete(item.p_chave);
          try {
            apagar(item.p_chave);
          } catch {}
          if (!atual()) return;
          try {
            feito(r.data, item);
          } catch {
            window.Operacao?.erro('confirmação do envio');
          }
          continue;
        }
        const m = motivo(r, item.p_categoria);
        if (m.final) m.texto = validar(item.p_itens, item.p_categoria) || m.texto;
        falhas.set(item.p_chave, (falhas.get(item.p_chave) || 0) + 1);
        erros.set(item.p_chave, m.texto);
        // Resposta clara na primeira tentativa: o servidor não gravou, não há dúvida.
        try {
          if (m.final) mudar(item.p_chave, { recusado: m.texto, tentado: 0 });
          else if (primeira && !m.mudo) mudar(item.p_chave, { tentado: 0 });
        } catch {}
        if (!atual()) return;
        if (m.parar) break;
      }
      aviso(resumo());
    }
    // Uma janela de cada vez: duas abas abertas não enviam nem avisam em dobro.
    // Se a outra janela travar, segue sem esperar: a chave do pedido já impede gravar duas vezes.
    async function naVez(forcar) {
      if (!navigator.locks) return rodada(forcar);
      const espera = new AbortController(),
        relogio = setTimeout(() => espera.abort(), limite);
      let comecou = false;
      try {
        await navigator.locks.request(chave, { signal: espera.signal }, () => {
          comecou = true;
          clearTimeout(relogio);
          return rodada(forcar);
        });
      } catch (e) {
        if (comecou) throw e;
        await rodada(forcar);
      } finally {
        clearTimeout(relogio);
      }
    }
    function sincronizar({ forcar = false } = {}) {
      if (rodando) {
        denovo = true;
        return rodando;
      }
      if (!atual()) return Promise.resolve();
      rodando = naVez(forcar)
        .catch(() => {
          enviando = '';
          if (atual()) aviso('Não foi possível enviar agora. Os pedidos continuam guardados.');
        })
        .then(() => {
          rodando = null;
          // Pedido incluído enquanto a rodada terminava.
          const resta = denovo && atual() && navigator.onLine && ler().some((x) => !x.recusado && !erros.has(x.p_chave));
          denovo = false;
          if (resta) return sincronizar();
        });
      return rodando;
    }
    // Uma frase sobre a fila, para a tela. Vazia quando não há nada pendente.
    function resumo() {
      const lista = ler();
      if (!lista.length) return '';
      if (enviando) return 'Enviando pedido.';
      const recusados = lista.filter((x) => x.recusado).length,
        resto = lista.length - recusados;
      const falha = lista.map((x) => !x.recusado && erros.get(x.p_chave)).find(Boolean);
      return [
        recusados && (recusados === 1 ? '1 pedido não foi aceito. Corrija ou descarte.' : recusados + ' pedidos não foram aceitos. Corrija ou descarte.'),
        resto && ((resto === 1 ? '1 pedido guardado neste aparelho' : resto + ' pedidos guardados neste aparelho') + (falha ? '. ' + falha : navigator.onLine ? '.' : ', sem internet. Enviamos quando a conexão voltar.')),
      ]
        .filter(Boolean)
        .join(' ');
    }
    // Guarda o pedido e devolve a chave dele. Se não gravar, lança erro: nunca diz que guardou sem ter guardado.
    function incluir(cat, itens, obs, { repetido = false } = {}) {
      const erro = validar(itens, cat);
      if (erro) throw falhou(erro, 'ITENS');
      const texto = String(obs ?? '').trim();
      if (texto.length > 500) throw falhou('A observação tem ' + texto.length + ' letras. O limite é 500.', 'ITENS');
      const p = JSON.parse(JSON.stringify({ p_usuario: uid, p_categoria: cat, p_itens: itens.map((i) => ({ ...i, qtd: Number(i.qtd) })), p_obs: texto }, semLixo));
      const igual = JSON.stringify(p),
        agora = Date.now();
      // Toque duplo: o mesmo pedido em menos de 2 segundos é um só, mesmo que o primeiro já tenha chegado.
      if (!repetido && ultimo?.igual === igual && agora - ultimo.quando < 2000) return ultimo.chave;
      const lista = ler();
      if (!repetido && lista.some((x) => JSON.stringify({ p_usuario: x.p_usuario, p_categoria: x.p_categoria, p_itens: x.p_itens, p_obs: x.p_obs }) === igual))
        throw falhou('Já existe um pedido igual aguardando envio.', 'IDENTICO');
      p.p_chave = crypto.randomUUID();
      p.em = agora;
      p.n = lista.length; // desempata dois pedidos guardados no mesmo instante
      gravar(p);
      ultimo = { igual, quando: agora, chave: p.p_chave };
      return p.p_chave;
    }
    // Para corrigir um recusado: primeiro guarde os itens no rascunho da aba, só depois remova daqui.
    function remover(p_chave) {
      if (enviando === p_chave) return false;
      apagar(p_chave);
      erros.delete(p_chave);
      falhas.delete(p_chave);
      if (atual()) aviso(resumo());
      return true;
    }
    return {
      incluir,
      sincronizar,
      ler,
      remover,
      resumo,
      // Recusado volta a tentar com a mesma chave (por exemplo, depois de o administrador atualizar o servidor).
      tentar(k) {
        mudar(k, { recusado: undefined });
        erros.delete(k);
        return sincronizar({ forcar: true });
      },
      estado(k) {
        const x = achar(k);
        return !x ? '' : enviando === k ? 'enviando' : x.recusado ? 'recusado' : erros.has(k) ? 'falha' : 'guardado';
      },
      erro: (k) => achar(k)?.recusado || erros.get(k) || '',
      // Já houve tentativa sem resposta: o servidor pode ter gravado. Avise antes de descartar.
      incerto: (k) => !!achar(k)?.tentado,
      danos() {
        try {
          return localStorage.getItem(recado) || danos;
        } catch {
          return danos;
        }
      },
      danosVistos() {
        danos = '';
        localStorage.removeItem(recado);
      },
    };
  }
  return { qtd, validar, consolidar, estados, data, fila };
})();
