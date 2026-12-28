/* Atualização automática dos aplicativos.
   - Windows (Tauri): o plugin "updater" lê dist/atualizacao/windows.json no GitHub,
     confere a assinatura digital do instalador e instala por cima da versão antiga.
   - Android (Capacitor): lê dist/atualizacao/android.json, baixa o .apk, confere o
     SHA-256 e abre o instalador do Android ("Atualizar"). O Android também só aceita
     se o .apk tiver a mesma assinatura da versão instalada.
   - No navegador comum, não faz nada. */
(function () {
  const BASE = 'https://raw.githubusercontent.com/gdornelles58/new-session1/main/dist/atualizacao/';
  const T = window.__TAURI__;
  const CAP = window.Capacitor;
  const PLAT = T && T.updater ? 'windows'
    : (CAP && CAP.isNativePlatform && CAP.isNativePlatform() && CAP.Plugins && CAP.Plugins.Atualizador ? 'android' : null);
  if (!PLAT) return;

  const $ = id => document.getElementById(id);
  let pendente = null;      // atualização encontrada
  let instalando = false;
  let versaoAtual = '';

  // compara "1.2.10" com "1.2.9"
  function maior(a, b) {
    const pa = String(a).split('.').map(n => parseInt(n, 10) || 0);
    const pb = String(b).split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d > 0;
    }
    return false;
  }

  async function lerVersao() {
    try {
      if (PLAT === 'windows') versaoAtual = await T.app.getVersion();
      else versaoAtual = (await CAP.Plugins.Atualizador.info()).versao;
    } catch (e) { versaoAtual = ''; }
    const el = $('verAtual');
    if (el) el.textContent = 'Versão ' + (versaoAtual || '—');
    const card = $('privVersao');
    if (card) card.hidden = false;
  }

  // Sem limite de tempo, uma rede ruim deixaria "Procurando…" para sempre.
  const comLimite = (p, ms) => Promise.race([p, new Promise((_, nao) => setTimeout(() => nao(new Error('tempo')), ms))]);
  async function procurar() {
    if (PLAT === 'windows') {
      const up = await comLimite(T.updater.check(), 20000);
      return up ? { versao: up.version, notas: up.body || '', win: up } : null;
    }
    if (!versaoAtual) await lerVersao();
    // Sem saber a versão instalada, qualquer número pareceria novidade.
    if (!versaoAtual) return null;
    const r = await comLimite(fetch(BASE + 'android.json?t=' + Date.now(), { cache: 'no-store' }), 20000);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (!j || !j.versao || !j.url || !j.sha256) return null;
    if (!/^https:\/\/(raw\.githubusercontent\.com|github\.com)\/gdornelles58\/new-session1\//.test(j.url)) return null;
    return maior(j.versao, versaoAtual) ? { versao: j.versao, notas: j.notas || '', url: j.url, sha256: j.sha256 } : null;
  }

  function mostrar(up) {
    pendente = up;
    $('atuTit').textContent = 'Nova versão ' + up.versao + ' disponível';
    $('atuTxt').textContent = up.notas || 'Toque em Atualizar para instalar. Seus dados e o login continuam.';
    botoes(true, 'Atualizar');
    $('atuBar').hidden = false;
  }

  function info(txt) { const el = $('verInfo'); if (el) el.textContent = txt; }

  async function verificar(manual) {
    if (instalando) return;
    try {
      if (manual) info('Procurando…');
      const up = await procurar();
      if (up) { mostrar(up); info('Versão ' + up.versao + ' disponível.'); }
      else if (manual) info('Você já está com a versão mais nova.');
    } catch (e) {
      if (manual) info('Não deu para procurar agora. Confira a internet e tente de novo.');
    }
  }

  function botoes(livres, texto) {
    $('atuOk').disabled = $('atuDepois').disabled = !livres;
    if (texto) $('atuOk').textContent = texto;
  }
  // Frases prontas: o erro técnico não ajuda quem está no balcão.
  function motivo(e) {
    const t = String((e && e.message) || e || '');
    if (e && e.code === 'PERMISSAO') return 'Ligue "Permitir desta fonte" para o Pedidos Dorneles, volte aqui e toque em Atualizar.';
    if ((e && e.code === 'ARQUIVO') || /signature|assinatura|não confere/i.test(t)) return 'O arquivo baixado não passou na conferência e foi descartado. Nada mudou no aplicativo. Tente de novo mais tarde.';
    return 'Não deu para baixar a atualização. O aplicativo continua como estava. Confira a internet e tente de novo.';
  }
  const listar = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1] : l[0];

  async function instalar() {
    if (!pendente || instalando) return;
    instalando = true;
    const txt = $('atuTxt');
    try {
      // O aplicativo fecha para atualizar. Pedidos em montagem e a fila ficam gravados; isto aqui, não.
      const aberto = window.trabalhoAberto ? window.trabalhoAberto() : [];
      if (aberto.length && !await window.Mov.confirmar('Atualizar agora?\nO aplicativo vai fechar e você perde ' + listar(aberto) + '.', { ok: 'Atualizar mesmo assim', perigo: true })) return;
      botoes(false);
      txt.textContent = 'Conferindo a versão…';
      // O aviso pode ter ficado horas na tela e o arquivo dele já ter sido trocado por outro mais novo.
      const up = await procurar();
      if (!up) { $('atuBar').hidden = true; pendente = null; info('Você já está com a versão mais nova.'); return; }
      if (up.versao !== pendente.versao) mostrar(up);
      pendente = up;
      botoes(false);
      if (PLAT === 'windows') {
        let total = 0, baixado = 0;
        txt.textContent = 'Baixando…';
        await up.win.downloadAndInstall(ev => {
          if (ev.event === 'Started') total = ev.data.contentLength || 0;
          else if (ev.event === 'Progress') {
            baixado += ev.data.chunkLength || 0;
            txt.textContent = total ? 'Baixando… ' + Math.min(100, Math.round(baixado * 100 / total)) + '%' : 'Baixando…';
          } else if (ev.event === 'Finished') txt.textContent = 'Instalando… o aplicativo vai reabrir sozinho.';
        });
        await T.process.relaunch();
      } else {
        txt.textContent = 'Baixando a nova versão…';
        await CAP.Plugins.Atualizador.instalar({ url: up.url, sha256: up.sha256 });
        txt.textContent = 'Confirme em "Atualizar" na tela do Android.';
        botoes(true, 'Abrir de novo');
      }
    } catch (e) {
      botoes(true, e && e.code === 'PERMISSAO' ? 'Atualizar' : 'Tentar de novo');
      txt.textContent = motivo(e);
    } finally { instalando = false; }
  }

  function iniciar() {
    $('atuOk').addEventListener('click', instalar);
    $('atuDepois').addEventListener('click', () => { $('atuBar').hidden = true; });
    const btn = $('verBtn');
    if (btn) btn.addEventListener('click', () => verificar(true));
    lerVersao().then(() => setTimeout(() => verificar(false), 2500));
    setInterval(() => verificar(false), 6 * 60 * 60 * 1000); // de 6 em 6 horas
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
