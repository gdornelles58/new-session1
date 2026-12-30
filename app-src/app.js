/* Pedidos Dorneles: versão interna (apps Windows e Android) com Supabase.
   Administrador vê/edita/exclui todos os pedidos; funcionário vê e cria só os próprios. */
'use strict';
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const digits = s => String(s).replace(/\D/g, '');
const fmtDate = t => new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const numero = id => String(id).slice(0, 8).toUpperCase();
// Erro é anunciado na hora pelo leitor de tela; o resto espera a vez.
const msg = (el, t, k = 'err') => { if (!el) return; el.className = 'msg ' + k; el.setAttribute('role', k === 'err' ? 'alert' : 'status'); el.textContent = t || ''; };
const show = (el, on) => el?.classList.toggle('hide', !on);
const ligar = (id, ev, fn) => { const el = $(id); if (el) el[ev] = fn; };
const phoneE164 = s => { let d = digits(s); if (d.startsWith('55') && d.length >= 12) d = d.slice(2); return d.length >= 10 && d.length <= 11 ? '+55' + d : null; };
const pwRule = p => p.length >= 10 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p);
function cpfOk(c) { c = digits(c); if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false; for (const t of [9, 10]) { let s = 0; for (let i = 0; i < t; i++) s += +c[i] * (t + 1 - i); if ((s * 10 % 11) % 10 !== +c[t]) return false; } return true; }
const ERR = {
  'Invalid login credentials': 'E-mail ou senha incorretos.',
  'Email not confirmed': 'Confirme seu e-mail antes de entrar (veja sua caixa de entrada e o spam).',
  'User already registered': 'Já existe cadastro com este e-mail.',
  'User is banned': 'Esta conta está bloqueada. Fale com o administrador.',
  'Database error saving new user': 'Não foi possível concluir o cadastro. Este e-mail pode já estar cadastrado.',
  'Invalid TOTP code entered': 'Código incorreto.',
  'Token has expired or is invalid': 'Código inválido ou vencido.',
  'New password should be different': 'A nova senha precisa ser diferente da atual.',
  'Auth session missing': 'Sua sessão terminou. Entre de novo.',
  'JWT expired': 'Sua sessão terminou. Entre de novo.',
};
const semRede = e => !!e && (/failed to fetch|networkerror|load failed|fetch failed|timeout|timed out|aborted|network request failed/i.test(e.message || String(e)) || e.name === 'AuthRetryableFetchError' || e.status === 0);
const tr = e => {
  const m = e?.message || String(e);
  if (semRede(e)) return 'O servidor não respondeu. Verifique a internet e tente de novo.';
  for (const k in ERR) if (m.includes(k)) return ERR[k];
  if (/email rate limit/i.test(m)) return 'O limite de e-mails por hora do servidor foi atingido. Se você já tentou se cadastrar, confira sua caixa de entrada (e o spam) e tente entrar. Senão, aguarde cerca de 1 hora.';
  if (/rate limit|too many/i.test(m)) return 'Muitas tentativas. Aguarde alguns minutos.';
  // As mensagens do nosso banco são em português; o resto é erro interno do servidor.
  return /[ãâáàéêíóôõúç]|\b(não|pedido|conta|item|itens|senha|etapa)\b/i.test(m) ? m : 'Algo falhou no servidor. Tente de novo em instantes.';
};

/* ---------- conexão ---------- */
const CFG = window.CONFIG || {};
if (!CFG.SUPABASE_URL || /COLE/.test(CFG.SUPABASE_URL)) {
  msg($('cfgMsg'), 'Falta configurar o servidor: preencha o arquivo config.js (veja o guia COMO-COLOCAR-NO-AR).');
  throw new Error('config');
}
// Rede ruim pode deixar uma chamada sem resposta para sempre: depois do limite ela vira erro e o app tenta de novo.
function buscarComLimite(u, o = {}) {
  const ctrl = new AbortController(), limite = /\/functions\/v1\//.test(String(u?.url || u)) ? 70000 : 25000;
  const relogio = setTimeout(() => ctrl.abort(new DOMException('timeout', 'TimeoutError')), limite);
  if (o.signal) { if (o.signal.aborted) ctrl.abort(o.signal.reason); else o.signal.addEventListener('abort', () => ctrl.abort(o.signal.reason), { once: true }); }
  return fetch(u, { ...o, signal: ctrl.signal }).finally(() => clearTimeout(relogio));
}
const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' },
  global: { fetch: buscarComLimite },
});
// Para onde os links de e-mail voltam. No app, o link é colado na tela (veja usarLinkColado);
// REDIRECT_URL em config.js é opcional (ex.: um endereço permitido em Supabase > Auth > URL Configuration).
const SITE = CFG.REDIRECT_URL || undefined;
const EMPRESA = 'Dorneles Mango Hidráulica';

/* ---------- navegação ----------
   Raiz: a primeira tela de cada tipo de conta. Aba: telas do menu; o Voltar delas leva à raiz.
   As outras (editar, confirmação, privacidade) voltam para de onde vieram, com rolagem e foco. */
const VIEWS = ['welcome', 'auth', 'link', 'home', 'term', 'mangueiras', 'vedacoes', 'engates', 'egpedido', 'done', 'pedidos', 'editar', 'admin', 'priv', 'politica'].filter(v => $('v-' + v));
const ABAS = ['term', 'mangueiras', 'vedacoes', 'engates', 'admin', 'priv'];
const raiz = () => !ST ? 'auth' : ST.admin ? 'pedidos' : ST.ativo ? 'home' : 'link';
let tela = '', lastView = '';
const lugar = {}; // rolagem e foco de cada tela ao sair dela
function mostrar(v) {
  if (tela && tela !== v) lugar[tela] = { y: scrollY, foco: $('v-' + tela)?.contains(document.activeElement) ? document.activeElement : null };
  VIEWS.forEach(x => show($('v-' + x), x === v));
  tela = v; if (v !== 'politica') lastView = v;
  renderNav(v);
}
function view(v) {
  const de = tela;
  mostrar(v); scrollTo(0, 0);
  if (v === de) return;
  if (v === raiz()) Voltar.limpar();
  else if (ABAS.includes(v)) { Voltar.limpar(); Voltar.passo(irParaRaiz); }
  else if (de) Voltar.passo(() => voltarPara(de));
  focarTitulo(v);
}
// Depois de trocar de tela o teclado e o leitor de tela continuam do título, não do começo da página.
function focarTitulo(v) {
  const h = $('v-' + v)?.querySelector('h1,h2'); if (!h || document.querySelector('dialog[open]')) return;
  if (!h.hasAttribute('tabindex')) h.tabIndex = -1;
  h.focus({ preventScroll: true });
}
function voltarPara(v) {
  if (v === raiz() && !raizPronta()) return route();
  mostrar(v);
  const l = lugar[v] || { y: 0 };
  scrollTo(0, l.y);
  if (l.foco?.isConnected && !l.foco.disabled) l.foco.focus({ preventScroll: true }); else focarTitulo(v);
  if (v === 'home') { mesaMinha.conferir(); desenharRascunhos(); }
  if (v === 'pedidos') mesaTodos.conferir();
}
const irParaRaiz = () => voltarPara(raiz());
const raizPronta = () => ({ home: () => mesaMinha.pronta(), pedidos: () => mesaTodos.pronta() }[raiz()] || (() => false))();
const voltarTela = () => { if (!Voltar.voltar()) route(); };

function renderNav(v) {
  const it = []; const I = (k, label, icon, go, badge) => it.push({ k, label, icon, go, badge });
  const pedir = () => { I('term', 'Terminais', 'box', () => openTerm()); I('mangueiras', 'Mangueiras', 'mangueira', () => Mang.abrir()); I('vedacoes', 'Gaxetas e raspadores', 'vedacao', () => Ved.abrir()); I('engates', 'Engates / Pinos', 'engate', () => openEngates()); };
  if (!ST) { I('auth', 'Entrar', 'login', () => openAuth('login')); }
  else if (ST.admin) { I('pedidos', 'Pedidos', 'list', () => renderPedidos()); pedir(); I('admin', 'Funcionários', 'building', () => renderAdmin(), ST.aguardando || 0); I('priv', 'Meus dados', 'user', () => openPriv()); }
  else if (ST.ativo) { I('home', 'Início', 'home', () => renderHome()); pedir(); I('priv', 'Meus dados', 'user', () => openPriv()); }
  else { I('link', 'Aguardando', 'link', () => renderLink()); I('priv', 'Meus dados', 'user', () => openPriv()); }
  I('politica', 'Privacidade', 'shield', () => view('politica'));
  if (ST) I('sair', 'Sair', 'logout', () => pedirSaida());
  Nav.render(it, { done: envioVisto ? SECAO[envioVisto.p_categoria] : raiz(), editar: 'pedidos', egpedido: 'engates' }[v] || v);
}
const SECAO = { terminais: 'term', engates: 'engates', mangueiras: 'mangueiras', vedacoes: 'vedacoes' };

/* ---------- sessão ---------- */
let ST = null; // estado do usuário (meu_estado)
let idleT, warnT, beatT, saindo = false;
let ultimaVisivel = 0;
const INATIVO = 'Sessão encerrada por inatividade.';
function touch() {
  if (!ST) return;
  clearTimeout(idleT); clearTimeout(warnT);
  if ($('noticia').textContent.startsWith('Sessão será')) $('noticia').textContent = '';
  warnT = setTimeout(() => { if (ST) $('noticia').textContent = 'Sessão será encerrada por inatividade em 2 minutos. Toque na tela para continuar.'; }, 28 * 60000);
  idleT = setTimeout(() => sair(INATIVO), 30 * 60000);
}
['pointerdown', 'keydown'].forEach(e => addEventListener(e, touch, true));
// O resumo dos últimos envios só existe com a conta aberta: saiu, caiu ou venceu, ele sai do aparelho.
function esquecerEnvios(menos) {
  try { for (const k of Object.keys(localStorage)) if (/^dorneles:.+:recebidos$/.test(k) && !(menos && k.includes(menos))) localStorage.removeItem(k); } catch {}
}
/* Conta que não entrou neste aparelho em 30 dias de uso (removida ou de quem saiu da empresa): saem rascunhos, favoritos
   e ajustes dela, que são as chaves dorneles:<conta>:*. A fila (dorneles:fila...) tem outro começo e nunca é tocada aqui:
   pedido não enviado, inclusive a cópia de um danificado, só sai quando é enviado, descartado ou a conta é excluída.
   Conta os dias diferentes em que o app foi aberto sem ela, e não a distância entre datas: relógio errado soma um dia, não um ano. */
const DIAS_SEM_USO = 30;
function faxina(uid) {
  esquecerEnvios(uid);
  try {
    const dono = k => /^dorneles:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}):/.exec(k)?.[1];
    const d = new Date(), hoje = [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-');
    for (const id of new Set(Object.keys(localStorage).map(dono).filter(Boolean))) {
      const marca = 'dorneles:' + id + ':ausente', [, n, dia] = /^(\d+)\|(.+)$/.exec(localStorage.getItem(marca)) || [];
      const dias = id === uid || n == null ? 0 : Number(n) + (dia !== hoje);
      if (dias < DIAS_SEM_USO) localStorage.setItem(marca, dias + '|' + hoje);
      else for (const k of Object.keys(localStorage)) if (dono(k) === id) localStorage.removeItem(k);
    }
  } catch { Operacao.erro('armazenamento'); }
}
// Rascunhos só são apagados quando a pessoa escolhe sair. Sessão que cai (inatividade, acesso revogado) guarda tudo.
function limparSessao({ apagarRascunhos = false, contaExcluida = false } = {}) {
  PRIV_TXT = '';
  for (const form of document.forms) form.reset();
  if (ST?.uid) try {
    if (apagarRascunhos) for (const k of RASCUNHOS) localStorage.removeItem(chave(k));
    esquecerEnvios();
    // Conta excluída: sai tudo o que é dela, qualquer que seja o nome da chave.
    if (contaExcluida) for (const k of Object.keys(localStorage)) if (k.includes(ST.uid)) localStorage.removeItem(k);
    localStorage.removeItem('dorneles:conta');
  } catch { Operacao.erro('armazenamento'); }
  ST = null; cart = []; desfeito = null; adVisto = ''; situacaoAntes = ''; PD_USERS = null; ED = null; fila = null; envioVisto = null; smsTel = null; delete $('noticia').dataset.fixa;
  miniaturas.clear(); operacao.reset(); Mov.fecharTudo(); lote.reset(); Eng.reset(); Mang.reset(); Ved.reset(); mesaTodos.reset(); mesaMinha.reset();
  if ($('painel').open) $('painel').close();
  Voltar.limpar(); show($('rede'), false);
  for (const k in lugar) delete lugar[k];
  for (const id of ['tObs', 'edObs', 'pdDe', 'pdAte', 'pdBusca', 'homeBusca', 'buscaTerm', 'pdEtapa', 'pdCat', 'homeEtapa']) if ($(id)) $(id).value = '';
  for (const id of ['adUsers', 'adLog', 'adStats', 'privData', 'secPriv', 'secAd', 'secHome', 'secLink', 'homeRascunhos', 'edInfo', 'cart', 'doneTxt', 'edItens', 'pdFunc', 'pdResumo', 'pdMsg', 'adMsg', 'ncMsg', 'fila', 'lkFila', 'noticia', 'metricas', 'achados', 'conteudo', 'cartMsg', 'syncMsg', 'whoami']) $(id)?.replaceChildren();
  if ($('doneWa')) $('doneWa').removeAttribute('href');
  clearInterval(beatT); clearTimeout(idleT); clearTimeout(warnT);
  show($('btnSair'), false); if ($('whoami')) delete $('whoami').dataset.inicial;
}
async function sair(nota, opcoes) {
  saindo = true;
  limparSessao(opcoes);
  openAuth('login');
  if (nota) msg($('lgMsg'), nota, 'warn');
  await sb.auth.signOut({ scope: 'local' }).catch(() => {});
  saindo = false;
}
// Sair de propósito: conta o que se perde e o que continua guardado.
async function pedirSaida() {
  const atual = ST; if (!atual) return;
  const abertos = rascunhos(), espera = fila?.ler().length || 0;
  if (abertos.length || espera) {
    const linhas = [];
    if (abertos.length) linhas.push('O pedido que você está montando em ' + abertos.map(r => r.nome).join(', ') + ' será apagado deste aparelho.');
    if (espera) linhas.push((espera === 1 ? '1 pedido ainda não foi enviado. Ele fica guardado' : espera + ' pedidos ainda não foram enviados. Eles ficam guardados') + ' neste aparelho até você entrar de novo com esta conta.');
    if (!await Mov.confirmar('Sair da conta?\n' + linhas.join('\n'), { ok: abertos.length ? 'Sair e apagar' : 'Sair', perigo: !!abertos.length }) || atual !== ST) return;
  }
  return sair('', { apagarRascunhos: true });
}
ligar('btnSair', 'onclick', pedirSaida);
document.addEventListener('click', e => { if (e.target.closest('[data-priv]')) { e.preventDefault(); view('politica'); } });
ligar('polBack', 'onclick', voltarTela);

/* ---------- categorias ---------- */
const ICON = {
  term: '<svg viewBox="0 0 120 64" aria-hidden="true"><path class="ic-axis" d="M0 32h120"/><rect class="ic-dark" x="2" y="22" width="30" height="20" rx="3"/><path class="ic-braid" stroke-width=".9" d="M5 23l5 18M10 23l-5 18M13 23l5 18M18 23l-5 18M21 23l5 18M26 23l-5 18"/><rect class="ic-metal" x="28" y="17" width="36" height="30" rx="3"/><path class="ic-line" d="M35 18v28M41 18v28M47 18v28M53 18v28M59 18v28"/><rect class="ic-hi" x="30" y="19.5" width="32" height="3" rx="1.5"/><rect class="ic-metal2" x="64" y="25" width="7" height="14"/><rect class="ic-hot" x="71" y="13" width="22" height="38" rx="2.5"/><rect class="ic-hot2" x="71" y="23" width="22" height="2"/><rect class="ic-hot2" x="71" y="39" width="22" height="2"/><rect class="ic-hi" x="73" y="15.5" width="18" height="3" rx="1.5"/><rect class="ic-metal" x="93" y="23" width="17" height="18" rx="1.5"/><path class="ic-line" d="M97 24v16M101 24v16M105 24v16"/><polygon class="ic-metal2" points="110,25 118,28 118,36 110,39"/></svg>',
  mang: '<svg viewBox="0 0 120 64" aria-hidden="true"><path class="ic-hose" d="M14 50C40 50 42 16 66 16S96 28 106 28"/><path class="ic-braid" stroke-width="9" stroke-dasharray="1.4 2.2" d="M14 50C40 50 42 16 66 16S96 28 106 28"/><path class="ic-hil" d="M18 45.5C38 45 40 12.5 66 11.5"/><rect class="ic-metal" x="2" y="42" width="14" height="16" rx="2"/><path class="ic-line" d="M6 43v14M10 43v14"/><rect class="ic-metal" x="104" y="20" width="14" height="16" rx="2"/><path class="ic-line" d="M108 21v14M112 21v14"/><rect class="ic-steel" x="22" y="41.5" width="5" height="17" rx="1"/><rect class="ic-metal2" x="21" y="37" width="7" height="5" rx="1"/><rect class="ic-steel" x="94" y="19.5" width="5" height="17" rx="1"/><rect class="ic-metal2" x="93" y="15" width="7" height="5" rx="1"/></svg>',
  rep: '<svg viewBox="0 0 120 64" aria-hidden="true"><circle class="ic-ring" cx="30" cy="32" r="19"/><path class="ic-hil" d="M15 22A19 19 0 0 1 30 13"/><circle class="ic-ring2" cx="30" cy="32" r="9"/><polygon class="ic-steel" points="64,16 87,28 110,16 110,36 87,48 64,36"/><path class="ic-hatch" d="M66.6 17.4L64.0 20.0M69.3 18.7L64.0 24.0M71.9 20.1L64.0 28.0M74.5 21.5L64.0 32.0M77.1 22.9L64.0 36.0M79.8 24.2L66.6 37.4M82.4 25.6L69.3 38.7M85.0 27.0L71.9 40.1M87.0 29.0L74.5 41.5M87.0 33.0L77.1 42.9M87.0 37.0L79.8 44.2M87.0 41.0L82.4 45.6M87.0 45.0L85.0 47.0M89.1 26.9L87.0 29.0M97.5 22.5L87.0 33.0M105.8 18.2L87.0 37.0M110.0 18.0L87.0 41.0M110.0 22.0L87.0 45.0M110.0 26.0L89.1 46.9M110.0 30.0L97.5 42.5M110.0 34.0L105.8 38.2"/><polygon class="ic-edge" points="64,16 87,28 110,16 110,36 87,48 64,36"/><path class="ic-axis" d="M58 57h58"/></svg>',
  eng: '<svg viewBox="0 0 120 64" aria-hidden="true"><path class="ic-axis" d="M0 32h60"/><rect class="ic-metal2" x="3" y="24" width="22" height="16" rx="2"/><path class="ic-line" d="M3 29h22M3 35h22"/><rect class="ic-metal" x="23" y="17" width="23" height="30" rx="4"/><path class="ic-line" d="M27 18v28M30.5 18v28M34 18v28M37.5 18v28M41 18v28"/><rect class="ic-hi" x="25" y="19.5" width="19" height="3" rx="1.5"/><rect class="ic-metal2" x="46" y="25" width="12" height="14" rx="2"/><rect class="ic-steel" x="66" y="17" width="8" height="30" rx="2"/><rect class="ic-metal" x="72" y="27" width="42" height="10" rx="5"/><rect class="ic-hi" x="75" y="28.5" width="34" height="2" rx="1"/><circle class="ic-dark" cx="105" cy="32" r="2.2"/><path class="ic-sk" stroke-width="2.2" d="M105 32V50C105 57 117 57 117 50C117 44 111 42 109 38"/></svg>',
  lub: '<svg viewBox="0 0 120 64" aria-hidden="true"><path class="ic-sk" stroke-width="4" d="M22 34C8 34 8 52 22 52"/><path class="ic-steel" d="M22 56V34Q22 28 28 28H58Q64 28 64 34V56Z"/><rect class="ic-hi" x="22" y="40" width="42" height="7"/><path class="ic-metal2" d="M30 28Q43 15 56 28Z"/><rect class="ic-metal2" x="39" y="12" width="8" height="6" rx="1.5"/><polygon class="ic-metal" points="50,23 106,8.5 107.5,12 53,27"/><circle class="ic-metal2" cx="107" cy="10.5" r="2.2"/><path class="ic-steel" d="M110 19c3 4 4 6 4 8a4 4 0 0 1-8 0c0-2 1-4 4-8z"/><rect class="ic-metal2" x="20" y="55" width="46" height="3" rx="1.5"/></svg>' };
const CATS = [['term', 'Terminais', 1], ['mang', 'Mangueiras', 1], ['rep', 'Gaxetas e raspadores', 1], ['eng', 'Engates / Pinos', 1]];
const ABERTURA = { term: 'Multi Conexões', mang: 'Metro cortado ou montada', rep: 'Gaxeta ou raspador', eng: 'Hidrauservice' };
function renderCats(el, cb) {
  if (!el) return;
  el.onclick = e => { const b = e.target.closest('.cat'); if (b) cb(b.dataset.k); };
  if (el.children.length) return;
  // Foto realista da categoria (app-src/imagens/). Se a imagem não carregar, volta o desenho (SVG).
  el.innerHTML = CATS.filter(c => c[2]).map(([k, n]) =>
    `<button type="button" class="cat on" data-k="${esc(k)}"><span class="cat-img"><img src="imagens/${esc(k)}.webp" alt="" width="768" height="429"></span>
      <span class="cat-copy"><b>${esc(n)}</b><small>${esc(ABERTURA[k])}</small></span></button>`).join('');
  el.querySelectorAll('.cat-img img').forEach(img => {
    const volta = () => { const k = img.closest('.cat').dataset.k; img.parentNode.innerHTML = ICON[k] || ''; };
    if (img.complete && !img.naturalWidth) volta(); else img.addEventListener('error', volta, { once: true });
  });
}
/* ---------- tela de login ---------- */
let mode = 'login', smsTel = null;
const AUTH_BOXES = { login: 'fLogin', cadP: 'fCadPessoa', conf: 'boxConfirme', forgot: 'boxForgot', nova: 'fNovaSenha', mfa: 'f2fa' };
function openAuth(m) {
  const antes = tela === 'auth' ? mode : null;
  mode = m; view('auth'); setAuth();
  if (m !== 'login' && antes !== m) Voltar.passo(voltarAoLogin);
}
// No código de duas etapas já existe uma sessão pela metade: voltar encerra essa sessão.
function voltarAoLogin() {
  if (['mfa', 'nova'].includes(mode) && !ST) sb.auth.signOut({ scope: 'local' }).catch(() => {});
  pendingNova = false; mode = 'login'; view('auth'); setAuth();
}
function setAuth() {
  const box = mode === 'cad' ? 'cadP' : mode;
  Object.entries(AUTH_BOXES).forEach(([k, id]) => show($(id), k === box));
  show($('authTabs'), ['login', 'cad'].includes(mode));
  $('modeLogin').setAttribute('aria-selected', mode === 'login'); $('modeCad').setAttribute('aria-selected', mode === 'cad');
  ['lgMsg', 'cpMsg', 'fgEmailMsg', 'fgSmsMsg', 'nsMsg', 'tfMsg', 'confLinkMsg', 'fgLinkMsg'].forEach(i => msg($(i), ''));
  if (mode === 'forgot') { smsTel = null; show($('fgSmsCodeBox'), false); $('fgSmsBtn').textContent = 'Enviar código'; }
  const alvo = { login: 'lgEmail', cadP: 'cpNome', forgot: 'fgEmail', nova: 'nsPw', mfa: 'tfCode' }[box];
  if (alvo && matchMedia?.('(pointer:fine)').matches) $(alvo)?.focus({ preventScroll: true });
}
$('modeLogin').onclick = () => { if (mode !== 'login') voltarTela(); };
$('modeCad').onclick = () => { if (mode !== 'cad') openAuth('cad'); };
$('goForgot').onclick = () => openAuth('forgot');
$('fgBack').onclick = voltarTela;
$('confOk').onclick = voltarTela;

async function cadastrar(M, email, pw, tipo, nome, dados) {
  msg(M, 'Enviando…', 'warn');
  const { error } = await sb.auth.signUp({ email, password: pw, options: { emailRedirectTo: SITE, data: { tipo, nome, lgpd: true, dados } } });
  if (error) return msg(M, tr(error));
  $('confEmail').textContent = email; mode = 'conf'; setAuth();
}
$('fCadPessoa').onsubmit = async e => {
  e.preventDefault(); const M = $('cpMsg');
  const tel = phoneE164($('cpTel').value);
  if (!cpfOk($('cpCpf').value)) return msg(M, 'CPF inválido.');
  if (!tel) return msg(M, 'Celular inválido. Use DDD + número.');
  if (!pwRule($('cpPw').value)) return msg(M, 'A senha não atende às regras.');
  if ($('cpPw').value !== $('cpPw2').value) return msg(M, 'As senhas não conferem.');
  const bt = $('fCadPessoa').querySelector('[type=submit]'); Mov.ocupado(bt, true);
  await cadastrar(M, $('cpEmail').value.trim().toLowerCase(), $('cpPw').value, 'pessoa', $('cpNome').value.trim(),
    { cpf: digits($('cpCpf').value), nascimento: $('cpNasc').value, celular: tel, cargo: $('cpCargo').value.trim() });
  Mov.ocupado(bt, false);
  $('cpPw').value = $('cpPw2').value = '';
};

/* login */
$('fLogin').onsubmit = async e => {
  e.preventDefault(); const M = $('lgMsg'); msg(M, 'Entrando…', 'warn');
  const bt = $('fLogin').querySelector('[type=submit]'); Mov.ocupado(bt, true);
  const { error } = await sb.auth.signInWithPassword({ email: $('lgEmail').value.trim(), password: $('lgPw').value });
  if (error) { Mov.ocupado(bt, false); return msg(M, tr(error)); }
  await posLogin(true);
  Mov.ocupado(bt, false);
  $('lgPw').value = '';
};
async function posLogin(doFormulario) {
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') { openAuth('mfa'); return; }
  const { data: { session } } = await sb.auth.getSession();
  const { data, error } = await sb.rpc('meu_estado');
  if (error) {
    if (!doFormulario && session?.user && semRede(error) && abrirSemRede(session.user.id)) return;
    if (!doFormulario) openAuth('login');
    return msg($('lgMsg'), tr(error));
  }
  if (!session?.user) return sair('Não foi possível confirmar a conta. Entre de novo.');
  if (!data.admin && data.tipo === 'empresa') return sair('Contas de empresa foram desativadas. Entre com a sua conta de funcionário.');
  if (!data.admin && !data.tipo) return sair('Esta conta não existe mais. Fale com o administrador.');
  if (ST) limparSessao();
  abrirConta({ ...data, uid: session.user.id, email: session.user.email, phone: session.user.phone });
}
function abrirConta(estado) {
  ST = estado; touch();
  if (!ST.semRede) lembrarConta();
  show($('btnSair'), true);
  if ($('whoami')) { $('whoami').textContent = ST.nome; $('whoami').dataset.inicial = ST.nome?.[0]?.toUpperCase() || ''; }
  iniciarPedidos(estado);
  clearInterval(beatT); beatT = setInterval(pulso, 30000);
  if (!ST.semRede) sb.rpc('heartbeat').then(() => {});
  route(true);
}
/* Sem rede: o app abre com a última conta usada neste aparelho, com rascunhos e pedidos guardados.
   Nada é enviado nem consultado até o servidor confirmar a conta (ver revalidar). */
function lembrarConta() {
  const { uid, nome, admin, ativo, tipo, email } = ST;
  try { localStorage.setItem('dorneles:conta', JSON.stringify({ uid, nome, admin, ativo, tipo, email })); } catch {}
}
function abrirSemRede(uid, semRede = true) {
  let c = null; try { c = JSON.parse(localStorage.getItem('dorneles:conta')); } catch {}
  if (!c?.uid || !c.nome || (uid && c.uid !== uid)) return false;
  abrirConta({ ...c, aguardando: 0, semRede });
  return true;
}
let revalidando = false;
async function revalidar() {
  const atual = ST, caiu = atual?.semRede === true; if (!atual?.semRede || revalidando) return;
  revalidando = true;
  try {
    const { data: { session } } = await sb.auth.getSession(); if (!session?.user || atual !== ST) return;
    if (session.user.id !== atual.uid) return sair('Entre de novo para continuar.');
    const { data, error } = await sb.rpc('meu_estado'); if (error || atual !== ST) return;
    delete ST.semRede; Object.assign(ST, { email: session.user.email, phone: session.user.phone });
    if (!aplicarEstado(data)) return;
    rede(); fila.sincronizar(); operacao.notificar(); sb.rpc('heartbeat').then(() => {});
    if (caiu && mesaAtual()) route();
  } finally { revalidando = false; }
}
// Confere de tempo em tempo se a conta continua liberada. Devolve false quando a tela mudou por causa disso.
function aplicarEstado(d) {
  if (d.mfa) { openAuth('mfa'); return false; }
  if (!d.admin && !d.tipo) { sair('Esta conta não existe mais. Fale com o administrador.', { contaExcluida: true }); return false; }
  const antes = { ativo: !!ST.ativo, admin: !!ST.admin, aguardando: ST.aguardando || 0 };
  Object.assign(ST, d); lembrarConta();
  if (!!d.ativo !== antes.ativo || !!d.admin !== antes.admin) {
    if ($('painel').open) $('painel').close();
    Mov.fecharTudo(); rede();
    if (d.ativo) { fila.sincronizar(); Mov.aviso('Seu acesso foi liberado.'); }
    route(); return false;
  }
  if (ST.admin && (ST.aguardando || 0) !== antes.aguardando) {
    renderNav(tela); avisoAguardando();
    if (ST.aguardando > antes.aguardando && tela === 'admin') renderAdmin(true);
  }
  return true;
}
async function conferirConta() {
  const atual = ST; if (!atual) return;
  if (atual.semRede) return revalidar();
  const { data, error } = await sb.rpc('meu_estado');
  if (!error && data && atual === ST) aplicarEstado(data);
}
let batida = 0;
function pulso() {
  if (document.visibilityState === 'hidden' || !ST) return;
  if (tela === 'admin') renderAdmin(true);
  // Quem espera liberação confere a cada 30 s; os outros, a cada minuto.
  if (++batida % 2 && ST.ativo && !ST.semRede) { if (naFila().some(p => p.estado !== 'recusado')) fila.sincronizar(); return; } // pedido parado tenta a cada 30 s
  conferirConta();
  if (ST.semRede || !ST.ativo) return;
  fila?.sincronizar(); operacao.notificar(); sb.rpc('heartbeat').then(() => {});
}
$('f2fa').onsubmit = async e => {
  e.preventDefault();
  const { data: f, error: semLista } = await sb.auth.mfa.listFactors();
  if (semLista) return msg($('tfMsg'), tr(semLista));
  const fac = f?.totp?.find(x => x.status === 'verified');
  if (!fac) return msg($('tfMsg'), 'Nenhum autenticador encontrado.');
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: fac.id, code: $('tfCode').value.trim() });
  $('tfCode').value = '';
  if (error) return msg($('tfMsg'), tr(error));
  if (pendingNova) { pendingNova = false; openAuth('nova'); return; }
  posLogin(false);
};

/* esqueci a senha: e-mail */
$('fgTabEmail').onclick = () => { $('fgTabEmail').setAttribute('aria-selected', true); $('fgTabSms').setAttribute('aria-selected', false); show($('fFgEmail'), true); show($('fFgSms'), false); };
$('fgTabSms').onclick = () => { $('fgTabEmail').setAttribute('aria-selected', false); $('fgTabSms').setAttribute('aria-selected', true); show($('fFgEmail'), false); show($('fFgSms'), true); };
$('fFgEmail').onsubmit = async e => {
  e.preventDefault(); const M = $('fgEmailMsg'); msg(M, 'Enviando…', 'warn');
  const { error } = await sb.auth.resetPasswordForEmail($('fgEmail').value.trim(), { redirectTo: SITE });
  if (error) return msg(M, tr(error));
  msg(M, 'Se este e-mail estiver cadastrado, você vai receber o link em instantes. Veja também o spam.', 'ok');
};
/* esqueci a senha: SMS */
$('fFgSms').onsubmit = async e => {
  e.preventDefault(); const M = $('fgSmsMsg');
  if (!smsTel) {
    const tel = phoneE164($('fgTel').value); if (!tel) return msg(M, 'Celular inválido.');
    msg(M, 'Enviando…', 'warn');
    const { error } = await sb.auth.signInWithOtp({ phone: tel, options: { shouldCreateUser: false } });
    if (error) return msg(M, /not found|signups not allowed/i.test(error.message) ? 'Este celular não está cadastrado para recuperação.' : tr(error));
    smsTel = tel; show($('fgSmsCodeBox'), true); $('fgSmsBtn').textContent = 'Confirmar código'; msg(M, 'Código enviado por SMS.', 'ok'); return;
  }
  const { error } = await sb.auth.verifyOtp({ phone: smsTel, token: $('fgSmsCode').value.trim(), type: 'sms' });
  if (error) return msg(M, tr(error));
  smsTel = null; show($('fgSmsCodeBox'), false); $('fgSmsBtn').textContent = 'Enviar código'; $('fgSmsCode').value = '';
  pedirNovaSenha();
};
/* nova senha (vale para e-mail e SMS) */
let pendingNova = false;
async function pedirNovaSenha() {
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') { pendingNova = true; openAuth('mfa'); return; }
  openAuth('nova');
}
$('fNovaSenha').onsubmit = async e => {
  e.preventDefault(); const M = $('nsMsg'); const p = $('nsPw').value;
  if (!pwRule(p)) return msg(M, 'Mínimo 10 caracteres com maiúscula, minúscula, número e símbolo.');
  if (p !== $('nsPw2').value) return msg(M, 'As senhas não conferem.');
  const { error } = await sb.auth.updateUser({ password: p });
  $('nsPw').value = $('nsPw2').value = '';
  if (error) return msg(M, tr(error));
  history.replaceState(null, '', location.pathname);
  posLogin(false);
};
/* link do e-mail colado no app (confirmação de cadastro ou troca de senha).
   Aceita o link original do e-mail (.../auth/v1/verify?token=...&type=...)
   ou o endereço final com #access_token=... */
async function usarLinkColado(txt, M) {
  let u; try { u = new URL(String(txt).trim()); } catch { return msg(M, 'Cole o link completo, que começa com https://'); }
  const q = u.searchParams, h = new URLSearchParams(u.hash.slice(1));
  const token = q.get('token_hash') || q.get('token'), type = q.get('type');
  msg(M, 'Conferindo…', 'warn');
  if (token && type) {
    if (!['signup', 'recovery', 'magiclink', 'invite', 'email', 'email_change'].includes(type)) return msg(M, 'Link de tipo desconhecido.');
    const { error } = await sb.auth.verifyOtp({ token_hash: token, type });
    if (error) return msg(M, tr(error));
    msg(M, '');
    return type === 'recovery' ? pedirNovaSenha() : posLogin(false);
  }
  const at = h.get('access_token'), rt = h.get('refresh_token');
  if (at && rt) {
    const { error } = await sb.auth.setSession({ access_token: at, refresh_token: rt });
    if (error) return msg(M, tr(error));
    msg(M, '');
    return h.get('type') === 'recovery' ? pedirNovaSenha() : posLogin(false);
  }
  if (h.get('error_description')) return msg(M, 'O link expirou ou já foi usado. Peça um novo.');
  msg(M, 'Este não parece ser o link do e-mail. Copie o endereço do botão/link do e-mail e cole aqui.');
}
$('confLinkBtn').onclick = () => usarLinkColado($('confLink').value, $('confLinkMsg'));
$('fgLinkBtn').onclick = () => usarLinkColado($('fgLink').value, $('fgLinkMsg'));
// Links de e-mail (confirmação de cadastro e troca de senha) voltam com o token no endereço
const veioDeLink = /access_token|error_description/.test(location.hash);
let recuperando = false;
sb.auth.onAuthStateChange(ev => {
  // Sessão que terminou sem a pessoa pedir (acesso revogado, senha trocada): os rascunhos ficam.
  if (ev === 'SIGNED_OUT') { if (ST && !saindo) setTimeout(() => { if (ST) sair('Sua sessão terminou. Entre de novo para continuar. O que você preencheu ficou guardado neste aparelho.'); }, 0); return; }
  if (ev === 'TOKEN_REFRESHED' && ST?.semRede) { setTimeout(revalidar, 0); return; }
  if (ev === 'PASSWORD_RECOVERY') { recuperando = true; setTimeout(pedirNovaSenha, 0); }
  else if (ev === 'SIGNED_IN' && veioDeLink) setTimeout(() => { if (!recuperando && !ST) { history.replaceState(null, '', location.pathname); posLogin(false); } }, 400);
});
if (/error_description/.test(location.hash)) { const d = new URLSearchParams(location.hash.slice(1)).get('error_description'); setTimeout(() => { openAuth('login'); msg($('lgMsg'), 'O link expirou ou já foi usado. ' + (d || ''), 'warn'); }, 0); }


/* ---------- roteamento ---------- */
function route(inicial) {
  if (!ST) return openAuth('login');
  const direto = inicial === true && Prefs.abrirTerminais();
  if (ST.admin) return direto ? openTerm() : renderPedidos();
  if (!ST.ativo) return renderLink();
  if (new URLSearchParams(location.search).get('abrir') === 'terminais') { history.replaceState(null, '', location.pathname); return openTerm(); }
  if (direto) return openTerm();
  renderHome();
}

/* ---------- administrador: cadastros aguardando liberação ---------- */
// Todo funcionário que se cadastra nasce SEM acesso: só o administrador libera.
function avisoAguardando() {
  const n = (ST && ST.admin && ST.aguardando) || 0;
  for (const id of ['pdAguarda', 'adAguarda']) {
    const el = $(id); if (!el) continue;
    show(el, n > 0);
    el.innerHTML = n ? `<b>${n} ${n === 1 ? 'funcionário aguarda' : 'funcionários aguardam'} a sua liberação.</b> ${id === 'pdAguarda' ? '<button class="mini pri" type="button" data-ir-admin>Ver cadastros</button>' : ''}` : '';
  }
}
document.addEventListener('click', e => { if (e.target.closest('[data-ir-admin]')) renderAdmin(); });

/* ---------- aguardando liberação ou suspenso ---------- */
async function renderLink() {
  view('link');
  const atual = ST, tit = $('v-link').querySelector('h1,h2'), txt = tit.nextElementSibling;
  if (!tit.dataset.padrao) { tit.dataset.padrao = tit.textContent; txt.dataset.padrao = txt.textContent; }
  const dizer = suspenso => {
    tit.textContent = suspenso ? 'Acesso suspenso' : tit.dataset.padrao;
    txt.textContent = suspenso ? 'O administrador suspendeu o seu acesso aos pedidos. Fale com ele para voltar a pedir.' : txt.dataset.padrao;
    for (const li of $('v-link').querySelectorAll('.passos li')) show(li, !suspenso || li.hasAttribute('aria-current'));
    const n = fila?.ler().length || 0;
    msg($('lkStatus'), (n ? (n === 1 ? '1 pedido está guardado neste aparelho e não foi enviado. Ele segue' : n + ' pedidos estão guardados neste aparelho e não foram enviados. Eles seguem') + ' quando o acesso for liberado. ' : '') + 'Esta tela muda sozinha quando o administrador liberar.', 'warn');
  };
  dizer(false); rede();
  if ($('secLink')) renderSec($('secLink'));
  const { data } = await sb.from('perfis').select('liberado_em').eq('id', atual.uid).maybeSingle();
  if (atual === ST && tela === 'link') dizer(!!data?.liberado_em);
}

/* ---------- pedidos (mesa.js) ---------- */
const filtroAdmin = () => ({ user: $('pdFunc').value, de: $('pdDe').value, ate: $('pdAte').value, etapa: $('pdEtapa').value, cat: $('pdCat').value, busca: $('pdBusca').value.trim() });
const estadoEnvio = p => fila?.estado?.(p.p_chave) || 'guardado';
const naFila = () => (fila?.ler() || []).map(p => ({ ...p, estado: estadoEnvio(p), erro: fila.erro(p.p_chave), incerto: fila.incerto(p.p_chave) }));
// O pedido já está na lista do servidor: pede a confirmação na hora, sem esperar a próxima rodada.
let confirmouEm = 0;
function confirmarEnvio() {
  if (Date.now() - confirmouEm < 10000) return;
  confirmouEm = Date.now(); setTimeout(() => fila?.sincronizar({ forcar: true }), 0);
}
const acoesPedido = {
  wa: o => window.abrirExterno('https://wa.me/?text=' + encodeURIComponent(orderText(o))),
  repetir: o => abrirItens(o.categoria, o.itens, o.obs),
  editar: o => abrirEdicao(o),
  async excluir(o, b) {
    const atual = ST;
    if (!await Mov.confirmar(`Excluir o pedido ${numero(o.id)}?\nFeito por ${o.autor_nome} em ${fmtDate(o.criado_em)}.\nNão dá para desfazer.`, { ok: 'Excluir pedido', perigo: true }) || atual !== ST) return;
    b.disabled = true; Mov.ocupado(b, true, 'Excluindo');
    const { error } = await sb.rpc('excluir_pedido', { p_id: o.id });
    if (atual !== ST) return;
    if (error) { b.disabled = false; Mov.ocupado(b, false); return Mov.aviso(tr(error), 'err'); }
    operacao.tirar(o.id); // os outros pedidos marcados continuam marcados
    mesaTodos.fechar(); Mov.aviso(`Pedido ${numero(o.id)} excluído.`);
    await mesaTodos.recarregar(); if (tela === 'pedidos' && (document.activeElement === document.body || !document.activeElement?.isConnected)) mesaTodos.focarAberto();
    operacao.dashboard(PD_USERS);
  },
  enviar: () => { if (!navigator.onLine) return Mov.aviso('Este aparelho está sem internet. O pedido continua guardado.', 'warn'); fila.sincronizar(); },
  corrigir: p => corrigirEnvio(p.p_chave),
  descartar: p => descartarEnvio(p.p_chave),
};
const comum = {
  $, esc, conta: () => ST, pagina: (f, n) => operacao.pagina(f, n), caixa: o => operacao.caixa(o), marcar: () => ST?.admin && operacao.atualizar(),
  mudarEtapa: (o, nova) => operacao.mudarEtapa(o, nova), historico: id => operacao.historico(id), texto: o => orderText(o), acoes: acoesPedido, espera: naFila, confirmar: confirmarEnvio, reler: id => operacao.reler(id),
};
const mesaTodos = Mesa({ ...comum, filtro: filtroAdmin, aoCarregar: resumoLista }, { lista: 'pdLista', paginas: 'pdPag', ficha: 'pdFicha', busca: 'pdBusca', secao: 'v-pedidos', admin: true });
const mesaMinha = Mesa({ ...comum, filtro: () => ({ etapa: $('homeEtapa').value, busca: $('homeBusca').value.trim() }) }, { lista: 'homeOrders', paginas: 'homePag', ficha: 'homeFicha', busca: 'homeBusca', secao: 'v-home' });
const mesaAtual = () => ({ pedidos: mesaTodos, home: mesaMinha }[tela]);

// Contagem, filtros ativos e exportação acompanham a lista do administrador.
function resumoLista({ carregando, total, filtro: f, falhou, antiga }) {
  const exporta = on => { for (const id of ['pdCopiar', 'pdWa', 'excel', 'pdf']) $(id).disabled = !on; };
  operacao.abas(f.etapa);
  if (carregando) return exporta(false);
  const filtrado = !!(f.de || f.ate || f.user || f.etapa || f.cat || f.busca), escondidos = [f.user, f.cat, f.de || f.ate].filter(Boolean).length;
  $('filtroTitulo').textContent = escondidos ? `Filtros (${escondidos})` : 'Filtros';
  $('pdLimpar').hidden = !filtrado;
  $('pdResumo').textContent = falhou ? '' : total + (total === 1 ? ' pedido' : ' pedidos');
  exporta(total > 0 && !antiga);
}

/* Leva itens de um pedido (repetir) ou da fila (corrigir) para a tela da categoria.
   Devolve true só quando os itens entraram no pedido em montagem. */
async function abrirItens(cat, itens, obs) {
  itens = structuredClone(itens); obs = obs || '';
  if (cat === 'engates') return Eng.restaurar(itens, obs, true);
  if (cat === 'mangueiras' || cat === 'vedacoes') return (cat === 'mangueiras' ? Mang : Ved).restaurar(itens, obs, { modo: 'repetir' });
  const atual = ST;
  if ((cart.length || $('tObs').value.trim()) && !await Mov.confirmar(`Trocar o pedido de terminais em montagem?\n${cart.length ? (cart.length === 1 ? '1 item do rascunho sai' : cart.length + ' itens do rascunho saem') : 'A observação do rascunho sai'} e os itens deste pedido entram no lugar.`, { ok: 'Trocar pedido' })) return false;
  if (atual !== ST) return false;
  const bons = itensTerminais(itens), fora = itens.length - bons.length;
  if (!bons.length) { Mov.aviso('Os itens deste pedido não podem ser copiados. Faça o pedido escolhendo os itens.', 'err'); return false; }
  miniaturas.clear(); desfeito = null; cart = []; juntarTerminais(bons); $('tObs').value = obs;
  openTerm(); verPedidoTerm(); msg($('cartMsg'), fora ? `${fora} de ${itens.length} itens não puderam ser copiados. Confira antes de enviar.` : 'Itens copiados. Confira antes de enviar.', 'warn');
  return !fora;
}

/* ---------- editar pedido (só administrador) ---------- */
let ED = null; // { pedido, eng, linhas: [{ codigo, qtd, item }], antes }
const retratoED = () => JSON.stringify([ED.linhas.map(l => [l.codigo, String(l.qtd)]), $('edObs').value]);
const edMudou = () => !!ED && retratoED() !== ED.antes;
const descartarED = () => Mov.confirmar(`Descartar as alterações do pedido ${numero(ED.pedido.id)}?\nO pedido continua como estava.`, { ok: 'Descartar alterações', perigo: true });
async function abrirEdicao(o) {
  if (o.categoria === 'mangueiras' || o.categoria === 'vedacoes') return (o.categoria === 'mangueiras' ? Mang : Ved).restaurar(o.itens, o.obs || '', { modo: 'editar', pedido: o });
  if (edMudou()) {
    if (ED.pedido.id === o.id) return view('editar'); // a edição que ficou aberta continua de onde parou
    if (!await descartarED()) return;
  }
  const eng = o.categoria === 'engates';
  ED = { pedido: { ...o }, eng, linhas: o.itens.map(i => ({ codigo: i.forn, qtd: Pedidos.qtd(i.qtd) || i.qtd, item: { ...i } })) };
  $('edNum').textContent = numero(o.id);
  $('edInfo').textContent = `${Itens.nomeCategoria(o.categoria)}, feito por ${o.autor_nome} em ${fmtDate(o.criado_em)}. ` + (eng ? 'Mude quantidades ou tire itens. Para incluir produtos, faça um pedido novo em Engates / Pinos.' : 'O código pode ser o da caixinha (FJ 06-06) ou o do fornecedor.');
  $('edObs').value = o.obs || ''; msg($('edMsg'), ''); show($('edAdd'), !eng);
  desenharEdicao(); ED.antes = retratoED();
  view('editar');
}
function linhaInfo(l) {
  const r = l.codigo.trim() ? convert(l.codigo) : { err: 'Digite o código.' };
  if (!r || r.err) return `<span class="campo-erro">${esc(r?.err || 'Digite o código.')}</span>`;
  return `<b class="cod">${esc(r.forn)}</b> <span class="mute">${esc(r.desc || '')}</span>${r.noCatalogo === false ? '<br><span class="aviso">Medida fora do catálogo: confira.</span>' : ''}`;
}
function desenharEdicao() {
  $('edItens').innerHTML = ED.linhas.map((l, n) => {
    const nome = ED.eng ? l.item.desc || l.item.forn : l.codigo || 'item ' + (n + 1);
    return `<div class="ed-item" data-n="${n}"><div class="ed-campos">
        ${ED.eng ? `<div class="ed-eng"><b>${esc(l.item.desc || '')}</b> <small>Ref.: ${esc(l.item.ref || l.item.forn)}${l.item.cod ? ', cód. ' + esc(l.item.cod) : ''}</small></div>` : `<div><label for="edC${n}">Código</label><input id="edC${n}" data-c="${n}" value="${esc(l.codigo)}" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="edI${n}"></div>`}
        <div><label for="edQ${n}">Quantidade</label><input id="edQ${n}" data-q="${n}" type="number" min="1" max="999999" inputmode="numeric" value="${esc(l.qtd)}"></div>
        <button type="button" class="mini perigo" data-x="${n}" aria-label="Tirar ${esc(nome)}">Tirar</button>
      </div>${ED.eng ? '' : `<div class="ed-info" id="edI${n}">${linhaInfo(l)}</div>`}</div>`;
  }).join('') || '<div class="vazio"><b>Nenhum item</b><p>Para apagar o pedido inteiro, use Excluir pedido.</p></div>';
}
$('edItens').addEventListener('input', e => {
  const { c, q } = e.target.dataset;
  if (c != null) { ED.linhas[c].codigo = e.target.value; $('edI' + c).innerHTML = linhaInfo(ED.linhas[c]); }
  if (q != null) ED.linhas[q].qtd = e.target.value;
});
$('edItens').addEventListener('click', e => {
  const x = e.target.closest('[data-x]'); if (!x) return;
  const n = Number(x.dataset.x), [tirada] = ED.linhas.splice(n, 1), de = ED;
  desenharEdicao(); ($('edItens').querySelectorAll('[data-x]')[Math.min(n, ED.linhas.length - 1)] || $('edObs')).focus();
  Mov.aviso('Item retirado.', 'ok', { rotulo: 'Desfazer', acao: () => { if (de !== ED) return; ED.linhas.splice(n, 0, tirada); desenharEdicao(); $('edQ' + n).focus(); } });
});
$('edAdd').onclick = () => { ED.linhas.push({ codigo: '', qtd: 1, item: {} }); desenharEdicao(); $('edC' + (ED.linhas.length - 1)).focus(); };
$('edCancelar').onclick = async () => {
  const de = ED;
  if (edMudou() && !await descartarED()) return;
  if (de !== ED) return;
  ED = null; voltarTela();
};
$('edSalvar').onclick = async () => {
  const M = $('edMsg'), bt = $('edSalvar'), de = ED;
  const falha = (n, t) => { msg(M, `Item ${n + 1}: ${t}`); ($('edC' + n) && /código/i.test(t) ? $('edC' + n) : $('edQ' + n))?.focus(); };
  if (!ED.linhas.length) return msg(M, 'O pedido precisa de pelo menos um item. Para apagar o pedido inteiro, use Excluir pedido.');
  const itens = [];
  for (const [n, l] of ED.linhas.entries()) {
    const qtd = Pedidos.qtd(l.qtd);
    const r = ED.eng ? null : convert(l.codigo);
    if (!ED.eng && (!r || r.err)) return falha(n, r?.err || 'digite o código.');
    if (!qtd) return falha(n, 'use uma quantidade inteira de 1 a 999999.');
    // Um código que não mudou mantém tudo o que o item já tinha.
    if (ED.eng || r.forn === l.item.forn) { const ex = !ED.eng && itens.find(i => i.forn === l.item.forn); if (ex) ex.qtd += qtd; else itens.push({ ...l.item, qtd }); continue; }
    if (!r.noCatalogo && (!await Mov.confirmar(`Usar ${r.forn}?\nEsta medida não aparece no catálogo.`, { ok: 'Usar código' }) || de !== ED)) return;
    const ex = itens.find(i => i.forn === r.forn);
    if (ex) ex.qtd += qtd; else itens.push({ nosso: r.nosso || l.codigo.trim().toUpperCase(), forn: r.forn, desc: r.desc || '', qtd });
  }
  const erro = Pedidos.validar(itens); if (erro) return msg(M, erro);
  if (!edMudou()) return msg(M, 'Nada mudou neste pedido.', 'warn');
  bt.disabled = true; Mov.ocupado(bt, true, 'Salvando');
  const atual = ST, recado = await gravarEdicao(ED.pedido, itens, $('edObs').value.trim());
  bt.disabled = false; Mov.ocupado(bt, false);
  if (atual !== ST) return;
  const aqui = de === ED && tela === 'editar';
  if (recado) return aqui ? msg(M, recado) : naoSalvou(de.pedido.id, recado);
  if (de === ED) ED = null;
  voltarDaEdicao(de.pedido.id, aqui);
};
// Quem saiu da edição antes da resposta também fica sabendo do resultado, sem ser tirado de onde está.
const naoSalvou = (id, motivo) => Mov.aviso(`Pedido ${numero(id)} não foi salvo. ${motivo}`, 'err');
function voltarDaEdicao(id, volta = true) {
  operacao.invalidar(); Mov.aviso(`Pedido ${numero(id)} atualizado.`);
  if (!volta) return tela === 'pedidos' && void mesaTodos.recarregar();
  Voltar.limpar(); voltarPara('pedidos'); mesaTodos.recarregar(); operacao.dashboard(PD_USERS);
}
/* Grava a edição só se ninguém mexeu nos itens ou na observação desde que o pedido foi aberto.
   Devolve '' quando salvou ou o motivo de não ter salvado. */
async function gravarEdicao(pedido, itens, obs) {
  const atual = ST, base = { p_id: pedido.id, p_itens: itens, p_obs: obs };
  let visto = pedido.editado_em ?? pedido.criado_em;
  for (let vez = 0; vez < 4; vez++) {
    let { data, error } = await sb.rpc('editar_pedido_versao', { ...base, p_visto: visto });
    if (error?.code === 'PGRST202') { ({ error } = await sb.rpc('editar_pedido', base)); data = { situacao: 'salvo' }; } // servidor sem a migração 005
    if (atual !== ST) return 'A sessão terminou.';
    if (error) return tr(error);
    if (data.situacao === 'salvo') return '';
    if (data.situacao === 'excluido') return 'Este pedido foi excluído por outra pessoa. Nada foi gravado.';
    const novo = data.pedido; visto = novo.editado_em ?? novo.criado_em;
    // Só a etapa mudou: a edição não mexe nela, então não há o que perguntar.
    if (JSON.stringify(novo.itens) === JSON.stringify(pedido.itens) && (novo.obs || '') === (pedido.obs || '')) continue;
    // Diz o que a outra pessoa mudou, com medidas, dúvida e observação: é isso que se perde.
    const agora = Operacao.mudancas({ acao: 'UPDATE', antes: { ...pedido, etapa: novo.etapa }, depois: novo }), sobra = agora.length - 8;
    if (sobra > 0) agora.splice(8, sobra, `E mais ${sobra} ${sobra === 1 ? 'mudança' : 'mudanças'}.`);
    if (!await Mov.confirmar(`Este pedido mudou enquanto você editava\n${novo.editado_por || 'Outra pessoa'} salvou outra versão em ${fmtDate(visto)}:\n${agora.join('\n')}\nSalvar a sua versão apaga essa mudança.`, { ok: 'Salvar a minha versão', perigo: true })) return 'Nada foi gravado. Outra pessoa mudou este pedido; volte para a lista para ver a versão nova.';
    if (atual !== ST) return 'A sessão terminou.';
    pedido = novo;
  }
  return 'O pedido está mudando neste momento. Tente salvar de novo.';
}

/* ---------- início do funcionário ---------- */
const MONTAGEM = { terminais: ['Terminais', () => { openTerm(); verPedidoTerm(); }], mangueiras: ['Mangueiras', () => Mang.abrir()], vedacoes: ['Gaxetas e raspadores', () => Ved.abrir()], engates: ['Engates / Pinos', () => openEngates()] };
const RASCUNHOS = Object.keys(MONTAGEM);
// Pedidos em montagem neste aparelho, contados do que está gravado.
function rascunhos() {
  return RASCUNHOS.flatMap(k => {
    const v = ler(k, null) || {}, itens = [v.itens, v.linhas, v.soltos].filter(Array.isArray).flat().length;
    const bancada = { mangueiras: Mang, vedacoes: Ved }[k], tem = bancada?.vazio ? !bancada.vazio() && !bancada.editando?.() : itens || String(v.obs || '').trim();
    return tem ? [{ k, nome: MONTAGEM[k][0], n: itens }] : [];
  });
}
function desenharRascunhos() {
  const el = $('homeRascunhos'); if (!el) return;
  const l = ST?.ativo ? rascunhos() : [];
  el.hidden = !l.length;
  el.innerHTML = l.length ? `<h2>Pedidos em montagem</h2><ul class="rascunhos">${l.map(r => `<li><button type="button" data-rasc="${r.k}"><b>${esc(r.nome)}</b><small>${r.n ? r.n + (r.n === 1 ? ' item' : ' itens') + ', ainda não enviado' : 'Começado, sem itens ainda'}</small><span>Continuar</span></button></li>`).join('')}</ul>` : '';
}
ligar('homeRascunhos', 'onclick', e => MONTAGEM[e.target.closest('[data-rasc]')?.dataset.rasc]?.[1]());
function renderHome() {
  view('home'); mesaMinha.fechar();
  $('homeTitle').textContent = 'Olá, ' + ST.nome.split(' ')[0]; $('homeSub').textContent = 'O que você precisa pedir?';
  renderCats($('catsHome'), abrirCategoria);
  desenharRascunhos();
  mesaMinha.carregar();
}

/* ---------- segurança da conta ---------- */
async function renderSec(el) {
  if (!el) return;
  const atual = ST;
  const { data: f, error: falha } = await sb.auth.mfa.listFactors();
  if (!atual || atual !== ST) return;
  const fac = f?.totp?.find(x => x.status === 'verified');
  el.innerHTML = `<h3>Segurança da conta</h3>
    <p>Verificação em duas etapas: <b>${falha ? 'não foi possível consultar' : fac ? 'ativada' : 'desativada'}</b></p>
    <p>Celular para recuperar a senha por SMS: <b>${ST.phone ? '+' + esc(ST.phone) : 'não cadastrado'}</b></p>
    <div class="row"><button type="button" data-a="2fa"${falha ? ' disabled' : ''}>${fac ? 'Desativar duas etapas' : 'Ativar duas etapas'}</button><button type="button" data-a="tel">${ST.phone ? 'Trocar celular' : 'Cadastrar celular'}</button></div>
    <div data-box></div>`;
  const box = el.querySelector('[data-box]');
  const aviso = (t, k) => { let m = box.querySelector('[data-m]'); if (!m) { box.innerHTML = '<div class="msg" data-m></div>'; m = box.firstChild; } msg(m, t, k); };
  el.onclick = async e => {
    const b = e.target.closest('button'), a = b?.dataset.a; if (!a || b.disabled) return;
    if (a === '2fa' && fac) {
      if (!await Mov.confirmar('Desativar a verificação em duas etapas?\nPara entrar vai bastar o e-mail e a senha.', { ok: 'Desativar', perigo: true }) || atual !== ST) return;
      const { error } = await sb.auth.mfa.unenroll({ factorId: fac.id }); if (error) return aviso(tr(error));
      await sb.auth.refreshSession(); if (atual === ST) renderSec(el); return;
    }
    if (a === '2fa') {
      b.disabled = true; Mov.ocupado(b, true);
      for (const x of (f?.all || []).filter(x => x.status === 'unverified')) await sb.auth.mfa.unenroll({ factorId: x.id });
      const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Celular ' + Date.now() });
      b.disabled = false; Mov.ocupado(b, false); if (atual !== ST) return;
      if (error) return aviso(tr(error));
      box.dataset.fid = data.id;
      box.innerHTML = `<p>1. Abra o Google Authenticator, Microsoft Authenticator ou similar e leia o código da imagem (ou digite a chave).</p>
        <div class="qr"><img alt="Código para ler com o aplicativo autenticador" width="180" height="180"></div><p class="secret"></p>
        <label for="tfNew">2. Digite o código de 6 dígitos que aparecer</label><input id="tfNew" inputmode="numeric" maxlength="6" autocomplete="one-time-code">
        <div class="msg" data-m></div><button type="button" class="pri" data-a="2faok">Ativar</button>`;
      box.querySelector('img').src = data.totp.qr_code; box.querySelector('.secret').textContent = data.totp.secret; $('tfNew').focus(); return;
    }
    if (a === '2faok') {
      const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: box.dataset.fid, code: $('tfNew').value.trim() });
      if (atual !== ST) return;
      if (error) return aviso(tr(error));
      await renderSec(el); Mov.aviso('Verificação em duas etapas ativada.'); return;
    }
    if (a === 'tel') {
      delete box.dataset.tel;
      box.innerHTML = `<label for="telNew">Celular (com DDD)</label><input id="telNew" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="(51) 99999-9999">
        <div class="hide" data-code><label for="telCode">Código recebido por SMS</label><input id="telCode" inputmode="numeric" maxlength="6" autocomplete="one-time-code"></div>
        <div class="msg" data-m></div><button type="button" class="pri" data-a="telSend">Enviar código</button>`; $('telNew').focus(); return;
    }
    if (a === 'telSend') {
      if (!box.dataset.tel) {
        const tel = phoneE164($('telNew').value); if (!tel) return aviso('Celular inválido.');
        const { error } = await sb.auth.updateUser({ phone: tel }); if (atual !== ST) return; if (error) return aviso(tr(error));
        box.dataset.tel = tel; show(box.querySelector('[data-code]'), true); b.textContent = 'Confirmar código'; $('telCode').focus(); return aviso('Código enviado.', 'ok');
      }
      const { data, error } = await sb.auth.verifyOtp({ phone: box.dataset.tel, token: $('telCode').value.trim(), type: 'phone_change' });
      if (atual !== ST) return; if (error) return aviso(tr(error));
      ST.phone = data.user?.phone; await renderSec(el); Mov.aviso('Celular cadastrado.');
    }
  };
}
/* ---------- meus dados ---------- */
let PRIV_TXT = '';
const soDig = v => String(v ?? '').replace(/\D/g, '');
function fmtDado(k, v) {
  const d = soDig(v);
  if (/^cpf/.test(k) && d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (k === 'cnpj' && d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  if ((k === 'celular' || k === 'telefone') && (d.length === 10 || d.length === 11)) return d.replace(/(\d{2})(\d{4,5})(\d{4})/, '($1) $2-$3');
  if (k === 'nascimento' && /^\d{4}-\d{2}-\d{2}$/.test(String(v))) return String(v).split('-').reverse().join('/');
  return String(v ?? '');
}
async function openPriv() {
  const atual=ST;
  view('priv'); msg($('privMsg'), ''); msg($('privCopyMsg'), '');
  const L = { cpf: 'CPF', nascimento: 'Nascimento', celular: 'Celular', cargo: 'Cargo', razao: 'Razão social', cnpj: 'CNPJ', ie: 'Inscrição estadual', endereco: 'Endereço', telefone: 'Telefone', responsavel: 'Responsável', cpf_responsavel: 'CPF do responsável' };
  desenharCfg(); renderSec($('secPriv'));
  const r = await sb.from(ST.tipo === 'pessoa' ? 'dados_pessoais' : 'empresa_dados').select('dados').maybeSingle();
  if (!atual || atual !== ST) return;
  const d = r.data?.dados || {};
  if (r.error) msg($('privCopyMsg'), 'Não foi possível carregar todos os dados. ' + tr(r.error));
  const linhas = [['Nome', ST.nome || ''], ['E-mail', ST.email || ''], ...Object.entries(d).filter(([, v]) => v !== null && v !== '').map(([k, v]) => [L[k] || k, fmtDado(k, v)])];
  PRIV_TXT = linhas.map(([k, v]) => `${k}: ${v}`).join('\n');
  $('privData').innerHTML = linhas.length ? linhas.map(([k, v]) => `<div class="dado"><dt>${esc(k)}</dt><dd>${esc(v) || '—'}</dd></div>`).join('') : '<div class="vazio">Nenhum dado encontrado.</div>';
}
ligar('privBack', 'onclick', voltarTela);
const textoExport = () => `MEUS DADOS (LGPD)\nGerado em ${new Date().toLocaleString('pt-BR')}\n\n${PRIV_TXT}\n`;
$('privCopy').onclick = async () => { try { await navigator.clipboard.writeText(textoExport()); msg($('privCopyMsg'), 'Copiado.', 'ok'); } catch { msg($('privCopyMsg'), 'Não foi possível copiar.'); } };
$('privExport').onclick = () => {
  const url = URL.createObjectURL(new Blob([textoExport()], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = 'meus-dados.txt'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000); msg($('privCopyMsg'), 'Arquivo meus-dados.txt baixado.', 'ok');
};
/* configurações adicionais (só neste aparelho; ver tema.js) */
function desenharCfg() {
  const t = Prefs.tema();
  document.querySelectorAll('#cfgTema [data-tema]').forEach(b => { const on = b.dataset.tema === t; b.setAttribute('aria-selected', on); b.setAttribute('aria-checked', on); });
  $('cfgDesc').checked = Prefs.descCarrinho();
  $('cfgAbrir').checked = Prefs.abrirTerminais();
  show($('cfgAbrirLinha'), !ST || (!ST.admin && ST.tipo === 'pessoa'));
}
$('cfgTema').onclick = e => { const b = e.target.closest('[data-tema]'); if (!b) return; Prefs.setTema(b.dataset.tema); desenharCfg(); };
$('cfgDesc').onchange = e => { Prefs.setDescCarrinho(e.target.checked); renderCart(); };
$('cfgAbrir').onchange = e => Prefs.setAbrirTerminais(e.target.checked);
$('privDel').onclick = async () => {
  const atual = ST, espera = fila?.ler().length || 0;
  if (!await Mov.confirmar(`Excluir a sua conta?\n${ST.tipo === 'empresa' ? 'Isso apaga a empresa, os vínculos e todos os pedidos dela.' : 'Seus dados pessoais são apagados e você perde o acesso.'} Não dá para desfazer.${espera ? '\n' + (espera === 1 ? '1 pedido ainda não foi enviado e será perdido.' : espera + ' pedidos ainda não foram enviados e serão perdidos.') : ''}`, { ok: 'Excluir minha conta', perigo: true, exigir: 'EXCLUIR' }) || atual !== ST) return;
  const b = $('privDel'); b.disabled = true; Mov.ocupado(b, true, 'Excluindo');
  const { error } = await sb.rpc('excluir_minha_conta');
  b.disabled = false; Mov.ocupado(b, false);
  if (atual !== ST) return;
  if (error) return msg($('privMsg'), tr(error));
  await sair('Conta excluída.', { contaExcluida: true });
};

/* ---------- terminais ----------
   De um lado a busca no catálogo e as fotos (lote.js); do outro o pedido em montagem. */
const { CODES, TABLE, DOUBLE, IMBMJ, convert } = window.CATALOGO;
let cart = [], fila = null;
let desfeito = null; // { item, pos } ou { tudo: { itens, obs } }
const pecas = n => n + (n === 1 ? ' peça' : ' peças');
const limpaTerminal = i => ({ ...i, forn: String(i.forn), qtd: Pedidos.qtd(i.qtd) });
// Rascunho gravado por outra versão ou danificado nunca impede a tela de abrir.
const itensTerminais = v => (Array.isArray(v) ? v : []).filter(i => i && typeof i === 'object' && i.forn && Pedidos.qtd(i.qtd)).map(limpaTerminal);
const bancadaTerm = () => $('v-term').querySelector('.bancada');
const telaTerm = t => { const b = bancadaTerm(); if (b) window.Nav?.tela ? Nav.tela(b, t) : (b.dataset.tela = t); };
const verPedidoTerm = () => { telaTerm('pedido'); if (!bancadaTerm()) $('cart').scrollIntoView({ block: 'center' }); };
function openTerm() {
  view('term'); telaTerm('montar'); buscarTerminal(); renderCart(); renderConvTable();
  if (matchMedia?.('(pointer:fine)').matches) $('buscaTerm').focus({ preventScroll: true });
}
ligar('termBack', 'onclick', voltarTela);
async function lerFoto(foto) {
  const { data, error } = await sb.functions.invoke('ler-foto', { body: { imagem: foto.b64, tipo: 'image/jpeg' } });
  if (error) { let t = semRede(error) || !navigator.onLine ? 'Sem conexão para ler a foto.' : 'Não foi possível ler a foto.'; try { t = (await error.context.json()).erro || t; } catch {} throw new Error(t); }
  return data;
}
const miniaturas = new Map();
// Soma no item igual ou acrescenta. Devolve o motivo quando não cabe.
function juntarTerminais(novos) {
  const juntos = cart.map(i => ({ ...i }));
  for (const i of novos) { const ex = juntos.find(x => x.forn === i.forn); if (ex) ex.qtd += i.qtd; else juntos.push(limpaTerminal(i)); }
  const erro = Pedidos.validar(juntos, 'terminais'); if (erro) return erro;
  cart = juntos; desfeito = null; return '';
}
const lote = Lote({
  root: $('lote'), read: lerFoto, convert, motivo: tr,
  associar: (barra, codigo) => {
    const v = ler('barras', []), dados = new Map(Array.isArray(v) ? v.filter(Array.isArray) : []);
    if (codigo) { dados.set(barra, codigo); guardar('barras', [...dados]); }
    return dados.get(barra);
  },
  corrigir: (info, codigo) => sb.from('correcoes_leitura').insert({ sugerido: info.codigo, corrigido: codigo.slice(0, 40), confianca: info.confianca }).then(({ error }) => { if (error) Operacao.erro('correção'); }),
  onAdd: (itens, fotos) => {
    const havia = cart.map(i => i.forn), erro = juntarTerminais(itens); if (erro) { Mov.aviso(erro, 'err'); return false; }
    itens.forEach((i, n) => { if (fotos[n]) miniaturas.set(i.forn, fotos[n]); });
    renderCart(); mostrarNoPedido(itens.map(i => i.forn), havia); buscarTerminal(); msg($('cartMsg'), `${itens.length} ${itens.length > 1 ? 'itens adicionados' : 'item adicionado'} ao pedido.`, 'ok'); return true;
  },
  aoMudar: () => { if (ST) atualizarCart(); },
});
const passoQtd = (i, nome) => `<div class="qtd-step"><button type="button" data-qs="-1" data-de="${esc(i.forn)}" aria-label="Diminuir quantidade de ${esc(nome)}">−</button><input type="number" min="1" max="999999" step="1" inputmode="numeric" value="${esc(i.qtd)}" data-q="${esc(i.forn)}" aria-label="Quantidade de ${esc(nome)}"><button type="button" data-qs="1" data-de="${esc(i.forn)}" aria-label="Aumentar quantidade de ${esc(nome)}">+</button></div>`;
function renderCart() {
  const linhas = cart.map(i => `<li class="item-pedido" data-id="${esc(i.forn)}">${miniaturas.has(i.forn) ? `<img class="item-foto" width="68" height="50" alt="" src="${esc(miniaturas.get(i.forn))}">` : ''}<div class="item-txt"><b class="item-nome cod">${esc(i.forn)}</b>${Prefs.descCarrinho() && (i.desc || i.nosso) ? `<span class="item-det">${esc([i.desc, i.nosso && i.nosso !== i.forn ? 'caixinha ' + i.nosso : ''].filter(Boolean).join(', '))}</span>` : ''}</div>${passoQtd(i, i.forn)}<div class="item-acoes"><button type="button" class="mini" data-r="${esc(i.forn)}" aria-label="Remover ${esc(i.forn)}">Remover</button></div></li>`);
  if (desfeito) linhas.splice(desfeito.tudo ? 0 : desfeito.pos, 0, `<li class="item-pedido removido"><span>${desfeito.tudo ? 'Pedido limpo.' : esc(desfeito.item.forn) + ' removido.'}</span><button type="button" class="link" data-desfazer>Desfazer</button></li>`);
  $('cart').innerHTML = linhas.length ? `<ol class="itens-pedido">${linhas.join('')}</ol>` : '<div class="vazio"><b>Nenhum item ainda</b><p>Busque o código ou fotografe a etiqueta.</p></div>';
  atualizarCart();
}
function atualizarCart(recado) {
  const n = cart.reduce((s, i) => s + i.qtd, 0), invalida = $('v-term').querySelector('[data-q][aria-invalid]'), tot = $('totalCart');
  $('btnFechar').disabled = !!invalida || (!cart.length && !lote.pendentes().total);
  $('btnLimpar').hidden = !cart.length && !$('tObs').value.trim();
  if (tot) { tot.innerHTML = '<b class="num-g"></b><small></small>'; tot.firstChild.textContent = pecas(n); tot.lastChild.textContent = invalida ? 'Corrija a quantidade' : cart.length + (cart.length === 1 ? ' item' : ' itens'); tot.classList.toggle('erro', !!invalida); }
  if (recado !== undefined) msg($('cartMsg'), recado, recado ? 'err' : 'ok');
  guardar('terminais', { itens: cart, obs: $('tObs').value, soltos: lote.soltos() });
}
const achar = forn => cart.find(i => i.forn === forn);
// A mesma peça aparece na busca e no pedido: muda as duas sem refazer as listas.
function mudarQtdTerm(forn, qtd, origem) {
  const i = achar(forn); if (!i) return;
  i.qtd = qtd;
  for (const c of $('v-term').querySelectorAll(`[data-q="${CSS.escape(forn)}"]`)) { c.removeAttribute('aria-invalid'); Mov.recado(c, ''); if (c !== origem) c.value = qtd; }
  atualizarCart('');
}
function tirarTerm(forn) {
  const pos = cart.findIndex(i => i.forn === forn); if (pos < 0) return;
  desfeito = { item: cart.splice(pos, 1)[0], pos };
  renderCart(); marcarAchados(); msg($('cartMsg'), ''); // "2 itens adicionados" deixa de valer
}
$('v-term').addEventListener('input', e => {
  const forn = e.target.dataset.q; if (!forn) return;
  const q = Pedidos.qtd(e.target.value);
  if (q) return mudarQtdTerm(forn, q, e.target);
  e.target.setAttribute('aria-invalid', 'true'); Mov.recado(e.target, 'Use de 1 a 999999');
  atualizarCart('Use uma quantidade inteira de 1 a 999999. Para tirar o item, use Remover.');
});
$('v-term').addEventListener('focusout', e => {
  if (!e.target.matches?.('[data-q][aria-invalid]')) return;
  const i = achar(e.target.dataset.q); e.target.removeAttribute('aria-invalid'); if (!i) return;
  e.target.value = i.qtd; Mov.recado(e.target, 'Voltou para ' + i.qtd, 'warn'); atualizarCart(); msg($('cartMsg'), `Quantidade inválida. ${i.forn} voltou para ${i.qtd}.`, 'warn');
});
$('v-term').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const { qs, de, r, f, add, solto, mais } = b.dataset;
  if (qs) {
    const i = achar(de); if (!i) return;
    if (i.qtd + Number(qs) < 1) { if (b.closest('#achados')) { tirarTerm(de); $('achados').querySelector(`[data-add="${CSS.escape(de)}"]`)?.focus(); } return; }
    mudarQtdTerm(de, Math.min(999999, i.qtd + Number(qs)));
  } else if (r) { tirarTerm(r); $('cart').querySelector('[data-desfazer]')?.focus(); }
  else if ('desfazer' in b.dataset) desfazerTerm();
  else if (f) { fav(f, true); b.setAttribute('aria-pressed', String(fav(f))); b.textContent = fav(f) ? '★' : '☆'; }
  else if (add) adicionarTerm(add, lerBusca().qtd);
  else if (solto) lote.manual(solto);
  else if (mais) { const antes = $('achados').querySelectorAll('.resultado').length; mostrarAte += 30; buscarTerminal(true); $('achados').querySelectorAll('.resultado')[antes]?.querySelector('[data-add]').focus(); }
});
function desfazerTerm() {
  if (!desfeito) return;
  const d = desfeito; desfeito = null;
  if (d.tudo) { cart = d.tudo.itens; $('tObs').value = d.tudo.obs; } else cart.splice(d.pos, 0, d.item);
  renderCart(); marcarAchados();
  (d.tudo ? $('tObs') : $('cart').querySelector(`[data-q="${CSS.escape(d.item.forn)}"]`))?.focus();
}
$('btnLimpar').onclick = async () => {
  const atual = ST, partes = [cart.length ? cart.length + (cart.length === 1 ? ' item' : ' itens') : '', $('tObs').value.trim() ? 'a observação' : ''].filter(Boolean);
  if (!partes.length || !await Mov.confirmar(`Limpar este pedido?\nVai sair do rascunho: ${partes.join(' e ')}.`, { ok: 'Limpar pedido', perigo: true }) || atual !== ST) return;
  desfeito = { tudo: { itens: cart, obs: $('tObs').value } }; cart = []; $('tObs').value = '';
  renderCart(); marcarAchados(); msg($('cartMsg'), ''); $('cart').querySelector('[data-desfazer]')?.focus();
};
$('tObs').oninput = () => atualizarCart();
ligar('camera', 'onclick', () => lote.camera(false));
ligar('barras', 'onclick', () => lote.camera(true));
if ($('totalCart') && !$('totalCart').dataset.ver) $('totalCart').onclick = verPedidoTerm;

/* revisar e enviar */
$('btnFechar').onclick = revisarTerm;
for (const [v, b] of [['v-term', 'btnFechar'], ['v-engates', 'egVer']]) $(v).addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.repeat && !$(b).disabled) { e.preventDefault(); $(b).click(); } });
function revisarTerm() {
  const p = lote.pendentes(), erro = cart.length ? Pedidos.validar(cart, 'terminais') : '';
  if (erro) return msg($('cartMsg'), erro);
  if (!cart.length && !p.total) return msg($('cartMsg'), 'Adicione pelo menos um item.', 'warn');
  const obs = $('tObs').value.trim(), prontas = p.total && !p.lendo && p.prontos === p.total;
  const falta = p.lendo ? 'Ainda há fotos sendo lidas.' : p.total ? (p.total === 1 ? 'Há 1 item na lista de leitura que ainda não entrou no pedido.' : `Há ${p.total} itens na lista de leitura que ainda não entraram no pedido.`) : '';
  Operacao.abrir('Revisar pedido de terminais', `<div class="revisao"><p class="revisao-resumo">${cart.length + (cart.length === 1 ? ' item, ' : ' itens, ') + pecas(cart.reduce((s, i) => s + i.qtd, 0))}</p>
    ${falta ? `<div class="msg warn"><p>${falta}</p><button type="button" data-t="soltos">${prontas ? 'Adicionar ao pedido' : 'Ver a lista'}</button></div>` : ''}
    <ul class="itens">${cart.map(i => `<li><span class="itens-txt"><b class="cod">${esc(i.forn)}</b>${i.desc ? `<small>${esc(i.desc)}</small>` : ''}</span><span class="itens-qtd"><b>${esc(i.qtd)}</b> un.</span></li>`).join('')}</ul>
    ${obs ? `<p class="obs">Observação: ${esc(obs)}</p>` : ''}<p class="msg err" data-r-msg role="alert"></p>
    <div class="painel-acoes"><button type="button" class="pri" id="confirmar"${cart.length ? '' : ' disabled'}>Enviar pedido</button><button type="button" data-t="voltar">Voltar e corrigir</button></div></div>`);
  const raiz = $('conteudo').firstElementChild, aberta = Date.now();
  raiz.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.t === 'voltar') $('painel').close();
    if (b.dataset.t === 'soltos') {
      $('painel').close();
      if (!prontas) { telaTerm('montar'); return lote.focar(); }
      if (await lote.adicionar()) revisarTerm();
    }
    // A mesma tecla que abriu a revisão não pode enviar.
    if (b.id === 'confirmar' && Date.now() - aberta > 350) enviarTerminais();
  };
  (falta ? raiz.querySelector('[data-t="soltos"]') : $('confirmar')).focus();
}
let enviandoTerm = false;
async function enviarTerminais() {
  if (enviandoTerm) return; enviandoTerm = true;
  const atual = ST, recado = document.createElement('p');
  try {
    $('painel').close();
    const foi = await enviar('terminais', structuredClone(cart), $('tObs').value.trim(), recado);
    if (atual !== ST) return;
    if (foi) { guardar('recentes', [...new Set([...cart.map(i => i.forn), ...listaDe('recentes')])].slice(0, 8)); miniaturas.clear(); cart = []; desfeito = null; $('tObs').value = ''; msg($('cartMsg'), ''); renderCart(); }
    else { revisarTerm(); const m = $('conteudo').querySelector('[data-r-msg]'); if (m) m.textContent = recado.textContent; }
  } finally { enviandoTerm = false; }
}

/* busca no catálogo */
const semAcento = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// "fj0606", "FJ 6-6" e "FJ 06-06" viram a mesma sequência: fj 06 06.
const medida = s => (semAcento(s).match(/[a-z]+|\d+/g) || []).flatMap(p => /^\d$/.test(p) ? ['0' + p] : /^\d{4}$/.test(p) ? [p.slice(0, 2), p.slice(2)] : [p]).join(' ');
// Sem separador nenhum: "fj450404" e "100f30808" não dizem onde um número acaba, então o código é comparado inteiro.
const junto = s => semAcento(s).replace(/[^a-z0-9]/g, '');
const catalogo = Object.entries(CODES).flatMap(([k, medidas]) => medidas.map(m => convert(k + '-' + m))).filter(i => i && !i.err)
  .map(i => ({ ...i, alvos: [medida(i.nosso), medida(i.forn), medida(i.forn).replace(/^\d{3} /, '')], juntos: [junto(i.nosso), junto(i.forn), junto(i.forn).replace(/^\d{3}/, '')], palavras: semAcento([i.forn, i.nosso, i.desc, 'multi conexões'].join(' ')).replace(/-/g, ' ') }));
// "3x FJ 06-06" ou "FJ 06-06 x3" já traz a quantidade.
function lerBusca() {
  const v = $('buscaTerm').value.trim(), antes = /^(\d{1,6})\s*x\s*(\S.*)$/i.exec(v), depois = /^(\S.*?)\s+x\s*(\d{1,6})$/i.exec(v);
  const [texto, qtd] = antes ? [antes[2], antes[1]] : depois ? [depois[1], depois[2]] : [v, 0];
  return Pedidos.qtd(qtd) ? { texto, qtd: Pedidos.qtd(qtd) } : { texto: v, qtd: 0 };
}
function procurar(texto) {
  const alvo = medida(texto), tudo = junto(texto), termos = semAcento(texto).replace(/-/g, ' ').split(/\s+/).filter(Boolean);
  if (!termos.length) return [];
  const nota = i => i.alvos.includes(alvo) || i.juntos.includes(tudo) ? 0 : !alvo ? 9 : i.alvos.some(a => a.startsWith(alvo)) || (tudo.length > 3 && i.juntos.some(a => a.startsWith(tudo))) ? 1 : i.alvos.some(a => (' ' + a + ' ').includes(' ' + alvo + ' ')) ? 2 : termos.every(t => i.palavras.includes(t)) ? 3 : 9;
  return catalogo.map(i => [nota(i), i]).filter(([n]) => n < 9).sort((a, b) => a[0] - b[0]);
}
let mostrarAte = 30;
const listaDe = k => { const v = ler(k, []); return Array.isArray(v) ? v : []; };
// Últimos códigos pedidos nesta conta: os enviados daqui ou, na falta deles, os dos pedidos já carregados.
function recentes() {
  const aqui = listaDe('recentes');
  if (aqui.length) return aqui;
  return [...new Set([...mesaMinha.pedidos(), ...mesaTodos.pedidos().filter(o => o.user_id === ST?.uid)].filter(o => o.categoria === 'terminais').flatMap(o => o.itens.map(i => i.forn)))].slice(0, 8);
}
function buscarTerminal(mantem) {
  if (mantem !== true) mostrarAte = 30;
  const { texto } = lerBusca(), favoritos = new Set(listaDe('favoritos'));
  const resultado = i => {
    const tem = achar(i.forn), on = favoritos.has(i.forn);
    return `<div class="resultado${tem ? ' no-pedido' : ''}" data-forn="${esc(i.forn)}"><button type="button" class="estrela" data-f="${esc(i.forn)}" aria-pressed="${on}" aria-label="Favorito: ${esc(i.nosso)}">${on ? '★' : '☆'}</button><button type="button" class="achado" data-add="${esc(i.forn)}"><b>${Itens.tela(i.nosso)}</b> <span class="cod">${Itens.tela(i.forn)}</span><small>${esc(i.desc)}</small></button><span class="achado-lado" data-lado>${lado(i, tem)}</span></div>`;
  };
  if (!texto) {
    const grupo = (tit, l) => l.length ? `<h2 class="achados-tit">${tit}</h2>` + l.map(resultado).join('') : '';
    $('achados').innerHTML = grupo('Favoritos', catalogo.filter(i => favoritos.has(i.forn)).slice(0, 30)) + grupo('Últimos pedidos', recentes().filter(f => !favoritos.has(f)).map(f => catalogo.find(i => i.forn === f)).filter(Boolean).slice(0, 8));
    return;
  }
  const lista = procurar(texto).sort((a, b) => a[0] - b[0] || Number(favoritos.has(b[1].forn)) - Number(favoritos.has(a[1].forn))).map(x => x[1]);
  const fora = lista.length ? null : convert(texto), recado = lista.length ? (lista.length === 1 ? '1 medida' : lista.length + ' medidas') : 'Nenhuma medida encontrada no catálogo.';
  $('achados').innerHTML = `<p class="mute achados-n" role="status">${recado}</p>` + lista.slice(0, mostrarAte).map(resultado).join('')
    + (lista.length > mostrarAte ? `<button type="button" class="link" data-mais="1">Mostrar mais ${Math.min(30, lista.length - mostrarAte)}</button>` : '')
    + (fora && !fora.err ? `<button type="button" data-solto="${esc(texto)}">Usar ${esc(fora.forn)} mesmo assim</button>` : '');
}
const lado = (i, tem) => tem ? passoQtd(tem, i.nosso) : `<button type="button" class="mini" data-add="${esc(i.forn)}" aria-label="Adicionar ${esc(i.nosso)}">Adicionar</button>`;
function marcarAchados() {
  for (const el of $('achados').querySelectorAll('.resultado')) {
    const i = catalogo.find(x => x.forn === el.dataset.forn), tem = achar(i.forn);
    el.classList.toggle('no-pedido', !!tem);
    el.querySelector('[data-lado]').innerHTML = lado(i, tem);
  }
}
// Entra com 1 e deixa a quantidade selecionada: basta digitar o número certo.
// Mostra no pedido o que acabou de entrar (abre espaço) ou de aumentar (brilha uma vez).
function mostrarNoPedido(fornecedor, jaEstavam) {
  for (const f of new Set(fornecedor)) { const li = $('cart').querySelector(`[data-id="${CSS.escape(f)}"]`); jaEstavam.includes(f) ? Mov.somou?.(li) : Mov.entrou?.(li); }
}
function adicionarTerm(forn, qtd) {
  const ja = achar(forn);
  if (!ja || qtd) {
    const { nosso, desc } = catalogo.find(i => i.forn === forn), erro = juntarTerminais([{ nosso, forn, desc, qtd: qtd || 1 }]);
    if (erro) return Mov.aviso(erro, 'err');
    renderCart(); mostrarNoPedido([forn], ja ? [forn] : []); marcarAchados(); msg($('cartMsg'), `${forn} ${ja ? 'somado' : 'adicionado'} ao pedido.`, 'ok');
  }
  if (qtd) { $('buscaTerm').focus(); $('buscaTerm').select(); return; }
  const c = $('achados').querySelector(`[data-q="${CSS.escape(forn)}"]`); c?.focus(); c?.select();
}
$('buscaTerm').oninput = () => buscarTerminal();
$('buscaTerm').onkeydown = e => {
  if (e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault();
  const { texto, qtd } = lerBusca(), l = procurar(texto);
  if (l.length && (l[0][0] === 0 || l.length === 1)) return adicionarTerm(l[0][1].forn, qtd);
  $('achados').querySelector('[data-add],[data-solto]')?.focus();
};
$('achados').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !e.target.dataset.q) return;
  e.preventDefault(); $('buscaTerm').focus(); $('buscaTerm').select();
});

/* ---------- texto do pedido e confirmação ---------- */
// Ex.: 01. Ref.: 0503030041 | Cód.: 6021800017 — Ponta de eixo entalhada 7/8" X 7/8" - 13 estrias (10 unidades)
const unidades = q => `(${q} ${+q === 1 ? 'unidade' : 'unidades'})`;
const linhaEngate = i => `Ref.: ${i.ref || i.forn || '-'} | Cód.: ${i.cod || '-'} — ${i.desc || ''} ${unidades(i.qtd)}`;
function orderText(o) {
  return `PEDIDO DE ${Itens.CATEGORIAS[o.categoria]?.titulo || String(o.categoria).toUpperCase()}\nEmpresa: ${EMPRESA}\nSolicitante: ${o.autor_nome}\nData: ${fmtDate(o.criado_em)}\nNº: ${o.id ? numero(o.id) : 'aguardando envio'}\n\n` +
    o.itens.map((i, n) => String(n + 1).padStart(2, '0') + '. ' + (i.esp ? Itens.linha(o.categoria, i) : o.categoria === 'engates' ? linhaEngate(i) : `${i.forn} - ${i.qtd} un.`)).join('\n') + (o.obs ? `\n\nObs.: ${o.obs}` : '');
}
/* Tela depois de enviar. Mostra a situação de verdade: guardado aqui, enviando, recebido ou recusado.
   "Recebido" só aparece com a resposta do servidor. */
let envioVisto = null, situacaoAntes = ''; // item da fila; com a resposta ganha .pedido
const SITUACAO = { // sinal, classe do estado, título, texto
  guardado: ['guardado', 'pendente', 'Pedido guardado neste aparelho', 'Ainda não chegou à Dorneles. O app envia sozinho quando houver conexão.'],
  falha: ['guardado', 'pendente', 'Pedido guardado neste aparelho', ''],
  enviando: ['enviando', 'pendente', 'Enviando pedido', 'Aguarde a confirmação do servidor.'],
  recebido: ['recebido', 'confirmado', 'Pedido recebido', ''],
  recusado: ['falha', 'recusado', 'Pedido não enviado', ''],
  excluido: ['falha', 'recusado', 'Pedido excluído', 'O administrador já tinha excluído este pedido.'],
  descartado: ['falha', 'recusado', 'Pedido descartado', 'Este pedido não foi enviado.'],
};
const situacaoEnvio = p => p.pedido ? (p.pedido.excluido ? 'excluido' : 'recebido') : fila?.estado(p.p_chave) || 'descartado';
function desenharEnvio() {
  const p = envioVisto; if (!p || !ST) return;
  const s = situacaoEnvio(p), [sinal, classe, tit, txt] = SITUACAO[s];
  const o = s === 'recebido' ? p.pedido : { autor_nome: ST.nome, criado_em: p.em || Date.now(), categoria: p.p_categoria, itens: p.p_itens, obs: p.p_obs };
  const frase = [s === 'recebido' ? 'Nº ' + numero(o.id) : txt, ['falha', 'recusado'].includes(s) ? fila.erro(p.p_chave) : ''].filter(Boolean).join(' '), est = $('doneEstado');
  if (est) { est.className = 'estado ' + classe; if (est.textContent !== frase) est.textContent = frase; } else msg($('doneMsg'), frase, classe === 'confirmado' ? 'ok' : 'warn');
  if (situacaoAntes !== s) { $('doneTit').textContent = tit; $('doneCheck').innerHTML = Mov.marca ? Mov.marca(sinal) : s === 'recebido' ? Mov.feito : ''; }
  situacaoAntes = s;
  $('doneTxt').innerHTML = Itens.tela(orderText(o));
  $('doneWa').href = 'https://wa.me/?text=' + encodeURIComponent(orderText(o));
  if ($('doneNovo')) $('doneNovo').textContent = s === 'recusado' ? 'Corrigir pedido' : 'Fazer outro pedido';
  $('doneBack').textContent = ST.admin ? 'Ver pedidos' : 'Ir para o início';
}
// O segundo toque em "Enviar pedido" cairia no menu ou no WhatsApp, que aparecem no mesmo lugar.
function mostrarEnvio(p) { Mov.escudo(); Mov.arrumar(true); envioVisto = p; situacaoAntes = ''; msg($('doneMsg'), ''); view('done'); desenharEnvio(); }
$('doneCopy').onclick = async () => { try { await navigator.clipboard.writeText($('doneTxt').textContent); Mov.copiado ? Mov.copiado($('doneCopy')) : msg($('doneMsg'), 'Copiado.', 'ok'); } catch { msg($('doneMsg'), 'Selecione o texto e copie.', 'warn'); } };
$('doneBack').onclick = () => { Voltar.limpar(); voltarPara(raiz()); };
ligar('doneNovo', 'onclick', () => { if (!envioVisto) return route(); situacaoEnvio(envioVisto) === 'recusado' ? corrigirEnvio(envioVisto.p_chave) : abrirSecao(SECAO[envioVisto.p_categoria]); });
function renderConvTable() {
  if ($('convTable').firstChild) return;
  $('convTable').innerHTML = `<table><thead><tr><th>Nosso</th><th>Fornecedor</th><th>Descrição no catálogo</th></tr></thead><tbody>${TABLE.map(r => `<tr><td>${esc(r[1] + r[2])} xx-xx${r[3].t ? ' Txx' : ''}${r[3].psi ? ' ' + esc(r[3].psi) + 'psi' : ''}</td><td class="num">${esc(r[0])}-xx-xx${r[3].t ? '-Txx' : ''}</td><td>${esc(r[4])}</td></tr>`).join('')}${Object.entries(DOUBLE).map(([k, v]) => `<tr><td>${esc(k.replace('-', ' XX - '))} XX</td><td class="num">${esc(v[0])}-xx-xx</td><td>${esc(v[1])}</td></tr>`).join('')}<tr><td>IMBMJ XX-XX</td><td class="num">${esc(IMBMJ[0])}-xx-xx</td><td>${esc(IMBMJ[1])}</td></tr></tbody></table>`;
}

/* ---------- todos os pedidos (administrador) ---------- */
let PD_USERS = null;
/* completo: abre a tela. Sem isso, só a lista muda (filtro, busca, etapa). A seleção continua nos dois casos. */
async function renderPedidos(completo = true) {
  const atual = ST; if (!atual?.admin) return;
  // Filtro ou busca que termina depois que a pessoa já saiu daqui não pode trazê-la de volta.
  if (!completo && tela !== 'pedidos') return mesaTodos.vencer();
  if (completo) { view('pedidos'); mesaTodos.fechar(); }
  msg($('pdMsg'), ''); avisoAguardando();
  mesaTodos.carregar();
  if (completo) operacao.dashboard(PD_USERS || undefined);
  if (PD_USERS) return;
  const { data, error } = await sb.rpc('admin_painel');
  if (ST !== atual) return;
  if (error) return msg($('pdMsg'), 'Não foi possível carregar a lista de funcionários do filtro.', 'warn');
  PD_USERS = data.pessoas || [];
  const escolhido = $('pdFunc').value;
  $('pdFunc').innerHTML = '<option value="">Todos</option>' + PD_USERS.map(p => '<option value="' + esc(p.id) + '">' + esc(p.nome) + '</option>').join('');
  $('pdFunc').value = escolhido;
  if ($('pdFunc').selectedIndex < 0) { $('pdFunc').selectedIndex = 0; mesaTodos.carregar(); }
  if (completo) operacao.dashboard(PD_USERS);
}
for (const id of ['pdFunc', 'pdDe', 'pdAte', 'pdEtapa', 'pdCat']) ligar(id, 'onchange', () => renderPedidos(false));
let pdBuscaT, homeBuscaT;
$('pdBusca').oninput = () => { clearTimeout(pdBuscaT); pdBuscaT = setTimeout(() => renderPedidos(false), 220); };
$('homeEtapa').onchange = () => mesaMinha.carregar();
$('homeBusca').oninput = () => { clearTimeout(homeBuscaT); homeBuscaT = setTimeout(() => mesaMinha.carregar(), 220); };
$('pdLimpar').onclick = () => {
  for (const id of ['pdFunc', 'pdDe', 'pdAte', 'pdEtapa', 'pdCat', 'pdBusca']) $(id).value = '';
  renderPedidos(false);
};
/* copiar / WhatsApp: a seleção ou todos os pedidos do filtro (não só a página) */
async function textoLista(botao) {
  const atual = ST;
  Mov.ocupado(botao, true);
  const lista = await operacao.escolhidos();
  Mov.ocupado(botao, false);
  if (atual !== ST || !lista) return null;
  if (!lista.length) { Mov.aviso('Nenhum pedido no filtro.', 'warn'); return null; }
  return { n: lista.length, t: lista.map(orderText).join('\n\n----------\n\n') };
}
$('pdCopiar').onclick = async () => {
  const r = await textoLista($('pdCopiar')); if (!r) return;
  try { await navigator.clipboard.writeText(r.t); Mov.aviso(`${r.n} ${r.n === 1 ? 'pedido copiado' : 'pedidos copiados'}.`); } catch { Mov.aviso('Não foi possível copiar.', 'err'); }
};
$('pdWa').onclick = async () => {
  const r = await textoLista($('pdWa')); if (!r) return;
  if (r.t.length > 6000) return Mov.aviso(`${r.n} pedidos não cabem em uma mensagem do WhatsApp. Selecione menos pedidos ou use Copiar.`, 'warn');
  window.abrirExterno('https://wa.me/?text=' + encodeURIComponent(r.t));
};

/* ---------- funcionários (administrador) ---------- */
const ACAO_TXT = { liberar: 'liberou', negar: 'negou o acesso de', cadastrou: 'cadastrou e liberou', suspender: 'suspendeu', remover: 'removeu', bloquear: 'bloqueou', desbloquear: 'desbloqueou', encerrar_sessoes: 'desconectou' };
let adOcupado = false, adVisto = '';
const aguarda = c => !c.admin && !c.voce && !c.ativo && !c.liberado_em && (!c.tipo || c.tipo === 'pessoa');
function adConta(c) {
  const empresa = c.tipo && c.tipo !== 'pessoa', espera = aguarda(c);
  const tags = [
    c.admin ? '<span class="pill">administrador</span>' : empresa ? '<span class="pill bad">conta de empresa (desativada)</span>' : c.ativo ? '<span class="pill on">liberado</span>' : espera ? '<span class="pill pend">aguardando liberação</span>' : '<span class="pill bad">suspenso</span>',
    c.online ? '<span class="pill on">online</span>' : '',
    c.bloqueado ? '<span class="pill bad">bloqueado</span>' : '',
    c.confirmado ? '' : '<span class="pill pend">e-mail não confirmado</span>',
    c.duas_etapas ? '<span class="pill">2 etapas</span>' : '',
  ].join(' ') + `<small class="ad-login">Último acesso: ${c.ultimo_login ? esc(fmtDate(c.ultimo_login)) : 'nunca'}</small>`;
  if (c.admin || c.voce) return { tags, acoes: '' };
  const bt = (ad, rotulo, classe = '') => `<button type="button" class="${classe}" data-ad="${ad}" data-id="${esc(c.id)}" data-nome="${esc(c.nome)}" aria-label="${rotulo} ${esc(c.nome)}">${rotulo}</button>`;
  if (empresa) return { tags, acoes: bt('remover', 'Remover', 'mini perigo') };
  if (espera) return { tags, acoes: bt('liberar', 'Liberar', 'mini pri') + bt('negar', 'Negar', 'mini perigo') };
  // Uma ação à vista; as que tiram a pessoa do ar ficam no menu.
  return { tags, acoes: bt(c.ativo ? 'suspender' : 'liberar', c.ativo ? 'Suspender' : 'Liberar', c.ativo ? 'mini' : 'mini pri') + `<details class="menu"><summary aria-label="Mais ações para ${esc(c.nome)}">Mais ações</summary><div>${bt(c.bloqueado ? 'desbloquear' : 'bloquear', c.bloqueado ? 'Desbloquear' : 'Bloquear')}${bt('encerrar_sessoes', 'Desconectar')}${bt('remover', 'Remover', 'perigo')}</div></details>` };
}
async function renderAdmin(silencioso = false) {
  if (adOcupado) return;
  if (!silencioso) { view('admin'); adVisto = ''; if (!$('adUsers').firstChild) $('adUsers').innerHTML = Mov.esqueleto(4); }
  const adm = ST;
  const { data: A, error } = await sb.rpc('admin_painel');
  if (!adm || adm !== ST || adOcupado) return;
  if (error) {
    if (silencioso && adVisto) return;
    $('adUsers').innerHTML = `<div class="falha" role="alert"><b>Não foi possível carregar os funcionários</b><p>${esc(tr(error))}</p><button type="button">Tentar de novo</button></div>`;
    $('adUsers').querySelector('button').onclick = () => renderAdmin(); return;
  }
  PD_USERS = null;
  ST.aguardando = A.aguardando || 0; renderNav(tela); avisoAguardando();
  if (tela !== 'admin') return;
  // Atualização de fundo: não refaz a lista com menu aberto, nem quando nada mudou.
  const novo = JSON.stringify([A.pessoas, A.historico, A.total_pedidos]);
  if (novo === adVisto || (silencioso && adVisto && $('adUsers').querySelector('details[open]'))) return;
  const f = $('adUsers').contains(document.activeElement) ? { ...document.activeElement.dataset } : null; adVisto = novo;
  const pessoas = [...A.pessoas].sort((a, b) => Number(aguarda(b)) - Number(aguarda(a)));
  $('adStats').innerHTML = [[A.pessoas.filter(p => !p.tipo || p.tipo === 'pessoa').length, 'contas'], [A.aguardando || 0, 'aguardando liberação'], [A.pessoas.filter(p => p.online).length, 'online agora'], [A.total_pedidos, 'pedidos']].map(([n, l]) => `<div><b>${esc(n)}</b>${l}</div>`).join('');
  $('adUsers').innerHTML = pessoas.length ? `<table class="stack pessoas"><thead><tr><th scope="col">Nome</th><th scope="col">Pedidos</th><th scope="col">Situação</th><th scope="col">Ações</th></tr></thead><tbody>${pessoas.map(p => { const x = adConta(p); return `<tr${aguarda(p) ? ' class="aguarda-linha"' : ''}><td><b>${esc(p.nome)}</b>${p.voce ? ' <span class="mute">(você)</span>' : ''}<div class="ademail">${esc(p.email || '')}</div><small class="mute">cadastro em ${esc(fmtDate(p.criado_em))}</small></td><td class="num">${esc(p.pedidos ?? 0)}</td><td>${x.tags}</td><td><div class="row acoes">${x.acoes}</div></td></tr>`; }).join('')}</tbody></table>` : '<div class="vazio"><b>Nenhuma conta ainda</b><p>Cadastre o primeiro funcionário no formulário abaixo.</p></div>';
  $('adLog').innerHTML = A.historico.length ? `<ul class="adlog">${A.historico.map(h => `<li><span class="mute">${esc(fmtDate(h.quando))}</span> Você ${esc(ACAO_TXT[h.acao] || h.acao)} <b>${esc(h.alvo)}</b></li>`).join('')}</ul>` : '<p class="mute">Nenhuma ação ainda.</p>';
  if (f?.ad) $('adUsers').querySelector(`[data-ad="${CSS.escape(f.ad)}"][data-id="${CSS.escape(f.id)}"]`)?.focus({ preventScroll: true });
}
/* administrador cadastra um funcionário (a conta já nasce liberada) */
function gerarSenha() {
  const G = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%&*?'];
  const r = n => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
  const ch = []; for (let i = 0; i < 12; i++) { const g = G[i < 4 ? i : r(4)]; ch.push(g[r(g.length)]); }
  for (let i = ch.length - 1; i > 0; i--) { const j = r(i + 1); [ch[i], ch[j]] = [ch[j], ch[i]]; }
  return ch.join('');
}
$('ncGerar').onclick = () => { $('ncSenha').value = gerarSenha(); $('ncSenha').type = 'text'; $('ncSenha').focus(); $('ncSenha').select(); };
$('fNovaConta').onsubmit = async e => {
  e.preventDefault(); const M = $('ncMsg');
  const nome = $('ncNome').value.trim(), email = $('ncEmail').value.trim().toLowerCase(), senha = $('ncSenha').value;
  if (nome.length < 3) return msg(M, 'Escreva o nome completo do funcionário.');
  if (!pwRule(senha)) return msg(M, 'A senha precisa de 10 caracteres ou mais, com maiúscula, minúscula, número e símbolo. Use "Gerar senha".');
  const b = $('ncBtn'), adm = ST; b.disabled = true; Mov.ocupado(b, true, 'Criando'); msg(M, 'Criando a conta.', 'warn');
  const { data, error } = await sb.functions.invoke('admin-contas', { body: { nome, email, senha } });
  b.disabled = false; Mov.ocupado(b, false);
  if (adm !== ST) return;
  let erro = data?.erro;
  if (error && !erro) { try { erro = (await error.context.json()).erro; } catch { erro = 'Não foi possível criar a conta. Verifique a internet e tente de novo.'; } }
  if (tela !== 'admin') Mov.aviso(erro ? 'A conta não foi criada. ' + erro : 'Conta criada. O e-mail e a senha estão em Funcionários.', erro ? 'err' : 'ok');
  if (erro) return msg(M, erro);
  $('fNovaConta').reset(); $('ncSenha').type = 'password';
  M.className = 'msg ' + (data.aviso ? 'warn' : 'ok');
  M.innerHTML = `<b>Conta criada${data.aviso ? '' : ' e liberada'}.</b> ${data.aviso ? esc(data.aviso) + ' ' : ''}Passe ao funcionário:<br>E-mail: <b>${esc(email)}</b><br>Senha: <b class="nc-senha">${esc(senha)}</b><br><span class="mute">Ele entra com esses dados e pode trocar a senha em Esqueci a senha. Esta senha não aparece de novo.</span> <button class="mini" type="button" id="ncCopiar">Copiar</button>`;
  show(M, true);
  $('ncCopiar').onclick = async () => { try { await navigator.clipboard.writeText(`Pedidos Dorneles\nE-mail: ${email}\nSenha: ${senha}`); $('ncCopiar').textContent = 'Copiado'; } catch {} };
  adVisto = ''; renderAdmin(true);
};
$('v-admin').addEventListener('click', async e => {
  const b = e.target.closest('[data-ad]'); if (!b) return;
  const { ad, id, nome } = b.dataset;
  const pergunta = {
    liberar: `Liberar "${nome}" para fazer pedidos?`,
    negar: `Negar o acesso de "${nome}"?\n\nO cadastro é apagado e a pessoa não entra no aplicativo. Se foi engano, ela pode se cadastrar de novo.`,
    suspender: `Suspender o acesso de "${nome}" aos pedidos?\n\nA conta continua existindo e os pedidos dela também. Você pode liberar de novo depois.`,
    remover: `Remover a conta de "${nome}"?\n\nA pessoa perde o acesso e os dados pessoais dela são apagados. Os pedidos que ela fez continuam visíveis para você. Não dá para desfazer.`,
    bloquear: `Bloquear "${nome}"?\n\nA conta não consegue mais entrar e é desconectada em até 1 hora em todos os aparelhos. Você pode desbloquear depois.`,
    desbloquear: `Desbloquear "${nome}"?`,
    encerrar_sessoes: `Desconectar "${nome}" de todos os aparelhos?\n\nUse se a senha vazou ou um celular foi perdido. A pessoa entra de novo com a senha, ou pelo "Esqueci a senha".`,
  }[ad];
  const adm=ST;
  if (!await Mov.confirmar(pergunta, { ok: { liberar: 'Liberar acesso', negar: 'Negar acesso', suspender: 'Suspender', remover: 'Remover conta', bloquear: 'Bloquear', desbloquear: 'Desbloquear', encerrar_sessoes: 'Desconectar' }[ad], perigo: ['negar', 'remover', 'bloquear'].includes(ad), exigir: ad === 'remover' ? 'REMOVER' : '' }) || adm !== ST) return;
  adOcupado = true; b.disabled = true; Mov.ocupado(b, true);
  const { error } = await sb.rpc('admin_acao', { alvo: id, acao: ad });
  adOcupado = false;
  if (adm !== ST) return;
  if (error) { b.disabled = false; Mov.ocupado(b, false); if (tela !== 'admin') return Mov.aviso(`${nome}: ${tr(error)}`, 'err'); return msg($('adMsg'), tr(error)); }
  msg($('adMsg'), ''); Mov.aviso(`Pronto: você ${ACAO_TXT[ad]} ${nome}.`);
  adVisto = ''; await renderAdmin(true); focarTitulo('admin');
});

/* ---------- mangueiras e vedações (bancada.js), engates (engates.js) ---------- */
const abrirSecao = s => ({ engates: openEngates, mangueiras: () => Mang.abrir(), vedacoes: () => Ved.abrir() }[s] || openTerm)();
const abrirCategoria = k => abrirSecao({ eng: 'engates', mang: 'mangueiras', rep: 'vedacoes' }[k]);
const chave = k => 'dorneles:' + ST.uid + ':' + k;
function guardar(k, v) {
  if (!ST?.uid) return;
  const aviso = $('noticia');
  try { localStorage.setItem(chave(k), JSON.stringify(v)); if (aviso.dataset.cheio) { aviso.textContent = ''; delete aviso.dataset.cheio; } }
  catch { aviso.dataset.cheio = 1; aviso.textContent = 'Este aparelho está sem espaço. O rascunho não está sendo guardado.'; }
}
function ler(k, padrao) { try { return JSON.parse(localStorage.getItem(chave(k))) ?? padrao; } catch { return padrao; } }
function fav(id, trocar) {
  const v = ler('favoritos', []), ids = new Set(Array.isArray(v) ? v : []);
  if (trocar) { if (ids.has(id)) ids.delete(id); else ids.add(id); guardar('favoritos', [...ids]); }
  return ids.has(id);
}
const comumPecas = { $, esc, view, route, enviar, voltar: voltarTela, passo: f => Voltar.passo(f), ativo: () => !!ST?.ativo };
const ctxBancada = {
  ...comumPecas, salvar: guardar, ler,
  // A bancada fecha a edição dela ao receber ''; a volta para a lista vem logo depois.
  async salvarEdicao(pedido, itens, obs) {
    const de = tela, atual = ST, erro = await gravarEdicao(pedido, itens, obs);
    if (atual !== ST) return erro;
    if (!erro) { const volta = tela === de; setTimeout(() => ST && voltarDaEdicao(pedido.id, volta), 0); }
    else if (tela !== de) naoSalvou(pedido.id, erro);
    return erro;
  },
};
const Mang = window.Mangueiras(ctxBancada), Ved = window.Vedacoes(ctxBancada);
const Eng = window.Engates({ ...comumPecas, msg, show, sb, tr, fav, salvar: linhas => guardar('engates', { linhas, obs: $('egObs').value }) });
delete window.Engates;
function openEngates() { return Eng.open(); }
const operacao = Operacao.iniciar({ sb, esc, $, estado: () => ST, orders: () => mesaTodos.pedidos(), filtro: filtroAdmin, renderPedidos, renderAdmin, fmtDate, aoMudarEtapa: ids => mesaTodos.mudou(ids), aoNovidade: () => { mesaTodos.vencer(); mesaMinha.vencer(); mesaAtual()?.conferir(0); } });

/* ---------- rede e fila de envio ---------- */
function rede(recado) {
  if (!fila || !ST) return;
  const lista = naFila(), fora = !navigator.onLine, mudo = ST.semRede === true, danos = fila.danos();
  $('rede').classList.toggle('calma', !fora && !mudo && !lista.length && !danos);
  $('conexao').classList.toggle('offline', fora || mudo);
  $('conexao').textContent = fora ? 'Sem internet' : mudo ? 'Servidor sem resposta' : 'Conectado';
  const s = $('syncMsg'), frase = recado || fila.resumo() || (fora || mudo ? 'Você pode montar pedidos. Eles seguem quando a conexão voltar.' : '');
  if (s.textContent !== frase) s.textContent = frase;
  if ($('danos').hidden !== !danos || $('danosTxt').textContent !== danos) { $('danos').hidden = !danos; $('danosTxt').textContent = danos; }
  $('sync').hidden = !lista.length || !ST.ativo;
  $('pendentes').hidden = !lista.length;
  const html = lista.map(p => `<div class="fila-item"><span class="fila-txt"><b>${esc(Itens.nomeCategoria(p.p_categoria))}</b> ${esc(p.p_itens.slice(0, 3).map(i => Itens.curto(p.p_categoria, i)).join('; '))}${p.p_itens.length > 3 ? ' e mais ' + (p.p_itens.length - 3) : ''}${p.erro ? `<small class="fila-erro">${esc(p.erro)}</small>` : ''}</span>${p.estado === 'recusado' && ST.ativo ? `<button type="button" class="mini" data-corrigir="${esc(p.p_chave)}">Corrigir</button>` : ''}<button type="button" class="mini perigo" data-rm-fila="${esc(p.p_chave)}">Descartar</button></div>`).join('');
  if ($('fila').dataset.v !== html) { $('fila').dataset.v = html; $('fila').innerHTML = html; }
  if (tela === 'done') desenharEnvio();
  mesaAtual()?.esperaMudou();
}
async function descartarEnvio(k) {
  const da = fila, atual = ST; if (!da?.ler().some(p => p.p_chave === k)) return;
  if (!await Mov.confirmar('Descartar este pedido?\n' + (da.incerto(k) ? 'Já houve uma tentativa sem resposta, e o servidor pode ter recebido este pedido. Confira na lista de pedidos antes de fazer outro igual.' : 'Ele não foi enviado e será apagado deste aparelho.'), { ok: 'Descartar pedido', perigo: true }) || atual !== ST) return;
  if (da.remover(k) === false) return Mov.aviso('Este pedido está sendo enviado agora. Aguarde a resposta.', 'warn');
  rede(); Mov.aviso('Pedido descartado.');
}
// Só sai da fila depois que os itens estão de volta no pedido em montagem.
async function corrigirEnvio(k) {
  const da = fila, p = da?.ler().find(x => x.p_chave === k), motivo = da?.erro(k);
  if (!p) return;
  const inteiro = await abrirItens(p.p_categoria, p.p_itens, p.p_obs);
  if (da !== fila) return;
  if (inteiro !== true) {
    // Só parte dos itens entrou: o original fica guardado, senão o resto se perderia.
    if (tela === SECAO[p.p_categoria]) Mov.aviso('Só parte dos itens foi copiada. O pedido original continua guardado na lista até você descartar.', 'warn');
    return;
  }
  da.remover(k); rede(); Mov.aviso(motivo || 'Corrija o pedido e envie de novo.', 'warn');
}
$('danosOk').onclick = () => { fila?.danosVistos(); rede(); };
$('fila').onclick = e => {
  const { rmFila, corrigir } = e.target.closest('button')?.dataset || {};
  if (rmFila) descartarEnvio(rmFila);
  if (corrigir) corrigirEnvio(corrigir);
};
$('sync').onclick = () => { if (ST?.semRede) revalidar(); fila?.sincronizar({ forcar: true }); };
addEventListener('online', () => { rede(); revalidar(); fila?.sincronizar(); mesaAtual()?.conferir(0); });
addEventListener('offline', () => rede());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !ST) return;
  const agora = Date.now(); if (agora - ultimaVisivel < 15000) return;
  ultimaVisivel = agora;
  conferirConta(); if (!ST.ativo || ST.semRede) return;
  fila?.sincronizar(); operacao.notificar(); mesaAtual()?.conferir();
});
function iniciarPedidos(estado) {
  try { localStorage.setItem(chave('ausente'), '0|'); } catch {}
  faxina(estado.uid);
  try { recebidos().length ? guardar('recebidos', recebidos()) : localStorage.removeItem(chave('recebidos')); } catch {} // passou de 24 h, sai do aparelho
  show($('rede'), true);
  const texto = v => typeof v === 'string' ? v : '', guardado = k => { const v = ler(k, null); return v && typeof v === 'object' ? v : {}; };
  const r = guardado('terminais'), eg = guardado('engates');
  cart = itensTerminais(r.itens); $('tObs').value = texto(r.obs); lote.restaurar(r.soltos);
  if (Array.isArray(eg.linhas)) Eng.restaurar(eg.linhas, texto(eg.obs));
  for (const [k, m] of [['mangueiras', Mang], ['vedacoes', Ved]]) { const v = guardado(k); if (v.itens) m.restaurar(v.itens, texto(v.obs), { modo: 'rascunho' }); }
  fila = Pedidos.fila(sb, estado.uid, () => ST === estado && !!estado.ativo && !estado.semRede, rede, recebido);
  rede(); fila.sincronizar(); if (!estado.semRede) operacao.notificar();
}
function recebido(o, item) {
  if (envioVisto?.p_chave === item.p_chave) envioVisto.pedido = o;
  if (!o.excluido) lembrarEnvio(o, item);
  // Quem está em outra tela só recebe um aviso: a tela não troca sozinha.
  if (tela === 'done' && envioVisto?.p_chave === item.p_chave) desenharEnvio();
  else Mov.aviso(o.excluido ? 'Um pedido guardado já tinha sido excluído pelo administrador.' : `Pedido recebido, nº ${numero(o.id)} (${Itens.nomeCategoria(o.categoria)}).`, o.excluido ? 'warn' : 'ok');
  operacao.invalidar(); mesaTodos.vencer(); mesaMinha.vencer(); mesaAtual()?.conferir(0);
}
/* Guarda o pedido na fila e abre a tela de confirmação. true: gravado, a aba pode limpar o rascunho.
   false: nada foi gravado, o motivo está em `el` e o rascunho fica. */
// Últimos recebidos, para perguntar antes de mandar outro igual no mesmo dia.
const conteudo = (cat, itens, obs) => JSON.stringify([cat, itens.map(i => [Itens.chave(cat, i), Number(i.qtd)]), String(obs ?? '').trim()]);
const recebidos = () => { const v = ler('recebidos', []); return (Array.isArray(v) ? v : []).filter(x => x && Date.now() - x.em < 86400000); };
function lembrarEnvio(o, item) {
  try { guardar('recebidos', [{ id: o.id, em: Date.now(), feito: item.em || 0, texto: conteudo(item.p_categoria, item.p_itens, item.p_obs) }, ...recebidos().filter(x => x.id !== o.id)].slice(0, 8)); } catch {}
}
async function enviar(cat, itens, obs, el) {
  const da = fila; if (!da || !ST?.ativo) { msg(el, 'Sua conta não está liberada para enviar.'); return false; }
  let k;
  // Toque duplo (menos de 2 s) não pergunta: a fila já trata como um só.
  // Também vale o que esta conta pediu em outro aparelho e já apareceu na lista de pedidos.
  const texto = conteudo(cat, itens, obs), agora = Date.now();
  const naLista = [...mesaMinha.pedidos(), ...mesaTodos.pedidos()].filter(o => o.user_id === ST.uid && agora - new Date(o.criado_em) < 86400000)
    .map(o => ({ id: o.id, em: +new Date(o.criado_em), feito: +new Date(o.criado_em), texto: conteudo(o.categoria, o.itens || [], o.obs) }));
  const igual = [...recebidos(), ...naLista].find(x => x.texto === texto), hora = igual && new Date(igual.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const repetido = !!igual && Date.now() - igual.feito >= 2000;
  if (repetido && !await Mov.confirmar(`Enviar outro pedido igual?\nO pedido nº ${numero(igual.id)}, com os mesmos itens, foi recebido às ${hora}.`, { ok: 'Enviar mais um' })) { msg(el, 'Nada foi enviado. O pedido continua montado aqui.', 'warn'); return false; }
  if (da !== fila) return false;
  try { k = da.incluir(cat, itens, obs, { repetido }); }
  catch (e) {
    if (e.code !== 'IDENTICO') { msg(el, e.message); return false; }
    if (!await Mov.confirmar('Enviar outro pedido igual?\nJá existe um pedido com os mesmos itens aguardando envio neste aparelho.', { ok: 'Enviar mais um' })) { msg(el, 'O pedido igual continua aguardando envio.', 'warn'); return false; }
    if (da !== fila) return false;
    try { k = da.incluir(cat, itens, obs, { repetido: true }); } catch (e2) { msg(el, e2.message); return false; }
  }
  mostrarEnvio(da.ler().find(p => p.p_chave === k) || { p_chave: k, p_categoria: cat, p_itens: itens, p_obs: obs });
  rede(); da.sincronizar();
  return true;
}
// O que está só na memória e se perde se o app reiniciar (ver atualizacao.js).
window.trabalhoAberto = () => [(edMudou() || Mang.editando?.() || Ved.editando?.()) && 'a edição de um pedido', lote.pendentes().fotos && 'fotos ainda não adicionadas ao pedido'].filter(Boolean);

/* ---------- início ---------- */
(async () => {
  if (veioDeLink) { faxina(); return openAuth('login'); }
  const { data: { session }, error } = await sb.auth.getSession();
  if (!session && !semRede(error)) faxina();
  if (!session) { if (!(semRede(error) && abrirSemRede())) openAuth('login'); return; }
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  const falta2 = aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2';
  // Conta já conhecida neste aparelho: abre na hora e confere com o servidor em seguida.
  if (falta2 || !session.user || !abrirSemRede(session.user.id, 'conferindo')) return posLogin(false);
  const atual = ST; await revalidar();
  if (ST === atual && ST.semRede) { ST.semRede = true; rede(); }
})();
}
