/* Base dos testes de navegador contra a homologação local (dados sintéticos).
   O ambiente fica fora do repositório: HOMOLOG aponta para ele e AMB diz qual banco usar. */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

export const HOMOLOG = process.env.HOMOLOG || '/home/user/homolog';
const { chromium } = createRequire(HOMOLOG + '/')('playwright');
export { assert };
export const alvo = { url: '', amb: process.env.AMB || 't5' };
const SENHA = 'Teste@12345';
let navegador;

// Uma instância do navegador para tudo; cada teste ganha um contexto limpo (outro "aparelho").
export async function aparelho({ largura = 1280, altura = 800, tema = 'light', movimento = 'reduce', guardado, letra, ...resto } = {}) {
  navegador ??= await chromium.launch();
  const c = await navegador.newContext({
    viewport: { width: largura, height: altura }, colorScheme: tema, reducedMotion: movimento, hasTouch: largura < 700,
    locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', permissions: ['clipboard-read', 'clipboard-write'], storageState: guardado, ...(letra && { isMobile: true }), ...resto,
  });
  // Letra do aparelho, em %: o ajuste do Chromium móvel aumenta o texto no mesmo ponto que a letra do Android, sem mexer em `em`
  // nem em `px`. Mudar font-size elemento por elemento parece igual, mas engana a régua do app.
  if (letra) await c.addInitScript((z) => {
    const s = document.createElement('style');
    s.textContent = `html, html * { -webkit-text-size-adjust: ${z}% !important; text-size-adjust: ${z}% !important; }`;
    const por = () => (document.documentElement ? document.documentElement.append(s) : setTimeout(por, 0));
    por();
  }, letra);
  const p = await c.newPage();
  p.erros = [];
  p.on('pageerror', (e) => p.erros.push(e.message));
  // Falha de rede provocada pelo teste aparece no console e não é erro do app.
  p.on('console', (m) => m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text()) && p.erros.push(m.text().slice(0, 300)));
  return p;
}
export const fecharNavegador = () => navegador?.close();

export const tela = (p) => p.evaluate(() => document.querySelector('main > section:not(.hide)')?.id || '');
export const esperarTela = (p, id) => p.waitForFunction((x) => document.querySelector('main > section:not(.hide)')?.id === x, id, { timeout: 12000 });
export async function login(p, conta, senha = SENHA) {
  await esperarTela(p, 'v-auth');
  await p.fill('#lgEmail', conta + '@teste.local');
  await p.fill('#lgPw', senha);
  await p.press('#lgPw', 'Enter');
}
export async function entrar(conta, opcoes) {
  const p = await aparelho(opcoes);
  await p.goto(alvo.url);
  await login(p, conta);
  await esperarTela(p, conta === 'admin' ? 'v-pedidos' : ['suspenso', 'novo'].includes(conta) ? 'v-link' : 'v-home');
  return p;
}
// Menu: no celular parte dos itens fica no painel "Mais".
export async function ir(p, k) {
  await p.evaluate((x) => {
    const b = [...document.querySelectorAll(`#sideNav [data-k="${x}"], #pillNav [data-k="${x}"]`)].find((e) => e.offsetParent) || document.querySelector(`#sideNav [data-k="${x}"]`);
    b.click();
  }, k);
}
// Conexão nova a cada chamada: o servidor fecha as ociosas, e um teste mais longo que isso caía em ECONNRESET.
export const controle = (regra) => fetch(alvo.url + '/__controle', { method: 'POST', headers: { connection: 'close' }, body: JSON.stringify(regra) });
export const limparControle = () => controle({ modo: 'limpar' });
export const sql = (texto) => execFileSync('node', [HOMOLOG + '/ferramentas/ambiente.mjs', 'consulta', alvo.amb, texto], { encoding: 'utf8' }).trim();
export const json = (texto) => JSON.parse(sql(`select coalesce(json_agg(t), '[]') from (${texto}) t`) || '[]');
// Mudança feita por outro administrador, com o registro no histórico como no uso real.
export const comoAdmin = (texto) => sql(`begin; select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text, true) from perfis where nome='Ana Admin Teste'; ${texto}; commit;`);
// Pedido pronto no banco, sem passar pela tela. O gatilho exige o dono como autor, então ele é desligado só nesta gravação.
export function semear(obs, itens, { categoria = 'terminais', autor = 'Bento Balcão Teste', etapa = 0 } = {}) {
  sql(`begin; alter table pedidos disable trigger user; insert into pedidos (user_id, autor_nome, categoria, itens, obs, etapa) select id, nome, '${categoria}', '${JSON.stringify(itens)}'::jsonb, '${obs}', ${etapa} from perfis where nome='${autor}'; alter table pedidos enable trigger user; commit;`);
  return json(`select id from pedidos where obs='${obs}' order by criado_em desc limit 1`)[0].id;
}
export const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
// Espera uma condição do banco ou da página, sem adivinhar tempo fixo.
export async function ate(f, texto, limite = 9000) {
  const fim = Date.now() + limite;
  for (;;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > fim) throw new Error('não aconteceu a tempo: ' + texto);
    await pausa(120);
  }
}
export const marca = () => 'e2e-' + Math.random().toString(36).slice(2, 9);
export const recebido = (p) => p.waitForFunction(() => /recebido/i.test(document.getElementById('doneTit').textContent) && !document.getElementById('v-done').classList.contains('hide'), null, { timeout: 12000 });
export const armazenado = (p, fim) => p.evaluate((f) => { const k = Object.keys(localStorage).find((x) => x.endsWith(f) || x.includes(f)); return k ? localStorage[k] : null; }, fim);
// Monta e envia um pedido de terminais pela tela, com a observação que identifica o teste.
export async function pedirTerminal(p, obs, codigo = 'FJ 06-06', qtd = 3) {
  await ir(p, 'term');
  await p.fill('#buscaTerm', `${qtd}x ${codigo}`);
  await p.press('#buscaTerm', 'Enter');
  await mostrarPedido(p, '#termBancada');
  await p.fill('#tObs', obs);
  await revisarEnviar(p, '#btnFechar');
}
export async function mostrarPedido(p, bancada) {
  const t = p.locator(`${bancada} .barra-total[data-ver="pedido"]`).filter({ visible: true }).first();
  if (await p.evaluate(() => innerWidth < 900) && await t.count()) await t.click();
}
export async function revisarEnviar(p, botao) {
  await p.click(botao);
  await p.waitForSelector('#painel[open]');
  await pausa(400); // a revisão ignora a tecla que a abriu
  await p.locator('#painel .painel-acoes .pri').click();
}
