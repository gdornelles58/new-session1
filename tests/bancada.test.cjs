const { test } = require('node:test');
const assert = require('node:assert/strict');
const { abrir } = require('./apoio-bancada.cjs');
const R2 = { ref: 'R2AT-08', bitola: '1/2', comp: '1,50', qtd: '2' };
const totais = (t) => t.textos('.item-total');
const itensDe = (t) => JSON.parse(JSON.stringify(t.A.ler('mangueiras').itens));
const com = (t, ...lista) => {
  t.b.abrir();
  for (const i of lista) {
    t.preencher(i);
    t.adicionar();
  }
};

test('junta item igual somando e avisa; 2 de 1,50 m não vira 1 de 3,00 m', () => {
  const t = abrir();
  com(t, R2, { comp: '3', qtd: '1' }, { comp: '1.5', qtd: '4' });
  assert.deepEqual(totais(t), ['6 cortes de 1,50 m · total 9,00 m', '1 corte de 3,00 m · total 3,00 m']);
  assert.match(t.q('[data-msg-ficha]').textContent, /Já havia um item igual\. Somei as quantidades: 6 cortes/);
  assert.equal(t.q('[data-total]').textContent, '2 itens');
  assert.equal(t.q('[data-apoio]').textContent, '7 cortes, 12,00 m');
});

test('soma acima do limite não junta nem perde a ficha', () => {
  const t = abrir();
  com(t, { ...R2, qtd: '999999' }, { comp: '1,50', qtd: '1' });
  assert.equal(totais(t).length, 1);
  assert.match(t.q('[data-msg-ficha]').textContent, /passa de 999999/);
  assert.equal(t.form.elements.comp.value, '1,50');
});

test('ficha incompleta não entra: mostra os erros, foca o primeiro e só some quando corrige', () => {
  const t = abrir();
  t.b.abrir();
  t.por('comp', '1,5');
  assert.equal(t.q('[data-erro="ref"]').hidden, true, 'campo vazio não acusa erro antes de tentar');
  t.adicionar();
  assert.equal(t.foco().name, 'ref');
  assert.equal(t.form.elements.ref.getAttribute('aria-invalid'), 'true');
  assert.ok(t.form.elements.ref.getAttribute('aria-describedby').includes(t.q('[data-erro="ref"]').id));
  t.por('ref', 'X');
  assert.equal(t.q('[data-erro="ref"]').hidden, true);
  assert.equal(totais(t).length, 0);
});

test('Enter leva ao campo que falta sem acusar erro; completo, adiciona', () => {
  const t = abrir();
  t.b.abrir();
  t.por('ref', 'X');
  t.form.elements.ref.focus();
  assert.equal(t.evento(t.form.elements.ref, 'keydown', { key: 'Enter' }), false, 'não envia o formulário');
  assert.equal(t.foco().name, 'bitola');
  assert.equal(t.q('[data-erro="bitola"]').hidden, true);
  t.preencher({ bitola: '1/2', comp: '1' });
  assert.equal(t.evento(t.form.elements.comp, 'keydown', { key: 'Enter' }), true, 'segue para o envio do formulário');
});

test('"Marcar A conferir" no erro da bitola resolve em um toque', () => {
  const t = abrir();
  t.b.abrir();
  t.preencher({ ref: 'X', comp: '1' });
  t.adicionar();
  t.q('[data-marcar="conferir"]').click();
  assert.equal(t.form.elements.conferir.checked, true);
  t.adicionar();
  assert.equal(t.textos('.a-conferir')[0], 'A conferir: bitola não informada');
});

test('rascunho por conta guarda itens, observação e o que ainda não foi adicionado', () => {
  const t = abrir();
  com(t, R2);
  t.por('comp', '0,8');
  t.q('[data-obs]').value = 'Entregar cedo';
  t.evento(t.q('[data-obs]'), 'input');
  assert.equal(t.q('[data-estado]').textContent, 'Rascunho guardado neste aparelho');
  // fim da sessão da conta A e entrada da conta B
  t.ctx.uid = '';
  t.b.reset();
  assert.equal(t.todos('.item-pedido').length, 0);
  assert.equal(t.form.elements.ref.value + t.form.elements.comp.value + t.q('[data-obs]').value, '');
  assert.ok(!t.sec.textContent.includes('R2AT-08'), 'nada da conta anterior na tela');
  t.ctx.uid = 'conta-b';
  t.b.abrir();
  assert.equal(t.b.vazio(), true);
  assert.equal(t.A.ler('mangueiras').itens.length, 0);
  // volta da conta A
  t.ctx.uid = '';
  t.b.reset();
  t.ctx.uid = 'conta-a';
  const v = t.A.ler('mangueiras');
  t.b.restaurar(v.itens, v.obs, { modo: 'rascunho' });
  assert.deepEqual(totais(t), ['2 cortes de 1,50 m · total 3,00 m']);
  assert.equal(t.q('[data-obs]').value, 'Entregar cedo');
  assert.equal(t.form.elements.comp.value, '0,8');
  assert.equal(t.b.vazio(), false);
});

test('só diz que guardou quando gravou', () => {
  const t = abrir({ gravar: () => false });
  com(t, R2);
  assert.match(t.q('[data-estado]').textContent, /Rascunho não guardado/);
});

test('rascunho antigo ou estragado abre sem quebrar e avisa o que não entrou', () => {
  const t = abrir();
  t.b.restaurar(undefined, undefined, { modo: 'rascunho' });
  assert.equal(t.b.vazio(), true);
  t.b.restaurar([{ forn: 'X', qtd: 1 }, null], 'obs', { modo: 'rascunho' });
  assert.match(t.q('[data-msg-pedido]').textContent, /2 itens do rascunho não puderam ser abertos/);
  assert.equal(t.q('[data-obs]').value, 'obs');
});

test('editar item: salva, devolve a ficha que estava em andamento e o foco ao item', async () => {
  const t = abrir();
  com(t, R2, { comp: '3', qtd: '1' });
  t.por('comp', '0,8');
  t.q('[data-editar]').click();
  await t.espera();
  assert.equal(t.form.elements.comp.value, '1,50');
  assert.equal(t.q('[data-adicionar]').textContent, 'Salvar item');
  assert.match(t.q('[data-editando]').textContent, /Editando: Mangueira/);
  t.por('qtd', '5');
  t.adicionar();
  assert.deepEqual(totais(t), ['5 cortes de 1,50 m · total 7,50 m', '1 corte de 3,00 m · total 3,00 m']);
  assert.equal(t.form.elements.comp.value, '0,8', 'o que estava sendo digitado voltou');
  assert.ok(t.foco().classList.contains('item-pedido'));
});

test('editar e ficar igual a outro item junta os dois; Esc cancela sem mudar', async () => {
  const t = abrir();
  com(t, R2, { comp: '3', qtd: '1' });
  t.todos('[data-editar]')[1].click();
  await t.espera();
  t.por('comp', '9');
  t.evento(t.form.elements.comp, 'keydown', { key: 'Escape' });
  assert.equal(totais(t)[1], '1 corte de 3,00 m · total 3,00 m');
  t.todos('[data-editar]')[1].click();
  await t.espera();
  t.por('comp', '1,5');
  t.adicionar();
  assert.deepEqual(totais(t), ['3 cortes de 1,50 m · total 4,50 m']);
});

test('remover foca o próximo e desfazer devolve ao mesmo lugar', () => {
  const t = abrir();
  com(t, R2, { comp: '2', qtd: '1' }, { comp: '3', qtd: '1' });
  t.todos('[data-remover]')[1].click();
  assert.equal(totais(t).length, 2);
  assert.match(t.foco().textContent, /3,00 m/);
  assert.match(t.todos('.item-pedido')[1].textContent, /Removido: .*2,00 m/);
  t.q('[data-a="desfazer"]').click();
  assert.equal(totais(t)[1], '1 corte de 2,00 m · total 2,00 m');
  assert.match(t.foco().textContent, /2,00 m/);
});

test('remover o último deixa o foco em Desfazer', () => {
  const t = abrir();
  com(t, R2);
  t.q('[data-remover]').click();
  assert.equal(t.foco().dataset.a, 'desfazer');
  t.foco().click();
  assert.equal(totais(t).length, 1);
});

test('limpar pergunta, limpa e ainda dá para desfazer; a ficha continua', async () => {
  const t = abrir();
  com(t, R2);
  t.por('comp', '0,8');
  t.q('[data-a="limpar-pedido"]').click();
  await t.responder(false);
  assert.equal(totais(t).length, 1);
  t.q('[data-a="limpar-pedido"]').click();
  await t.responder(true);
  assert.equal(totais(t).length, 0);
  assert.equal(t.form.elements.comp.value, '0,8');
  t.q('[data-a="desfazer"]').click();
  assert.deepEqual(totais(t), ['2 cortes de 1,50 m · total 3,00 m']);
});

test('quantidade na lista: passo, digitação e valor inválido', () => {
  const t = abrir();
  com(t, R2);
  t.q('[data-mais="1"]').click();
  assert.deepEqual(totais(t), ['3 cortes de 1,50 m · total 4,50 m']);
  const c = t.q('[data-qtd]');
  c.focus();
  c.value = '1,5';
  t.evento(c, 'input');
  assert.equal(c.getAttribute('aria-invalid'), 'true');
  assert.deepEqual(totais(t), ['3 cortes de 1,50 m · total 4,50 m']);
  t.evento(c, 'focusout');
  assert.equal(c.value, '3');
  assert.equal(t.A.ler('mangueiras').itens[0].qtd, 3);
});

test('revisão mostra linhas completas, a dúvida e o item que falta adicionar', () => {
  const t = abrir();
  com(t, R2, { comp: '3', qtd: '1', conferir: true, duvida: 'pressão' });
  t.por('comp', '0,8');
  t.q('[data-a="revisar"]').click();
  const p = t.$('painel');
  assert.equal(p.open, true);
  assert.match(p.textContent, /2 cortes de 1,50 m · total 3,00 m/);
  assert.match(p.textContent, /A conferir: pressão/);
  assert.match(p.textContent, /1 item está como A conferir/);
  assert.match(p.textContent, /Falta adicionar o item que está na ficha/);
  assert.equal(t.ctx.envios.length, 0, 'revisar não envia');
  p.querySelector('[data-r="pendente"]').click();
  assert.equal(totais(t).length, 3);
  assert.doesNotMatch(p.textContent, /Falta adicionar/);
});

const enviarRevisao = async (t) => {
  t.q('[data-a="revisar"]').click();
  await t.espera(370);
  t.$('painel').querySelector('[data-r="enviar"]').click();
  await t.espera(5);
};
test('enviar uma vez: limpa o rascunho só depois de gravado e não troca de tela', async () => {
  const t = abrir();
  com(t, R2);
  t.q('[data-a="revisar"]').click();
  t.$('painel').querySelector('[data-r="enviar"]').click();
  assert.equal(t.ctx.envios.length, 0, 'a tecla que abriu a revisão não envia');
  t.$('painel').close();
  await enviarRevisao(t);
  assert.equal(t.ctx.envios.length, 1);
  assert.equal(t.ctx.envios[0].cat, 'mangueiras');
  assert.equal(t.ctx.envios[0].itens[0].esp.comp_mm, 1500);
  assert.equal(t.b.vazio(), true);
  assert.equal(t.A.ler('mangueiras').itens.length, 0);
  assert.deepEqual(t.ctx.telas, ['mangueiras']);
});

test('envio recusado mantém o rascunho e mostra o motivo na revisão', async () => {
  const t = abrir({ enviar: async (c, i, o, el) => ((el.textContent = 'Aparelho sem espaço.'), false) });
  com(t, R2);
  await enviarRevisao(t);
  assert.equal(totais(t).length, 1);
  assert.equal(t.$('painel').open, true);
  assert.match(t.$('painel').querySelector('[data-r-msg]').textContent, /Aparelho sem espaço/);
});

const pedidoCom = (t, itens) => itens.map((i) => t.w.Itens.montar('mangueiras', { qtd: i.qtd, esp: { v: 1, forma: 'corte', ref: i.ref, familia: '', bitola: '1/2"', comp_mm: i.mm, lado_a: '', lado_b: '', aplicacao: '', conferir: false, duvida: '' } }));
test('repetir pergunta se há rascunho e não altera o pedido de origem', async () => {
  const t = abrir();
  com(t, R2);
  const itens = pedidoCom(t, [{ ref: 'OUTRA', qtd: 1, mm: 700 }]);
  t.b.restaurar(itens, 'obs antiga', { modo: 'repetir' });
  await t.responder(false);
  assert.match(t.textos('.item-nome')[0], /R2AT/);
  t.b.restaurar(itens, 'obs antiga', { modo: 'repetir' });
  await t.responder(true);
  assert.match(t.textos('.item-nome')[0], /OUTRA/);
  assert.equal(t.q('[data-obs]').value, 'obs antiga');
  t.q('[data-mais="1"]').click();
  assert.equal(itens[0].qtd, 1);
});

const PEDIDO = { id: '3edbcacc-0000-4000-8000-000000000000', autor_nome: 'Funcionário A', obs: 'x' };
test('editar pedido: faixa, salvar só o que mudou e rascunho próprio preservado', async () => {
  let falha = 'Este pedido mudou enquanto você editava.';
  const t = abrir({ salvarEdicao: async () => falha });
  com(t, R2);
  t.por('comp', '0,8');
  const antes = t.ctx.guardado.get('conta-a:mangueiras');
  await t.b.restaurar(pedidoCom(t, [{ ref: 'P', qtd: 1, mm: 700 }]), 'x', { modo: 'editar', pedido: PEDIDO });
  assert.equal(t.q('[data-faixa]').hidden, false);
  assert.match(t.q('[data-faixa]').textContent, /Editando pedido Nº 3EDBCACC, feito por Funcionário A/);
  const salvar = t.botao(t.sec, 'Salvar alterações');
  salvar.click();
  await t.espera(5);
  assert.match(t.q('[data-msg-pedido]').textContent, /Nada mudou/);
  t.q('[data-mais="1"]').click();
  salvar.click();
  await t.espera(5);
  assert.match(t.q('[data-msg-pedido]').textContent, /mudou enquanto você editava/);
  assert.equal(t.b.editando(), true, 'com erro, a edição continua');
  falha = '';
  salvar.click();
  await t.espera(5);
  assert.equal(t.ctx.edicoes[0].id, PEDIDO.id);
  assert.equal(t.ctx.edicoes[0].itens[0].qtd, 2);
  assert.equal(t.b.editando(), false);
  assert.equal(t.ctx.guardado.get('conta-a:mangueiras'), antes, 'o rascunho gravado não foi tocado');
  assert.match(t.textos('.item-nome')[0], /R2AT/);
  assert.equal(t.form.elements.comp.value, '0,8');
});

test('cancelar a edição do pedido pergunta se algo mudou e volta sem perder o rascunho', async () => {
  const t = abrir();
  com(t, R2);
  await t.b.restaurar(pedidoCom(t, [{ ref: 'P', qtd: 1, mm: 700 }]), '', { modo: 'editar', pedido: PEDIDO });
  t.q('[data-mais="1"]').click();
  t.q('[data-a="sair-edicao"]').click();
  await t.responder(false);
  assert.equal(t.b.editando(), true);
  t.q('[data-a="sair-edicao"]').click();
  await t.responder(true);
  assert.equal(t.ctx.voltas, 1);
  assert.match(t.textos('.item-nome')[0], /R2AT/);
  assert.equal(t.ctx.edicoes.length, 0);
});

test('fim da sessão durante o salvamento não mexe na conta seguinte', async () => {
  let soltar;
  const t = abrir({ salvarEdicao: () => new Promise((ok) => (soltar = ok)) });
  t.b.abrir();
  await t.b.restaurar(pedidoCom(t, [{ ref: 'P', qtd: 1, mm: 700 }]), '', { modo: 'editar', pedido: PEDIDO });
  t.q('[data-mais="1"]').click();
  t.botao(t.sec, 'Salvar alterações').click();
  t.ctx.uid = '';
  t.b.reset();
  t.ctx.uid = 'conta-b';
  t.b.abrir();
  soltar('');
  await t.espera(5);
  assert.equal(t.b.vazio(), true);
  assert.equal(t.todos('.item-pedido').length, 0);
});

test('digitar não redesenha a lista de itens', () => {
  const t = abrir();
  com(t, R2, { comp: '3', qtd: '1' });
  const antes = t.todos('.item-pedido').map((li) => li.firstElementChild);
  t.por('comp', '0,8');
  t.preencher({ qtd: '3' });
  t.adicionar();
  assert.deepEqual(t.todos('.item-pedido').slice(0, 2).map((li) => li.firstElementChild === antes[li.previousElementSibling ? 1 : 0]), [true, true]);
});

test('texto digitado nunca vira marcação', () => {
  const t = abrir();
  com(t, { ...R2, ref: '<img src=x onerror=alert(1)>' });
  t.q('[data-a="revisar"]').click();
  assert.equal(t.sec.querySelector('img') || t.$('painel').querySelector('img'), null);
});

test('erro que aparece ao sair do campo espera o clique em curso terminar', () => {
  const t = abrir();
  t.b.abrir();
  t.preencher({ ref: 'X', bitola: '1/2', comp: 'abc' });
  const erro = t.q('[data-erro="comp"]');
  // mouse: aperta (o campo perde o foco), solta e clica
  t.evento(t.form.elements.conferir, 'pointerdown');
  t.evento(t.form.elements.comp, 'focusout');
  assert.equal(erro.hidden, true, 'nada se move com o botão apertado');
  t.evento(t.form.elements.conferir, 'click');
  assert.equal(erro.hidden, false);
});

test('erro ao sair do campo pelo teclado aparece na hora; sem clique, aparece depois de soltar', async () => {
  const t = abrir();
  t.b.abrir();
  t.preencher({ ref: 'X', comp: 'abc', qtd: 'abc' });
  t.evento(t.form.elements.comp, 'focusout');
  assert.equal(t.q('[data-erro="comp"]').hidden, false);
  t.evento(t.form, 'pointerdown');
  t.evento(t.form, 'pointerup');
  t.evento(t.form.elements.qtd, 'focusout');
  assert.equal(t.q('[data-erro="qtd"]').hidden, true);
  await t.espera(400);
  assert.equal(t.q('[data-erro="qtd"]').hidden, false);
});

test('restaurar responde true só quando os itens entraram no pedido', async () => {
  const t = abrir();
  com(t, R2);
  const itens = pedidoCom(t, [{ ref: 'OUTRA', qtd: 1, mm: 700 }]);
  let r = t.b.restaurar(itens, '', { modo: 'repetir' });
  await t.responder(false);
  assert.equal(await r, false);
  r = t.b.restaurar(itens, '', { modo: 'repetir' });
  await t.responder(true);
  assert.equal(await r, true);
  assert.equal(await t.b.restaurar([{ forn: 'X', qtd: 1 }], '', { modo: 'repetir' }), false);
  assert.equal(await t.b.restaurar([{ forn: 'X', qtd: 1 }], '', { modo: 'editar', pedido: PEDIDO }), false);
  assert.equal(await t.b.restaurar(itens, '', { modo: 'editar', pedido: PEDIDO }), true);
});

test('revisar só fica ativo com item no pedido ou ficha começada', () => {
  const t = abrir();
  t.b.abrir();
  const rev = t.q('[data-a="revisar"]');
  assert.equal(rev.disabled, true);
  t.por('ref', 'X');
  assert.equal(rev.disabled, false);
  t.por('ref', '');
  assert.equal(rev.disabled, true);
  t.preencher({ ref: 'X', bitola: '1/2', comp: '1' });
  t.adicionar();
  assert.equal(rev.disabled, false);
  t.q('[data-remover]').click();
  assert.equal(rev.disabled, true, 'a referência mantida para outra medida não conta como ficha começada');
});

test('dúvida vista pelo app: segue com o item, some ao corrigir e não volta depois de conferida', () => {
  const t = abrir();
  com(t, { ref: 'R2AT', bitola: '8', comp: '2' });
  const item = () => itensDe(t)[0].esp;
  assert.deepEqual([item().conferir, item().duvida], [true, 'bitola escrita só como 8 (aviso do app)']);
  assert.match(t.q('[data-msg-ficha]').textContent, /Ficou como A conferir: bitola escrita só como 8/);
  // Corrigir na ficha tira a dúvida sem a pessoa precisar desmarcar nada.
  t.q('[data-editar]').click();
  assert.equal(t.form.elements.conferir.checked, false);
  t.por('bitola', '1/2');
  t.adicionar();
  assert.deepEqual([item().conferir, item().duvida], [false, '']);
  // "Já conferi" vale também quando o item é editado depois sem mudar o que gerou o aviso.
  t.q('[data-editar]').click();
  t.por('bitola', '8');
  t.adicionar();
  assert.equal(item().conferir, true);
  t.q('[data-conferi]').click();
  assert.deepEqual([item().conferir, item().duvida, t.q('[data-conferi]')], [false, '', null]);
  t.q('[data-editar]').click();
  t.por('qtd', '5');
  t.adicionar();
  assert.deepEqual([itensDe(t)[0].qtd, item().conferir], [5, false]);
  t.q('[data-editar]').click();
  t.por('bitola', '10');
  t.adicionar();
  assert.equal(item().conferir, true, 'aviso diferente volta a marcar');
});

test('"Já conferi" soma no item igual, desfaz, e não aparece quando ainda falta dado', () => {
  const t = abrir(), ultimo = () => [...t.w.document.querySelectorAll('.aviso-flut')].at(-1);
  com(t, { ref: 'X', bitola: '1/2', comp: '1', qtd: '2' }, { ref: 'X', bitola: '1/2', comp: '1', qtd: '3', conferir: true, duvida: 'pressão' }, { ref: 'Y', bitola: '', comp: '1', conferir: true });
  assert.equal(itensDe(t).length, 3);
  assert.equal(t.todos('[data-conferi]').length, 1, 'sem bitola não dá para tirar a dúvida');
  t.q('[data-conferi]').click();
  assert.deepEqual(itensDe(t).map((i) => i.qtd), [5, 1]);
  assert.match(ultimo().textContent, /Conferido e somado ao item igual/);
  ultimo().querySelector('[data-acao]').click();
  assert.deepEqual(itensDe(t).map((i) => [i.qtd, i.esp.duvida]), [[2, ''], [3, 'pressão'], [1, 'bitola não informada']]);
});

test('limpar campos pode ser desfeito, sem passar por cima do que veio depois', () => {
  const t = abrir(), avisos = () => [...t.w.document.querySelectorAll('.aviso-flut')];
  t.b.abrir();
  t.q('[data-a="limpar-ficha"]').click();
  assert.equal(avisos().length, 0, 'nada digitado: nada a desfazer');
  t.preencher(R2);
  t.q('[data-a="limpar-ficha"]').click();
  assert.equal(t.form.elements.ref.value, '');
  avisos().at(-1).querySelector('[data-acao]').click();
  assert.deepEqual(['ref', 'bitola', 'comp', 'qtd'].map((k) => t.form.elements[k].value), [R2.ref, R2.bitola, R2.comp, R2.qtd]);
  t.q('[data-a="limpar-ficha"]').click();
  t.por('ref', 'OUTRA');
  avisos().filter((a) => /Campos limpos/.test(a.textContent)).at(-1).querySelector('[data-acao]').click();
  assert.equal(t.form.elements.ref.value, 'OUTRA');
});

test('quantidade inválida: recado preso ao campo e motivo ao lado do botão desligado', () => {
  const t = abrir();
  com(t, R2);
  const c = t.q('[data-qtd]'), recado = () => c.closest('.qtd-step').querySelector('.qtd-recado')?.textContent;
  c.focus();
  c.value = '';
  t.evento(c, 'input');
  assert.equal(recado(), 'Use de 1 a 999999');
  assert.deepEqual([t.q('[data-a="revisar"]').disabled, t.q('[data-apoio]').textContent], [true, 'Corrija a quantidade']);
  t.evento(c, 'focusout');
  assert.deepEqual([c.value, recado(), t.q('[data-a="revisar"]').disabled], ['2', 'Voltou para 2', false]);
});
