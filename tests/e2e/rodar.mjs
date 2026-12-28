/* node tests/e2e/rodar.mjs <url> [grupo[,grupo]] [parte do nome do teste]
   Exemplo: AMB=t5 node tests/e2e/rodar.mjs http://127.0.0.1:8115 offline
   Cada grupo leva cerca de um minuto. Fica fora do npm test porque precisa da homologação. */
import { readdirSync } from 'node:fs';
import { alvo, fecharNavegador, limparControle, sql } from './base.mjs';

const [url, grupos = '', so = ''] = process.argv.slice(2);
if (!url) throw new Error('Diga o endereço: node tests/e2e/rodar.mjs <url> [grupo]');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url)) throw new Error('Estes testes só rodam na homologação local.');
alvo.url = url.replace(/\/$/, '');
const pasta = new URL('./grupos/', import.meta.url),
  todos = readdirSync(pasta).filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4)).sort();
let falhas = 0, certos = 0;
for (const g of grupos ? grupos.split(',') : todos) {
  if (!todos.includes(g)) throw new Error('Grupo desconhecido: ' + g + '. Existem: ' + todos.join(', '));
  const { default: testes } = await import(new URL(g + '.mjs', pasta));
  console.log('\n' + g);
  for (const [nome, f] of Object.entries(testes)) {
    if (so && !nome.includes(so)) continue;
    const inicio = Date.now(), abertas = [];
    await limparControle();
    try {
      // `usar` guarda as páginas do teste para conferir erros de script e fechar no fim.
      await f((p) => (abertas.push(p), p));
      const erros = abertas.flatMap((p) => p.erros);
      if (erros.length) throw new Error('erro de script: ' + erros.join(' | '));
      certos++;
      console.log(`  ok      ${nome} (${((Date.now() - inicio) / 1000).toFixed(1)} s)`);
    } catch (e) {
      falhas++;
      console.log(`  FALHOU  ${nome}\n          ${String(e.message).split('\n').slice(0, 6).join('\n          ')}`);
      if (process.env.CAPTURAS) for (const [n, p] of abertas.entries()) await p.screenshot({ path: `${process.env.CAPTURAS}/${g}-${nome.replace(/\W+/g, '-').slice(0, 40)}-${n}.png` }).catch(() => {});
    }
    for (const p of abertas) await p.context().close().catch(() => {});
  }
}
await limparControle();
await fecharNavegador();
// Tira do banco de teste só o que estes testes criaram.
sql("begin; alter table pedidos disable trigger user; delete from pedidos where obs like 'e2e-%'; alter table pedidos enable trigger user; delete from estoque where codigo like 'E2E-%'; commit;");
console.log(`\n${certos} certos, ${falhas} com falha`);
process.exitCode = falhas ? 1 : 0;
