import { readFileSync } from 'node:fs';
import { assert, ate, armazenado, controle, entrar, esperarTela, ir, json, login, marca, pausa, recebido, revisarEnviar, semear, sql } from '../base.mjs';

// PNG de verdade, desenhado pelo navegador (com EAN-13 quando houver número).
const png = async (p, { cor = '#888', ean } = {}) => Buffer.from(await p.evaluate(({ cor, ean }) => {
  const c = Object.assign(document.createElement('canvas'), { width: 700, height: 400 }), g = c.getContext('2d');
  g.fillStyle = ean ? '#fff' : cor; g.fillRect(0, 0, 700, 400); g.fillStyle = '#000';
  if (!ean) g.fillRect(40, 40, 100 + Math.random() * 400, 60);
  else {
    const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'],
      par = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'][ean[0]],
      inv = (s) => s.replace(/./g, (x) => 1 - x), R = (n) => inv(L[n]), G = (n) => [...R(n)].reverse().join('');
    const bits = '101' + [...ean.slice(1, 7)].map((n, i) => (par[i] === 'L' ? L[n] : G(n))).join('') + '01010' + [...ean.slice(7)].map((n) => R(n)).join('') + '101';
    [...bits].forEach((b, i) => b === '1' && g.fillRect(60 + i * 6, 60, 6, 260));
  }
  return c.toDataURL('image/png').split(',')[1];
}, { cor, ean }), 'base64');
const arquivo = (buffer, name = 'foto.png') => ({ name, mimeType: 'image/png', buffer });
const abrirAdmin = async (usar, obs, n = 1) => {
  const p = usar(await entrar('admin'));
  if (obs) { await p.fill('#pdBusca', obs); await p.waitForFunction((x) => document.querySelectorAll('#pdLista .mesa-item').length === x, n); }
  return p;
};

export default {
  'engates: todos os produtos continuam alcançáveis, por busca, categoria e "Mostrar mais"': async (usar) => {
    const p = usar(await entrar('func.a'));
    await ir(p, 'engates');
    const total = await p.waitForFunction(() => parseInt(document.querySelector('#egQtdRes').textContent) || 0).then((h) => h.jsonValue());
    for (let i = 0; i < 20 && (await p.locator('#egGrade [data-mais-eg]').count()); i++) await p.click('#egGrade [data-mais-eg]');
    const ids = await p.locator('#egGrade .eg-card').evaluateAll((l) => l.map((x) => x.dataset.id));
    assert.equal(ids.length, total);
    assert.equal(new Set(ids).size, total);
    assert.ok(await p.evaluate(() => document.querySelector('#egGrade').contains(document.activeElement)), 'o foco segue para os produtos novos');
    await p.fill('#egBusca', 'zzzz');
    assert.match(await p.innerText('#egGrade'), /Nada encontrado/);
  },
  'busca acha todo código do catálogo em primeiro, com ou sem separador': async (usar) => {
    const p = usar(await entrar('func.a'));
    await ir(p, 'term');
    await esperarTela(p, 'v-term');
    const r = await p.evaluate(() => {
      const { CODES, convert } = window.CATALOGO, campo = document.getElementById('buscaTerm'), achados = document.getElementById('achados'), ruins = [];
      const itens = Object.entries(CODES).flatMap(([k, m]) => m.map((x) => convert(k + '-' + x))).filter((i) => i && !i.err);
      const junto = (t) => t.replace(/[^a-z0-9]/gi, '').toLowerCase();
      // Terminais que só mudam no separador, se existirem, dividem o primeiro lugar.
      const iguais = (forn) => itens.filter((i) => junto(i.forn) === junto(forn) || junto(i.nosso) === junto(itens.find((x) => x.forn === forn).nosso)).map((i) => i.forn);
      for (const i of itens) for (const t of new Set([i.nosso, i.forn, i.nosso.toLowerCase(), junto(i.nosso), junto(i.forn)])) {
        campo.value = t;
        campo.oninput();
        const primeiro = achados.querySelector('.resultado')?.dataset.forn;
        if (primeiro !== i.forn && !iguais(i.forn).includes(primeiro)) ruins.push(`${t} → ${primeiro || 'nada'}`);
      }
      return { total: itens.length, ruins };
    });
    assert.ok(r.total > 500, 'catálogo inteiro');
    assert.deepEqual(r.ruins.slice(0, 10), [], r.ruins.length + ' buscas erradas');
  },
  'foto: leitura certa entra, leitura duvidosa só com confirmação e a correção é gravada': async (usar) => {
    const p = usar(await entrar('func.a'));
    await ir(p, 'term');
    await p.locator('#lote input[type=file]').nth(1).setInputFiles([arquivo(await png(p, { cor: '#777' }), 'a.png'), arquivo(await png(p, { cor: '#955' }), 'b.png')]);
    await p.waitForFunction(() => document.querySelectorAll('#lote [data-cod]').length === 2 && [...document.querySelectorAll('#lote [data-cod]')].every((c) => c.value));
    const cods = p.locator('#lote [data-cod]'), qtds = p.locator('#lote [data-qtd]');
    const valores = await cods.evaluateAll((l) => l.map((x) => x.value));
    const duvidosa = valores.findIndex((v) => /FB/.test(v)), certa = 1 - duvidosa;
    assert.match(await p.innerText('#lote'), /confiança 45%\. Confira!/);
    await qtds.nth(certa).fill('2');
    await qtds.nth(duvidosa).fill('4');
    const antes = Number(sql('select count(*) from correcoes_leitura'));
    await cods.nth(duvidosa).fill('FB 06-06');
    await p.click('#lote [data-addall]');
    await ate(async () => { if (await p.locator('#pergunta[open]').count()) await p.click('#pergunta [type=submit]'); return (await p.locator('#cart [data-q]').count()) === 2; }, 'as duas fotos no pedido');
    assert.equal(await p.inputValue('#cart [data-q="100FB-06-06"]'), '4');
    await ate(() => Number(sql('select count(*) from correcoes_leitura')) === antes + 1, 'correção gravada');
  },
  'foto sem leitura do servidor aceita o código digitado': async (usar) => {
    const p = usar(await entrar('func.a'));
    await controle({ modo: 'erro', alvo: 'ler-foto', status: 500 });
    await ir(p, 'term');
    await p.locator('#lote input[type=file]').nth(1).setInputFiles(arquivo(await png(p, { cor: '#579' })));
    await p.waitForFunction(() => /[Dd]igite o código/.test(document.querySelector('#lote').innerText));
    await p.fill('#lote [data-cod]', 'FJ 08-08');
    await p.fill('#lote [data-qtd]', '6');
    await p.click('#lote [data-addall]');
    await p.waitForSelector('#cart [data-q="100FJ-08-08"]');
  },
  'código de barras é lido, aprende o terminal e reconhece na vez seguinte': async (usar) => {
    const p = usar(await entrar('func.a')), foto = arquivo(await png(p, { ean: '7891234567895' }));
    const ler = async () => {
      const [f] = await Promise.all([p.waitForEvent('filechooser'), p.click('#lote [data-barras]')]);
      await f.setFiles(foto);
    };
    await ir(p, 'term');
    await ler();
    await p.waitForFunction(() => /7891234567895/.test(document.querySelector('#lote').innerText), null, { timeout: 15000 });
    await p.fill('#lote [data-cod]', 'FJ 12-12');
    await p.fill('#lote [data-qtd]', '1');
    await p.click('#lote [data-addall]');
    await p.waitForSelector('#pergunta[open]');
    assert.match(await p.innerText('#pergunta'), /Lembrar este código de barras/);
    await p.click('#pergunta [type=submit]');
    await ate(async () => /100FJ-12-12|FJ 12-12/.test((await armazenado(p, ':barras')) || ''), 'código de barras aprendido');
    await ler();
    await p.waitForFunction(() => [...document.querySelectorAll('#lote [data-cod]')].some((c) => /FJ.?12-12/.test(c.value)), null, { timeout: 15000 });
  },
  'favoritos ficam por conta e aparecem com a busca vazia': async (usar) => {
    const p = usar(await entrar('func.a'));
    await ir(p, 'term');
    await p.fill('#buscaTerm', 'FJ 10-10');
    await p.click('#achados [data-f="100FJ-10-10"]');
    await p.fill('#buscaTerm', '');
    await p.waitForFunction(() => /Favoritos[\s\S]*100FJ-10-10/.test(document.querySelector('#achados').innerText));
    await p.reload();
    await esperarTela(p, 'v-home');
    await ir(p, 'term');
    assert.match(await p.innerText('#achados'), /100FJ-10-10/);
    await ir(p, 'sair');
    await login(p, 'func.b');
    await esperarTela(p, 'v-home');
    await ir(p, 'term');
    assert.doesNotMatch(await p.innerText('#achados'), /100FJ-10-10/, 'favorito de A não aparece para B');
    await ir(p, 'sair');
    await login(p, 'func.a');
    await esperarTela(p, 'v-home');
    await ir(p, 'term');
    assert.match(await p.innerText('#achados'), /100FJ-10-10/, 'sair não apaga os favoritos');
  },
  'compra junta quantidades iguais e exporta PDF, planilha e texto': async (usar) => {
    const m = marca();
    for (const qtd of [3, 4]) semear(m, [{ nosso: 'FJ 06-06', forn: '100FJ-06-06', desc: 'Fêmea', qtd }]);
    const p = await abrirAdmin(usar, m, 2);
    await p.check('#selPagina');
    assert.match(await p.innerText('#selecionados'), /2 selecionados/);
    await p.click('#agrupar');
    assert.match(await p.innerText('#conteudo'), /100FJ-06-06[\s\S]*\b7\b/);
    await p.click('#fecharPainel');
    const menu = p.locator('#v-pedidos details.menu', { hasText: 'Exportar' });
    for (const [botao, inicio] of [['#excel', 'PK'], ['#pdf', '%PDF']]) {
      await menu.locator('summary').click();
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), p.click(botao)]);
      assert.equal(readFileSync(await d.path()).subarray(0, inicio.length).toString('latin1'), inicio);
    }
    await menu.locator('summary').click();
    await p.click('#pdCopiar');
    const texto = await ate(() => p.evaluate(() => navigator.clipboard.readText()), 'texto copiado');
    assert.match(texto, /100FJ-06-06/);
    assert.equal(texto.split(m).length - 1, 2, 'os dois pedidos marcados, com a observação de cada um');
  },
  'mais de 500 pedidos: seleção em várias páginas, etapa em lote e exportação completa': async (usar) => {
    const m = marca(), a = json("select id from perfis where nome='Bento Balcão Teste'")[0].id;
    sql(`begin; alter table pedidos disable trigger user; insert into pedidos (user_id, autor_nome, categoria, itens, obs, criado_em) select '${a}', 'Bento Balcão Teste', 'terminais', '[{"nosso":"FJ 06-06","forn":"100FJ-06-06","desc":"Fêmea","qtd":1}]', '${m}', now() - n * interval '1 minute' from generate_series(1, 520) n; alter table pedidos enable trigger user; commit;`);
    const p = await abrirAdmin(usar, m, 30);
    await p.waitForFunction(() => /520 pedidos/.test(document.querySelector('#pdResumo').innerText));
    assert.match(await p.innerText('#pdPag'), /Página 1 de 18/);
    await p.locator('#pdLista [data-sel]').first().check();
    await p.click('#pdPag [data-pag="1"]');
    await p.waitForFunction(() => /Página 2/.test(document.querySelector('#pdPag').innerText));
    await p.waitForFunction(() => document.querySelectorAll('#pdLista [data-sel]:checked').length === 0);
    await p.locator('#pdLista [data-sel]').first().check();
    assert.match(await p.innerText('#selecionados'), /2 selecionados, 1 fora desta página/);
    await p.selectOption('#loteEtapa', '1');
    await p.click('#aplicarEtapa');
    if (await p.locator('#pergunta[open]').count()) await p.click('#pergunta [type=submit]');
    await ate(() => sql(`select count(*) from pedidos where obs='${m}' and etapa=1`) === '2', 'dois pedidos em análise');
    await p.click('#pdPag [data-pag="-1"]');
    await p.waitForFunction(() => /Em análise/.test(document.querySelector('#pdLista .mesa-item')?.innerText));
    // Sem nada marcado, exporta o filtro inteiro.
    await p.locator('#v-pedidos details.menu', { hasText: 'Exportar' }).locator('summary').click();
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 25000 }), p.click('#pdf')]);
    assert.ok(readFileSync(await d.path()).length > 20000);
  },
  'histórico da ficha conta quem mudou o quê': async (usar) => {
    const m = marca(), id = semear(m, [{ nosso: 'FJ 06-06', forn: '100FJ-06-06', desc: 'Fêmea', qtd: 5 }]);
    const p = await abrirAdmin(usar, m);
    await p.click('#pdFicha [data-para="1"]');
    await ate(() => sql(`select etapa from pedidos where id='${id}'`) === '1', 'etapa gravada');
    await p.locator('#pdFicha details summary', { hasText: 'Histórico' }).click();
    await p.waitForFunction(() => /Ana Admin Teste[\s\S]*Em análise/.test([...document.querySelectorAll('#pdFicha details')].map((d) => d.innerText).join(' ')));
    // A mudança que eu mesmo faço com o histórico aberto entra nele sem fechar e abrir.
    const linhas = () => p.locator('#pdFicha [data-hist] ol > li').count(), tinha = await linhas();
    await p.click('#pdFicha [data-para="3"]');
    await ate(async () => (await linhas()) === tinha + 1, 'a mudança entrou no histórico aberto');
    await p.click('#pdFicha [data-para="1"]');
    await ate(async () => (await linhas()) === tinha + 2, 'a segunda também');
    // Rede lenta: a primeira leitura chega depois da segunda e não apaga a mudança mais nova.
    let vez = 0;
    await p.route(/historico_pedido/, async (r) => { const demora = ++vez === 1 ? 1500 : 0; const x = await r.fetch(); await pausa(demora); await r.fulfill({ response: x }); });
    await p.click('#pdFicha [data-para="3"]');
    await ate(() => vez === 1, 'primeira leitura pedida');
    await ate(() => sql(`select etapa from pedidos where id='${id}'`) === '3', 'etapa 3 gravada');
    await pausa(300);
    await p.click('#pdFicha [data-para="1"]');
    await ate(async () => (await linhas()) === tinha + 4, 'a leitura mais nova aparece');
    await pausa(1700);
    assert.equal(await linhas(), tinha + 4, 'a resposta atrasada não apaga a última mudança');
    await p.unroute(/historico_pedido/);
    // Outra pessoa muda a etapa enquanto o histórico está sendo lido: a ficha se refaz e ele continua aberto, com a mudança.
    await p.setViewportSize({ width: 1280, height: 420 });
    const lugar = () => p.evaluate(() => [document.getElementById('pdFicha').scrollTop, scrollY]);
    await p.evaluate(() => { document.getElementById('pdFicha').scrollTop = 1e4; scrollTo(0, 60); });
    const antes = await lugar();
    assert.ok(antes[0] + antes[1] > 0, 'a ficha rola');
    const q = await abrirAdmin(usar, m);
    await q.click('#pdFicha [data-para="2"]');
    await ate(() => sql(`select etapa from pedidos where id='${id}'`) === '2', 'segunda etapa gravada');
    await p.locator('#pdBusca').dispatchEvent('input'); // recarrega a lista, como faz a atualização de fundo
    await p.waitForFunction(() => document.querySelector('#pdFicha [data-para="2"]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 45000 });
    assert.equal(await p.locator('#pdFicha details.ficha-hist[open]').count(), 1, 'histórico continua aberto');
    assert.match(await p.locator('#pdFicha [data-hist]').innerText(), /Ana Admin Teste/, 'e nunca fica em branco');
    assert.deepEqual(await lugar(), antes, 'a leitura fica no lugar');
  },
  'janela atrasada não abre por cima da que veio depois': async (usar) => {
    const p = await abrirAdmin(usar);
    await p.route(/rest\/v1\/estoque\?/, async (r) => { const x = await r.fetch(); await pausa(1200); await r.fulfill({ response: x }).catch(() => {}); });
    await p.evaluate(() => { document.getElementById('estoque').click(); document.getElementById('eventos').click(); });
    await p.waitForSelector('#painel[open]');
    await pausa(1600);
    assert.match(await p.locator('#titulo').innerText(), /Histórico/, 'fica a última pedida');
    await p.click('#fecharPainel');
    await p.evaluate(() => document.getElementById('estoque').click());
    await ir(p, 'mangueiras');
    await pausa(1800);
    assert.equal(await p.locator('#painel[open]').count(), 0, 'não abre em outra tela');
    await p.unroute(/rest\/v1\/estoque\?/);
  },
  'edição e contas: quem sai antes da resposta fica sabendo do resultado': async (usar) => {
    const aviso = (p, t) => p.waitForFunction((x) => [...document.querySelectorAll('.aviso-flut')].some((e) => new RegExp(x).test(e.innerText)), t, { timeout: 6000 }).catch(() => assert.fail('sem aviso: ' + t));
    for (const cai of [true, false]) for (const cat of ['terminais', 'mangueiras']) {
      const m = marca(), corte = { v: 1, forma: 'corte', ref: 'R2AT-08', familia: '', bitola: '1/2"', aplicacao: '', conferir: false, duvida: '', comp_mm: 1500 };
      const id = semear(m, [cat === 'terminais' ? { nosso: 'FJ 06-06', forn: '100FJ-06-06', desc: 'Fêmea', qtd: 5 } : { forn: 'M-E2E', nosso: '', desc: 'Mangueira de teste', qtd: 2, esp: corte }], { categoria: cat });
      const p = await abrirAdmin(usar, m), erros = [];
      p.on('pageerror', (e) => erros.push(e.message));
      await p.click('#pdFicha [data-acao="editar"]');
      await esperarTela(p, cat === 'terminais' ? 'v-editar' : 'v-mangueiras');
      await p.route(/rpc\/editar_pedido/, async (r) => { await pausa(900); return cai ? r.abort() : r.continue(); });
      if (cat === 'terminais') { await p.fill('#edObs', m + ' mudou'); await p.click('#edSalvar'); } else { await p.locator('#v-mangueiras [data-obs]').fill(m + ' mudou'); await p.locator('#v-mangueiras [data-a="revisar"]:visible').first().click(); await pausa(150); const b = p.locator('#painel[open] [data-r="enviar"]'); if (await b.count()) await b.click(); if (await p.locator('#painel[open]').count()) await p.keyboard.press('Escape'); }
      await pausa(100);
      await ir(p, 'engates');
      await aviso(p, cai ? 'não foi salvo' : 'atualizado');
      await pausa(200);
      assert.equal(await p.locator('#v-engates:not(.hide)').count(), 1, cat + ': continua onde estava');
      assert.equal(sql(`select obs from pedidos where id='${id}'`), cai ? m : m + ' mudou', cat + ': banco');
      assert.deepEqual(erros, [], cat);
    }
    const p = await abrirAdmin(usar);
    await ir(p, 'admin');
    await esperarTela(p, 'v-admin');
    await p.route(/admin-contas/, async (r) => { await pausa(700); return r.abort(); });
    await p.evaluate(() => { for (const d of document.querySelectorAll('#v-admin details')) d.open = true; });
    for (const [k, v] of Object.entries({ ncNome: 'Pessoa de Teste', ncEmail: 'pessoa@teste.local', ncSenha: 'Senha-Forte-123' })) await p.fill('#' + k, v);
    await p.click('#ncBtn');
    await ir(p, 'engates');
    await aviso(p, 'conta não foi criada');
  },
  'estoque: o resultado de salvar ou remover aparece mesmo fora da janela': async (usar) => {
    const cod = 'E2E-' + Math.random().toString(36).slice(2, 8).toUpperCase(), p = await abrirAdmin(usar), erros = [];
    p.on('pageerror', (e) => erros.push(e.message));
    const saldo = () => sql(`select saldo from estoque where codigo='${cod}'`);
    const repor = () => sql(`delete from estoque where codigo='${cod}'; insert into estoque (categoria, codigo, fornecedor, saldo, minimo) values ('terminais', '${cod}', 'Fornecedor de teste', 2, 5)`);
    const abrir = async () => {
      repor();
      await p.evaluate(() => document.getElementById('estoque').click());
      await p.waitForFunction((c) => document.getElementById('painel').open && document.getElementById('estLista')?.innerText.includes(c), cod);
      await p.locator('#estLista button', { hasText: cod }).click();
      await p.fill('#saldoForm [name=saldo]', '9');
    };
    // Rede lenta (e caída, quando `cai`) só na gravação.
    const lenta = (cai) => p.route(/rest\/v1\/estoque\?/, async (r) => { if (r.request().method() === 'GET') return r.continue(); await pausa(700); return cai ? r.abort() : r.continue(); });
    const sair = { fechar: () => p.click('#fecharPainel'), historico: () => p.evaluate(() => document.getElementById('eventos').click()), tela: async () => { await p.click('#fecharPainel'); await ir(p, 'mangueiras'); } };
    for (const [nome, sai] of Object.entries(sair)) for (const caso of ['recusa', 'queda', 'certo', 'remover']) {
      await abrir();
      if (caso === 'recusa') sql(`update estoque set saldo=3 where codigo='${cod}'`);
      await lenta(caso === 'queda');
      if (caso === 'remover') { await p.click('#saldoRemover'); await p.locator('dialog[open] .perigo, dialog[open] button', { hasText: /^Remover$/ }).last().click(); await pausa(150); } else await p.click('#saldoForm .pri');
      await sai();
      const texto = { recusa: /Nada foi trocado/, queda: /Não foi possível salvar/, certo: /salvo com saldo de 9/, remover: /removido do estoque/ }[caso];
      await p.waitForFunction((t) => [...document.querySelectorAll('.aviso-flut')].some((e) => new RegExp(t).test(e.innerText)), texto.source, { timeout: 6000 }).catch(() => assert.fail(`${caso}, ${nome}: sem aviso`));
      assert.equal(saldo(), { recusa: '3', queda: '2', certo: '9', remover: '' }[caso], `${caso}, ${nome}: banco`);
      await p.unroute(/rest\/v1\/estoque\?/);
      await p.evaluate(() => { document.querySelectorAll('.aviso-flut [data-fechar]').forEach((b) => b.click()); if (document.getElementById('painel').open) document.getElementById('fecharPainel').click(); });
      if (nome === 'tela') await ir(p, 'pedidos');
      await pausa(350);
    }
    assert.deepEqual(erros, [], 'nenhum erro de página');
  },
  'estoque: adiciona, muda, aponta reposição e remove': async (usar) => {
    const cod = 'E2E-' + Math.random().toString(36).slice(2, 8).toUpperCase(), p = await abrirAdmin(usar);
    await p.click('#estoque');
    await p.waitForSelector('#saldoForm', { state: 'attached' });
    if (!(await p.locator('#saldoCaixa[open]').count())) await p.click('#saldoCaixa summary');
    for (const [k, v] of Object.entries({ codigo: cod, fornecedor: 'Fornecedor de teste', saldo: 2, minimo: 5 })) await p.fill(`#saldoForm [name="${k}"]`, String(v));
    await p.click('#saldoForm .pri');
    await ate(() => sql(`select saldo from estoque where codigo='${cod}'`) === '2', 'saldo gravado');
    await p.waitForFunction((c) => new RegExp(c + '[\\s\\S]*3 un\\.').test(document.querySelector('#estLista')?.innerText), cod);
    await p.locator('#estLista [data-saldo]', { hasText: cod }).click();
    await p.click('#saldoRemover');
    await p.click('#pergunta [type=submit]');
    await ate(() => sql(`select count(*) from estoque where codigo='${cod}'`) === '0', 'item removido');
  },
  'excluir pergunta antes e tira da lista': async (usar) => {
    const m = marca(), id = semear(m, [{ nosso: 'FJ 06-06', forn: '100FJ-06-06', desc: 'Fêmea', qtd: 5 }]);
    const p = await abrirAdmin(usar, m);
    await p.click('#pdFicha [data-acao="excluir"]');
    assert.match(await p.innerText('#pergunta'), /Não dá para desfazer/);
    await p.click('#pergunta [data-nao]');
    assert.equal(sql(`select count(*) from pedidos where id='${id}'`), '1');
    await p.click('#pdFicha [data-acao="excluir"]');
    await p.click('#pergunta [type=submit]');
    await ate(() => sql(`select count(*) from pedidos where id='${id}'`) === '0', 'pedido excluído');
    await p.waitForSelector('#pdLista .vazio');
  },
};
