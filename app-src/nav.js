/* Menu: lateral no computador, pílula flutuante no celular.
   Nav.render([{k, label, icon, go}], ativo) */
(function () {
  const P = (d) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const ICON = {
    home: P('<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'),
    box: P('<path d="M3 7.5l9-4.5 9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5l9 4.5 9-4.5M12 12v9"/>'),
    list: P(
      '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>'
    ),
    user: P('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
    building: P(
      '<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M10 21v-3h4v3"/>'
    ),
    chart: P('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
    link: P(
      '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'
    ),
    engate: P(
      '<path d="M2 10h4v4H2zM6 8h6v8H6zM12 10.5h3v3h-3z"/><path d="M15 12h7"/><circle cx="19" cy="12" r="1.6"/>'
    ),
    shield: P('<path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>'),
    download: P('<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v3h16v-3"/>'),
    login: P('<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="M10 17l5-5-5-5M15 12H3"/>'),
    logout: P('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>'),
  };
  const esc = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  window.Nav = {
    render(items, ativo) {
      for (const id of ['sideNav', 'pillNav']) {
        const el = document.getElementById(id);
        if (!el) continue;
        const compact = id === 'pillNav' && items.length > 4;
        const visible = compact ? items.slice(0, 3) : items;
        const extras = compact ? items.slice(3) : [];
        const buttons = (list) =>
          list
            .map(
              (i) =>
                `<button type="button" data-k="${esc(i.k)}" class="${i.k === ativo ? 'on' : ''}"${i.k === ativo ? ' aria-current="page"' : ''}>${ICON[i.icon] || ''}<span>${esc(i.label)}</span>${i.badge ? `<b class="nav-badge" aria-label="${esc(i.badge)} aguardando">${esc(i.badge)}</b>` : ''}</button>`
            )
            .join('');
        el.innerHTML = buttons(visible);
        if (compact) {
          const selected = extras.some((i) => i.k === ativo);
          const badge = extras.reduce((sum, i) => sum + Number(i.badge || 0), 0);
          el.insertAdjacentHTML(
            'beforeend',
            `<button type="button" data-mais aria-haspopup="dialog" class="${selected ? 'on' : ''}">
            ${P('<path d="M4 6h16M4 12h16M4 18h16"/>')}<span>Mais${badge ? ' (' + badge + ')' : ''}</span></button>`
          );
          el.querySelector('[data-k="engates"] span')?.replaceChildren('Engates');
        }
        Mov.marcador(el, '.on');
        el.onclick = (e) => {
          const b = e.target.closest('button');
          if (!b) return;
          if (b.hasAttribute('data-mais')) {
            Operacao.abrir('Mais opções', '<nav id="extras">' + buttons(extras) + '</nav>');
            document.getElementById('extras').onclick = (ev) => {
              const item = ev.target.closest('[data-k]');
              if (!item) return;
              document.getElementById('painel').close();
              extras.find((i) => i.k === item.dataset.k)?.go();
            };
          } else items.find((i) => i.k === b.dataset.k)?.go();
        };
        if (id === 'pillNav')
          el.querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
      }
    },
  };
})();

/* Tabelas no celular: cada célula ganha o nome da coluna como rótulo (usado pelo CSS .stack). */
new MutationObserver(() => {
  for (const c of document.querySelectorAll('.stack td:not([data-l])')) {
    let i = 0,
      p = c;
    while ((p = p.previousElementSibling)) i += p.colSpan;
    c.dataset.l = c.closest('table').rows[0].cells[i]?.textContent || '';
  }
}).observe(document, { childList: true, subtree: true });
