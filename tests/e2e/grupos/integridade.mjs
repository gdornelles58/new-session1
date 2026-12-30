import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { assert, ate, comoAdmin, entrar, esperarTela, ir, json, marca, mostrarPedido, pausa, recebido, revisarEnviar, semear, sql } from '../base.mjs';
const { unzipSync, strFromU8 } = createRequire(import.meta.url)('fflate');

const marcar = (p, sec, nome, valor) => p.locator(`#v-${sec} [name="${nome}"][value="${valor}"]`).check({ force: true });
const adicionar = (p, sec) => p.locator(`#v-${sec} [data-adicionar]`).click();
async function mangueira(p, { ref = 'R2AT', bitola = '1/2"', comp, qtd }) {
  for (const [k, v] of Object.entries({ ref, bitola, comp, qtd })) await p.fill('#mg-' + k, String(v));
  await adicionar(p, 'mangueiras');
}
async function vedacao(p, tipo, qtd) {
  await marcar(p, 'vedacoes', 'tipo', tipo);
  if (tipo === 'gaxeta') await marcar(p, 'vedacoes', 'aplicacao', 'haste');
  await marcar(p, 'vedacoes', tipo === 'gaxeta' ? 'perfil_gaxeta' : 'perfil_raspador', tipo === 'gaxeta' ? 'u' : 'simples');
  for (const [k, v] of Object.entries({ di: 50, de: 60, alt: 8, qtd })) await p.fill('#vd_' + k, String(v));
  await adicionar(p, 'vedacoes');
}
const enviarBancada = async (p, sec, obs) => {
  await mostrarPedido(p, `#v-${sec}`);
  await p.fill(`#v-${sec} [data-obs]`, obs);
  await revisarEnviar(p, `#v-${sec} [data-a="revisar"]`);
  await recebido(p);
};
const abrirNaMesa = async (p, obs) => {
  await p.fill('#pdBusca', obs);
  const [{ id }] = json(`select id from pedidos where obs='${obs}' order by criado_em desc limit 1`);
  await p.waitForFunction((n) => document.querySelector('#pdFicha h2')?.textContent.includes(n), id.slice(0, 8).toUpperCase());
  return id;
};
// Texto das células de um .xlsx baixado pela tela.
async function planilha(p, clicar) {
  const [d] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), clicar()]);
  const z = unzipSync(readFileSync(await d.path()));
  return Object.entries(z).filter(([n]) => /sheet|sharedStrings/.test(n)).map(([, b]) => strFromU8(b).replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"')).join(' ').replace(/\s+/g, ' ');
}

export default {
  'busca que termina depois não tira a pessoa da tela em que ela já está': async (usar) => {
    const m = marca(), id = semear(m, [{ nosso: 'FJ 06-06', forn: '100FJ-06-06', desc: 'x', qtd: 5 }]);
    const p = usar(await entrar('admin'));
    await p.fill('#pdBusca', id.slice(0, 8));
    await ir(p, 'admin');
    await pausa(600); // a busca espera 220 ms depois da última tecla
    await esperarTela(p, 'v-admin');
    assert.equal(await p.locator('#v-pedidos.hide').count(), 1);
    await ir(p, 'pedidos');
    await p.waitForFunction((n) => document.querySelector('#pdFicha h2')?.textContent.includes(n), id.slice(0, 8).toUpperCase());
  },
  'duas de 1,50 m e uma de 3,00 m continuam separadas da tela à planilha': async (usar) => {
    const m = marca(), a = usar(await entrar('func.a'));
    await ir(a, 'mangueiras');
    await mangueira(a, { comp: '1,50', qtd: 2 });
    await mangueira(a, { comp: '3,00', qtd: 1 });
    assert.equal(await a.locator('#v-mangueiras .item-pedido:not(.removido)').count(), 2);
    await enviarBancada(a, 'mangueiras', m);
    const [{ itens }] = json(`select itens from pedidos where obs='${m}'`);
    assert.deepEqual(itens.map((i) => [i.qtd, i.esp.comp_mm]), [[2, 1500], [1, 3000]]);
    assert.match(await a.innerText('#doneTxt'), /1,50 m[\s\S]*3,00 m/);
    const adm = usar(await entrar('admin'));
    await abrirNaMesa(adm, m);
    const ficha = await adm.innerText('#pdFicha');
    assert.match(ficha, /2 cortes de 1,50 m/);
    assert.match(ficha, /1 corte de 3,00 m/);
    assert.match(ficha, /6,00 m/, 'total em metros');
    await adm.click('#pdLista [data-sel]');
    await adm.click('#agrupar');
    const compra = await adm.innerText('#conteudo');
    assert.match(compra, /1,50 m/);
    assert.match(compra, /3,00 m/);
    await adm.click('#fecharPainel');
    await adm.locator('#v-pedidos details.menu', { hasText: 'Exportar' }).locator('summary').click();
    const x = await planilha(adm, () => adm.click('#excel'));
    assert.match(x, /1[,.]50?\b/);
    assert.match(x, /R2AT/);
    // Repetir leva os mesmos itens, com as mesmas medidas.
    await a.click('#doneBack');
    await esperarTela(a, 'v-home');
    await a.fill('#homeBusca', m);
    await a.waitForFunction(() => document.querySelectorAll('#homeOrders .mesa-item').length === 1 && /R2AT/.test(document.querySelector('#homeFicha').textContent));
    await a.click('#homeFicha [data-acao="repetir"]');
    await esperarTela(a, 'v-mangueiras');
    const m2 = marca();
    await enviarBancada(a, 'mangueiras', m2);
    assert.deepEqual(json(`select itens from pedidos where obs='${m2}'`)[0].itens, itens);
  },
  'gaxeta e raspador de mesma medida não se juntam': async (usar) => {
    const m = marca(), a = usar(await entrar('func.a'));
    await ir(a, 'vedacoes');
    await vedacao(a, 'gaxeta', 2);
    await vedacao(a, 'raspador', 3);
    await enviarBancada(a, 'vedacoes', m);
    const [{ itens }] = json(`select itens from pedidos where obs='${m}'`);
    assert.deepEqual(itens.map((i) => [i.esp.tipo, i.qtd]), [['gaxeta', 2], ['raspador', 3]]);
    const adm = usar(await entrar('admin'));
    await abrirNaMesa(adm, m);
    await adm.click('#pdLista [data-sel]');
    await adm.click('#agrupar');
    const compra = await adm.innerText('#conteudo');
    assert.match(compra, /Gaxeta[\s\S]*Raspador/i);
  },
  'engates com a mesma Ref. continuam produtos diferentes': async (usar) => {
    const m = marca(), a = usar(await entrar('func.a'));
    await ir(a, 'engates');
    await a.fill('#egBusca', '001008');
    await a.waitForFunction(() => document.querySelectorAll('#egGrade [data-p]').length > 1 && document.querySelectorAll('#egGrade [data-p]').length < 8);
    const ids = await a.locator('#egGrade .eg-card').evaluateAll((l) => l.slice(0, 2).map((x) => x.dataset.id));
    for (const id of ids) await a.click(`#egGrade [data-p="${id}"]`);
    assert.equal(await a.locator('#egRevLista .item-pedido').count(), 2);
    await a.fill('#egObs', m);
    await revisarEnviar(a, '#egVer');
    await recebido(a);
    const [{ itens }] = json(`select itens from pedidos where obs='${m}'`);
    assert.equal(itens.length, 2);
    assert.notEqual(itens[0].desc, itens[1].desc);
    await a.click('#doneBack');
    await a.fill('#homeBusca', m);
    await a.waitForFunction((t) => document.querySelectorAll('#homeOrders .mesa-item').length === 1 && document.querySelector('#homeFicha').textContent.includes(t), itens[1].desc);
    await a.click('#homeFicha [data-acao="repetir"]');
    await esperarTela(a, 'v-engates');
    assert.deepEqual(await a.locator('#egRevLista .item-pedido').evaluateAll((l) => l.map((x) => x.dataset.id)), ids);
  },
  'repetir pedido com item que não serve mais: copia o resto e diz quantos ficaram de fora': async (usar) => {
    const m = marca(), eng = marca(), mang = marca();
    semear(m, [{ nosso: 'FJ 06-06', forn: '100FJ-06-06', desc: 'x', qtd: 3 }, { nosso: 'FB', forn: '100FB-08-08', desc: 'y', qtd: 0 }]);
    semear(eng, [{ ref: '001041', cod: '6010100034', forn: '001041', desc: 'Engate rápido 1x1 NPT Completo', qtd: 2 }, { ref: 'NAO-EXISTE', cod: '0', forn: 'NAO-EXISTE', desc: 'Fora do catálogo', qtd: 1 }], { categoria: 'engates' });
    const p = usar(await entrar('func.a'));
    const repetir = async (obs, tela) => {
      await ir(p, 'home');
      await p.fill('#homeBusca', obs);
      await p.waitForFunction((x) => document.querySelectorAll('#homeOrders .mesa-item').length === 1 && document.querySelector('#homeFicha').textContent.includes(x), obs);
      await p.click('#homeFicha [data-acao="repetir"]');
      await esperarTela(p, tela);
    };
    await repetir(m, 'v-term');
    assert.equal(await p.locator('#cart [data-q]').count(), 1);
    assert.match(await p.innerText('#cartMsg'), /1 de 2 itens não puderam ser copiados/);
    await repetir(eng, 'v-engates');
    assert.equal(await p.locator('#egRevLista [data-v]').count(), 1);
    assert.match(await p.innerText('#egRevMsg'), /1 de 2 itens não puderam ser copiados/);
  },
  'edição do administrador guarda todos os campos e some as quantidades certo': async (usar) => {
    const m = marca();
    semear(m, [{"nosso":"FJ 06-06","forn":"100FJ-06-06","desc":"Fêmea giratória","qtd":"5"},{"nosso":"FB 08-08","forn":"100FBJ-08-08","desc":"Outra","qtd":5}]);
    const p = usar(await entrar('admin'));
    const id = await abrirNaMesa(p, m);
    await p.click('#pdFicha [data-acao="editar"]');
    await esperarTela(p, 'v-editar');
    await p.fill('#edC1', 'FJ 06-06');
    await p.fill('#edQ1', '4');
    await p.click('#edSalvar');
    await esperarTela(p, 'v-pedidos');
    const [{ itens }] = json(`select itens from pedidos where id='${id}'`);
    assert.deepEqual(itens, [{ nosso: 'FJ 06-06', forn: '100FJ-06-06', desc: 'Fêmea giratória', qtd: 9 }]);
    await p.waitForFunction(() => /9 un\./.test(document.querySelector('#pdFicha .ficha-itens')?.textContent), null, { timeout: 6000 });
  },
  'administrador edita mangueira e engate pela mesa, e o funcionário vê a mudança': async (usar) => {
    const m = marca(), e = marca(), a = usar(await entrar('func.a'));
    await ir(a, 'mangueiras');
    await mangueira(a, { comp: '1,50', qtd: 2 });
    await enviarBancada(a, 'mangueiras', m);
    semear(e, [{ ref: '001041', cod: '6010100034', forn: '001041', desc: 'Engate rápido 1x1 NPT Completo', qtd: 2 }], { categoria: 'engates' });
    const p = usar(await entrar('admin'));
    const id = await abrirNaMesa(p, m);
    await p.click('#pdFicha [data-acao="editar"]');
    await esperarTela(p, 'v-mangueiras');
    const qtd = p.locator('#v-mangueiras .item-pedido input').first();
    await qtd.fill('5');
    await qtd.press('Tab');
    await p.click('#v-mangueiras [data-a="revisar"]');
    await esperarTela(p, 'v-pedidos');
    const [{ itens, obs, editado_por }] = json(`select itens, obs, editado_por from pedidos where id='${id}'`);
    assert.deepEqual([itens.length, itens[0].qtd, itens[0].esp.comp_mm, obs, editado_por], [1, 5, 1500, m, 'Ana Admin Teste']);
    await p.waitForFunction(() => /5 cortes de 1,50 m/.test(document.querySelector('#pdFicha').textContent));
    await a.click('#doneBack');
    await a.fill('#homeBusca', m);
    await a.waitForFunction(() => /5 cortes de 1,50 m/.test(document.querySelector('#homeFicha').textContent));
    const id2 = await abrirNaMesa(p, e);
    await p.click('#pdFicha [data-acao="editar"]');
    await esperarTela(p, 'v-editar');
    await p.fill('#edQ0', '8');
    await p.fill('#edObs', e + ' mudou');
    await p.click('#edSalvar');
    await esperarTela(p, 'v-pedidos');
    const [o] = json(`select itens, obs from pedidos where id='${id2}'`);
    assert.deepEqual(o, { itens: [{ ref: '001041', cod: '6010100034', forn: '001041', desc: 'Engate rápido 1x1 NPT Completo', qtd: 8 }], obs: e + ' mudou' });
  },
  'edição simultânea avisa, não apaga a mudança do outro sem perguntar': async (usar) => {
    const m = marca();
    semear(m, [{"nosso":"FJ 06-06","forn":"100FJ-06-06","desc":"x","qtd":5}]);
    const p = usar(await entrar('admin'));
    const id = await abrirNaMesa(p, m), qtd = () => json(`select itens from pedidos where id='${id}'`)[0].itens[0].qtd;
    await p.click('#pdFicha [data-acao="editar"]');
    await esperarTela(p, 'v-editar');
    comoAdmin(`update pedidos set itens='[{"nosso":"FJ 06-06","forn":"100FJ-06-06","desc":"x","qtd":50}]', editado_em=clock_timestamp(), editado_por='Outro Administrador' where id='${id}'`);
    await p.fill('#edQ0', '6');
    await p.click('#edSalvar');
    await p.waitForSelector('#pergunta[open]');
    assert.match(await p.innerText('#pergunta'), /mudou enquanto você editava[\s\S]*50/);
    await p.click('#pergunta [data-nao]');
    assert.equal(qtd(), 50, 'recusar não grava');
    assert.match(await p.innerText('#edMsg'), /Nada foi gravado/);
    assert.equal(await p.inputValue('#edQ0'), '6', 'o que foi digitado continua');
    // Pelo teclado: fechar a pergunta devolve o foco ao botão que a abriu.
    for (const fecha of ['Escape', 'Enter']) {
      await p.focus('#edSalvar');
      await p.keyboard.press('Enter');
      await p.waitForSelector('#pergunta[open]');
      await p.keyboard.press(fecha); // o foco da pergunta começa em Cancelar
      await p.waitForFunction(() => !document.querySelector('#pergunta[open]') && !document.getElementById('edSalvar').disabled);
      assert.equal(await p.evaluate(() => document.activeElement.id), 'edSalvar', 'foco depois de ' + fecha);
    }
    await p.click('#edSalvar');
    await p.waitForSelector('#pergunta[open]');
    await p.click('#pergunta [type=submit]');
    await esperarTela(p, 'v-pedidos');
    assert.equal(qtd(), 6);
  },
  'mudança só de etapa durante a edição não gera pergunta': async (usar) => {
    const m = marca();
    semear(m, [{"nosso":"FJ 06-06","forn":"100FJ-06-06","desc":"x","qtd":5}]);
    const p = usar(await entrar('admin')), id = await abrirNaMesa(p, m);
    await p.click('#pdFicha [data-acao="editar"]');
    comoAdmin(`update pedidos set etapa=1, editado_em=clock_timestamp() where id='${id}'`);
    await p.fill('#edQ0', '6');
    await p.click('#edSalvar');
    await esperarTela(p, 'v-pedidos');
    const [o] = json(`select etapa, itens from pedidos where id='${id}'`);
    assert.deepEqual([o.etapa, o.itens[0].qtd], [1, 6]);
  },
  'edição aberta sobrevive a uma volta pelo menu e pergunta antes de descartar': async (usar) => {
    const p = usar(await entrar('admin'));
    await p.selectOption('#pdCat', 'terminais', { force: true });
    await p.waitForFunction(() => /Terminais/.test(document.querySelector('#pdFicha .ficha-cat')?.textContent));
    await p.click('#pdFicha [data-acao="editar"]');
    await p.fill('#edQ0', '77');
    await ir(p, 'admin');
    await esperarTela(p, 'v-admin');
    await ir(p, 'pedidos');
    await p.click('#pdFicha [data-acao="editar"]');
    assert.equal(await p.inputValue('#edQ0'), '77');
    await p.click('#edCancelar');
    await p.waitForSelector('#pergunta[open]');
    await p.click('#pergunta [data-nao]');
    assert.equal(await p.locator('#v-editar.hide').count(), 0);
    await p.click('#edCancelar');
    await p.click('#pergunta [type=submit]');
    await esperarTela(p, 'v-pedidos');
  },
};
