/* Instalar como aplicativo (celular e computador).
   Chrome/Edge/Android: usa o convite de instalação do navegador.
   iPhone/iPad (Safari): mostra o passo a passo, porque a Apple não tem botão automático. */
(function () {
  let convite = null;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const instalado = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const avisar = () => window.dispatchEvent(new Event('instalar-mudou'));

  if ('serviceWorker' in navigator && window.isSecureContext) {
    addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); convite = e; avisar(); });
  addEventListener('appinstalled', () => { convite = null; avisar(); });

  function passos(html) {
    let d = document.getElementById('dlgInstalar');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'dlgInstalar';
      d.innerHTML = '<div class="dlg-corpo"></div><form method="dialog" class="row" style="margin-top:14px"><button class="pri">Entendi</button></form>';
      d.addEventListener('click', e => { if (e.target === d) d.close(); });
      document.body.appendChild(d);
    }
    d.querySelector('.dlg-corpo').innerHTML = html; d.showModal();
  }

  window.Instalar = {
    instalado,
    pode: () => !instalado() && (!!convite || ios),
    async abrir() {
      if (convite) { convite.prompt(); const r = await convite.userChoice.catch(() => null); if (r && r.outcome === 'accepted') convite = null; avisar(); return; }
      if (ios) return passos(`<h2>Instalar no iPhone</h2><ol class="passos">
        <li>Abra este site no <b>Safari</b>.</li>
        <li>Toque em <b>Compartilhar</b> <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" style="vertical-align:-3px"><path d="M12 3v12M7 8l5-5 5 5M5 12v8h14v-8"/></svg> na barra de baixo.</li>
        <li>Escolha <b>Adicionar à Tela de Início</b> e toque em <b>Adicionar</b>.</li></ol>
        <p class="mute">O ícone "Pedidos" aparece junto dos seus aplicativos e abre em tela cheia.</p>`);
      passos(`<h2>Instalar o aplicativo</h2><ol class="passos">
        <li>No <b>computador</b> (Chrome ou Edge): clique no ícone de instalar no fim da barra de endereço, ou no menu ⋮ → <b>Instalar Pedidos</b>.</li>
        <li>No <b>Android</b> (Chrome): menu ⋮ → <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</li></ol>`);
    },
  };
})();
