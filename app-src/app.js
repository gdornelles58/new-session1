/* Pedidos Dorneles: versão interna (apps Windows e Android) com Supabase.
   Administrador vê/edita/exclui todos os pedidos; funcionário vê e cria só os próprios. */
'use strict';
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const digits = s => String(s).replace(/\D/g, '');
const fmtDate = t => new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const msg = (el, t, k = 'err') => { el.className = 'msg ' + k; el.textContent = t || ''; };
const show = (el, on) => el.classList.toggle('hide', !on);
const phoneE164 = s => { let d = digits(s); if (d.startsWith('55') && d.length >= 12) d = d.slice(2); return d.length >= 10 && d.length <= 11 ? '+55' + d : null; };
const pwRule = p => p.length >= 10 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p);
function cpfOk(c) { c = digits(c); if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false; for (const t of [9, 10]) { let s = 0; for (let i = 0; i < t; i++) s += +c[i] * (t + 1 - i); if ((s * 10 % 11) % 10 !== +c[t]) return false; } return true; }
function cnpjOk(c) { c = digits(c); if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false; const w = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; for (const t of [12, 13]) { let s = 0; for (let i = 0; i < t; i++) s += +c[i] * w[i + 13 - t]; const d = s % 11 < 2 ? 0 : 11 - s % 11; if (d !== +c[t]) return false; } return true; }
const ERR = {
  'Invalid login credentials': 'E-mail ou senha incorretos.',
  'Email not confirmed': 'Confirme seu e-mail antes de entrar (veja sua caixa de entrada e o spam).',
  'User already registered': 'Já existe cadastro com este e-mail.',
  'Database error saving new user': 'Não foi possível concluir o cadastro. Este e-mail pode já estar cadastrado.',
  'Invalid TOTP code entered': 'Código incorreto.',
  'Token has expired or is invalid': 'Código inválido ou vencido.',
};
const tr = e => { const m = e?.message || String(e); for (const k in ERR) if (m.includes(k)) return ERR[k]; if (/email rate limit/i.test(m)) return 'O limite de e-mails por hora do servidor foi atingido. Se você já tentou se cadastrar, confira sua caixa de entrada (e o spam) e tente entrar. Senão, aguarde cerca de 1 hora.'; if (/rate limit|too many/i.test(m)) return 'Muitas tentativas. Aguarde alguns minutos.'; return m; };

/* ---------- conexão ---------- */
const CFG = window.CONFIG || {};
if (!CFG.SUPABASE_URL || /COLE/.test(CFG.SUPABASE_URL)) {
  msg($('cfgMsg'), 'Falta configurar o servidor: preencha o arquivo config.js (veja o guia COMO-COLOCAR-NO-AR).');
  throw new Error('config');
}
const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' },
});
// Para onde os links de e-mail voltam. No app, o link é colado na tela (veja usarLinkColado);
// REDIRECT_URL em config.js é opcional (ex.: um endereço permitido em Supabase > Auth > URL Configuration).
const SITE = CFG.REDIRECT_URL || undefined;
const EMPRESA = 'Dorneles Mango Hidráulica';

/* ---------- navegação ---------- */
const VIEWS = ['welcome', 'auth', 'link', 'home', 'term', 'mangueiras', 'vedacoes', 'engates', 'egpedido', 'done', 'pedidos', 'editar', 'admin', 'priv', 'politica'];
let lastView = 'welcome';
function view(v) { VIEWS.forEach(x => show($('v-' + x), x === v)); if (v !== 'politica') lastView = v; scrollTo(0, 0); renderNav(v); }
function renderNav(v) {
  const it = []; const I = (k, label, icon, go, badge) => it.push({ k, label, icon, go, badge });
  if (!ST) { I('welcome', 'Início', 'home', () => view('welcome')); I('auth', 'Entrar', 'login', () => openAuth('login')); }
  else if (ST.admin) { I('pedidos', 'Pedidos', 'list', () => renderPedidos()); I('term', 'Terminais', 'box', () => openTerm()); I('mangueiras', 'Mangueiras', 'mangueira', () => Mang.abrir()); I('vedacoes', 'Gaxetas e raspadores', 'vedacao', () => Ved.abrir()); I('engates', 'Engates / Pinos', 'engate', () => openEngates()); I('admin', 'Funcionários', 'building', () => renderAdmin(), ST.aguardando || 0); I('priv', 'Meus dados', 'user', () => openPriv()); }
  else if (ST.ativo) { I('home', 'Início', 'home', () => renderHome()); I('term', 'Terminais', 'box', () => openTerm()); I('mangueiras', 'Mangueiras', 'mangueira', () => Mang.abrir()); I('vedacoes', 'Gaxetas e raspadores', 'vedacao', () => Ved.abrir()); I('engates', 'Engates / Pinos', 'engate', () => openEngates()); I('priv', 'Meus dados', 'user', () => openPriv()); }
  else { I('link', 'Aguardando', 'link', () => renderLink()); I('priv', 'Meus dados', 'user', () => openPriv()); }
  I('politica', 'Privacidade', 'shield', () => view('politica'));
  if (ST) I('sair', 'Sair', 'logout', () => sair());
  Nav.render(it, { done: ST && ST.admin ? 'pedidos' : 'term', editar: 'pedidos', egpedido: 'engates' }[v] || v);
}
let ST = null; // estado do usuário (meu_estado)
let idleT, warnT, beatT;
let ultimaVisivel = 0;
function touch() {
  if (!ST) return;
  clearTimeout(idleT); clearTimeout(warnT);
  if ($('noticia').textContent.startsWith('Sessão será')) $('noticia').textContent = '';
  warnT = setTimeout(() => { if (ST) $('noticia').textContent = 'Sessão será encerrada por inatividade em 2 minutos. Interaja para continuar.'; }, 28 * 60000);
  idleT = setTimeout(() => sair('Sessão encerrada por inatividade.'), 30 * 60000);
}
['pointerdown', 'keydown'].forEach(e => addEventListener(e, touch, true));
function limparSessao(note) {
  PRIV_TXT='';
  for(const form of document.forms)form.reset();
  const expirou = note === 'Sessão encerrada por inatividade.';
  if(ST?.uid)try{
    if(!expirou){
      for(const k of ['terminais','engates','mangueiras','vedacoes'])localStorage.removeItem(chave(k));
    }
    if(note==='Conta excluída.'){
      for(const k of ['favoritos','barras'])localStorage.removeItem(chave(k));
      localStorage.removeItem('dorneles:fila:'+ST.uid);
    }
  }catch{Operacao.erro('armazenamento')}
  ST = null; cart = []; ORDERS=[];PD_USERS=null;ED=null;anterior=null;pagina=0;consulta++;fila=null;
  miniaturas.clear();operacao.reset();Mov.fecharTudo();lote.reset();Eng.reset();Mang.reset();Ved.reset();$('painel').close();show($('rede'),false);
  for(const id of ['tObs','edObs','pdDe','pdAte','pdBusca','homeBusca','buscaTerm'])if($(id))$(id).value='';
  for(const id of ['pdEtapa','pdCat','homeEtapa'])if($(id))$(id).value='';
  for(const id of ['adUsers','adLog','adStats','privData','secAd','secHome','secLink','edInfo','cart','doneTxt','edItens','homeOrders','pdLista','pdFunc','pdResumo','pdPag','homePag','pdMsg','adMsg','fila','noticia','metricas','achados','conteudo','cartMsg','syncMsg'])$(id).replaceChildren();
  $('doneWa').removeAttribute('href');
  $('totalCart').textContent='Carrinho';$('pendentes').open=false;$('desfazer').hidden=true;
  clearInterval(beatT); clearTimeout(idleT); clearTimeout(warnT);
  view('welcome');show($('btnSair'),false);$('whoami').textContent='';
}
async function sair(note){
  limparSessao(note);
  await sb.auth.signOut({scope:'local'}).catch(()=>{});
  if(ST)return;
  show($('btnSair'), false); $('whoami').textContent = '';delete $('whoami').dataset.inicial;
  if (note) { openAuth('login'); msg($('lgMsg'), note, 'warn'); } else view('welcome');
}
$('btnSair').onclick = () => sair();
document.addEventListener('click', e => { if (e.target.closest('[data-priv]')) { e.preventDefault(); view('politica'); } });
$('polBack').onclick = () => view(lastView);

/* ---------- categorias ---------- */
const ICON = {
  term: '<svg viewBox="0 0 120 64" aria-hidden="true"><path class="ic-axis" d="M0 32h120"/><rect class="ic-dark" x="2" y="22" width="30" height="20" rx="3"/><path class="ic-braid" stroke-width=".9" d="M5 23l5 18M10 23l-5 18M13 23l5 18M18 23l-5 18M21 23l5 18M26 23l-5 18"/><rect class="ic-metal" x="28" y="17" width="36" height="30" rx="3"/><path class="ic-line" d="M35 18v28M41 18v28M47 18v28M53 18v28M59 18v28"/><rect class="ic-hi" x="30" y="19.5" width="32" height="3" rx="1.5"/><rect class="ic-metal2" x="64" y="25" width="7" height="14"/><rect class="ic-hot" x="71" y="13" width="22" height="38" rx="2.5"/><rect class="ic-hot2" x="71" y="23" width="22" height="2"/><rect class="ic-hot2" x="71" y="39" width="22" height="2"/><rect class="ic-hi" x="73" y="15.5" width="18" height="3" rx="1.5"/><rect class="ic-metal" x="93" y="23" width="17" height="18" rx="1.5"/><path class="ic-line" d="M97 24v16M101 24v16M105 24v16"/><polygon class="ic-metal2" points="110,25 118,28 118,36 110,39"/></svg>',
  mang: '<svg viewBox="0 0 120 64" aria-hidden="true"><path class="ic-hose" d="M14 50C40 50 42 16 66 16S96 28 106 28"/><path class="ic-braid" stroke-width="9" stroke-dasharray="1.4 2.2" d="M14 50C40 50 42 16 66 16S96 28 106 28"/><path class="ic-hil" d="M18 45.5C38 45 40 12.5 66 11.5"/><rect class="ic-metal" x="2" y="42" width="14" height="16" rx="2"/><path class="ic-line" d="M6 43v14M10 43v14"/><rect class="ic-metal" x="104" y="20" width="14" height="16" rx="2"/><path class="ic-line" d="M108 21v14M112 21v14"/><rect class="ic-steel" x="22" y="41.5" width="5" height="17" rx="1"/><rect class="ic-metal2" x="21" y="37" width="7" height="5" rx="1"/><rect class="ic-steel" x="94" y="19.5" width="5" height="17" rx="1"/><rect class="ic-metal2" x="93" y="15" width="7" height="5" rx="1"/></svg>',
  rep: '<svg viewBox="0 0 120 64" aria-hidden="true"><circle class="ic-ring" cx="30" cy="32" r="19"/><path class="ic-hil" d="M15 22A19 19 0 0 1 30 13"/><circle class="ic-ring2" cx="30" cy="32" r="9"/><polygon class="ic-steel" points="64,16 87,28 110,16 110,36 87,48 64,36"/><path class="ic-hatch" d="M66.6 17.4L64.0 20.0M69.3 18.7L64.0 24.0M71.9 20.1L64.0 28.0M74.5 21.5L64.0 32.0M77.1 22.9L64.0 36.0M79.8 24.2L66.6 37.4M82.4 25.6L69.3 38.7M85.0 27.0L71.9 40.1M87.0 29.0L74.5 41.5M87.0 33.0L77.1 42.9M87.0 37.0L79.8 44.2M87.0 41.0L82.4 45.6M87.0 45.0L85.0 47.0M89.1 26.9L87.0 29.0M97.5 22.5L87.0 33.0M105.8 18.2L87.0 37.0M110.0 18.0L87.0 41.0M110.0 22.0L87.0 45.0M110.0 26.0L89.1 46.9M110.0 30.0L97.5 42.5M110.0 34.0L105.8 38.2"/><polygon class="ic-edge" points="64,16 87,28 110,16 110,36 87,48 64,36"/><path class="ic-axis" d="M58 57h58"/></svg>',
  eng: '<svg viewBox="0 0 120 64" aria-hidden="true"><path class="ic-axis" d="M0 32h60"/><rect class="ic-metal2" x="3" y="24" width="22" height="16" rx="2"/><path class="ic-line" d="M3 29h22M3 35h22"/><rect class="ic-metal" x="23" y="17" width="23" height="30" rx="4"/><path class="ic-line" d="M27 18v28M30.5 18v28M34 18v28M37.5 18v28M41 18v28"/><rect class="ic-hi" x="25" y="19.5" width="19" height="3" rx="1.5"/><rect class="ic-metal2" x="46" y="25" width="12" height="14" rx="2"/><rect class="ic-steel" x="66" y="17" width="8" height="30" rx="2"/><rect class="ic-metal" x="72" y="27" width="42" height="10" rx="5"/><rect class="ic-hi" x="75" y="28.5" width="34" height="2" rx="1"/><circle class="ic-dark" cx="105" cy="32" r="2.2"/><path class="ic-sk" stroke-width="2.2" d="M105 32V50C105 57 117 57 117 50C117 44 111 42 109 38"/></svg>',
  lub: '<svg viewBox="0 0 120 64" aria-hidden="true"><path class="ic-sk" stroke-width="4" d="M22 34C8 34 8 52 22 52"/><path class="ic-steel" d="M22 56V34Q22 28 28 28H58Q64 28 64 34V56Z"/><rect class="ic-hi" x="22" y="40" width="42" height="7"/><path class="ic-metal2" d="M30 28Q43 15 56 28Z"/><rect class="ic-metal2" x="39" y="12" width="8" height="6" rx="1.5"/><polygon class="ic-metal" points="50,23 106,8.5 107.5,12 53,27"/><circle class="ic-metal2" cx="107" cy="10.5" r="2.2"/><path class="ic-steel" d="M110 19c3 4 4 6 4 8a4 4 0 0 1-8 0c0-2 1-4 4-8z"/><rect class="ic-metal2" x="20" y="55" width="46" height="3" rx="1.5"/></svg>' };
const CATS = [['term', 'Terminais', 1], ['mang', 'Mangueiras', 1], ['rep', 'Gaxetas e raspadores', 1], ['eng', 'Engates / Pinos', 1]];
function renderCats(el, cb) {
  // Foto realista da categoria (app-src/imagens/). Se a imagem não carregar, volta o desenho (SVG).
  el.innerHTML = CATS.filter(c=>c[2]).map(([k,n]) =>
    `<button class="cat on" data-k="${esc(k)}"><span class="cat-img"><img src="imagens/${esc(k)}.webp" alt="" width="768" height="429"></span>
      <span class="cat-copy"><b>${esc(n)}</b><small>${esc({term:'Multi Conexões',mang:'Metro cortado ou montada',rep:'Gaxeta ou raspador',eng:'Hidrauservice'}[k])}</small></span><span class="abrir-cat" aria-hidden="true">→</span></button>`
  ).join('') ;
  el.querySelectorAll('.cat-img img').forEach(img => {
    const volta = () => { const k = img.closest('.cat').dataset.k; img.parentNode.innerHTML = ICON[k] || ''; };
    if (img.complete && !img.naturalWidth) volta(); else img.addEventListener('error', volta, { once: true });
  });
  el.onclick = e => { const b = e.target.closest('.cat'); if (!b) return; cb(b.dataset.k); };
}
renderCats($('catsWelcome'), () => openAuth('login')); renderNav('welcome');
$('criarConta').onclick=()=>openAuth('cad');
$('goLogin').onclick = () => openAuth('login');

/* ---------- tela de login ---------- */
let kind = 'pessoa', mode = 'login';
const AUTH_BOXES = { login: 'fLogin', cadP: 'fCadPessoa', conf: 'boxConfirme', forgot: 'boxForgot', nova: 'fNovaSenha', mfa: 'f2fa' };
function openAuth(m) { mode = m; view('auth'); setAuth(); }
function setAuth() {
  const box = mode === 'cad' ? 'cadP' : mode;
  Object.entries(AUTH_BOXES).forEach(([k, id]) => show($(id), k === box));
  show($('authTabs'), ['login', 'cad'].includes(mode));
  $('modeLogin').setAttribute('aria-selected', mode === 'login'); $('modeCad').setAttribute('aria-selected', mode === 'cad');
  ['lgMsg', 'cpMsg', 'fgEmailMsg', 'fgSmsMsg', 'nsMsg', 'tfMsg', 'confLinkMsg', 'fgLinkMsg'].forEach(i => msg($(i), ''));
}
$('modeLogin').onclick = () => { mode = 'login'; setAuth(); };
$('modeCad').onclick = () => { mode = 'cad'; setAuth(); };
$('goForgot').onclick = () => { mode = 'forgot'; setAuth(); };
$('fgBack').onclick = () => { mode = 'login'; setAuth(); };
$('confOk').onclick = () => { mode = 'login'; setAuth(); };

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
  await cadastrar(M, $('cpEmail').value.trim().toLowerCase(), $('cpPw').value, 'pessoa', $('cpNome').value.trim(),
    { cpf: digits($('cpCpf').value), nascimento: $('cpNasc').value, celular: tel, cargo: $('cpCargo').value.trim() });
  $('cpPw').value = $('cpPw2').value = '';
};

/* login */
$('fLogin').onsubmit = async e => {
  e.preventDefault(); const M = $('lgMsg'); msg(M, 'Entrando…', 'warn');
  const bt=$('fLogin').querySelector('[type=submit]');Mov.ocupado(bt,true);
  const { error } = await sb.auth.signInWithPassword({ email: $('lgEmail').value.trim(), password: $('lgPw').value });
  Mov.ocupado(bt,false);
  $('lgPw').value = '';
  if (error) return msg(M, tr(error));
  posLogin(true);
};
async function posLogin(fromLoginForm) {
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') { openAuth('mfa'); $('tfCode').focus(); return; }
  const { data, error } = await sb.rpc('meu_estado');
  if (error) { if (fromLoginForm) msg($('lgMsg'), tr(error)); else view('welcome'); return; }
  if (!data.admin && data.tipo === 'empresa') {
    await sb.auth.signOut(); openAuth('login');
    return msg($('lgMsg'), 'Contas de empresa foram desativadas. Entre com a sua conta de funcionário.');
  }
  if(ST)limparSessao();
  const estado=ST=data;touch();
  const { data: { user } } = await sb.auth.getUser(); if(ST!==estado)return;
  if(!user)return sair('Não foi possível confirmar a conta.');
  ST.uid=user.id;ST.email=user.email;ST.phone=user.phone;
  if(ST.ativo) iniciarPedidos(estado);
  show($('btnSair'), true); $('whoami').textContent = ST.nome;$('whoami').dataset.inicial=ST.nome?.[0]?.toUpperCase()||'';
  clearInterval(beatT); sb.rpc('heartbeat').then(()=>{}); beatT = setInterval(() => { if (document.visibilityState === 'hidden') return; fila?.sincronizar();operacao.notificar(); sb.rpc('heartbeat').then(()=>{}); if (ST && ST.admin) checarAguardando(); }, 60000);
  route(true);
}
$('f2fa').onsubmit = async e => {
  e.preventDefault();
  const { data: f } = await sb.auth.mfa.listFactors();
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
let smsTel = null;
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
  if(ev==='SIGNED_OUT'&&ST){limparSessao();return}
  if (ev === 'PASSWORD_RECOVERY') { recuperando = true; setTimeout(pedirNovaSenha, 0); }
  else if (ev === 'SIGNED_IN' && veioDeLink) setTimeout(() => { if (!recuperando && !ST) { history.replaceState(null, '', location.pathname); posLogin(false); } }, 400);
});
if (/error_description/.test(location.hash)) { const d = new URLSearchParams(location.hash.slice(1)).get('error_description'); setTimeout(() => { openAuth('login'); msg($('lgMsg'), 'O link expirou ou já foi usado. ' + (d || ''), 'warn'); }, 0); }

/* ---------- roteamento ---------- */
function route(inicial) {
  if (ST.admin) return inicial === true && Prefs.abrirTerminais() ? openTerm() : renderPedidos();
  if (!ST.ativo) return renderLink();
  if (new URLSearchParams(location.search).get('abrir') === 'terminais') { history.replaceState(null, '', location.pathname); return openTerm(); }
  if (inicial === true && Prefs.abrirTerminais()) return openTerm();
  renderHome();
}

/* ---------- administrador: cadastros aguardando liberação ---------- */
// Todo funcionário que se cadastra nasce SEM acesso: só o administrador libera.
function avisoAguardando() {
  const n = (ST && ST.admin && ST.aguardando) || 0;
  for (const id of ['pdAguarda', 'adAguarda']) {
    const el = $(id); if (!el) continue;
    show(el, n > 0);
    el.innerHTML = n ? `<b>${n} ${n === 1 ? 'funcionário se cadastrou e aguarda' : 'funcionários se cadastraram e aguardam'} a sua liberação.</b> ${id === 'pdAguarda' ? '<button class="mini pri" type="button" data-ir-admin>Ver cadastros</button>' : 'Use <b>Liberar</b> ou <b>Negar</b> na lista abaixo.'}` : '';
  }
}
async function checarAguardando() {
  const { data } = await sb.rpc('meu_estado');
  if (!data || !ST || !data.admin) return;
  const antes = ST.aguardando || 0; ST.aguardando = data.aguardando || 0;
  if (ST.aguardando !== antes) {
    renderNav(lastView); avisoAguardando();
    if (ST.aguardando > antes && !$('v-admin').classList.contains('hide')) renderAdmin(true);
  }
}
document.addEventListener('click', e => { if (e.target.closest('[data-ir-admin]')) renderAdmin(); });

/* ---------- aguardando liberação ---------- */
function renderLink() {
  view('link');
  msg($('lkStatus'), 'Assim que o administrador liberar, esta tela muda sozinha (ou saia e entre de novo).', 'warn');
  renderSec($('secLink'));
}
setInterval(async () => { if (ST && !$('v-link').classList.contains('hide')) { const { data } = await sb.rpc('meu_estado'); if (data && ST && data.ativo !== ST.ativo) { Object.assign(ST, data); if(ST.ativo)iniciarPedidos(ST);route(); } } }, 30000);

/* ---------- pedidos ---------- */
let ORDERS=[], pagina=0,consulta=0;
const filtroAdmin=()=>({user:$('pdFunc').value,de:$('pdDe').value,ate:$('pdAte').value,etapa:$('pdEtapa').value,cat:$('pdCat').value,busca:$('pdBusca').value.trim()});
async function carregarPagina(admin){
  const token=++consulta;
  const el=$(admin?'pdLista':'homeOrders'), nav=$(admin?'pdPag':'homePag');
  const f=admin
    ? filtroAdmin()
    : {etapa:$('homeEtapa')?.value||'',busca:$('homeBusca')?.value.trim()||''};
  ORDERS=[];nav.replaceChildren();
  // A lista anterior continua visível (sem aceitar toques) até a nova chegar.
  if(el.querySelector('table')){el.dataset.atualizando='';el.inert=true}
  else el.innerHTML=Mov.esqueleto();
  if(admin)operacao.abas(f.etapa);
  if(admin){$('pdResumo').textContent='';for(const id of ['pdCopiar','pdWa','excel','pdf'])$(id).disabled=true}
  const {data,error,count}=await operacao.pagina(f,pagina);
  if(token!==consulta)return;
  delete el.dataset.atualizando;el.inert=false;
  if(error){
    el.innerHTML='<p role="alert">Não foi possível consultar os pedidos. Verifique a conexão.</p><button>Tentar novamente</button>';
    el.querySelector('button').onclick=()=>carregarPagina(admin);el.onclick=null;return;
  }
  if(pagina&&!data.length){pagina--;return carregarPagina(admin)}
  ORDERS=data;
  el.innerHTML=ordersTable(data);bindOrders(el);Mov.entrada(el,'tbody tr');
  nav.hidden=count<=30;
  nav.innerHTML='<button>Anterior</button> Página '+(pagina+1)+' de '+Math.max(1,Math.ceil(count/30))+' <button>Próxima</button>';
  nav.firstElementChild.disabled=!pagina;nav.lastElementChild.disabled=(pagina+1)*30>=count;
  nav.firstElementChild.onclick=()=>{pagina--;carregarPagina(admin)};
  nav.lastElementChild.onclick=()=>{pagina++;carregarPagina(admin)};
  if(admin){
    const filtrado=!!(f.de||f.ate||f.user||f.etapa||f.cat||f.busca);
    $('filtroTitulo').textContent=filtrado?'Filtros ativos':'Filtrar pedidos';
    $('pdLimpar').hidden=!filtrado;
    $('pdResumo').textContent=count+(count===1?' pedido':' pedidos');
    operacao.marcarPagina();
    for(const id of ['pdCopiar','pdWa','excel','pdf'])$(id).disabled=!data.length;
  }
}
function itensPedido(o){
  const linha=i=>{
    if(i.esp)return `<li><span>${Itens.conferir(i)?'<b class="a-conferir">A conferir</b> ':''}<b>${esc(Itens.nome(o.categoria,i))}</b> <small>${esc(Itens.detalhe(o.categoria,i))}</small></span><b class="un">${esc(Itens.quantidade(o.categoria,i))}</b></li>`;
    const cod=o.categoria==='engates'?(i.ref?'Ref. '+i.ref:'Cód. '+(i.cod||i.forn)):i.forn;
    return `<li><span><b>${esc(cod)}</b>${i.desc?` <small>${esc(i.desc)}</small>`:''}</span><b class="un">${esc(i.qtd)} un.</b></li>`;
  };
  const l=o.itens,corte=l.length>4?3:l.length;
  return `<ul class="itens">${l.slice(0,corte).map(linha).join('')}</ul>`+
    (l.length>corte?`<details class="mais-itens"><summary>Mais ${l.length-corte} itens</summary><ul class="itens">${l.slice(corte).map(linha).join('')}</ul></details>`:'')+
    (o.obs?`<p class="obs">Obs.: ${esc(o.obs)}</p>`:'');
}
function ordersTable(list) {
  const emp = ST && ST.admin;
  if (!list.length) return `<div class="vazio-pedidos"><b>Nenhum pedido encontrado</b><p>${emp?'Mude a etapa ou limpe os filtros para ver outros pedidos.':'Escolha uma categoria acima para fazer um pedido.'}</p></div>`;
  return `<table class="stack pedidos"><thead><tr><th>Pedido</th><th>Itens</th><th>Etapa</th><th>Ações</th></tr></thead><tbody>${list.map(o =>
    `<tr><td>${emp?operacao.caixa(o):''}<div class="quem"><strong class="numero-pedido">#${esc(o.id.slice(0,8).toUpperCase())}</strong>${emp?`<span>${esc(o.autor_nome)}</span>`:''}<small>${esc(fmtDate(o.criado_em))}</small>${o.editado_em ? `<small>Atualizado em ${esc(fmtDate(o.editado_em))}${o.editado_por ? ' por ' + esc(o.editado_por) : ''}</small>` : ''}</div></td><td><span class="cat-nome">${esc(Itens.nomeCategoria(o.categoria))}</span>${itensPedido(o)}</td><td>${operacao.etapa(o,emp)}</td><td><div class="row acoes"><button class="mini" data-o="${esc(o.id)}">Ver texto</button><button class="mini" data-repetir="${esc(o.id)}">Repetir</button>${emp ? `<button class="mini" data-ed="${esc(o.id)}">Editar</button><button class="mini perigo" data-del="${esc(o.id)}">Excluir</button>` : ''}</div></td></tr>`).join('')}</tbody></table>`;
}
function bindOrders(el) {
  el.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    const o = ORDERS.find(x => x.id === (b.dataset.repetir || b.dataset.o || b.dataset.ed || b.dataset.del)); if (!o) return;
    if(b.dataset.repetir){
      if(o.categoria==='engates')return Eng.restaurar(o.itens,o.obs||'',true);
      if(o.categoria==='mangueiras'||o.categoria==='vedacoes')return (o.categoria==='mangueiras'?Mang:Ved).restaurar(o.itens,o.obs||'',{modo:'repetir'});
      if(cart.length&&!await Mov.confirmar('Substituir o carrinho atual?\nOs itens que estão no carrinho de terminais serão trocados pelos deste pedido.',{ok:'Substituir'}))return;
      miniaturas.clear();anterior=null;cart=structuredClone(o.itens);$('tObs').value=o.obs||'';openTerm();return;
    }
    if (b.dataset.o) return showDone(o, false);
    if (b.dataset.ed) return abrirEdicao(o);
    if (b.dataset.del) {
      const n = o.id.slice(0, 8).toUpperCase();
      if (!await Mov.confirmar(`Excluir o pedido Nº ${n}?\nFeito por ${o.autor_nome} em ${fmtDate(o.criado_em)}.\nNão dá para desfazer.`,{ok:'Excluir pedido',perigo:true})) return;
      b.disabled = true;
      const { error } = await sb.rpc('excluir_pedido', { p_id: o.id });
      if (error) { b.disabled = false; return Mov.aviso(tr(error),'err'); }
      await renderPedidos(); Mov.aviso('Pedido excluído.');
    }
  };
}

/* ---------- editar pedido (só administrador) ---------- */
let ED = null; // { id, linhas: [{codigo, nosso, forn, desc, qtd}] }
function abrirEdicao(o) {
  if (o.categoria === 'engates') return abrirEdicaoEngates(o);
  if (o.categoria === 'mangueiras' || o.categoria === 'vedacoes') return (o.categoria === 'mangueiras' ? Mang : Ved).restaurar(o.itens, o.obs || '', { modo: 'editar', pedido: o });
  show($('edAdd'), true);
  ED = { id: o.id, linhas: o.itens.map(i => ({ codigo: i.forn, nosso: i.nosso || '', forn: i.forn, desc: i.desc || '', qtd: i.qtd })) };
  view('editar');
  $('edNum').textContent = 'Nº ' + o.id.slice(0, 8).toUpperCase();
  $('edInfo').textContent = `Feito por ${o.autor_nome} em ${fmtDate(o.criado_em)}. Você pode trocar códigos, mudar quantidades, tirar ou incluir itens. Digite o código da caixinha (ex.: FJ 06-06) ou o do fornecedor.`;
  $('edObs').value = o.obs || ''; msg($('edMsg'), '');
  desenharEdicao();
}
// Pedido de engates: o administrador muda quantidades ou tira itens (os códigos vêm do catálogo).
function abrirEdicaoEngates(o) {
  ED = { id: o.id, eng: true, linhas: o.itens.map(i => ({ ...i })) };
  view('editar'); show($('edAdd'), false);
  $('edNum').textContent = 'Nº ' + o.id.slice(0, 8).toUpperCase();
  $('edInfo').textContent = `Engates / Pinos · feito por ${o.autor_nome} em ${fmtDate(o.criado_em)}. Mude as quantidades ou tire itens. Para incluir produtos, faça um pedido novo na aba Engates / Pinos.`;
  $('edObs').value = o.obs || ''; msg($('edMsg'), '');
  desenharEdicao();
}
function linhaInfo(l) {
  const r = l.codigo.trim() ? convert(l.codigo) : { err: 'Digite o código.' };
  if (r.err) return `<span class="st err">${esc(r.err)}</span>`;
  return `<b>${esc(r.forn)}</b> <span class="mute">${esc(r.desc || '')}</span>${r.noCatalogo === false ? '<br><span class="aviso">Medida fora do catálogo: confira.</span>' : ''}`;
}
function desenharEdicao() {
  if (ED.eng) {
    $('edItens').innerHTML = ED.linhas.length ? ED.linhas.map((l, n) => `<div class="ed-item" data-n="${n}">
      <div class="ed-campos">
        <div class="ed-eng">Ref.: ${esc(l.ref || '—')} | Cód.: ${esc(l.cod || '—')} — ${esc(l.desc || '')}</div>
        <div><label for="edQ${n}">Qtd</label><input id="edQ${n}" data-q="${n}" type="number" min="1" inputmode="numeric" value="${l.qtd}"></div>
        <button class="mini perigo" data-x="${n}" aria-label="Tirar item">Tirar</button>
      </div></div>`).join('') : '<p class="mute">Nenhum item. Para apagar o pedido inteiro, use Excluir.</p>';
    return;
  }
  $('edItens').innerHTML = ED.linhas.length ? ED.linhas.map((l, n) => `<div class="ed-item" data-n="${n}">
      <div class="ed-campos">
        <div><label for="edC${n}">Código</label><input id="edC${n}" data-c="${n}" value="${esc(l.codigo)}" autocomplete="off" autocapitalize="characters"></div>
        <div><label for="edQ${n}">Qtd</label><input id="edQ${n}" data-q="${n}" type="number" min="1" inputmode="numeric" value="${l.qtd}"></div>
        <button class="mini perigo" data-x="${n}" aria-label="Tirar item">Tirar</button>
      </div>
      <div class="ed-info" id="edI${n}">${linhaInfo(l)}</div>
    </div>`).join('') : '<p class="mute">Nenhum item. Adicione pelo menos um, ou exclua o pedido.</p>';
}
$('edItens').addEventListener('input', e => {
  const c = e.target.dataset.c, q = e.target.dataset.q;
  if (c != null) { ED.linhas[c].codigo = e.target.value; $('edI' + c).innerHTML = linhaInfo(ED.linhas[c]); }
  if (q != null) ED.linhas[q].qtd = Pedidos.qtd(e.target.value);
});
$('edItens').addEventListener('click', e => { const x = e.target.closest('[data-x]'); if (x) { ED.linhas.splice(+x.dataset.x, 1); desenharEdicao(); } });
$('edAdd').onclick = () => { ED.linhas.push({ codigo: '', nosso: '', forn: '', desc: '', qtd: 1 }); desenharEdicao(); $('edC' + (ED.linhas.length - 1)).focus(); };
$('edCancelar').onclick = () => renderPedidos();
$('edSalvar').onclick = async () => {
  const M = $('edMsg');
  if (!ED.linhas.length) return msg(M, 'O pedido precisa de pelo menos um item. Para apagar o pedido inteiro, use Excluir.');
  const itens = [];
  if (ED.eng) {
    for (const [n, l] of ED.linhas.entries()) {
      if (!(l.qtd >= 1 && l.qtd <= 999999)) return msg(M, `Item ${n + 1}: quantidade inválida.`);
      itens.push({ ...l, qtd: l.qtd });
    }
  } else
  for (const [n, l] of ED.linhas.entries()) {
    const r = convert(l.codigo);
    if(!r)return msg(M,'Item '+(n+1)+': digite o código.');
    if(!r.err&&!r.noCatalogo&&!await Mov.confirmar('Usar '+r.forn+'?\nEsta medida não aparece no catálogo.',{ok:'Usar código'}))return;
    if (r.err) return msg(M, `Item ${n + 1}: ${r.err}`);
    if (!(l.qtd >= 1 && l.qtd <= 999999)) return msg(M, `Item ${n + 1}: quantidade inválida.`);
    const nosso = r.forn === l.forn && l.nosso ? l.nosso : (r.nosso || l.codigo.trim().toUpperCase());
    const ex = itens.find(i => i.forn === r.forn);
    if (ex) ex.qtd += l.qtd; else itens.push({ nosso, forn: r.forn, desc: r.desc || '', qtd: l.qtd });
  }
  if(Pedidos.validar(itens))return msg(M,Pedidos.validar(itens));
  if(!ED)return;
  $('edSalvar').disabled = true;Mov.ocupado($('edSalvar'),true);
  const { error } = await sb.rpc('editar_pedido', { p_id: ED.id, p_itens: itens, p_obs: $('edObs').value.trim() });
  $('edSalvar').disabled = false;Mov.ocupado($('edSalvar'),false);
  if (error) return msg(M, tr(error));
  await renderPedidos(); Mov.aviso('Pedido atualizado.');
};
async function renderHome() {
  view('home');
  $('homeTitle').textContent = 'Olá, ' + ST.nome.split(' ')[0]; $('homeSub').textContent = EMPRESA + ' · escolha a categoria.';
  renderCats($('catsHome'), abrirCategoria);
  pagina=0;carregarPagina(false);
  renderSec($('secHome'));
}

/* ---------- segurança da conta ---------- */
async function renderSec(el) {
  const atual=ST;
  const { data: f } = await sb.auth.mfa.listFactors();
  if(!atual||atual!==ST)return;
  const fac = f?.totp?.find(x => x.status === 'verified');
  el.innerHTML = `<h3>Segurança e privacidade</h3>
    <p>Verificação em duas etapas: <b>${fac ? 'ativada' : 'desativada'}</b></p>
    <p>Celular para recuperar a senha por SMS: <b>${ST.phone ? '+' + esc(ST.phone) : 'não cadastrado'}</b></p>
    <div class="row"><button data-a="2fa">${fac ? 'Desativar duas etapas' : 'Ativar duas etapas'}</button><button data-a="tel">${ST.phone ? 'Trocar celular' : 'Cadastrar celular'}</button>${ST.admin ? '' : '<button data-a="priv">Meus dados (LGPD)</button>'}</div>
    <div data-box></div>`;
  const box = el.querySelector('[data-box]');
  el.onclick = async e => {
    const a = e.target.closest('button')?.dataset.a; if (!a) return;
    if (a === 'priv') return openPriv();
    if (a === '2fa' && fac) { const { error } = await sb.auth.mfa.unenroll({ factorId: fac.id }); if (error) alertBox(box, tr(error)); else { await sb.auth.refreshSession(); renderSec(el); } return; }
    if (a === '2fa') {
      for (const x of (f?.all || []).filter(x => x.status === 'unverified')) await sb.auth.mfa.unenroll({ factorId: x.id });
      const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Celular ' + Date.now() });
      if (error) return alertBox(box, tr(error));
      box.dataset.fid = data.id;
      box.innerHTML = `<p style="margin-top:12px">1. Abra o Google Authenticator, Microsoft Authenticator ou similar e leia o QR code (ou digite a chave).</p>
        <div class="qr"><img alt="QR code" width="180" height="180"></div><p class="secret"></p>
        <label for="tfNew">2. Digite o código de 6 dígitos que aparecer</label><input id="tfNew" inputmode="numeric" maxlength="6" autocomplete="one-time-code">
        <div class="msg" data-m></div><button class="pri" data-a="2faok" style="margin-top:10px">Ativar</button>`;
      box.querySelector('img').src = data.totp.qr_code; box.querySelector('.secret').textContent = data.totp.secret; return;
    }
    if (a === '2faok') {
      const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: box.dataset.fid, code: $('tfNew').value.trim() });
      if (error) return msg(box.querySelector('[data-m]'), tr(error));
      renderSec(el); return;
    }
    if (a === 'tel') {
      box.innerHTML = `<label for="telNew">Celular (com DDD)</label><input id="telNew" inputmode="tel" placeholder="(51) 99999-9999">
        <div class="hide" data-code><label for="telCode">Código recebido por SMS</label><input id="telCode" inputmode="numeric" maxlength="6" autocomplete="one-time-code"></div>
        <div class="msg" data-m></div><button class="pri" data-a="telSend" style="margin-top:10px">Enviar código</button>`; return;
    }
    if (a === 'telSend') {
      const M = box.querySelector('[data-m]');
      if (!box.dataset.tel) {
        const tel = phoneE164($('telNew').value); if (!tel) return msg(M, 'Celular inválido.');
        const { error } = await sb.auth.updateUser({ phone: tel }); if (error) return msg(M, tr(error));
        box.dataset.tel = tel; show(box.querySelector('[data-code]'), true); e.target.textContent = 'Confirmar código'; msg(M, 'Código enviado.', 'ok'); return;
      }
      const { data, error } = await sb.auth.verifyOtp({ phone: box.dataset.tel, token: $('telCode').value.trim(), type: 'phone_change' });
      if (error) return msg(M, tr(error));
      ST.phone = data.user?.phone; renderSec(el);
    }
  };
}
const alertBox = (box, t) => { box.innerHTML = `<div class="msg err">${esc(t)}</div>`; };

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
  let d = {};
  if (ST.tipo === 'pessoa') { const r = await sb.from('dados_pessoais').select('dados').maybeSingle(); d = r.data?.dados || {}; }
  else { const r = await sb.from('empresa_dados').select('dados').maybeSingle(); d = r.data?.dados || {}; }
  if(!atual||atual!==ST)return;
  const linhas = [['Nome', ST.nome || ''], ['E-mail', ST.email || ''], ...Object.entries(d).filter(([, v]) => v !== null && v !== '').map(([k, v]) => [L[k] || k, fmtDado(k, v)])];
  PRIV_TXT = linhas.map(([k, v]) => `${k}: ${v}`).join('\n');
  $('privData').innerHTML = linhas.length ? linhas.map(([k, v]) => `<div class="dado"><dt>${esc(k)}</dt><dd>${esc(v) || '—'}</dd></div>`).join('') : '<div class="vazio">Nenhum dado encontrado.</div>';
  desenharCfg();
}
$('privBack').onclick = () => route();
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
let delArm = 0;
$('privDel').onclick = async () => {
  if (Date.now() - delArm > 5000) { delArm = Date.now(); return msg($('privMsg'), `Toque de novo em "Excluir minha conta" em até 5 segundos para confirmar. ${ST.tipo === 'empresa' ? 'Isso apaga a empresa, os vínculos e todos os pedidos dela.' : 'Isso apaga seus dados pessoais.'}`, 'warn'); }
  const { error } = await sb.rpc('excluir_minha_conta'); if (error) return msg($('privMsg'), tr(error));
  await sair('Conta excluída.');
};

/* ---------- terminais ---------- */
const { CODES, TABLE, DOUBLE, IMBMJ, convert } = window.CATALOGO;
let cart = [],anterior=null,fila=null;
function openTerm() { view('term');buscarTerminal();renderCart(); renderConvTable(); }
$('termBack').onclick = () => route();
async function lerFoto(foto) {
  const { data, error } = await sb.functions.invoke('ler-foto', { body: { imagem: foto.b64, tipo: 'image/jpeg' } });
  if (error) { let t = 'Não foi possível ler a foto.'; try { t = (await error.context.json()).erro || t; } catch {} throw new Error(t); }
  return data;
}
const miniaturas=new Map();
const lote=Lote({ associar:(barra,codigo)=>{
  const dados=new Map(ler('barras',[]));
  if(codigo){dados.set(barra,codigo);guardar('barras',[...dados])}
  return dados.get(barra);
},corrigir:(info,codigo)=>sb.from('correcoes_leitura').insert({sugerido:info.codigo,corrigido:codigo.slice(0,40),confianca:info.confianca}).then(({error})=>{if(error)Operacao.erro('correção')}),
 root: $('lote'), read: lerFoto, convert, onAdd: (itens,fotos) => {
  const juntos=Pedidos.consolidar([{categoria:"terminais",itens:[...cart,...itens]}]);
  const erro=(cart.length&&Pedidos.validar(cart))||Pedidos.validar(juntos);
  if(erro){Mov.aviso(erro,'err');return false}
  itens.forEach((i,n)=>{if(fotos[n])miniaturas.set(i.forn,fotos[n])});
  cart=juntos;
  anterior=null;renderCart(); msg($('cartMsg'), `${itens.length} ${itens.length > 1 ? 'itens adicionados' : 'item adicionado'} ao pedido.`, 'ok');return true;
} });
function renderCart() {
  const el = $('cart'); atualizarCart();
  if (!cart.length) { el.innerHTML = '<p class="mute">Nenhum item ainda.</p>'; return; }
  el.innerHTML = `<table class="stack"><thead><tr><th>Código</th><th>Qtd</th><th></th></tr></thead><tbody>${cart.map((i, n) =>
    `<tr><td>${miniaturas.has(i.forn)?'<img width="68" height="50" alt="Terminal" src="'+esc(miniaturas.get(i.forn))+'"><br>':''}<b>${esc(i.forn)}</b>${Prefs.descCarrinho() ? `<br><small>${esc(i.desc)} · caixinha: ${esc(i.nosso)}</small>` : ''}</td><td><div class="qtd-step"><button type="button" data-qs="-1" data-n="${n}" aria-label="Diminuir quantidade">−</button><input type="number" min="1" value="${esc(i.qtd)}" data-q="${n}" aria-label="Quantidade" inputmode="numeric"><button type="button" data-qs="1" data-n="${n}" aria-label="Aumentar quantidade">+</button></div></td><td><button data-r="${n}">Remover</button></td></tr>`).join('')}</tbody></table>`;
  el.oninput = e => { const n = e.target.dataset.q; if (n != null) { cart[n].qtd=Pedidos.qtd(e.target.value);atualizarCart(); } };
  el.onclick = e => {
    const s = e.target.closest('[data-qs]');
    if (s) { const i = cart[s.dataset.n]; if (i) { i.qtd = Math.min(999999, Math.max(1, i.qtd + Number(s.dataset.qs))); el.querySelector(`[data-q="${s.dataset.n}"]`).value = i.qtd; atualizarCart(); } return; }
    const n = e.target.dataset.r; if (n != null) { anterior=cart.splice(n, 1)[0];renderCart(); }
  };
}
$('desfazer').onclick=()=>{if(anterior){const itens=Pedidos.consolidar([{categoria:'terminais',itens:[...cart,anterior]}]);if(Pedidos.validar(itens))return Mov.aviso(Pedidos.validar(itens),'err');cart=itens;anterior=null;renderCart()}};
$('btnLimpar').onclick = () => { miniaturas.clear();cart = [];anterior=null;$('tObs').value='';renderCart(); };
$('btnFechar').onclick=()=>{
  if(Pedidos.validar(cart))return msg($('cartMsg'),Pedidos.validar(cart));
  const obs=$('tObs').value.trim();
  Operacao.abrir('Revisar pedido',cart.map(i=>'<p><b>'+esc(i.forn)+' · '+i.qtd+' un.</b><br>'+esc(i.desc)+'</p>').join('')+'<p>'+esc(obs)+'</p><button class="pri" id="confirmar">Confirmar envio</button>');
  $('confirmar').onclick=()=>{
    if(!enviar('terminais',cart,obs,$('cartMsg')))return;
    const offline = !navigator.onLine;
    $('painel').close();$('btnLimpar').click();
    if(offline) msg($('cartMsg'), 'Sem internet: pedido salvo na fila deste aparelho. Será enviado quando a conexão voltar.', 'warn');
  };
};
// Ex.: 01. Ref.: 0503030041 | Cód.: 6021800017 — Ponta de eixo entalhada 7/8" X 7/8" - 13 estrias (10 unidades)
const unidades = q => `(${q} ${+q === 1 ? 'unidade' : 'unidades'})`;
const linhaEngate = (i, n) => `${String(n + 1).padStart(2, '0')}. Ref.: ${i.ref || '—'} | Cód.: ${i.cod || '—'} — ${i.desc || ''} ${unidades(i.qtd)}`;
function orderText(o) {
  const eng = o.categoria === 'engates';
  return `PEDIDO DE ${Itens.CATEGORIAS[o.categoria]?.titulo || esc(o.categoria).toUpperCase()}\nEmpresa: ${EMPRESA}\nSolicitante: ${o.autor_nome}\nData: ${fmtDate(o.criado_em)}\nNº: ${o.id.slice(0, 8).toUpperCase()}\n\n` +
    o.itens.map((i, n) => i.esp ? `${String(n + 1).padStart(2, '0')}. ${Itens.linha(o.categoria, i)}` : eng ? linhaEngate(i, n) : `${String(n + 1).padStart(2, '0')}. ${i.forn} - ${i.qtd} un.`).join('\n') + (o.obs ? `\n\nObs.: ${o.obs}` : '');
}
function showDone(o, fresh) {
  view('done'); const t = orderText(o); $('doneTxt').textContent = t;
  $('doneWa').href = 'https://wa.me/?text=' + encodeURIComponent(t);
  $('doneBack').textContent = ST && ST.admin ? 'Voltar aos pedidos' : 'Voltar ao início';
  $('doneTit').textContent=fresh?'Pedido enviado':'Pedido';$('doneCheck').innerHTML=fresh?Mov.feito:'';
  msg($('doneMsg'), fresh ? 'Pedido salvo.' : '', 'ok');
}
$('doneCopy').onclick = async () => { try { await navigator.clipboard.writeText($('doneTxt').textContent); msg($('doneMsg'), 'Copiado.', 'ok'); } catch { msg($('doneMsg'), 'Selecione o texto e copie.', 'warn'); } };
$('doneBack').onclick = () => route();
function renderConvTable() {
  $('convTable').innerHTML = `<table><thead><tr><th>Nosso</th><th>Fornecedor</th><th>Descrição no catálogo</th></tr></thead><tbody>${TABLE.map(r => `<tr><td>${esc(r[1] + r[2])} xx-xx${r[3].t ? ' Txx' : ''}${r[3].psi ? ' ' + esc(r[3].psi) + 'psi' : ''}</td><td class="num">${esc(r[0])}-xx-xx${r[3].t ? '-Txx' : ''}</td><td>${esc(r[4])}</td></tr>`).join('')}${Object.entries(DOUBLE).map(([k, v]) => `<tr><td>${esc(k.replace('-', ' XX - '))} XX</td><td class="num">${esc(v[0])}-xx-xx</td><td>${esc(v[1])}</td></tr>`).join('')}<tr><td>IMBMJ XX-XX</td><td class="num">${esc(IMBMJ[0])}-xx-xx</td><td>${esc(IMBMJ[1])}</td></tr></tbody></table>`;
}

/* ---------- todos os pedidos (administrador) ---------- */
let PD_USERS=null;
async function renderPedidos(atualizarMetricas = true){
  const atual=ST;
  if(!atual?.admin)return;
  // Ao filtrar, a tela não volta para o topo.
  if(atualizarMetricas||lastView!=='pedidos'||$('v-pedidos').classList.contains('hide'))view('pedidos');
  msg($('pdMsg'),'');avisoAguardando();
  pagina=0;operacao.limparSelecao();
  carregarPagina(true);
  if(!PD_USERS){
    const {data,error}=await sb.rpc('admin_painel');
    if(ST!==atual)return;
    if(error)msg($('pdMsg'),'Falha ao carregar funcionários.');
    else {
      PD_USERS=data.pessoas||[];
      const escolhido=$('pdFunc').value;
      $('pdFunc').innerHTML='<option value="">Todos</option>'+PD_USERS.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.nome)+'</option>').join('');
      $('pdFunc').value=escolhido;
      if($('pdFunc').selectedIndex<0){$('pdFunc').selectedIndex=0;carregarPagina(true)}
    }
  }
  if(atualizarMetricas) operacao.dashboard(PD_USERS);
}
['pdFunc','pdDe','pdAte','pdEtapa','pdCat'].forEach(id=>{if($(id))$(id).onchange=()=>renderPedidos(false)});
let pdBuscaT, homeBuscaT;
if($('pdBusca')) $('pdBusca').oninput=()=>{clearTimeout(pdBuscaT);pdBuscaT=setTimeout(()=>renderPedidos(false),220)};
if($('homeEtapa')) $('homeEtapa').onchange=()=>{pagina=0;carregarPagina(false)};
if($('homeBusca')) $('homeBusca').oninput=()=>{clearTimeout(homeBuscaT);homeBuscaT=setTimeout(()=>{pagina=0;carregarPagina(false)},220)};
$('pdLimpar').onclick=()=>{
  for(const id of ['pdFunc','pdDe','pdAte','pdEtapa','pdCat','pdBusca']) if($(id))$(id).value='';
  renderPedidos(false);
};
/* copiar / WhatsApp: a seleção ou todos os pedidos do filtro (não só a página) */
async function textoLista(botao) {
  const atual=ST;
  Mov.ocupado(botao,true);
  const lista=await operacao.escolhidos();
  Mov.ocupado(botao,false);
  if(atual!==ST||!lista)return null;
  if(!lista.length){Mov.aviso('Nenhum pedido no filtro.','warn');return null}
  return {n:lista.length,t:lista.map(orderText).join('\n\n----------\n\n')};
}
$('pdCopiar').onclick = async () => {
  const r=await textoLista($('pdCopiar'));if(!r)return;
  try { await navigator.clipboard.writeText(r.t); Mov.aviso(`${r.n} ${r.n === 1 ? 'pedido copiado' : 'pedidos copiados'}.`); } catch { Mov.aviso('Não foi possível copiar.','err'); }
};
$('pdWa').onclick = async () => {
  const r=await textoLista($('pdWa'));if(!r)return;
  if (r.t.length > 6000) return Mov.aviso(`${r.n} pedidos não cabem em uma mensagem do WhatsApp. Selecione menos pedidos ou use "Copiar".`, 'warn');
  window.abrirExterno('https://wa.me/?text=' + encodeURIComponent(r.t));
};

const ACAO_TXT = { liberar: 'liberou', negar: 'negou o acesso de', cadastrou: 'cadastrou e liberou', suspender: 'suspendeu', remover: 'removeu', bloquear: 'bloqueou', desbloquear: 'desbloqueou', encerrar_sessoes: 'desconectou' };
let adOcupado = false;
function adConta(c) {
  const empresa = c.tipo && c.tipo !== 'pessoa';
  const tags = [
    empresa ? '<span class="pill bad">conta de empresa (desativada)</span>' : c.admin ? '' : (c.ativo ? '<span class="pill on">liberado</span>' : c.liberado_em ? '<span class="pill bad">suspenso</span>' : '<span class="pill pend">aguardando liberação</span>'),
    c.online ? '<span class="pill on">online</span>' : '<span class="pill">offline</span>',
    c.bloqueado ? '<span class="pill bad">bloqueado</span>' : '',
    c.confirmado ? '' : '<span class="pill pend">e-mail não confirmado</span>',
    c.duas_etapas ? '<span class="pill on">2 etapas</span>' : '',
    c.admin ? '<span class="pill">administrador</span>' : '',
  ].join(' ');
  const ult = `<div class="mute" style="font-size:13px;margin-top:4px">Último login: ${c.ultimo_login ? esc(fmtDate(c.ultimo_login)) : 'nunca'}</div>`;
  const dd = `data-id="${esc(c.id)}" data-nome="${esc(c.nome)}"`;
  if (!c.admin && !c.voce && empresa) return { tags: tags + ult, acoes: `<div class="row" style="gap:6px"><button class="mini perigo" data-ad="remover" ${dd}>Remover</button></div>` };
  if (!c.admin && !c.voce && !c.ativo && !c.liberado_em) return { tags: tags + ult, acoes: `<div class="row" style="gap:6px"><button class="mini pri" data-ad="liberar" ${dd}>Liberar</button><button class="mini perigo" data-ad="negar" ${dd}>Negar</button></div>` };
  const acoes = (c.admin || c.voce) ? '<span class="mute" style="font-size:13px">—</span>' : `<div class="row" style="gap:6px">
    <button class="mini${c.ativo ? '' : ' pri'}" data-ad="${c.ativo ? 'suspender' : 'liberar'}" data-id="${esc(c.id)}" data-nome="${esc(c.nome)}">${c.ativo ? 'Suspender' : 'Liberar'}</button>
    <button class="mini" data-ad="${c.bloqueado ? 'desbloquear' : 'bloquear'}" data-id="${esc(c.id)}" data-nome="${esc(c.nome)}">${c.bloqueado ? 'Desbloquear' : 'Bloquear'}</button>
    <button class="mini" data-ad="encerrar_sessoes" data-id="${esc(c.id)}" data-nome="${esc(c.nome)}">Desconectar</button>
    <button class="mini perigo" data-ad="remover" data-id="${esc(c.id)}" data-nome="${esc(c.nome)}">Remover</button></div>`;
  return { tags: tags + ult, acoes };
}
async function renderAdmin(silencioso = false) {
  if (adOcupado) return;
  if (!silencioso) view('admin');
  const adm=ST;
  const { data: A, error } = await sb.rpc('admin_painel');
  if(!adm||adm!==ST)return;
  if (error) { $('adStats').innerHTML = `<div class="msg err">${esc(tr(error))}</div>`; return; }
  PD_USERS = null;
  ST.aguardando = A.aguardando || 0; renderNav('admin'); avisoAguardando();
  $('adStats').innerHTML = [[A.pessoas.filter(p => !p.tipo || p.tipo === 'pessoa').length, 'contas'], [A.aguardando || 0, 'aguardando liberação'], [A.pessoas.filter(p => p.online).length, 'online agora'], [A.total_pedidos, 'pedidos']].map(([n, l]) => `<div><b>${n}</b>${l}</div>`).join('');
  $('adUsers').innerHTML = A.pessoas.length ? `<table class="stack"><thead><tr><th>Nome</th><th>Pedidos</th><th>Situação</th><th>Ações</th></tr></thead><tbody>${A.pessoas.map(p => { const x = adConta(p); return `<tr><td><b>${esc(p.nome)}</b>${p.voce ? ' <span class="mute">(você)</span>' : ''}<div class="ademail">${esc(p.email || '')}</div><div class="mute" style="font-size:13px">cadastro em ${esc(fmtDate(p.criado_em))}</div></td><td class="num">${p.pedidos ?? 0}</td><td>${x.tags}</td><td>${x.acoes}</td></tr>`; }).join('')}</tbody></table>` : '<p class="mute">Nenhuma conta ainda.</p>';
  $('adLog').innerHTML = A.historico.length ? `<ul class="adlog">${A.historico.map(h => `<li><span class="mute">${esc(fmtDate(h.quando))}</span> · Você ${esc(ACAO_TXT[h.acao] || h.acao)} <b>${esc(h.alvo)}</b></li>`).join('')}</ul>` : '<p class="mute">Nenhuma ação ainda.</p>';
  if (!silencioso || !$('secAd').querySelector('[data-box]')?.children.length) renderSec($('secAd'));
}
/* administrador cadastra um funcionário (a conta já nasce liberada) */
function gerarSenha() {
  const G = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%&*?'];
  const r = n => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
  const ch = []; for (let i = 0; i < 12; i++) { const g = G[i < 4 ? i : r(4)]; ch.push(g[r(g.length)]); }
  for (let i = ch.length - 1; i > 0; i--) { const j = r(i + 1); [ch[i], ch[j]] = [ch[j], ch[i]]; }
  return ch.join('');
}
$('ncGerar').onclick = () => { $('ncSenha').value = gerarSenha(); $('ncSenha').type = 'text'; };
$('fNovaConta').onsubmit = async e => {
  e.preventDefault(); const M = $('ncMsg');
  const nome = $('ncNome').value.trim(), email = $('ncEmail').value.trim().toLowerCase(), senha = $('ncSenha').value;
  if (nome.length < 3) return msg(M, 'Escreva o nome completo do funcionário.');
  if (!pwRule(senha)) return msg(M, 'A senha precisa de 10 caracteres ou mais, com maiúscula, minúscula, número e símbolo. Use "Gerar senha".');
  const b = $('ncBtn'); b.disabled = true; msg(M, 'Criando a conta…', 'warn');
  const { data, error } = await sb.functions.invoke('admin-contas', { body: { nome, email, senha } });
  b.disabled = false;
  let erro = data?.erro;
  if (error && !erro) { try { erro = (await error.context.json()).erro; } catch { erro = 'Não foi possível criar a conta. Verifique a internet e tente de novo.'; } }
  if (erro) return msg(M, erro);
  $('fNovaConta').reset(); $('ncSenha').type = 'password';
  M.className = 'msg ' + (data.aviso ? 'warn' : 'ok');
  M.innerHTML = `<b>Conta criada${data.aviso ? '' : ' e liberada'}.</b> ${data.aviso ? esc(data.aviso) + ' ' : ''}Passe ao funcionário:<br>E-mail: <b>${esc(email)}</b><br>Senha: <b class="nc-senha">${esc(senha)}</b><br><span class="mute">Ele entra com esses dados e pode trocar a senha em "Esqueci a senha". Esta senha não aparece de novo.</span> <button class="mini" type="button" id="ncCopiar">Copiar</button>`;
  show(M, true);
  $('ncCopiar').onclick = async () => { try { await navigator.clipboard.writeText(`Pedidos Dorneles\nE-mail: ${email}\nSenha: ${senha}`); $('ncCopiar').textContent = 'Copiado'; } catch {} };
  adOcupado = false; renderAdmin();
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
  adOcupado = true; b.disabled = true;
  const { error } = await sb.rpc('admin_acao', { alvo: id, acao: ad });
  adOcupado = false;
  if (error) { b.disabled = false; return msg($('adMsg'), tr(error)); }
  msg($('adMsg'), ''); Mov.aviso(`Pronto: você ${ACAO_TXT[ad]} ${nome}.`);
  renderAdmin();
});
setInterval(() => { if (ST && document.visibilityState !== 'hidden' && !$('v-admin').classList.contains('hide')) renderAdmin(true); }, 30000);

/* ---------- início ---------- */
/* ---------- mangueiras e vedações (bancada.js) ---------- */
const abrirCategoria = k => ({ eng: openEngates, mang: () => Mang.abrir(), rep: () => Ved.abrir() }[k] || openTerm)();
const ctxBancada = {
  $, esc, view, route, enviar, ativo: () => ST?.ativo, salvar: (k, v) => guardar(k, v), ler: (k, p) => ler(k, p),
  async salvarEdicao(pedido, itens, obs) {
    const { error } = await sb.rpc('editar_pedido', { p_id: pedido.id, p_itens: itens, p_obs: obs });
    return error ? tr(error) : '';
  },
};
const Mang = window.Mangueiras(ctxBancada), Ved = window.Vedacoes(ctxBancada);
/* ---------- engates / pinos (engates.js) ---------- */
const Eng = window.Engates({ $, esc, msg, show, view, sb,tr,route,enviar,fav,ativo:()=>ST?.ativo,salvar:linhas=>guardar('engates',{linhas,obs:$('egObs').value}) });
delete window.Engates;
function openEngates() { return Eng.open(); }

const operacao=Operacao.iniciar({sb,esc,$,estado:()=>ST,orders:()=>ORDERS,filtro:filtroAdmin,renderPedidos,renderAdmin,fmtDate});
const chave=k=>'dorneles:'+ST.uid+':'+k;
function guardar(k,v){
  if(!ST?.uid)return;
  try{localStorage.setItem(chave(k),JSON.stringify(v))}
  catch{ $('noticia').textContent='Armazenamento cheio. Rascunho não salvo.'}
}
function ler(k,padrao){try{return JSON.parse(localStorage.getItem(chave(k)))??padrao}catch{return padrao}}
function fav(id,toggle){
  const ids=new Set(ler('favoritos',[]));
  if(toggle){if(ids.has(id))ids.delete(id);else ids.add(id);guardar('favoritos',[...ids])}
  return ids.has(id);
}
function atualizarCart(){
  const erro=Pedidos.validar(cart);
  $('btnFechar').disabled=!!erro;
  $('desfazer').hidden=!anterior;
  const tot=cart.reduce((s,i)=>s+Number(i.qtd),0);$('totalCart').textContent='Carrinho · '+tot+(tot===1?' peça':' peças');
  msg($('cartMsg'),cart.length?erro:'');
  guardar('terminais',{itens:cart,obs:$('tObs').value});
}
$('tObs').oninput=atualizarCart;
$('camera').onclick=()=>lote.camera(false);
$('barras').onclick=()=>lote.camera(true);
$('totalCart').onclick=()=>$('cart').scrollIntoView({block:'center'});
const catalogo=Object.entries(CODES).flatMap(([k,medidas])=>medidas.map(m=>convert(k+'-'+m)));
function buscarTerminal(){
  const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/-/g,' ');
  const termos=norm($('buscaTerm').value).trim().split(/\s+/);
  const favoritos=new Set(ler('favoritos',[]));
  const lista=catalogo.filter(i=>termos.every(t=>norm([i.forn,i.nosso,i.desc,'multi conexões'].join(' ')).includes(t)))
    .sort((a,b)=>Number(favoritos.has(b.forn))-Number(favoritos.has(a.forn)));
  $('achados').innerHTML=lista.slice(0,30).map(i=>'<div class="resultado"><button data-f="'+esc(i.forn)+'" aria-label="Favorito">'+(fav(i.forn)?'★':'☆')+'</button><button data-add="'+esc(i.forn)+'">'+esc(i.nosso)+' · '+esc(i.forn)+'<small>'+esc(i.desc)+'</small></button></div>').join('')||'Nenhum resultado.';
}
$('buscaTerm').oninput=buscarTerminal;
$('achados').onclick=e=>{
  const d=e.target.closest('button')?.dataset;
  if(d?.f){fav(d.f,true);buscarTerminal()}
  if(d?.add)lote.manual(d.add);
};
function rede(t=''){
  if(!fila)return;
  const lista=fila.ler();
  $('conexao').classList.toggle('offline',!navigator.onLine);
  $('conexao').textContent=(navigator.onLine?'Conectado':'Sem internet')+(lista.length?' · '+lista.length+(lista.length===1?' envio pendente':' envios pendentes'):'');
 $('rede').classList.toggle('calma',navigator.onLine&&!lista.length);
  $('syncMsg').textContent=t;
  $('pendentes').hidden=!lista.length;
  $('fila').innerHTML=lista.map(p=>{
    const err=fila.erro(p.p_chave);
    const itens=(p.p_itens||[]).map(i=>i.qtd+' × '+i.forn).join(', ');
    return `<div class="fila-item"><span>${esc(itens)}${err?` <small class="fila-erro">(${esc(err)})</small>`:''}</span><button type="button" class="mini perigo" data-rm-fila="${esc(p.p_chave)}">Descartar</button></div>`;
  }).join('');
}
$('fila').onclick=async e=>{
  const b=e.target.closest('[data-rm-fila]');
  if(!b||!fila)return;
  const da=fila;
 if(!await Mov.confirmar('Descartar este envio pendente?\nO pedido não será enviado ao servidor.',{ok:'Descartar',perigo:true})||da!==fila)return;
  fila.remover(b.dataset.rmFila);
  rede('Envio pendente descartado.');
};
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState!=='visible'||!ST?.ativo)return;
  const agora=Date.now();
  if(agora-ultimaVisivel<15000)return;
  ultimaVisivel=agora;
  fila?.sincronizar();operacao.notificar();
  if(ST.admin)checarAguardando();
});
function iniciarPedidos(estado){
  show($('rede'),true);
  const r=ler('terminais',{itens:[],obs:''});
  cart=r.itens;$('tObs').value=r.obs;
  const eg=ler('engates',null);
  if(eg)Eng.restaurar(eg.linhas,eg.obs);
  for(const [k,m] of [['mangueiras',Mang],['vedacoes',Ved]]){const v=ler(k,null);if(v)m.restaurar(v.itens,v.obs,{modo:'rascunho'})}
  fila=Pedidos.fila(sb,estado.uid,()=>ST===estado,rede,o=>{
    Mov.aviso(o.excluido?'Pedido já excluído pelo administrador.':'Pedido enviado: nº '+o.id.slice(0,8).toUpperCase(),o.excluido?'warn':'ok');
    if(!o.excluido&&['term','engates'].includes(lastView)&&!$('painel').open&&!cart.length&&!document.querySelector('.lote-item')&&$('egBarra').classList.contains('hide'))showDone(o,true);
    else if(['home','pedidos'].includes(lastView))carregarPagina(estado.admin);
  });
  rede();fila.sincronizar();operacao.notificar();
}
function enviar(cat,itens,obs,el){
  try{fila.incluir(cat,itens,obs)}
  catch(e){$('painel').close();msg(el,e.message);return false}
  rede('Guardado para envio neste aparelho.');fila.sincronizar();return true;
}
$('sync').onclick=()=>fila?.sincronizar();
addEventListener('online',()=>{rede();fila?.sincronizar()});
addEventListener('offline',()=>rede('Sem conexão. Os envios ficarão na fila.'));
(async () => {
  const { data: { session } } = await sb.auth.getSession();
  if (session && !veioDeLink) posLogin(false);
})();
}
