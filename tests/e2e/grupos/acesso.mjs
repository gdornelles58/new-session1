import { comoAdmin, assert, ate, aparelho, alvo, controle, entrar, esperarTela, ir, limparControle, marca, pausa, pedirTerminal, semear, sql, tela } from '../base.mjs';

const foco = (p) => p.evaluate(() => { const e = document.activeElement; return e?.dataset?.abrir || e?.id || e?.tagName; });
const item = [{ nosso: 'FJ 06-06', forn: '100FJ-06-06', desc: 'Fêmea', qtd: 5 }];
const celular = { largura: 390, altura: 844 };
// Tudo que recebe foco precisa de nome; tudo que se toca no celular precisa de tamanho.
const semNome = (p) => p.evaluate(() => [...document.querySelectorAll('main > section:not(.hide) :is(button,a[href],input,select,textarea,summary), nav :is(button,a)')]
  .filter((e) => e.offsetParent && e.type !== 'hidden')
  .filter((e) => !(e.getAttribute('aria-label') || e.labels?.[0]?.textContent.trim() || e.textContent.trim() || (e.getAttribute('aria-labelledby') && document.getElementById(e.getAttribute('aria-labelledby').split(' ')[0])?.textContent)))
  .map((e) => e.outerHTML.slice(0, 120)));
const transborda = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const ABAS = { term: 'v-term', mangueiras: 'v-mangueiras', vedacoes: 'v-vedacoes', engates: 'v-engates', priv: 'v-priv' };

export default {
  'mesa só com o teclado: busca, setas, Enter, Espaço e volta do foco': async (usar) => {
    const m = marca();
    for (const n of [1, 2, 3]) semear(m, [{ ...item[0], qtd: n }]);
    const p = usar(await entrar('admin'));
    await p.keyboard.press('/');
    assert.equal(await foco(p), 'pdBusca');
    await p.keyboard.type(m);
    await p.waitForFunction(() => document.querySelectorAll('#pdLista .mesa-item').length === 3);
    await p.keyboard.press('ArrowDown');
    const primeiro = await foco(p);
    await p.keyboard.press('ArrowDown');
    const segundo = await foco(p);
    assert.notEqual(primeiro, segundo);
    await p.waitForFunction((id) => document.querySelector('#pdFicha h2').textContent.includes(id.slice(0, 8).toUpperCase()), segundo);
    await p.keyboard.press('Space');
    assert.match(await p.innerText('#selecionados'), /1 selecionado/);
    await p.keyboard.press('Enter');
    assert.ok(await p.evaluate(() => document.querySelector('#pdFicha').contains(document.activeElement)), 'Enter leva para a ficha');
    await p.keyboard.press('Escape');
    assert.equal(await foco(p), segundo, 'Esc volta para a mesma linha');
  },
  'celular: abrir a ficha e voltar mantém busca, seleção, rolagem e foco': async (usar) => {
    const m = marca();
    for (let n = 1; n <= 14; n++) semear(m, [{ ...item[0], qtd: n }]);
    const p = usar(await entrar('admin', celular));
    await p.fill('#pdBusca', m);
    await p.waitForFunction(() => document.querySelectorAll('#pdLista .mesa-item').length === 14);
    await p.locator('#pdLista [data-sel]').nth(2).check();
    const alvoLinha = p.locator('#pdLista .mesa-abrir').nth(11), id = await alvoLinha.getAttribute('data-abrir');
    await alvoLinha.scrollIntoViewIfNeeded();
    const y = await p.evaluate(() => scrollY);
    await alvoLinha.click();
    await p.waitForFunction(() => document.querySelector('#pdFicha h2')?.offsetParent && !document.querySelector('#pdLista .mesa-item').offsetParent);
    await p.goBack(); // o mesmo que o Voltar do Android
    await p.waitForFunction(() => document.querySelector('#pdLista .mesa-item').offsetParent);
    assert.equal(await p.inputValue('#pdBusca'), m);
    assert.equal(await p.locator('#pdLista [data-sel]:checked').count(), 1);
    assert.equal(await foco(p), id);
    assert.ok(Math.abs((await p.evaluate(() => scrollY)) - y) < 60, 'rolagem');
    assert.equal(await tela(p), 'v-pedidos');
  },
  'Voltar fecha a revisão, depois a tela, sem perder o pedido': async (usar) => {
    const p = usar(await entrar('func.a', celular));
    await ir(p, 'term');
    await p.fill('#buscaTerm', '4x FJ 06-06');
    await p.press('#buscaTerm', 'Enter');
    await p.click('#btnFechar');
    await p.waitForSelector('#painel[open]');
    await p.goBack();
    await ate(async () => !(await p.locator('#painel[open]').count()), 'a revisão fecha');
    assert.equal(await tela(p), 'v-term');
    assert.equal(await p.inputValue('#cart [data-q]'), '4');
    for (let i = 0; i < 3 && (await tela(p)) !== 'v-home'; i++) { await p.goBack(); await pausa(250); }
    assert.equal(await tela(p), 'v-home');
    assert.match(await p.innerText('#homeRascunhos'), /Terminais/);
  },
  'o pedido fica à vista enquanto a pessoa rola o catálogo de engates': async (usar) => {
    for (const op of [{}, celular]) {
      const p = usar(await entrar('func.a', op));
      await ir(p, 'engates');
      await p.click('#egGrade [data-p]');
      await p.evaluate(() => scrollTo(0, 3000));
      await pausa(200);
      const caixa = await p.locator('#egVer').boundingBox(), altura = op.altura || 800;
      assert.ok(caixa && caixa.y >= 0 && caixa.y + caixa.height <= altura, JSON.stringify(caixa));
      assert.ok((await p.evaluate(() => document.documentElement.scrollHeight)) < 7000, 'página curta');
    }
  },
  'as quatro partes usam as mesmas palavras para revisar e enviar': async (usar) => {
    const p = usar(await entrar('func.a')), palavras = [];
    const olhar = async (botao) => {
      const revisar = await p.locator(botao).innerText();
      await p.click(botao);
      await p.waitForSelector('#painel[open]');
      palavras.push([revisar, ...(await p.locator('#painel .painel-acoes button').allInnerTexts())].join(' | '));
      await p.goBack();
    };
    await ir(p, 'term'); await p.fill('#buscaTerm', 'FJ 06-06'); await p.press('#buscaTerm', 'Enter'); await olhar('#btnFechar');
    await ir(p, 'engates'); await p.click('#egGrade [data-p]'); await olhar('#egVer');
    await ir(p, 'mangueiras'); for (const [k, v] of Object.entries({ ref: 'R2AT', bitola: '1/2"', comp: '1,50', qtd: '1' })) await p.fill('#mg-' + k, v);
    await p.click('#v-mangueiras [data-adicionar]'); await olhar('#v-mangueiras [data-a="revisar"]');
    await ir(p, 'vedacoes'); for (const [k, v] of Object.entries({ di: '50', de: '60', alt: '8', qtd: '1' })) await p.fill('#vd_' + k, v);
    await p.locator('#v-vedacoes [name="perfil_gaxeta"][value="u"]').check({ force: true });
    await p.locator('#v-vedacoes [name="aplicacao"][value="haste"]').check({ force: true });
    await p.click('#v-vedacoes [data-adicionar]'); await olhar('#v-vedacoes [data-a="revisar"]');
    assert.equal(new Set(palavras).size, 1, palavras.join('\n'));
  },
  'diálogo prende o foco e devolve para quem o abriu': async (usar) => {
    const m = marca();
    semear(m, item);
    const p = usar(await entrar('admin'));
    await p.fill('#pdBusca', m);
    await p.waitForFunction(() => document.querySelectorAll('#pdLista .mesa-item').length === 1);
    await p.focus('#pdFicha [data-acao="excluir"]');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#pergunta[open]');
    assert.ok(await p.evaluate(() => document.querySelector('#pergunta').contains(document.activeElement)));
    await p.keyboard.press('Escape');
    await ate(() => p.evaluate(() => document.activeElement?.dataset?.acao === 'excluir'), 'foco de volta no botão');
  },
  'todo controle visível tem nome, em todas as telas': async (usar) => {
    for (const op of [{}, celular]) {
      const p = usar(await entrar('func.a', op));
      assert.deepEqual(await semNome(p), [], 'início');
      for (const [k, v] of Object.entries(ABAS)) {
        if (op.largura && k === 'priv') continue;
        await ir(p, k);
        await esperarTela(p, v);
        await pausa(250);
        assert.deepEqual(await semNome(p), [], k);
        assert.equal(await p.locator('main > section:not(.hide) h1').count(), 1, 'um título principal em ' + k);
      }
      const adm = usar(await entrar('admin', op));
      assert.deepEqual(await semNome(adm), [], 'pedidos');
    }
  },
  'zoom de 200% e celular estreito não criam rolagem lateral': async (usar) => {
    // 1280 px com zoom de 200% equivale a 640 px de largura; 320 px é o menor celular em uso.
    for (const largura of [640, 320]) {
      const p = usar(await entrar('func.a', { largura, altura: 700 }));
      assert.ok((await transborda(p)) <= 0, `início em ${largura}`);
      for (const k of ['term', 'mangueiras', 'vedacoes', 'engates']) { await ir(p, k); await pausa(200); const n = await transborda(p); assert.ok(n <= 0, `${k} em ${largura}: ${n} px a mais`); }
      const adm = usar(await entrar('admin', { largura, altura: 700 }));
      assert.ok((await transborda(adm)) <= 0, `pedidos em ${largura}`);
    }
  },
  'letra do aparelho a 200%: a barra de baixo mostra os nomes inteiros e não cobre a de pedido': async (usar) => {
    for (const largura of [390, 320]) {
      const p = usar(await entrar('func.a', { largura, altura: 844, letra: 200 }));
      await ir(p, 'term');
      await p.fill('#buscaTerm', 'FJ 06-06');
      await p.locator('#v-term button:visible', { hasText: 'Adicionar' }).first().click();
      await pausa(300);
      const r = await p.evaluate(() => {
        const c = (e) => e.getBoundingClientRect(), barra = c(document.querySelector('#v-term .barra-pedido')), pill = c(document.getElementById('pill'));
        const [total, ver] = [...document.querySelectorAll('#v-term .barra-pedido > button')].filter((e) => e.offsetParent).map(c);
        return { cortados: [...document.querySelectorAll('#pillNav .nav-curto')].filter((e) => c(e).bottom > innerHeight + 1 || c(e).top < pill.top).map((e) => e.textContent), sobra: barra.bottom - pill.top, cruza: total.right > ver.left + 1 && total.bottom > ver.top + 1 };
      });
      assert.deepEqual(r.cortados, [], 'nomes em ' + largura);
      assert.ok(r.sobra <= 1, `barra do pedido coberta em ${largura}: ${r.sobra}`);
      assert.equal(r.cruza, false, 'total e botão em ' + largura);
    }
  },
  'letra do aparelho a 200%: fichas de mangueira e gaxeta sem texto cortado nem rolagem lateral': async (usar) => {
    for (const largura of [390, 320]) {
      const p = usar(await entrar('func.a', { largura, altura: 844, letra: 200 }));
      for (const k of ['mangueiras', 'vedacoes']) {
        await ir(p, k);
        await pausa(300);
        const n = await transborda(p);
        assert.ok(n <= 0, `${k} em ${largura}: ${n} px a mais`);
        const vazam = await p.evaluate((k) => {
          const fora = [], g = document.createRange();
          for (const caixa of document.querySelectorAll(`#v-${k} :is(.perfis span, .seletor label, .corte svg, button.pri)`)) {
            if (!caixa.checkVisibility()) continue;
            const c = caixa.getBoundingClientRect(), w = document.createTreeWalker(caixa, NodeFilter.SHOW_TEXT);
            for (let t; (t = w.nextNode()); ) if (t.data.trim()) { g.selectNodeContents(t); for (const r of g.getClientRects()) if (r.right > c.right + 1 || r.left < c.left - 1) fora.push(t.data.trim()); }
          }
          return fora;
        }, k);
        assert.deepEqual(vazam, [], `${k} em ${largura}`);
      }
    }
  },
  'letra grande do aparelho: código, quantidade e data inteiros, sem rolagem lateral': async (usar) => {
    // Texto que passa da própria caixa ou do pai que corta: foi assim que "1200" virou "120".
    const cortados = (p, onde) => p.evaluate((onde) => {
      const fora = [], g = document.createRange();
      for (const e of document.querySelectorAll(onde)) {
        if (!e.checkVisibility()) continue;
        if (e.matches('input')) { if (e.scrollWidth > e.clientWidth + 1) fora.push(e.value); continue; }
        g.selectNodeContents(e);
        for (const r of g.getClientRects()) if (r.right > Math.min(innerWidth, e.parentElement.getBoundingClientRect().right) + 1) fora.push(e.textContent.trim());
      }
      return fora;
    }, onde);
    const m = marca();
    semear(m, [{ ...item[0], qtd: 1200 }]);
    for (const [largura, letra] of [[390, 200], [320, 200], [360, 150], [320, 115]]) {
      const onde = `${largura} px com letra a ${letra}%`;
      const p = usar(await entrar('func.a', { largura, altura: 844, letra }));
      assert.deepEqual(await p.evaluate(() => [parseFloat(getComputedStyle(document.body).fontSize) / 16, document.documentElement.classList.contains('letra-grande')]), [letra / 100, true], 'letra ligada em ' + onde);
      await ir(p, 'term');
      await p.fill('#buscaTerm', 'FJ 04-04');
      await p.locator('#v-term .resultado button:visible', { hasText: 'Adicionar' }).first().click();
      await p.locator('#v-term .qtd-step input:visible').first().fill('99999');
      assert.deepEqual(await cortados(p, '#v-term .qtd-step input'), [], 'quantidade em ' + onde);
      await ir(p, 'engates');
      await p.locator('#egBusca').fill('001041');
      await pausa(500);
      assert.deepEqual(await cortados(p, '#v-engates .eg-cods b'), [], 'código do engate em ' + onde);
      assert.ok((await transborda(p)) <= 0, 'engates em ' + onde);
      await ir(p, 'vedacoes');
      await p.locator('#v-vedacoes label:has([name=perfil_gaxeta][value=u])').click();
      await p.fill('#vd_di', '50');
      const riscados = await p.evaluate(() => {
        const svg = document.querySelector('#v-vedacoes [data-desenho] svg'), q = svg.getBoundingClientRect(), r = [...svg.querySelectorAll('path')].map((e) => e.getBoundingClientRect());
        const alto = Math.min(...r.map((x) => x.top)), baixo = Math.max(...r.map((x) => x.bottom));
        return [...svg.querySelectorAll('.c-cota text[text-anchor="middle"]')].filter((t) => { const c = t.getBoundingClientRect(); return (c.bottom > alto + 1 && c.top < baixo - 1) || c.top < q.top - 1 || c.bottom > q.bottom + 1; }).map((t) => t.textContent);
      });
      assert.deepEqual(riscados, [], 'linhas do desenho sobre os nomes em ' + onde);
      const adm = usar(await entrar('admin', { largura, altura: 844, letra }));
      assert.ok((await transborda(adm)) <= 0, 'pedidos em ' + onde);
      const juntos = await adm.evaluate(() => [...document.querySelectorAll('#pdLista .mesa-abrir')].some((b) => {
        const r = [...b.querySelectorAll('.mesa-num, .mesa-quem, .mesa-etapa, .mesa-quando')].map((e) => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); });
        return r.some((x, i) => r.some((y, j) => j > i && x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1));
      }));
      assert.equal(juntos, false, 'número, pessoa, etapa e data sobrepostos em ' + onde);
      await ir(adm, 'admin');
      await pausa(500);
      assert.ok((await transborda(adm)) <= 0, 'funcionários em ' + onde);
    }
  },
  'medida de vedação com milésimos aparece inteira em celular estreito': async (usar) => {
    for (const [largura, letra] of [[320, 100], [344, 100], [360, 100], [360, 115], [390, 115], [412, 130]]) {
      const p = usar(await entrar('func.a', { largura, altura: 844, letra }));
      await ir(p, 'vedacoes');
      const campos = p.locator('#v-vedacoes .campos.tres input[inputmode=decimal]:visible');
      const n = await campos.count();
      assert.ok(n >= 3, 'interno, externo e altura à vista');
      for (let i = 0; i < n; i++) await campos.nth(i).fill('1250,505');
      const cortados = await campos.evaluateAll((l) => l.filter((e) => e.scrollWidth > e.clientWidth).map((e) => `${e.name} ${e.scrollWidth}/${e.clientWidth}`));
      assert.deepEqual(cortados, [], `${largura} px com letra a ${letra}%`);
    }
  },
  'aviso longo com o teclado aberto não tapa o campo em uso': async (usar) => {
    for (const [largura, altura, letra] of [[320, 400], [320, 460], [360, 430], [390, 420], [360, 500], [360, 430, 160], [390, 460, 200], [390, 844, 200], [360, 640, 200], [360, 800, 180], [412, 500, 180], [390, 500, 150], [320, 500, 130]]) {
      const p = usar(await entrar('func.a', { largura, altura: 844, letra }));
      await ir(p, 'mangueiras');
      await p.locator('label:has(#mg-forma-montada)').click();
      for (const [id, v] of [['ref', 'R2AT-08'], ['bitola', '1/2'], ['comp', '1,5'], ['lado-a', 'FB90 08-08'], ['lado-b', 'FB90 08-08']]) await p.fill('#mg-' + id, v);
      await p.setViewportSize({ width: largura, height: altura });
      // O aparelho rola até o campo em uso quando o teclado abre; a barra não pode ficar por cima dele.
      await p.locator('#mg-lado-b').evaluate((e) => (e.focus(), e.scrollIntoView({ block: 'nearest' })));
      await pausa(200);
      assert.ok(await p.evaluate(() => { const a = document.activeElement, c = a.getBoundingClientRect(); return document.elementFromPoint(c.left + 12, c.bottom - 4) === a; }), `${largura}x${altura} letra ${letra || 100}%: a barra que cresce não cobre o campo`);
      await p.keyboard.press('Enter');
      await p.waitForSelector('.aviso-flut.aberto');
      await pausa(700);
      // O campo em uso fica inteiro à vista: com o aviso aberto, depois que ele fecha e ao digitar.
      const visto = () => p.evaluate(() => {
        const a = document.activeElement, c = a.getBoundingClientRect();
        const y = [c.top + 4, c.top + c.height / 2, c.bottom - 4].map((y) => document.elementFromPoint(c.left + 12, y));
        return { campo: a.id, livres: y.filter((e) => a === e || a.parentElement.contains(e)).length };
      });
      const certo = { campo: 'mg-comp', livres: 3 }, onde = `${largura}x${altura} letra ${letra || 100}%: `;
      assert.deepEqual(await visto(), certo, onde + 'com o aviso');
      await p.evaluate(() => document.querySelector('.aviso-flut.aberto [data-fechar]')?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
      await p.waitForFunction(() => !document.querySelector('.aviso-flut'));
      if (await p.evaluate(() => document.activeElement.id !== 'mg-comp')) await p.focus('#mg-comp');
      assert.deepEqual(await visto(), certo, onde + 'depois que o aviso fecha');
      await p.keyboard.type('2,5');
      await pausa(150);
      assert.deepEqual(await visto(), certo, onde + 'ao digitar');
    }
  },
  'letra grande: desenho do raspador e datas do histórico continuam legíveis': async (usar) => {
    const m = marca();
    semear(m, item);
    for (const [largura, letra] of [[390, 200], [320, 200], [360, 150], [390, 130]]) {
      const onde = `${largura} px com letra a ${letra}%`;
      const p = usar(await entrar('func.a', { largura, altura: 844, letra }));
      await ir(p, 'vedacoes');
      // A simulação da letra não alcança o texto do desenho: aumenta aqui, antes de desenhar, como faz o aparelho.
      await p.evaluate((v) => {
        const t = document.querySelector('#v-vedacoes figure svg .c-cota text'), e = document.createElement('style');
        document.head.append(e);
        e.sheet.insertRule(`#v-vedacoes figure svg text { font-size: ${parseFloat(getComputedStyle(t).fontSize) * v}px }`);
      }, letra / 100);
      await p.locator('label:has([name=tipo][value=raspador])').click();
      await pausa(400);
      const nomes = await p.evaluate(() => [...document.querySelectorAll('#v-vedacoes figure svg .c-cota text')].filter((t) => t.checkVisibility()).flatMap((t) => {
        const r = [...t.querySelectorAll('tspan')].filter((x) => x.textContent.trim() && x.getAttribute('x')).map((x) => ({ t: x.textContent, y: x.getBoundingClientRect().top, h: x.getBoundingClientRect().height }));
        return r.slice(1).filter((x, i) => x.y - r[i].y < x.h * 0.75).map((x, i) => r[i].t + ' sobre ' + x.t);
      }));
      assert.deepEqual(nomes, [], 'linhas do desenho em ' + onde);
      // O histórico só tem linha depois de uma alteração: o teste cria a sua.
      comoAdmin(`update pedidos set etapa=1 where id='${semear(marca(), item)}'`);
      const q = usar(await entrar('admin', { largura, altura: 844, letra }));
      await q.evaluate(() => document.getElementById('eventos').click());
      await q.waitForSelector('#evLista li > .un');
      await pausa(300);
      const datas = await q.evaluate(() => [...document.querySelectorAll('#evLista li')].flatMap((li) => {
        const g = document.createRange(), d = li.querySelector(':scope > .un');
        g.selectNodeContents(d);
        const r = g.getBoundingClientRect(), linhas = new Set([...g.getClientRects()].map((x) => Math.round(x.top))).size;
        g.selectNodeContents(li.querySelector('.itens-txt'));
        const t = g.getBoundingClientRect(), caixa = document.getElementById('conteudo').getBoundingClientRect();
        return linhas > 1 || r.right > caixa.right || (t.right > r.left + 1 && Math.min(t.bottom, r.bottom) - Math.max(t.top, r.top) > 2) ? [d.innerText] : [];
      }));
      assert.deepEqual(datas, [], 'datas do histórico em ' + onde);
    }
  },
  'números do administrador nunca saem cortados: consumo, estoque e seleção': async (usar) => {
    const m = marca();
    semear(m, [{ forn: '', nosso: '', desc: '', qtd: 823, esp: { forma: 'corte', ref: 'R2AT-08', familia: '', bitola: '1/2"', un: 'm', aplicacao: '', conferir: false, duvida: '', comp_mm: 1259 } }], { categoria: 'mangueiras' });
    sql(`insert into estoque (categoria, codigo, fornecedor, saldo, minimo) values ('terminais', 'E2E-${m}', 'Fornecedor de teste', 123456, 9876543)`);
    // O que aparece de cada número fica dentro da caixa que rola: "1036,455 m" já apareceu como "1036,4".
    const cortados = (p, onde) => p.evaluate((onde) => [...document.querySelectorAll(onde + ' .rolagem')].filter((c) => c.checkVisibility()).flatMap((c) => {
      const fim = c.getBoundingClientRect().right, g = document.createRange();
      return [...c.querySelectorAll('td.n')].filter((e) => (g.selectNodeContents(e), g.getBoundingClientRect().right > fim + 1)).map((e) => e.innerText);
    }), onde);
    for (const [largura, letra] of [[360, 100], [390, 200], [320, 200]]) {
      const onde = `${largura} px com letra a ${letra}%`, p = usar(await entrar('admin', { largura, altura: 844, letra }));
      await p.waitForSelector('details.consumo .rolagem', { state: 'attached' });
      await p.evaluate(() => (document.querySelector('details.consumo').open = true));
      await pausa(500);
      assert.deepEqual(await cortados(p, 'details.consumo'), [], 'consumo em ' + onde);
      for (let i = 0; i < 4; i++) { await p.locator('#selPagina').check(); await pausa(150); if (i < 3 && (await p.locator('#pdPag [data-pag="1"]:enabled').count())) { await p.locator('#pdPag [data-pag="1"]').click(); await pausa(600); } }
      const sobra = await p.evaluate(() => { const g = document.createRange(); g.selectNodeContents(document.getElementById('selecionados')); return Math.round(g.getBoundingClientRect().right - document.getElementById('selLimpar').getBoundingClientRect().left); });
      assert.ok(sobra <= 0, `contagem ${sobra} px sobre o X em ${onde}`);
      await p.evaluate(() => document.getElementById('estoque').click());
      await p.waitForFunction((c) => document.getElementById('estLista')?.innerText.includes(c), 'E2E-' + m);
      await p.fill('#estBusca', 'E2E'); // a lista se refaz depois de aberta
      await pausa(400);
      assert.deepEqual(await cortados(p, '#painel'), [], 'estoque em ' + onde);
      assert.match(await p.evaluate(() => { const t = document.querySelector('#estLista .apertada td.n'); return t ? getComputedStyle(t, '::before').content : 'Saldo'; }), /Saldo/, 'número com o nome da coluna em ' + onde);
      if (process.env.CAPTURAS) await p.screenshot({ path: `${process.env.CAPTURAS}/estoque-${largura}-${letra}.png` });
    }
  },
  'aviso não cobre o botão em uso quando a barra de baixo reaparece': async (usar) => {
    const p = usar(await entrar('func.a', { largura: 390, altura: 844 }));
    await ir(p, 'mangueiras');
    for (const [k, v] of Object.entries({ '#mg-ref': 'R2AT-08', '#mg-bitola': '1/2', '#mg-comp': '1,5' })) await p.fill(k, v);
    await p.focus('#mg-comp');
    await p.setViewportSize({ width: 390, height: 500 }); // teclado aberto
    await pausa(250);
    await p.keyboard.press('Enter');
    await p.waitForSelector('.aviso-flut.aberto');
    for (let i = 0; i < 5; i++) {
      await p.keyboard.press('Tab');
      await pausa(450);
      const coberto = await p.evaluate(() => {
        const r = document.activeElement.getBoundingClientRect();
        return [...document.querySelectorAll('.aviso-flut.aberto')].some((a) => {
          const v = a.getBoundingClientRect();
          return !a.contains(document.activeElement) && r.right > v.left && r.left < v.right && r.bottom > v.top + 1 && r.top < v.bottom - 1 && document.activeElement.innerText;
        });
      });
      assert.ok(!coberto, 'aviso cobre o controle ' + (i + 1));
    }
  },
  'controle que some da tela não perde o foco: seleção, etapa em lote, filtro e menu': async (usar) => {
    const m = marca();
    for (const n of [1, 2, 3]) semear(m, [{ ...item[0], qtd: n }]);
    const p = usar(await entrar('admin'));
    const naLista = () => p.evaluate(() => !!document.activeElement?.matches('#pdLista input[data-sel]'));
    const linha = p.locator('#pdLista input[data-sel]').nth(1);
    const marcar = async () => { await linha.focus(); await p.keyboard.press('Space'); await p.locator('#barraSel').waitFor(); };
    await marcar();
    await p.locator('#selLimpar').focus();
    await p.keyboard.press('Enter');
    await ate(naLista, 'limpar seleção devolve o foco à lista');
    await marcar();
    await p.selectOption('#loteEtapa', '1');
    await p.locator('#aplicarEtapa').focus();
    await p.keyboard.press('Enter');
    await p.locator('#pergunta[open] [type=submit]').press('Enter');
    await ate(naLista, 'etapa em lote devolve o foco à lista');
    await p.locator('.aviso-flut.aberto [data-acao]').press('Enter');
    await ate(naLista, 'Desfazer devolve o foco à lista');
    await p.waitForFunction(() => /Etapa anterior de volta/.test(document.querySelector('.avisos')?.innerText));
    await pausa(700); // a lista se refaz com a etapa antiga
    assert.ok(await naLista(), 'depois de desfazer o foco continua na lista');
    await p.fill('#pdBusca', 'zzzz');
    await ate(() => p.evaluate(() => !document.querySelector('#pdLista input[data-sel]') && !document.getElementById('pdLimpar').hidden), 'busca sem resultado');
    await p.locator('#pdLimpar').focus();
    await p.keyboard.press('Enter');
    await ate(naLista, 'limpar filtros devolve o foco à lista');
    // Menu fechado antes da pergunta: com erro ou com Cancelar, o foco volta para "Mais ações".
    await ir(p, 'admin');
    await p.route(/rpc\/admin_acao/, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"erro"}' }));
    const menu = p.locator('#v-admin details.menu').first();
    for (const tecla of ['Escape', 'Enter']) {
      await menu.locator('summary').press('Enter');
      await menu.locator('button', { hasText: 'Desconectar' }).press('Enter');
      const ok = p.locator('#pergunta[open] [type=submit]');
      await ok.waitFor();
      await pausa(500); // tempo de ler: o menu já fechou e a pergunta terminou de abrir
      await ok.press(tecla);
      await ate(() => menu.evaluate((d) => !d.open && document.activeElement === d.querySelector('summary')), 'volta para Mais ações com ' + tecla);
    }
  },
  'movimento reduzido: nada fica animando nem esperando animação': async (usar) => {
    const p = usar(await entrar('func.a', { movimento: 'reduce' }));
    await ir(p, 'term');
    await p.fill('#buscaTerm', 'FJ 06-06');
    await p.press('#buscaTerm', 'Enter');
    const longas = await p.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && (a.effect?.getComputedTiming().endTime || 0) > 120).map((a) => a.animationName || a.transitionProperty));
    assert.deepEqual(longas, []);
  },
  'com movimento, o app continua respondendo e termina parado': async (usar) => {
    const m = marca(), p = usar(await entrar('func.a', { movimento: 'no-preference' }));
    await controle({ modo: 'atraso', alvo: 'registrar_pedido', ms: 900 });
    await pedirTerminal(p, m);
    await esperarTela(p, 'v-done');
    await p.waitForFunction(() => /recebido/i.test(document.querySelector('#doneTit').textContent));
    await limparControle();
    await ate(() => p.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length === 0), 'animações terminam');
  },
  'mudança de situação é anunciada ao leitor de tela': async (usar) => {
    const p = usar(await entrar('func.a'));
    const vivos = await p.evaluate(() => [...document.querySelectorAll('[aria-live],[role=status],[role=alert]')].map((e) => e.id || e.className));
    for (const id of ['doneEstado', 'noticia', 'cartMsg']) assert.ok(vivos.some((v) => v.includes(id)), id + ' precisa ser região viva');
    await ir(p, 'term');
    await p.fill('#buscaTerm', 'FJ 06-06');
    assert.match(await p.innerText('#achados [role=status]'), /medida/);
  },
};
