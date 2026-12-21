/* Ajustes para rodar como aplicativo (Windows/Tauri e Android/Capacitor).
   - Links externos (WhatsApp, e-mail, telefone) abrem no navegador/app do sistema.
   - No navegador comum, nada muda. */
(function () {
  const tauri = () => window.__TAURI__ && window.__TAURI__.opener;
  const externo = href => /^(https?:|mailto:|tel:|whatsapp:)/i.test(href) && !href.startsWith(location.origin);

  window.abrirExterno = function (url) {
    if (tauri()) return window.__TAURI__.opener.openUrl(url).catch(() => {});
    window.open(url, '_blank', 'noopener');
  };

  // No Windows (Tauri) o WebView não abre abas novas: manda para o navegador do sistema
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href]');
    if (!a || !tauri()) return;
    const href = a.getAttribute('href');
    if (externo(href)) { e.preventDefault(); window.abrirExterno(a.href); }
  });

  window.NATIVO = {
    plataforma: window.__TAURI__ ? 'windows' : (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() ? 'android' : 'web')
  };
})();
