import { alvo, armazenado, assert, ate, controle, entrar, esperarTela, ir, json, limparControle, marca, pausa, pedirTerminal, recebido, sql, tela } from '../base.mjs';

const quantos = (m) => json(`select id from pedidos where obs='${m}'`).length;
// O que chegou ao servidor para o pedido com esta observação.
const envioDe = async (m) => (await (await fetch(alvo.url + '/__controle')).json()).registro.filter((r) => r.p.includes('registrar_pedido') && r.corpo?.includes(m));
export default {
  'sem servidor: guarda, sobrevive a fechar e reabrir e envia uma vez só': async (usar) => {
    const m = marca(), p = usar(await entrar('func.a', { largura: 390, altura: 844 }));
    await controle({ modo: 'fora' });
    await pedirTerminal(p, m);
    await esperarTela(p, 'v-done');
    await p.waitForFunction(() => /guardado neste aparelho/i.test(document.getElementById('doneTit').textContent));
    assert.doesNotMatch(await p.innerText('#v-done'), /recebido/i, 'não pode dizer recebido');
    const guardado = await p.context().storageState();
    await p.context().close();
    // Outro contexto com o mesmo armazenamento: o app foi fechado e aberto sem servidor.
    const q = usar(await (await import('../base.mjs')).aparelho({ largura: 390, altura: 844, guardado }));
    await q.goto(alvo.url);
    await esperarTela(q, 'v-home');
    assert.match(await q.innerText('#homeOrders'), /Aguardando envio/);
    await ir(q, 'term');
    assert.equal(await tela(q), 'v-term', 'dá para montar pedido sem servidor');
    assert.equal(quantos(m), 0);
    await limparControle();
    await q.evaluate(() => window.dispatchEvent(new Event('online')));
    await ate(() => quantos(m) === 1, 'envio depois que o servidor volta', 15000);
    await pausa(1500);
    assert.equal(quantos(m), 1);
    await ate(async () => (await armazenado(q, 'dorneles:fila:')) === null, 'fila vazia');
  },
  'resposta perdida uma vez: tenta de novo sozinho e grava um pedido': async (usar) => {
    const m = marca(), p = usar(await entrar('func.a'));
    await controle({ modo: 'perder-resposta', alvo: 'registrar_pedido', vezes: 1 });
    await pedirTerminal(p, m);
    await recebido(p);
    const envios = (await envioDe(m)).map((r) => JSON.parse(r.corpo).p_chave);
    assert.ok(envios.length >= 2, 'a resposta se perdeu e houve nova tentativa');
    assert.equal(new Set(envios).size, 1, 'a mesma chave em todas as tentativas');
    assert.equal(quantos(m), 1);
  },
  'todas as respostas perdidas: não diz recebido, e tentar de novo não duplica': async (usar) => {
    const m = marca(), p = usar(await entrar('func.a'));
    await controle({ modo: 'perder-resposta', alvo: 'registrar_pedido' });
    await pedirTerminal(p, m);
    await ate(() => quantos(m) === 1, 'gravou no servidor');
    await p.waitForFunction(() => /guardado neste aparelho/i.test(document.getElementById('doneTit').textContent));
    await limparControle();
    await p.click('#sync');
    await recebido(p);
    assert.equal(quantos(m), 1);
    assert.match(await p.innerText('#doneEstado'), /Nº [0-9A-F]{8}/);
  },
  'aparelho sem internet: aviso claro e envio ao voltar': async (usar) => {
    const m = marca(), p = usar(await entrar('func.a'));
    await p.context().setOffline(true);
    await pedirTerminal(p, m);
    await esperarTela(p, 'v-done');
    assert.match(await p.innerText('body'), /Sem internet/);
    await p.context().setOffline(false);
    await recebido(p);
    assert.equal(quantos(m), 1);
  },
  'fila e rascunho no formato da 1.4.0 continuam valendo': async (usar) => {
    const m = marca(), p = usar(await entrar('func.a'));
    await p.evaluate((obs) => {
      const uid = JSON.parse(localStorage[Object.keys(localStorage).find((k) => k.endsWith('auth-token'))]).user.id;
      localStorage['dorneles:fila:' + uid] = JSON.stringify([{ p_usuario: uid, p_categoria: 'terminais', p_itens: [{ nosso: 'FJ 06-06', forn: '100FJ-06-06', desc: 'x', qtd: 4 }], p_obs: obs, p_chave: crypto.randomUUID() }]);
      localStorage['dorneles:' + uid + ':terminais'] = JSON.stringify({ itens: [{ nosso: 'FB 08-08', forn: '100FBJ-08-08', desc: 'y', qtd: 11 }], obs: 'antiga' });
      localStorage['dorneles:' + uid + ':engates'] = JSON.stringify({ linhas: [], obs: 'eng antiga' });
    }, m);
    await p.reload();
    await ate(() => quantos(m) === 1, 'fila antiga enviada');
    await ir(p, 'term');
    assert.equal(await p.inputValue('#cart [data-q="100FBJ-08-08"]'), '11');
    assert.equal(await p.inputValue('#tObs'), 'antiga');
    await ir(p, 'engates');
    assert.equal(await p.inputValue('#egObs'), 'eng antiga');
  },
  'recusado: diz o motivo, não trava os outros e volta para correção': async (usar) => {
    const ruim = marca(), bom = marca(), p = usar(await entrar('func.a'));
    await controle({ modo: 'erro', alvo: 'registrar_pedido', status: 400, code: '22023', message: 'Item 1: confira o código.', vezes: 1 });
    await pedirTerminal(p, ruim, 'FJ 06-06', 4);
    await p.waitForFunction(() => /não enviado/i.test(document.getElementById('doneTit').textContent));
    await pedirTerminal(p, bom, 'FB 08-08', 2);
    await recebido(p);
    assert.equal(quantos(bom), 1);
    assert.equal(quantos(ruim), 0);
    await ir(p, 'home');
    await p.locator('#homeOrders .mesa-espera .mesa-abrir').click();
    await p.click('#homeFicha [data-acao="corrigir"]');
    await esperarTela(p, 'v-term');
    assert.equal(await p.inputValue('#cart [data-q="100FJ-06-06"]'), '4');
    assert.equal(await p.inputValue('#tObs'), ruim);
    assert.equal(await armazenado(p, 'dorneles:fila:'), null, 'saiu da fila só depois de voltar para o pedido');
  },
  'corrigir pedido recusado com item inválido: copia os bons e não apaga o original': async (usar) => {
    const m = marca(), p = usar(await entrar('func.a'));
    await controle({ modo: 'erro', alvo: 'registrar_pedido', status: 400, code: '22023', message: 'Item 2: confira a medida.' });
    await p.evaluate((obs) => {
      const uid = JSON.parse(localStorage[Object.keys(localStorage).find((k) => k.endsWith('auth-token'))]).user.id;
      localStorage['dorneles:fila:' + uid] = JSON.stringify([{ p_usuario: uid, p_categoria: 'terminais', p_itens: [{ nosso: 'FJ 06-06', forn: '100FJ-06-06', desc: 'x', qtd: 4 }, { nosso: 'FB 08-08', forn: '100FB-08-08', desc: 'y', qtd: 'dois' }], p_obs: obs, p_chave: crypto.randomUUID() }]);
    }, m);
    await p.reload();
    await p.waitForSelector('#homeOrders .mesa-espera [data-abrir], #homeOrders .mesa-espera .mesa-abrir');
    await p.waitForFunction(() => /Não enviado|recusado/i.test(document.querySelector('#homeOrders .mesa-espera').innerText));
    await p.locator('#homeOrders .mesa-espera .mesa-abrir').click();
    await p.click('#homeFicha [data-acao="corrigir"]');
    await esperarTela(p, 'v-term');
    assert.equal(await p.locator('#cart [data-q]').count(), 1);
    assert.match(await p.innerText('.avisos'), /original continua guardado/);
    assert.match(await armazenado(p, 'dorneles:fila:'), new RegExp(m), 'o original não se perde');
    await p.evaluate(() => Object.keys(localStorage).filter((x) => x.startsWith('dorneles:fila:')).forEach((x) => localStorage.removeItem(x)));
  },
  'pedido igual com o primeiro pendente: pergunta e aceita': async (usar) => {
    const m = marca(), p = usar(await entrar('func.a'));
    await controle({ modo: 'fora' });
    await pedirTerminal(p, m);
    await esperarTela(p, 'v-done');
    await pausa(2100); // depois da janela de toque duplo
    await pedirTerminal(p, m);
    await p.waitForSelector('#pergunta[open]');
    assert.match(await p.innerText('#pergunta'), /outro pedido igual/i);
    await p.click('#pergunta [data-nao]');
    await p.waitForSelector('#painel[open]');
    assert.equal(await p.inputValue('#cart [data-q]'), '3', 'recusar mantém o pedido em montagem');
    await pausa(400);
    await p.click('#confirmar');
    await p.click('#pergunta [type=submit]');
    await esperarTela(p, 'v-done');
    await limparControle();
    await p.evaluate(() => window.dispatchEvent(new Event('online')));
    await ate(() => quantos(m) === 2, 'os dois pedidos iguais chegam', 15000);
  },
  'toque duplo em Enviar grava um pedido': async (usar) => {
    const m = marca(), p = usar(await entrar('func.a'));
    await ir(p, 'term');
    await p.fill('#buscaTerm', '2x FJ 06-06');
    await p.press('#buscaTerm', 'Enter');
    await p.fill('#tObs', m);
    await p.click('#btnFechar');
    await pausa(400);
    await p.evaluate(() => { const b = document.getElementById('confirmar'); b.click(); b.click(); });
    await recebido(p);
    await pausa(600);
    assert.equal(quantos(m), 1);
  },
  'lista antiga é sinalizada quando não dá para atualizar': async (usar) => {
    const p = usar(await entrar('admin'));
    await p.waitForSelector('#pdLista .mesa-item');
    const antes = await p.locator('#pdLista .mesa-item').count();
    await controle({ modo: 'fora' });
    await p.evaluate(() => window.dispatchEvent(new Event('online')));
    await p.waitForSelector('#pdLista .mesa-antigo');
    assert.match(await p.innerText('#pdLista .mesa-antigo'), /Lista das \d\d:\d\d\. Não deu para atualizar/);
    assert.equal(await p.locator('#pdLista .mesa-item').count(), antes, 'a lista anterior continua na tela');
    await limparControle();
    await p.click('#pdLista .mesa-antigo button');
    await p.waitForFunction(() => !document.querySelector('#pdLista .mesa-antigo'));
  },
};
