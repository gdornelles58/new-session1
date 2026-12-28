const { test } = require('node:test');
const assert = require('node:assert/strict');
const { abrir } = require('./apoio-bancada.cjs');
const nova = () => {
  const t = abrir();
  t.b.abrir();
  t.efeito = () => t.textos('[data-efeito] b, [data-efeito] span').join(' · ');
  t.aviso = (n) => (t.q(`[data-aviso="${n}"]`).hidden ? '' : t.q(`[data-aviso="${n}"]`).textContent);
  t.info = (n) => t.q(`[data-aviso="${n}"]`).classList.contains('info');
  t.itens = () => t.A.ler('mangueiras').itens;
  return t;
};
const iguais = (a, b, m) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, m);

test('efeito ao lado do botão, em metros exatos', () => {
  const t = nova();
  t.preencher({ comp: '1,50', qtd: '2' });
  assert.equal(t.efeito(), '2 cortes de 1,50 m · total 3,00 m');
  assert.ok(t.q('[data-adicionar]').closest('.ficha-fecho').contains(t.q('[data-efeito]')));
  for (const [comp, un, qtd, esperado] of [
    ['0,1', 'm', '3', '3 cortes de 0,10 m · total 0,30 m'],
    ['1,005', 'm', '3', '3 cortes de 1,005 m · total 3,015 m'],
    ['850', 'mm', '1', '1 corte de 0,85 m · total 0,85 m'],
    ['9999,999', 'm', '999999', '999999 cortes de 9999,999 m · total 9999989000,001 m'],
  ]) {
    t.preencher({ un, comp, qtd });
    assert.equal(t.efeito(), esperado);
  }
  t.por('comp', '');
  assert.equal(t.q('[data-efeito]').classList.contains('vazio'), true);
});

test('botões − e + mudam a quantidade entre 1 e o limite', () => {
  const t = nova();
  t.por('comp', '2');
  const passo = (n) => t.q(`[data-campo="qtd"] [data-passo="${n}"]`).click();
  passo(1);
  passo(1);
  assert.equal(t.efeito(), '3 cortes de 2,00 m · total 6,00 m');
  for (let i = 0; i < 5; i++) passo(-1);
  assert.equal(t.form.elements.qtd.value, '1');
  t.por('qtd', 'abc');
  passo(1);
  assert.equal(t.form.elements.qtd.value, '1');
  t.por('qtd', '999999');
  passo(1);
  assert.equal(t.form.elements.qtd.value, '999999');
});

test('comprimento e quantidade recusam o que é ambíguo ou inválido', () => {
  const t = nova();
  t.preencher({ ref: 'X', bitola: '1/2' });
  for (const [comp, un, texto] of [['1.500', 'm', /vírgula/], ['0', 'm', /maior que zero/], ['1,5', 'mm', /milímetros inteiros/], ['-1', 'm', /metros/], ['1,2345', 'm', /três decimais/]]) {
    t.preencher({ un, comp });
    t.adicionar();
    assert.match(t.q('[data-erro="comp"]').textContent, texto, comp);
  }
  t.preencher({ un: 'm', comp: '1' });
  for (const qtd of ['0', '1,5', '-2', '1000000', 'abc']) {
    t.por('qtd', qtd);
    t.adicionar();
    assert.equal(t.q('[data-erro="qtd"]').hidden, false, qtd);
  }
  assert.equal(t.todos('.item-pedido').length, 0);
});

test('metros que parecem milímetros geram aviso, sem impedir', () => {
  const t = nova();
  t.preencher({ ref: 'X', bitola: '1/2', comp: '1500' });
  assert.match(t.aviso('comp'), /1500,00 m em cada corte.*troque a unidade/);
  assert.equal(t.q('#mg-comp-ajuda').hidden, true, 'o aviso toma o lugar da ajuda');
  t.adicionar();
  assert.equal(t.itens()[0].esp.comp_mm, 1500000);
});

test('bitola: polegada, traço e número sozinho', () => {
  const t = nova();
  for (const [digitado, guardado, aviso] of [
    ['1/2', '1/2"', '1/2" é traço 08'],
    ['1 1/4"', '1 1/4"', '1 1/4" é traço 20'],
    ['1.1/4', '1 1/4"', '1 1/4" é traço 20'],
    ['3/8”', '3/8"', '3/8" é traço 06'],
    ['-8', '-08', 'Traço 08 é 1/2"'],
    ['traço 24', '-24', 'Traço 24 é 1 1/2"'],
    ['2"', '2"', '2" é traço 32'],
    ['DN 12', 'DN 12', ''],
  ]) {
    t.preencher({ ref: 'X', comp: '1', bitola: digitado });
    assert.equal(t.aviso('bitola'), aviso, digitado);
    t.adicionar();
    assert.ok(t.itens().some((i) => i.esp.bitola === guardado), digitado);
  }
  iguais(t.itens().map((i) => i.qtd), [1, 2, 1, 1, 1, 1, 1], '1 1/4" e 1.1/4 são a mesma bitola');
  t.preencher({ comp: '1', bitola: '12' });
  assert.equal(t.aviso('bitola'), 'Só o número 12 pode ser traço, polegada ou milímetro. Escreva 3/4", -12 ou DN 12. O item vai como A conferir.');
  assert.equal(t.info('bitola'), false);
  t.adicionar();
  assert.equal(t.itens().at(-1).esp.bitola, '12', 'guarda como foi digitado');
});

test('SAE 100R5 e R14 não convertem traço', () => {
  const t = nova();
  for (const [familia, aviso] of [['SAE 100R5', ''], ['SAE 100 R14', ''], ['SAE 100R15', '1/2" é traço 08'], ['EN 853 2SN', '1/2" é traço 08']]) {
    t.preencher({ familia, bitola: '1/2' });
    assert.equal(t.aviso('bitola'), aviso, familia);
  }
});

test('atalho de bitola preenche e leva ao comprimento', () => {
  const t = nova();
  assert.deepEqual(t.textos('[data-bitola]'), ['1/4"', '3/8"', '1/2"', '5/8"', '3/4"', '1"', '1 1/4"', '1 1/2"', '2"']);
  const b = t.todos('[data-bitola]').find((x) => x.textContent === '3/4"');
  b.click();
  assert.equal(t.form.elements.bitola.value, '3/4"');
  assert.equal(b.getAttribute('aria-pressed'), 'true');
  assert.equal(t.foco().name, 'comp');
});

test('depois de adicionar mantém referência e bitola e só pede outra medida', () => {
  const t = nova();
  t.preencher({ ref: 'R2AT-08', familia: 'EN 853 2SN', bitola: '1/2', comp: '1,5', qtd: '3', conferir: true, duvida: 'cor' });
  t.adicionar();
  const e = t.form.elements;
  assert.deepEqual([e.ref.value, e.familia.value, e.bitola.value, e.comp.value, e.qtd.value, e.conferir.checked], ['R2AT-08', 'EN 853 2SN', '1/2', '', '1', false]);
  assert.equal(t.foco().name, 'comp');
  t.por('comp', '2');
  t.adicionar();
  assert.equal(t.itens().length, 2);
});

test('montada: reconhece o código da caixinha e o do fornecedor', () => {
  const t = nova();
  t.preencher({ forma: 'montada', ref: 'X', bitola: '1/2', comp: '0,75', lado_a: 'fj 8-8', lado_b: '190FB-08-08' });
  assert.match(t.aviso('lado_a'), /^100FJ-08-08: .*para mangueira 1\/2" \(traço 08\)\.$/);
  assert.equal(t.info('lado_a'), true);
  assert.equal(t.efeito(), '1 peça de 0,75 m · total 0,75 m');
  assert.equal(t.q('label[for="mg-qtd"]').textContent, 'Quantidade de peças');
  t.adicionar();
  const e = t.itens()[0].esp;
  assert.deepEqual([e.forma, e.lado_a, e.lado_b], ['montada', 'FJ 08-08 (100FJ-08-08)', 'FB90 08-08 (190FB-08-08)']);
});

test('montada: traço do terminal diferente da bitola avisa e não bloqueia', () => {
  const t = nova();
  t.preencher({ forma: 'montada', ref: 'X', bitola: '1/2', comp: '1', lado_a: 'FJ 06-06', lado_b: 'FJ 08-08' });
  assert.equal(t.aviso('lado_a'), 'FJ 06-06 é para mangueira 3/8" (traço 06) e a bitola digitada é 1/2". O item vai como A conferir.');
  assert.equal(t.info('lado_a'), false);
  assert.equal(t.info('lado_b'), true);
  t.adicionar();
  assert.equal(t.itens().length, 1);
  const e = t.itens()[0].esp;
  assert.deepEqual([e.conferir, e.duvida], [true, 'lado A: FJ 06-06 é para 3/8" e a bitola é 1/2" (aviso do app)'], 'a dúvida que a tela viu segue com o item');
});

test('montada: adaptador, medida fora do catálogo e texto livre', () => {
  const t = nova();
  t.preencher({ forma: 'montada', ref: 'X', bitola: '1/2', comp: '1' });
  t.por('lado_a', 'MN 08 - MJ 08');
  assert.match(t.aviso('lado_a'), /adaptador/);
  t.por('lado_a', 'FJ 32-08');
  assert.match(t.aviso('lado_a'), /não aparece no catálogo/);
  t.por('lado_a', 'olhal 14 mm');
  t.por('lado_b', 'FJ 08-08');
  t.adicionar();
  assert.equal(t.itens()[0].esp.lado_a, 'olhal 14 mm');
});

test('montada: sem terminal só segue com A conferir, e o motivo sai sozinho', () => {
  const t = nova();
  t.preencher({ forma: 'montada', ref: 'X', bitola: '1/2', comp: '1', lado_a: 'FJ 08-08' });
  t.adicionar();
  assert.match(t.q('[data-erro="lado_b"]').textContent, /lado B ou marque A conferir/);
  t.por('conferir', true);
  t.adicionar();
  assert.equal(t.itens()[0].esp.duvida, 'terminal do lado B não informado');
  t.q('[data-editar]').click();
  assert.equal(t.form.elements.duvida.value, '', 'o motivo automático não vira texto da pessoa');
  t.preencher({ lado_b: 'FJ 08-08', conferir: false });
  t.adicionar();
  assert.equal(t.itens()[0].esp.conferir, false);
  assert.ok(!t.itens()[0].esp.duvida);
});

test('A conferir com tudo preenchido pede o motivo', () => {
  const t = nova();
  t.preencher({ ref: 'X', bitola: '1/2', comp: '1', conferir: true });
  t.adicionar();
  assert.equal(t.foco().name, 'duvida');
  t.por('duvida', 'pressão de trabalho');
  t.adicionar();
  assert.equal(t.itens()[0].esp.duvida, 'pressão de trabalho');
});

test('orientação só aparece com dois terminais curvos', () => {
  const t = nova();
  const campo = t.q('[data-campo="angulo"]');
  t.preencher({ forma: 'montada', ref: 'X', bitola: '1/2', comp: '1', lado_a: 'FJ90 08-08', lado_b: 'FJ 08-08' });
  assert.equal(campo.hidden, true);
  t.por('lado_b', 'FB45 08-08');
  assert.equal(campo.hidden, false);
  assert.match(t.aviso('angulo'), /Informe a orientação\. O item vai como A conferir/);
  t.por('angulo', '360');
  t.adicionar();
  assert.match(t.q('[data-erro="angulo"]').textContent, /0 a 359/);
  t.por('angulo', '90');
  t.adicionar();
  assert.equal(t.itens()[0].esp.angulo, 90);
  assert.match(t.textos('.item-det')[0], /orientação 90°/);
});

test('trocar para metro cortado não leva terminais; editar abre todos os campos', () => {
  const t = nova();
  t.preencher({ forma: 'montada', ref: 'X', familia: 'EN 853 2SN', bitola: '1/2', comp: '1,005', qtd: '4', lado_a: 'FJ90 08-08', lado_b: 'FB90 08-08', angulo: '180', aplicacao: 'Guincho' });
  t.adicionar();
  t.q('[data-editar]').click();
  const e = t.form.elements;
  assert.deepEqual(
    [t.q('[name="forma"]:checked').value, e.ref.value, e.familia.value, e.bitola.value, e.comp.value, e.qtd.value, e.angulo.value, e.aplicacao.value],
    ['montada', 'X', 'EN 853 2SN', '1/2"', '1,005', '4', '180', 'Guincho']
  );
  t.adicionar();
  assert.equal(t.itens().length, 1);
  t.preencher({ forma: 'corte', comp: '1' });
  t.adicionar();
  const c = t.itens()[1].esp;
  assert.deepEqual([c.forma, c.lado_a, c.lado_b, c.angulo], ['corte', '', '', undefined]);
});

test('sugestões: normas públicas e o que esta conta já usou neste aparelho', () => {
  const t = nova();
  const opcoes = (n) => [...t.q(`datalist[data-lista="${n}"]`).children].map((o) => o.value);
  assert.ok(opcoes('familia').includes('EN 853 2SN'));
  assert.deepEqual(opcoes('ref'), [], 'nenhum código inventado');
  t.preencher({ ref: 'MINHA-08', familia: 'EN 853 2SN', bitola: '1/2', comp: '1' });
  t.adicionar();
  assert.deepEqual(opcoes('ref'), ['MINHA-08']);
  assert.equal(opcoes('familia')[0], 'EN 853 2SN');
  t.ctx.uid = '';
  t.b.reset();
  t.ctx.uid = 'conta-b';
  t.b.abrir();
  assert.deepEqual(opcoes('ref'), []);
});

test('o item gravado passa na regra comum e a versão antiga mostra o comprimento', () => {
  const t = nova();
  t.preencher({ ref: 'R2AT-08', bitola: '1/2', comp: '1,5', qtd: '2' });
  t.adicionar();
  const i = t.itens()[0];
  assert.equal(t.w.Itens.erroItem('mangueiras', i), '');
  assert.match(i.forn, /1,50m/);
  assert.ok(i.forn.length <= 40 && i.desc.length <= 200);
});

test('orientação não sobra no item quando um dos lados deixa de ser curvo', () => {
  const t = nova();
  t.preencher({ forma: 'montada', ref: 'X', bitola: '1/2', comp: '1', lado_a: 'FJ90 08-08', lado_b: 'FB45 08-08', angulo: '90' });
  t.preencher({ lado_b: '', conferir: true });
  t.adicionar();
  const e = t.itens()[0].esp;
  assert.equal(e.angulo, undefined);
  assert.doesNotMatch(t.textos('.item-det')[0], /orientação/);
});

test('terminal curvo muda a explicação de onde medir e o desenho', () => {
  const t = nova(), ajuda = () => t.q('#mg-comp-ajuda').textContent, figura = () => t.q('[data-medir] svg').getAttribute('aria-label');
  t.preencher({ forma: 'montada', lado_a: 'FJ 08-08', lado_b: 'FJ 08-08' });
  assert.match(ajuda(), /^De ponta a ponta/);
  assert.match(figura(), /do lado A, da ponta; até o lado B, na ponta/);
  t.por('lado_b', 'terminal 90 graus');
  assert.match(ajuda(), /^No terminal curvo, meça até a linha de centro da vedação/);
  assert.match(figura(), /do lado A, da ponta; até o lado B, na linha de centro/);
  t.por('forma', 'corte');
  assert.equal(t.q('[data-medir]').hidden, true);
});

test('sem referência nem norma: segue como A conferir, com o que a pessoa escreveu', () => {
  const t = nova();
  t.preencher({ bitola: '3/8', comp: '2' });
  t.adicionar();
  assert.match(t.q('[data-erro="ref"]').textContent, /ou marque A conferir/);
  t.por('conferir', true);
  t.adicionar();
  assert.equal(t.itens().length, 0, 'sem nada escrito ninguém sabe o que comprar');
  assert.equal(t.foco().name, 'duvida');
  t.por('duvida', 'mangueira preta do cliente');
  t.adicionar();
  assert.deepEqual([t.itens()[0].esp.conferir, t.itens()[0].esp.duvida], [true, 'mangueira preta do cliente; referência e norma não informadas']);
});
test('fração que não existe em mangueira pede conferência', () => {
  const t = nova();
  t.preencher({ ref: 'X', bitola: '7/9', comp: '1' });
  assert.match(t.aviso('bitola'), /não é uma fração comum/);
});
