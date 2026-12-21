/* Preferências locais deste aparelho (não vão para o servidor).
   Carregado no <head> para aplicar o tema antes de a página aparecer.
   dm_theme: 'auto' | 'light' | 'dark'
   dm_term_desc: '1' mostra a descrição do catálogo nos itens do pedido (padrão), '0' esconde
   dm_term_abrir: '1' abre direto em Terminais depois de entrar */
(function () {
  const ler = (k, padrao) => { try { const v = localStorage.getItem(k); return v === null ? padrao : v; } catch { return padrao; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, v); } catch { /* modo privado: só nesta sessão */ } };
  const COR = { light: '#f5f5f7', dark: '#000000' };

  function aplicar(t) {
    const html = document.documentElement;
    if (t === 'light' || t === 'dark') html.dataset.theme = t; else delete html.dataset.theme;
    // barra do navegador / app instalado acompanha a escolha
    document.querySelectorAll('meta[name="theme-color"]').forEach(m => {
      const orig = m.dataset.orig || (m.dataset.orig = m.getAttribute('content'));
      m.setAttribute('content', t === 'light' || t === 'dark' ? COR[t] : orig);
    });
  }

  const Prefs = {
    tema: () => { const t = ler('dm_theme', 'auto'); return ['auto', 'light', 'dark'].includes(t) ? t : 'auto'; },
    setTema: t => { t = ['light', 'dark'].includes(t) ? t : 'auto'; gravar('dm_theme', t); aplicar(t); },
    descCarrinho: () => ler('dm_term_desc', '1') !== '0',
    setDescCarrinho: on => gravar('dm_term_desc', on ? '1' : '0'),
    abrirTerminais: () => ler('dm_term_abrir', '0') === '1',
    setAbrirTerminais: on => gravar('dm_term_abrir', on ? '1' : '0')
  };
  window.Prefs = Prefs;
  aplicar(Prefs.tema());
  // as metas de cor vêm depois deste script no HTML: reaplica quando existirem
  document.addEventListener('DOMContentLoaded', () => aplicar(Prefs.tema()));
})();
