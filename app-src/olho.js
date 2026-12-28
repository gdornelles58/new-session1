/* Botão de olho para mostrar ou esconder a senha em todos os campos de senha. */
(function () {
  const ABERTO = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const FECHADO = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  function ligar() {
    document.querySelectorAll('input[type=password]:not([data-olho])').forEach(inp => {
      inp.dataset.olho = '1';
      const rotulo = inp.labels?.[0]?.textContent.trim() || 'Senha'; // cada botão diz de qual campo é
      const w = document.createElement('span'); w.className = 'olho-wrap';
      inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
      const b = document.createElement('button'); b.type = 'button'; b.className = 'olho-btn';
      const set = vis => { inp.type = vis ? 'text' : 'password'; b.innerHTML = vis ? ABERTO : FECHADO; b.setAttribute('aria-label', (vis ? 'Esconder senha' : 'Mostrar senha') + (rotulo === 'Senha' ? '' : ', campo ' + rotulo)); b.setAttribute('aria-pressed', vis); };
      set(false);
      b.onclick = () => set(inp.type === 'password');
      inp.form?.addEventListener('submit', () => set(false));
      w.appendChild(b);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ligar); else ligar();
})();
