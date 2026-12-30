// Defeitos achados pelos avaliadores independentes na 1.5.0, um teste para cada.
import { alvo, armazenado, assert, ate, comoAdmin, controle, entrar, esperarTela, ir, json, limparControle, marca, mostrarPedido, pausa, pedirTerminal, recebido, semear, sql, tela } from '../base.mjs';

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
  'envio sem resposta que já está no servidor aparece como sem confirmação e se resolve sozinho': async (usar) => {
    const m = marca(), p = usar(await entrar('func.a'));
    await controle({ modo: 'perder-resposta', alvo: 'registrar_pedido' });
    await pedirTerminal(p, m);
    await ate(() => quantos(m) === 1, 'gravou no servidor');
    await p.waitForFunction(() => /guardado neste aparelho/i.test(document.getElementById('doneTit').textContent));
    await ir(p, 'home');
    await p.waitForFunction(() => /sem confirmação/.test(document.querySelector('#homeOrders .mesa-espera')?.innerText));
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
      // Metro de três casas em tela estreita e letra do aparelho a 200%: nenhum número sai cortado.
      const cabe = () => p.evaluate(() => [...document.querySelectorAll('#conteudo .rolagem')].every((e) => e.scrollWidth <= e.clientWidth + 1));
      await p.evaluate(() => { for (const c of document.querySelectorAll('#conteudo tbody td:nth-child(3)')) c.firstChild.data = '287,625'; });
      await pausa(150);
      assert.ok(await cabe(), 'metro de três casas em ' + largura);
      await p.evaluate(() => { for (const [e, f] of [...document.querySelectorAll('#conteudo .razao *')].map((e) => [e, parseFloat(getComputedStyle(e).fontSize) * 2])) { e.style.fontSize = f + 'px'; e.style.lineHeight = '1.3'; } });
      await pausa(200);
      assert.ok(await cabe(), 'letra a 200% em ' + largura);
      if (process.env.CAPTURAS) await p.screenshot({ path: `${process.env.CAPTURAS}/compra-200-${largura}.png` });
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
  // ----- segunda rodada -----
  'lista antiga danificada: o app abre, avisa até a pessoa ler e envia o pedido bom': async (usar) => {
    const p = usar(await entrar('func.a')), m = marca();
    await p.evaluate((obs) => { const uid = Object.keys(localStorage).map((k) => k.match(/^dorneles:([0-9a-f-]{36}):/)?.[1]).find(Boolean) || JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /auth/.test(k)))).user.id; localStorage.setItem('dorneles:fila:' + uid, JSON.stringify([null, { p_usuario: uid, p_chave: crypto.randomUUID(), p_categoria: 'terminais', p_itens: [{ forn: '100FJ-06-06', qtd: 2 }], p_obs: obs }])); }, m);
    await p.reload();
    await ate(() => quantos(m) === 1, 'pedido bom enviado');
    await p.waitForFunction(() => /danificado/.test(document.getElementById('danos').innerText));
    await p.reload();
    await p.waitForFunction(() => /danificado/.test(document.getElementById('danos').innerText));
    await p.click('#danosOk');
    assert.equal(await p.locator('#danos').isVisible(), false);
  },
  'pedido igual a um já recebido: pergunta antes e nunca diz que o segundo chegou': async (usar) => {
    const m = marca(), p = usar(await entrar('func.a'));
    await pedirTerminal(p, m);
    await recebido(p);
    await pausa(2100);
    await pedirTerminal(p, m);
    await p.waitForSelector('#pergunta[open]');
    assert.match(await p.locator('#pergunta').innerText(), /outro pedido igual\?[\s\S]*foi recebido às/);
    await controle({ modo: 'antes', alvo: 'registrar_pedido' });
    await p.locator('#pergunta .pri, #pergunta [value="ok"]').first().click();
    await esperarTela(p, 'v-done');
    await ir(p, 'home');
    await p.waitForFunction(() => /sem confirmação/.test(document.querySelector('#homeOrders .mesa-espera')?.innerText));
    assert.equal(/Já chegou/.test(await p.locator('#v-home').innerText()), false);
    assert.equal(quantos(m), 1);
    await limparControle();
    await ate(() => quantos(m) === 2, 'o segundo segue sozinho', 45000);
  },
  'ficha aberta: copiar usa o pedido como está no servidor e avisa que mudou': async (usar) => {
    const m = marca();
    semear(m, [{ forn: '100FJ-06-06', nosso: 'FJ 06-06', desc: '', qtd: 2 }]);
    const p = usar(await entrar('admin'));
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await p.fill('#pdBusca', m);
    await p.waitForFunction((x) => document.querySelectorAll('#pdLista .mesa-item').length === 1 && document.getElementById('pdFicha').innerText.includes(x), m);
    await p.fill('#pdBusca', m + ' fj0606');
    await pausa(700);
    assert.equal(await p.locator('#pdLista .mesa-item').count(), 1, 'código sem espaço nem traço');
    await p.fill('#pdBusca', m + ' fj06-06');
    await pausa(700);
    assert.equal(await p.locator('#pdLista .mesa-item').count(), 1, 'código só com traço');
    comoAdmin(`update pedidos set itens = jsonb_set(itens, '{0,qtd}', '9') where obs='${m}'`);
    await p.click('#pdFicha [data-acao="copiar"]');
    await p.waitForFunction(() => /tinha mudado/.test(document.querySelector('.avisos')?.innerText));
    assert.match(await p.evaluate(() => navigator.clipboard.readText()), /- 9 un\./);
    assert.match(await p.locator('#pdFicha').innerText(), /9 un\./);
  },
  'engates: digitar depois de Adicionar troca o 1, e a foto rola para um lugar visível': async (usar) => {
    const p = usar(await entrar('func.a', CELULAR));
    await ir(p, 'engates');
    await p.fill('#egBusca', '001008');
    await p.locator('#egGrade .eg-add').first().click();
    await p.keyboard.type('4');
    assert.equal(await p.locator('#egGrade [data-v]').first().inputValue(), '4');
    await p.setInputFiles('#egFotoGal', 'app-src/icones/icon-192.png').catch(async () => p.setInputFiles('#egFotoGal', { name: 'f.png', mimeType: 'image/png', buffer: await p.screenshot() }));
    await p.waitForFunction(() => /nada parecido/i.test(document.getElementById('egIaMsg').textContent));
    await pausa(700);
    for (const s of ['#egIaMsg', '#egIaFechar']) assert.ok(await naTela(p, s), s);
  },
  'aviso não cobre o campo em uso': async (usar) => {
    const p = usar(await entrar('func.a', { largura: 390, altura: 500 }));
    await fichaMangueira(p, { ref: 'R2AT', bitola: '1/2', comp: '1,50' });
    for (const nome of ['ref', 'comp', 'qtd']) {
      await p.evaluate((n) => { const c = document.querySelector(`#v-mangueiras [name="${n}"]`); c.scrollIntoView({ block: 'end' }); c.focus(); Mov.aviso('Mangueira adicionada ao pedido.'); }, nome);
      await pausa(350);
      const livre = await p.evaluate(() => { const c = document.activeElement.getBoundingClientRect(), a = document.querySelector('.avisos').getBoundingClientRect(); return c.bottom <= a.top || c.top >= a.bottom; });
      assert.ok(livre, nome);
    }
  },
  'texto com HTML em pedido é mostrado como texto em todas as telas': async (usar) => {
    const m = marca(), mau = '<img src=x onerror="window.invadiu=1">';
    semear(m + mau, [{ forn: 'A' + mau, nosso: mau, desc: mau, qtd: 1 }]);
    semear(m + mau, [{ forn: 'A' + mau, nosso: '', desc: mau, qtd: 1 }], { categoria: 'engates' });
    semear(m + mau, [{ forn: 'M', nosso: '', desc: mau, qtd: 1, esp: corte({ ref: mau, comp_mm: 1000, conferir: true, duvida: mau }) }], { categoria: 'mangueiras' });
    const p = usar(await entrar('admin'));
    const limpo = async (onde) => assert.deepEqual(await p.evaluate(() => [window.invadiu, document.querySelectorAll('img[src="x"]').length]), [undefined, 0], onde);
    await p.fill('#pdBusca', m);
    await p.waitForFunction(() => document.querySelectorAll('#pdLista .mesa-item').length === 3);
    for (const b of await p.locator('#pdLista .mesa-abrir').all()) { await b.click(); await limpo('ficha'); }
    for (const c of await p.locator('#pdLista input[data-sel]').all()) await c.check();
    await p.click('#agrupar');
    await p.waitForSelector('#painel[open] .razao');
    await limpo('compra');
    await p.keyboard.press('Escape');
    comoAdmin(`update pedidos set obs = obs || '!' where obs like '${m}%'`);
    await p.evaluate(() => document.getElementById('eventos').click());
    await p.waitForSelector('#evLista li');
    await limpo('histórico');
    const f = usar(await entrar('func.b'));
    await f.fill('#homeBusca', m);
    await f.waitForFunction(() => document.querySelectorAll('#homeOrders .mesa-item').length >= 0);
    assert.equal(await f.evaluate(() => window.invadiu), undefined);
  },
  // ----- terceira rodada -----
  'sem servidor: o pedido guardado aparece em Meus pedidos ao tocar em Início no menu': async (usar) => {
    const m = marca(), p = usar(await entrar('func.a', CELULAR));
    await p.waitForSelector('#homeOrders .mesa-item');
    await controle({ modo: 'fora' });
    await pedirTerminal(p, m, 'FJ 06-06', 4);
    await esperarTela(p, 'v-done');
    await p.locator('#pillNav [data-k="home"]').click();
    await esperarTela(p, 'v-home');
    await p.waitForFunction(() => /4 × 100FJ-06-06/.test(document.querySelector('#homeOrders .mesa-espera')?.innerText), null, { timeout: 2500 });
    await limparControle();
    await ate(() => quantos(m) === 1, 'enviado depois', 45000);
  },
  'pedido igual feito em outro aparelho da mesma conta também pergunta': async (usar) => {
    const m = marca(), a = usar(await entrar('func.a'));
    await pedirTerminal(a, m, 'FJ 06-06', 6);
    await recebido(a);
    await pausa(2100);
    const b = usar(await entrar('func.a'));
    await b.waitForFunction((x) => document.querySelectorAll('#homeOrders .mesa-item').length > 0, m);
    await pedirTerminal(b, m, 'FJ 06-06', 6);
    await b.waitForSelector('#pergunta[open]');
    assert.match(await b.locator('#pergunta').innerText(), /outro pedido igual\?/);
    assert.equal(quantos(m), 1);
  },
  'teclado não se perde depois de salvar saldo, salvar edição e excluir': async (usar) => {
    const m = marca(), p = usar(await entrar('admin'));
    semear(m, [{ forn: '100FJ-06-06', nosso: 'FJ 06-06', desc: '', qtd: 2 }]);
    semear(m, [{ forn: '100FJ-06-06', nosso: 'FJ 06-06', desc: '', qtd: 3 }]);
    const tecla = async (s) => { await p.locator(s).first().focus(); await p.keyboard.press('Enter'); };
    const firme = async (onde) => { await pausa(1200); assert.notEqual(await p.evaluate(() => document.activeElement.tagName), 'BODY', onde); };
    await tecla('#estoque');
    await p.waitForSelector('#painel[open] #saldoForm', { state: 'attached' });
    if (!(await p.locator('#saldoForm').isVisible())) await tecla('#saldoCaixa summary');
    for (const [k, v] of Object.entries({ codigo: 'E2E-' + m, fornecedor: 'Multi', saldo: '3', minimo: '5' })) await p.fill(`#saldoForm [name="${k}"]`, v);
    await tecla('#saldoForm .pri');
    await p.waitForFunction(() => /salvo com saldo/.test(document.getElementById('painel').innerText));
    await firme('saldo');
    await p.keyboard.press('Escape');
    await p.fill('#pdBusca', m);
    await p.waitForFunction(() => document.querySelectorAll('#pdLista .mesa-item').length === 2);
    await tecla('#pdLista .mesa-abrir');
    await tecla('#pdFicha [data-acao="editar"]');
    await esperarTela(p, 'v-editar');
    await p.fill('#edObs', m + ' mudou');
    await tecla('#edSalvar');
    await esperarTela(p, 'v-pedidos');
    await firme('edição');
    await tecla('#pdFicha [data-acao="excluir"]');
    await p.waitForSelector('#pergunta[open]');
    await tecla('#pergunta [type="submit"]');
    await p.waitForFunction(() => document.querySelectorAll('#pdLista .mesa-item').length === 1);
    await firme('exclusão');
  },
  'engates pelo teclado: o cartão em foco não fica atrás da busca fixa': async (usar) => {
    for (const [largura, altura] of [[390, 844], [1366, 768], [683, 384]]) {
      const p = usar(await entrar('func.a', { largura, altura }));
      await ir(p, 'engates');
      await p.waitForSelector('.eg-card');
      for (const t of ['Tab', 'Shift+Tab']) {
        await p.locator(t === 'Tab' ? '.eg-card .eg-fav' : '.eg-card .eg-add').nth(t === 'Tab' ? 0 : 14).focus();
        for (let i = 0; i < 36; i++) {
          await p.keyboard.press(t);
          await pausa(60);
          const r = await p.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(), x = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { ok: !e.closest('.eg-card') || e.contains(x), y: Math.round(r.y), que: e.className }; });
          assert.ok(r.ok, `${largura} ${t} ${i} ${JSON.stringify(r)}`);
        }
      }
    }
  },
  'engates: limpar o pedido no celular mantém o teclado na tela': async (usar) => {
    const p = usar(await entrar('func.a', CELULAR));
    await ir(p, 'engates');
    await p.locator('#egGrade .eg-add').first().click();
    await mostrarPedido(p, '#v-engates .bancada');
    await p.locator('#egLimpar').focus();
    await p.keyboard.press('Enter');
    await p.waitForSelector('#pergunta[open]');
    await p.locator('#pergunta [type="submit"]').focus();
    await p.keyboard.press('Enter');
    await pausa(700);
    assert.notEqual(await p.evaluate(() => document.activeElement.tagName), 'BODY');
  },
  'excluir um pedido em outro aparelho não anuncia pedido antigo como novo': async (usar) => {
    const m = marca();
    // Mais pedidos do que o app lê para procurar novidade: só assim um antigo entra na leitura quando outro sai.
    semear(m + 'velho', [{ forn: '100FJ-06-06', nosso: '', desc: '', qtd: 1 }]);
    sql(`begin; alter table pedidos disable trigger user; insert into pedidos (user_id, autor_nome, categoria, itens, obs, criado_em) select user_id, autor_nome, categoria, itens, obs, now() - n * interval '1 minute' from pedidos, generate_series(1, 90) n where obs='${m}velho'; alter table pedidos enable trigger user; commit;`);
    const p = usar(await entrar('admin'));
    await p.evaluate(() => { window.vistos = []; new MutationObserver(() => window.vistos.push(document.querySelector('.avisos')?.innerText || '')).observe(document.body, { childList: true, subtree: true }); });
    const olhar = async () => { await p.evaluate(() => { const d = Date.now; Date.now = () => d() + 20000; document.dispatchEvent(new Event('visibilitychange')); }); await pausa(900); };
    semear(m, [{ forn: '100FJ-06-06', nosso: '', desc: '', qtd: 1 }]);
    await olhar();
    assert.match((await p.evaluate(() => window.vistos)).join(), /Novo pedido/, 'o novo de verdade é anunciado');
    await p.evaluate(() => { window.vistos = []; Mov.arrumar(true); });
    await pausa(400);
    await p.evaluate(() => (window.vistos = []));
    comoAdmin(`select excluir_pedido(id) from pedidos where obs='${m}'`);
    await olhar();
    assert.equal(/Novo pedido/.test((await p.evaluate(() => window.vistos)).join()), false);
  },
};
