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

  // Nos apps não existe Service Worker: se sobrou algum de versões antigas
  // (ou do site), remove junto com o cache, para o visual novo sempre aparecer.
  if (window.__TAURI__ || (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())) {
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations)
      navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.unregister())).catch(() => {});
    if (window.caches && caches.keys) caches.keys().then(ks => ks.forEach(k => caches.delete(k))).catch(() => {});
  }

  window.NATIVO = {
    plataforma: window.__TAURI__ ? 'windows' : (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() ? 'android' : 'web')
  };
})();
