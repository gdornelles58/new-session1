// Defeitos achados pelos avaliadores independentes na 1.5.0, um teste para cada.
import { alvo, armazenado, assert, ate, comoAdmin, controle, entrar, esperarTela, ir, json, limparControle, marca, mostrarPedido, pausa, pedirTerminal, recebido, semear, tela } from '../base.mjs';

const CELULAR = { largura: 390, altura: 844 };
const quantos = (m) => json(`select id from pedidos where obs='${m}'`).length;
const naTela = (p, s) => p.locator(s).first().evaluate((e) => { const r = e.getBoundingClientRect(), x = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && (e.contains(x) || getComputedStyle(e).pointerEvents === 'none'); });
const corte = (t) => ({ forma: 'corte', ref: '', familia: '', bitola: '1/2"', un: 'm', aplicacao: '', conferir: false, duvida: '', ...t });
async function fichaMangueira(p, campos) {
  await ir(p, 'mangueiras');
  await esperarTela(p, 'v-mangueiras');
  for (const [k, v] of Object.entries(campos)) await p.fill(`#v-mangueiras [name="${k}"]`, String(v));
}

export default {
  'duas janelas da mesma conta: nenhum pedido se perde e nenhum repete': async (usar) => {
    const m = marca(), a = usar(await entrar('func.a')), b = usar(await a.context().newPage());
    b.erros = [];
    b.on('pageerror', (e) => b.erros.push(e.message));
    await b.goto(alvo.url);
    await esperarTela(b, 'v-home');
    await controle({ modo: 'atraso', alvo: 'registrar_pedido', ms: 700 });
    // As duas montam e enviam ao mesmo tempo, com o servidor demorando a responder.
    const enviar = async (p, letra) => { for (let n = 1; n <= 4; n++) { await pedirTerminal(p, m + letra + n, 'FJ 06-06', n); await esperarTela(p, 'v-done'); } };
    await Promise.all([enviar(a, 'a'), enviar(b, 'b')]);
    await limparControle();
    await a.reload();
    await ate(() => json(`select id from pedidos where obs like '${m}%'`).length === 8, 'os oito pedidos no servidor', 25000);
    await pausa(1500);
    assert.equal(json(`select id from pedidos where obs like '${m}%'`).length, 8);
    await ate(async () => (await armazenado(a, 'dorneles:fila:')) === null, 'fila vazia');
  },
  'segundo toque em "Enviar pedido" não sai da confirmação nem abre o WhatsApp': async (usar) => {
    for (const cat of ['term', 'mangueiras']) {
      const m = marca(), p = usar(await entrar('func.a', CELULAR));
      if (cat === 'term') {
        await ir(p, 'term');
        await p.fill('#buscaTerm', '2x FJ 06-06');
        await p.press('#buscaTerm', 'Enter');
        await mostrarPedido(p, '#termBancada');
        await p.fill('#tObs', m);
        await p.click('#btnFechar');
      } else {
        await fichaMangueira(p, { ref: 'R2AT', bitola: '1/2', comp: '1,50', qtd: 2 });
        await p.locator('#v-mangueiras [data-adicionar], #v-mangueiras [data-barra-add]').filter({ visible: true }).last().click();
        await mostrarPedido(p, '#v-mangueiras');
        await p.fill('#v-mangueiras [data-obs]', m);
        await p.locator('#v-mangueiras [data-a="revisar"]').filter({ visible: true }).first().click();
      }
      await p.waitForSelector('#painel[open]');
      await pausa(500);
      const c = await p.locator('#painel .painel-acoes .pri').boundingBox(), x = c.x + c.width / 2, y = c.y + c.height / 2;
      const janelas = [];
      p.context().on('page', (n) => janelas.push(n.url()));
      await p.mouse.click(x, y);
      await pausa(180);
      await p.mouse.click(x, y);
      await pausa(180);
      await p.mouse.click(x, y);
      await recebido(p);
      await pausa(900);
      assert.equal(await tela(p), 'v-done', cat);
      assert.equal(janelas.length, 0, 'nada abriu');
      assert.equal(quantos(m), 1);
      assert.equal(await p.locator('.escudo').count(), 0, 'a proteção sai sozinha');
    }
  },
  'quantidade inválida no celular: o recado aparece ao lado do campo, com o motivo na barra': async (usar) => {
    const p = usar(await entrar('func.a', CELULAR));
    await ir(p, 'term');
    for (const c of ['FJ 04-04', 'FJ 06-06', 'FJ 08-08', 'FJ 10-10', 'FJ 12-12', 'FJ 16-16']) { await p.fill('#buscaTerm', '2x ' + c); await p.press('#buscaTerm', 'Enter'); }
    await mostrarPedido(p, '#termBancada');
    for (const q of [p.locator('#cart [data-q]').first(), p.locator('#cart [data-q]').last()]) {
      await q.scrollIntoViewIfNeeded();
      await q.fill('0');
      await p.waitForSelector('#cart .qtd-recado');
      assert.equal(await p.innerText('#cart .qtd-recado'), 'Use de 1 a 999999');
      assert.ok(await naTela(p, '#cart .qtd-recado'), 'recado visível');
      assert.equal(await p.isDisabled('#btnFechar'), true);
      await q.evaluate((e) => e.blur());
      await p.waitForFunction(() => /Voltou para 2/.test(document.querySelector('#cart .qtd-recado')?.innerText));
      assert.equal(await p.isDisabled('#btnFechar'), false);
      await ate(async () => !(await p.locator('#cart .qtd-recado').count()), 'o recado some sozinho');
    }
  },
  'dúvida vista pelo app chega ao pedido gravado': async (usar) => {
    const m = marca(), p = usar(await entrar('func.a', CELULAR));
    await fichaMangueira(p, { ref: 'R2AT', bitola: '8', comp: '2', qtd: 1 });
    await p.locator('#v-mangueiras [data-adicionar], #v-mangueiras [data-barra-add]').filter({ visible: true }).last().click();
    await p.waitForFunction(() => /Ficou como A conferir: bitola/.test([...document.querySelectorAll('.aviso-flut')].map((a) => a.innerText).join()));
    await mostrarPedido(p, '#v-mangueiras');
    await p.fill('#v-mangueiras [data-obs]', m);
    await p.locator('#v-mangueiras [data-a="revisar"]').filter({ visible: true }).first().click();
    await p.waitForSelector('#painel[open]');
    await pausa(500);
    await p.locator('#painel .painel-acoes .pri').click();
    await recebido(p);
    const [o] = json(`select itens from pedidos where obs='${m}'`);
    assert.deepEqual([o.itens[0].esp.conferir, o.itens[0].esp.duvida], [true, 'bitola escrita só como 8 (aviso do app)']);
  },
  'envio sem resposta que já está no servidor aparece como confirmando, não como outro pedido': async (usar) => {
    const m = marca(), p = usar(await entrar('func.a'));
    await controle({ modo: 'perder-resposta', alvo: 'registrar_pedido' });
    await pedirTerminal(p, m);
    await ate(() => quantos(m) === 1, 'gravou no servidor');
    await p.waitForFunction(() => /guardado neste aparelho/i.test(document.getElementById('doneTit').textContent));
    await ir(p, 'home');
    await p.waitForFunction(() => /Já chegou, nº/.test(document.querySelector('#homeOrders .mesa-espera')?.innerText));
    await limparControle();
    await ate(async () => (await armazenado(p, 'dorneles:fila:')) === null, 'confirmado sem ninguém tocar', 45000);
    assert.equal(quantos(m), 1);
  },
  'lista da compra cabe no celular, com unidade e pedidos de origem': async (usar) => {
    const m = marca();
    for (const [qtd, comp_mm] of [[2, 1500], [1, 3000]]) semear(m, [{ forn: '', nosso: '', desc: '', qtd, esp: corte({ ref: 'R2AT-08', comp_mm }) }], { categoria: 'mangueiras' });
    for (const largura of [320, 390]) {
      const p = usar(await entrar('admin', { largura, altura: 780 }));
      await p.fill('#pdBusca', m);
      await p.waitForFunction(() => document.querySelectorAll('#pdLista .mesa-item').length === 2);
      await p.check('#selPagina');
      await p.click('#agrupar');
      await p.waitForSelector('#conteudo table');
      const r = await p.evaluate(() => [...document.querySelectorAll('#conteudo .rolagem, #conteudo table')].map((e) => [e.scrollWidth - e.clientWidth, Math.round(e.getBoundingClientRect().right - innerWidth)]));
      assert.ok(r.every(([rola, sai]) => rola <= 1 && sai <= 0), largura + ': ' + JSON.stringify(r));
      const t = await p.innerText('#conteudo');
      assert.match(t, /3,00.m[\s\S]*3,00.m/);
      assert.match(t, /Pedidos:/);
    }
  },
  'pedido novo entra na busca, na cópia e na planilha do administrador na hora': async (usar) => {
    const m = marca(), p = usar(await entrar('admin'));
    semear(m, [{ nosso: 'FJ 06-06', forn: '100FJ-06-06', desc: 'Fêmea', qtd: 1 }]);
    await p.fill('#pdBusca', m);
    await p.waitForFunction(() => document.querySelectorAll('#pdLista .mesa-item').length === 1);
    const id = semear(m, [{ nosso: 'FB 08-08', forn: '100FB-08-08', desc: 'Fêmea', qtd: 7 }]);
    await p.locator('#v-pedidos details.menu', { hasText: 'Exportar' }).locator('summary').click();
    await p.click('#pdCopiar');
    const t = await ate(() => p.evaluate(() => navigator.clipboard.readText()), 'texto copiado');
    assert.match(t, /100FB-08-08/);
    await p.fill('#pdBusca', id.slice(0, 8));
    await p.waitForFunction(() => document.querySelectorAll('#pdLista .mesa-item').length === 1 && /FB/.test(document.querySelector('#pdLista .mesa-item').innerText));
  },
  'lote: desfazer sem servidor não diz que voltou': async (usar) => {
    const m = marca(), ids = [1, 2].map((qtd) => semear(m, [{ nosso: 'FJ 06-06', forn: '100FJ-06-06', desc: 'Fêmea', qtd }]));
    const p = usar(await entrar('admin'));
    await p.fill('#pdBusca', m);
    await p.waitForFunction(() => document.querySelectorAll('#pdLista .mesa-item').length === 2);
    await p.check('#selPagina');
    await p.selectOption('#loteEtapa', '1');
    await p.click('#aplicarEtapa');
    if (await p.locator('#pergunta[open]').count()) await p.click('#pergunta [type=submit]');
    const aviso = p.locator('.aviso-flut').last();
    await p.waitForFunction(() => /2 pedidos em "Em análise"/.test([...document.querySelectorAll('.aviso-flut')].map((a) => a.innerText).join()));
    await controle({ modo: 'fora' });
    await aviso.locator('[data-acao]').click();
    await p.waitForFunction(() => /A etapa não voltou/.test([...document.querySelectorAll('.aviso-flut')].map((a) => a.innerText).join()), null, { timeout: 20000 });
    await limparControle();
    // Enquanto isso outra pessoa mexeu em um deles: o app não passa por cima.
    comoAdmin(`update pedidos set etapa = 4 where id = '${ids[0]}'`);
    await p.locator('.aviso-flut', { hasText: 'A etapa não voltou' }).last().locator('[data-acao]').click();
    await ate(() => json(`select etapa from pedidos where id = '${ids[1]}'`)[0].etapa === 0, 'o outro voltou');
    assert.equal(json(`select etapa from pedidos where id = '${ids[0]}'`)[0].etapa, 4);
  },
};
