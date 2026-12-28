/* Ajustes para rodar como aplicativo (Windows/Tauri e Android/Capacitor).
   - Links externos (WhatsApp, e-mail, telefone) abrem no navegador/app do sistema.
   - Voltar do Android, do navegador, Alt+← e botão lateral do mouse fazem a mesma coisa. */
(function () {
  const capacitor = () => !!window.Capacitor?.isNativePlatform?.();
  const plataforma = window.__TAURI__ ? 'windows' : capacitor() ? 'android' : 'web';
  window.NATIVO = { plataforma };

  const tauri = () => window.__TAURI__ && window.__TAURI__.opener;
  const externo = (href) => /^(https?:|mailto:|tel:|whatsapp:)/i.test(href) && !href.startsWith(location.origin);
  const falhou = () => window.Mov?.aviso('Não foi possível abrir o link neste aparelho. Copie o texto e cole no aplicativo.', 'err');

  window.abrirExterno = function (url) {
    if (tauri()) return window.__TAURI__.opener.openUrl(url).catch(falhou);
    // Com noopener o navegador devolve null mesmo quando abre, então não dá para tratar null como falha.
    window.open(url, '_blank', 'noopener');
  };

  // No Windows (Tauri) o WebView não abre abas novas: manda para o navegador do sistema
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || !tauri()) return;
    if (externo(a.getAttribute('href'))) {
      e.preventDefault();
      window.abrirExterno(a.href);
    }
  });

  // Nos apps não existe Service Worker: se sobrou algum de versões antigas
  // (ou do site), remove junto com o cache, para o visual novo sempre aparecer.
  if (plataforma !== 'web') {
    navigator.serviceWorker?.getRegistrations?.().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
    window.caches?.keys?.().then((ks) => ks.forEach((k) => caches.delete(k))).catch(() => {});
  }

  /* ---------- Voltar ----------
     Ordem: fecha a janela aberta; depois desfaz o último passo (ficha no celular, revisão, tela anterior).
     Quando não há nada para desfazer devolve false: o Android minimiza o app (MainActivity.java). */
  const passos = [];
  const janela = () => [...document.querySelectorAll('dialog[open]')].pop();

  function voltar() {
    const d = janela();
    if (d) {
      d.close();
      return true;
    }
    const p = passos.pop();
    if (!p) return false;
    p.fechar();
    return true;
  }
  // Registra como desfazer o que acabou de abrir. Devolve a função que cancela o registro.
  function passo(fechar) {
    const p = { fechar };
    passos.push(p);
    segurar();
    return () => {
      const i = passos.indexOf(p);
      if (i >= 0) passos.splice(i, 1);
    };
  }

  // No navegador, uma entrada extra no histórico segura o Voltar enquanto houver o que desfazer.
  let segurando = history.state?.voltar === 1;
  function segurar() {
    if (plataforma !== 'web' || segurando || !(passos.length || janela())) return;
    history.pushState({ voltar: 1 }, '');
    segurando = true;
  }
  if (plataforma === 'web') {
    addEventListener('popstate', () => {
      if (!segurando) return;
      segurando = false;
      if (voltar()) segurar();
      else history.back();
    });
    new MutationObserver(segurar).observe(document, { subtree: true, attributes: true, attributeFilter: ['open'] });
  }
  if (plataforma === 'windows') {
    addEventListener('keydown', (e) => {
      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        voltar();
      }
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 3) {
        e.preventDefault();
        voltar();
      }
    });
  }
  window.Voltar = { voltar, passo, limpar: () => (passos.length = 0) };
})();
