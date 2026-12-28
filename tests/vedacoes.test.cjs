const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const app = (p) => fs.readFileSync('app-src/' + p, 'utf8');

// Só a parte de vedacoes.js: a bancada aqui apenas devolve o que recebeu.
function montar() {
  const w = new JSDOM('<form></form>', { runScripts: 'outside-only', url: 'https://localhost' }).window;
  for (const p of ['pedidos', 'itens']) w.eval(app(p + '.js'));
  w.eval('window.Bancada = (A, tipo) => tipo;');
  w.eval(app('vedacoes.js'));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const T = w.Vedacoes({ esc }), form = w.document.querySelector('form');
  form.innerHTML = T.formulario();
  const api = { mudou: 0 };
  T.ligar(form, { mudou: () => (T.ajustar(form), api.mudou++) });
  for (const tipo of ['input', 'change']) form.addEventListener(tipo, () => T.ajustar(form)); // papel da bancada
  const evento = (el, tipo) => el.dispatchEvent(new w.Event(tipo, { bubbles: true }));
  const por = (nome, valor) => {
    const alvo = [...form.querySelectorAll(`[name="${nome}"]`)];
    assert.ok(alvo.length, 'campo ' + nome);
    if (alvo[0].type === 'radio') alvo.forEach((r) => (r.checked = r.value === valor));
    else if (alvo[0].type === 'checkbox') alvo[0].checked = valor;
    else alvo[0].value = valor;
    evento(alvo[0], 'input');
    evento(alvo[0], 'change');
  };
  const encher = (o) => Object.entries(o).forEach(([k, v]) => por(k, v));
  const campo = (nome) => form.querySelector(`[data-campo="${nome}"]`);
  return { w, T, form, api, por, encher, campo, I: w.Itens, ler: () => T.ler(form), q: (s) => form.querySelector(s) };
}
const simples = (x) => JSON.parse(JSON.stringify(x));
const GAXETA = { tipo: 'gaxeta', perfil_gaxeta: 'u', aplicacao: 'haste', di: '50', de: '60', alt: '10', qtd: '2' };
const erros = (r) => Array.from(r.erros, (e) => e.campo);

test('gaxeta completa vira item com medida exata, sem conversão', () => {
  const t = montar();
  t.encher({ ...GAXETA, di: '50,80', material: 'Poliuretano (PU)', ref: ' ab  12 ' });
  const r = t.ler();
  assert.deepEqual(erros(r), []);
  assert.deepEqual(simples(r.item), {
    qtd: 2,
    esp: { v: 1, tipo: 'gaxeta', perfil: 'U', ref: 'ab 12', material: 'Poliuretano (PU)', aplicacao: 'haste', medida: 'peca', un: 'mm', di: '50.8', de: '60', alt: '10', alt2: '', conferir: false, duvida: '' },
  });
  assert.equal(t.I.erroItem('vedacoes', t.I.montar('vedacoes', r.item)), '');
});

test('polegada aceita fração, mantém o texto e só mostra o equivalente para comparar', () => {
  const t = montar();
  t.encher({ ...GAXETA, un: 'pol', di: '2', de: '2 1/2"', alt: '3/8' });
  const r = t.ler();
  assert.deepEqual([r.item.esp.un, r.item.esp.di, r.item.esp.de, r.item.esp.alt], ['pol', '2', '2 1/2', '3/8']);
  assert.match(r.efeito, /externo 2 1\/2&#34; × altura 3\/8&#34;<\/span><small>Para comparar: 50,8 × 63,5 × 9,525 mm<\/small>/);
  assert.ok(!/63/.test(JSON.stringify(t.I.montar('vedacoes', r.item))));
});

test('interno maior que externo impede e oferece inverter; igual impede sem oferecer', () => {
  const t = montar();
  t.encher({ ...GAXETA, di: '60', de: '50' });
  assert.deepEqual(erros(t.ler()), ['de']);
  t.q('[data-sugestao="inverter"]').click();
  assert.deepEqual([t.form.elements.di.value, t.form.elements.de.value], ['50', '60']);
  assert.ok(t.ler().item);
  assert.equal(t.api.mudou, 1);
  t.por('di', '60');
  assert.deepEqual(erros(t.ler()), ['de']);
  assert.equal(t.q('[data-sugestao]'), null);
});

test('unidade provavelmente trocada só muda quando a pessoa pede', () => {
  const t = montar();
  t.encher({ ...GAXETA, di: '2', de: '2,5', alt: '0,375' });
  assert.ok(t.ler().item, 'aviso não impede');
  assert.equal(t.ler().item.esp.un, 'mm');
  t.q('[data-sugestao="un:pol"]').click();
  assert.deepEqual([t.ler().item.esp.un, t.ler().item.esp.de], ['pol', '2.5']);
  t.encher({ di: '50', de: '60' });
  assert.ok(t.q('[data-sugestao="un:mm"]'));
  // fração com milímetro escolhido: erro e o mesmo caminho de saída
  t.encher({ un: 'mm', di: '2 1/2', de: '80' });
  assert.deepEqual(erros(t.ler()), ['di']);
  assert.ok(t.q('[data-sugestao="un:pol"]'));
});

test('sugestão não aparece no meio da digitação', () => {
  const t = montar();
  const di = t.form.elements.di;
  di.value = '5';
  di.dispatchEvent(new t.w.Event('input', { bubbles: true }));
  assert.equal(t.q('[data-sugestao]'), null);
  di.dispatchEvent(new t.w.Event('change', { bubbles: true }));
  assert.ok(t.q('[data-sugestao="un:pol"]'));
  di.value = '50';
  di.dispatchEvent(new t.w.Event('input', { bubbles: true }));
  assert.equal(t.q('[data-sugestao]'), null);
});

test('parede fora do comum avisa sem impedir', () => {
  const t = montar();
  t.encher({ ...GAXETA, di: '50', de: '150' });
  const r = t.ler();
  assert.ok(r.item);
  assert.match(simples(r.avisos)[0].texto, /50 mm/);
  t.por('de', '60');
  assert.equal(t.ler().avisos.length, 0);
});

test('ficha vazia dá um recado só, na referência', () => {
  const r = montar().ler();
  assert.deepEqual(erros(r), ['ref']);
  assert.ok(r.erros[0].falta && !r.item);
});

test('falta de medida é apontada campo a campo e tem saída por A conferir', () => {
  const t = montar();
  t.encher({ perfil_gaxeta: 'u', di: '50' });
  let r = t.ler();
  assert.deepEqual(erros(r), ['de', 'alt']);
  assert.ok(r.erros.every((e) => e.falta));
  assert.deepEqual(Array.from(r.erros, (e) => e.marcar), ['conferir', undefined]); // a saída aparece uma vez só
  t.por('conferir', true);
  r = t.ler();
  assert.equal(r.item.esp.duvida, 'falta externo, altura');
  assert.match(t.I.linha('vedacoes', t.I.montar('vedacoes', r.item)), /^\[A CONFERIR: falta externo, altura\]/);
  t.por('duvida', 'cliente vai trazer a peça');
  assert.equal(t.ler().item.esp.duvida, 'cliente vai trazer a peça');
});

test('só com a referência gravada já dá para pedir', () => {
  const t = montar();
  t.por('ref', 'XYZ 123');
  assert.ok(t.ler().item);
  t.por('conferir', true);
  assert.deepEqual(erros(t.ler()), ['duvida']); // nada faltou: a pessoa precisa dizer a dúvida
});

test('formulário vazio e quantidade inválida', () => {
  const t = montar();
  assert.equal(t.ler().item, null);
  assert.equal(t.ler().efeito, '');
  t.por('conferir', true);
  assert.deepEqual(erros(t.ler()), ['duvida']);
  t.por('duvida', 'igual à amostra do balcão');
  t.por('qtd', '1');
  assert.equal(t.ler().item.esp.duvida, 'igual à amostra do balcão');
  t.por('duvida', '');
  t.por('conferir', false);
  t.encher(GAXETA);
  for (const v of ['', '0', '-1', '1,5', '2e3', '1000000', 'abc']) {
    t.por('qtd', v);
    assert.deepEqual(erros(t.ler()), ['qtd'], v);
  }
});

test('trocar o tipo mostra os campos certos e guarda o que foi digitado', () => {
  const t = montar();
  t.encher({ tipo: 'raspador', perfil_raspador: 'metal', di: '45', de: '60', alt: '7', alt2: '10' });
  assert.equal(t.campo('alt2').hidden, false);
  assert.equal(t.ler().item.esp.alt2, '10');
  t.por('tipo', 'gaxeta');
  assert.equal(t.campo('alt2').hidden, true);
  assert.match(t.q('[data-guardado]').textContent, /altura total 10 está guardada/);
  assert.deepEqual(erros(t.ler()), ['perfil_gaxeta']); // perfil de raspador não vale para gaxeta
  t.encher({ perfil_gaxeta: 'v', aplicacao: 'haste' });
  assert.equal(t.ler().item.esp.alt2, '');
  t.por('tipo', 'raspador');
  const e = t.ler().item.esp;
  assert.deepEqual([e.perfil, e.alt2, e.aplicacao, e.di], ['com capa metálica', '10', '', '45']);
  t.por('tipo', 'gaxeta');
  assert.equal(t.ler().item.esp.perfil, 'jogo V (chevron)');
});

test('altura total menor que a do corpo impede; no alojamento ela não entra', () => {
  const t = montar();
  t.encher({ tipo: 'raspador', perfil_raspador: 'simples', di: '45', de: '60', alt: '10', alt2: '7' });
  assert.deepEqual(erros(t.ler()), ['alt2']);
  t.por('medida', 'alojamento');
  assert.equal(t.ler().item.esp.alt2, '');
  assert.equal(t.ler().item.esp.medida, 'alojamento');
});

test('mesmas medidas com tipo, perfil, material, função, unidade ou alojamento diferente não se juntam', () => {
  const chaves = [
    {}, { perfil_gaxeta: 'v' }, { material: 'Viton (FKM)' }, { aplicacao: 'pistao' }, { medida: 'alojamento' }, { un: 'pol' },
    { ref: 'ABC' }, { alt: '11' }, { conferir: true, duvida: 'x' }, { tipo: 'raspador', perfil_raspador: 'simples' }, { perfil_gaxeta: 'outro', livre_gaxeta: 'quadrada' },
  ].map((o) => {
    const t = montar();
    t.encher({ ...GAXETA, ...o });
    const r = t.ler();
    assert.ok(r.item, JSON.stringify(o) + JSON.stringify(r.erros));
    return t.I.chave('vedacoes', r.item);
  });
  assert.equal(new Set(chaves).size, chaves.length);
  const a = montar(), b = montar();
  a.encher({ ...GAXETA, un: 'pol', di: '2', de: '2 1/2', alt: '3/8' });
  b.encher({ ...GAXETA, un: 'pol', di: '2,0', de: '2,5', alt: '0,375', qtd: '9' });
  assert.equal(a.I.chave('vedacoes', a.ler().item), b.I.chave('vedacoes', b.ler().item)); // mesma medida escrita de outro jeito
});

test('preencher devolve exatamente o item, inclusive perfil e material livres', () => {
  const casos = [
    { ...GAXETA, material: 'outro', material_livre: 'HNBR', perfil_gaxeta: 'outro', livre_gaxeta: 'dupla com mola' },
    { ...GAXETA, un: 'pol', di: '2', de: '2 1/2', alt: '3/8', aplicacao: 'pistao', perfil_gaxeta: 'compacta', medida: 'alojamento' },
    { tipo: 'raspador', perfil_raspador: 'duplo', di: '45', de: '60', alt: '7,5', alt2: '10,25', qtd: '7', conferir: true, duvida: 'ver a "capa" <b>' },
    { ref: 'SÓ-REF 9' },
  ];
  for (const c of casos) {
    const t = montar(), outro = montar();
    t.encher(c);
    const antes = simples(t.ler().item);
    outro.encher({ tipo: 'raspador', perfil_raspador: 'metal', alt2: '99', material: 'Viton (FKM)', conferir: true, duvida: 'sobra' });
    outro.T.preencher(outro.form, t.I.montar('vedacoes', antes));
    assert.deepEqual(simples(outro.ler().item), antes);
  }
});

test('depois de adicionar ficam tipo, unidade e o que foi medido; o resto volta em branco', () => {
  const t = montar();
  t.encher({ tipo: 'raspador', perfil_raspador: 'metal', un: 'pol', medida: 'peca', di: '2', de: '2 1/2', alt: '1/4', alt2: '3/8', ref: 'R', qtd: '5', conferir: true, duvida: 'd' });
  assert.equal(t.T.depois(t.form), 'ref');
  const el = t.form.elements;
  assert.deepEqual([el.di.value, el.alt2.value, el.ref.value, el.qtd.value, el.conferir.checked, el.duvida.value], ['', '', '', '1', false, '']);
  assert.ok(t.q('[name="tipo"][value="raspador"]').checked && t.q('[name="un"][value="pol"]').checked);
  assert.equal(t.ler().item, null);
});

test('desenho muda com tipo, perfil e lugar medido; o foco destaca só a cota do campo', () => {
  const t = montar(), svg = () => t.q('[data-desenho]').innerHTML, vistos = new Set();
  for (const o of [{}, { perfil_gaxeta: 'u' }, { perfil_gaxeta: 'v' }, { medida: 'alojamento' }, { aplicacao: 'pistao' }, { tipo: 'raspador' }, { perfil_raspador: 'metal' }, { medida: 'peca' }]) {
    t.encher(o);
    vistos.add(svg());
  }
  assert.equal(vistos.size, 8);
  t.form.elements.alt2.focus();
  assert.deepEqual([...t.form.querySelectorAll('.c-cota.ativa')].map((g) => g.dataset.cota), ['alt2']);
  t.form.elements.di.focus();
  assert.deepEqual([...t.form.querySelectorAll('.c-cota.ativa')].map((g) => g.dataset.cota), ['di']);
  // digitar troca só o número; o desenho não é refeito e não mostra medida inválida
  const antes = t.q('[data-cota="di"]');
  t.por('di', '45,5');
  assert.equal(t.q('[data-cota="di"]'), antes);
  assert.equal(antes.querySelector('.c-valor').textContent, '45,5');
  t.por('di', '45,5x');
  assert.equal(antes.querySelector('.c-valor').textContent, '');
});

test('alojamento sem saber a aplicação avisa que o desenho é exemplo', () => {
  const t = montar();
  t.por('medida', 'alojamento');
  assert.match(t.q('.corte figcaption').textContent, /^Exemplo na haste/);
  assert.equal(t.q('#vd_di-ajuda').textContent, 'Haste ou fundo do canal');
  t.por('aplicacao', 'pistao');
  assert.match(t.q('.corte figcaption').textContent, /^Sem escala/);
  assert.equal(t.q('#vd_de-ajuda').textContent, 'Diâmetro da camisa');
});

test('perfil de pistão com aplicação na haste pede conferência', () => {
  const t = montar();
  t.encher({ ...GAXETA, perfil_gaxeta: 'compacta' });
  assert.deepEqual(Array.from(t.ler().avisos, (a) => a.campo), ['aplicacao']);
  assert.ok(t.ler().item);
});

test('texto digitado não vira HTML', () => {
  const t = montar();
  t.encher({ ...GAXETA, ref: '<img src=x onerror=1>', perfil_gaxeta: '', livre_gaxeta: '<b>x</b>' });
  assert.ok(!/<img|<b>x/.test(t.ler().efeito));
});

test('todo campo com rótulo; nenhum id repetido; nenhum estilo no HTML', () => {
  const t = montar();
  const ids = [...t.form.querySelectorAll('[id]')].map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const c of t.form.querySelectorAll('input,select')) assert.ok(c.labels.length, c.name);
  for (const f of t.form.querySelectorAll('fieldset')) assert.ok(f.querySelector('legend').textContent);
  assert.equal(t.form.querySelectorAll('[style]').length, 0);
});

test('sugestão espera o clique terminar para não empurrar o botão', () => {
  const t = montar(), sinal = (tipo) => t.form.dispatchEvent(new t.w.Event(tipo, { bubbles: true }));
  t.encher(GAXETA);
  sinal('pointerdown');
  t.por('di', '2');
  assert.equal(t.q('[data-sugestao]'), null);
  sinal('click');
  assert.ok(t.q('[data-sugestao="un:pol"]'));
});

test('nenhum perfil vem escolhido; Outro abre o texto livre e pede a descrição', () => {
  const t = montar();
  assert.equal(t.q('[name="perfil_gaxeta"]:checked'), null);
  assert.ok(t.q('[data-livre="gaxeta"]').hidden);
  t.encher({ di: '50', de: '60', alt: '10' });
  assert.deepEqual(erros(t.ler()), ['perfil_gaxeta']);
  t.por('perfil_gaxeta', 'outro');
  assert.ok(!t.q('[data-livre="gaxeta"]').hidden);
  assert.deepEqual(erros(t.ler()), ['livre_gaxeta']);
  t.por('livre_gaxeta', 'com asa');
  assert.equal(t.ler().item.esp.perfil, 'com asa');
  t.por('perfil_gaxeta', 'u');
  assert.equal(t.ler().item.esp.perfil, 'U'); // o texto guardado não entra no item
});

/* ---------- com a bancada de verdade ---------- */
function comBancada(guardado = {}) {
  const w = new JSDOM('<section id="v-vedacoes"></section><dialog id="painel"></dialog>', { runScripts: 'outside-only', url: 'https://localhost' }).window;
  w.structuredClone = (x) => simples(x);
  w.CSS ||= { escape: (s) => s };
  const d = w.document, painel = d.querySelector('#painel');
  painel.close = () => (painel.open = false);
  w.Mov = { confirmar: async () => true, aviso: (t) => avisos.push(t), ocupado() {} };
  w.Operacao = { abrir: (t, html) => ((painel.innerHTML = html), (painel.open = true)) };
  for (const p of ['pedidos', 'itens', 'bancada', 'vedacoes']) w.eval(app(p + '.js'));
  const enviados = [], editados = [], avisos = [], dados = guardado;
  const conta = { atual: 'a' };
  const A = {
    $: (id) => d.getElementById(id),
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'),
    view() {}, route() {}, ativo: () => true,
    ler: (k, p) => (dados[conta.atual + k] ? JSON.parse(dados[conta.atual + k]) : p),
    salvar: (k, v) => (dados[conta.atual + k] = JSON.stringify(v)),
    enviar: async (...x) => (enviados.push(simples(x.slice(0, 3))), true),
    salvarEdicao: async (...x) => (editados.push(simples(x)), ''),
  };
  const V = w.Vedacoes(A), sec = d.querySelector('section'), form = sec.querySelector('form');
  const por = (nome, valor) => {
    const alvo = [...form.querySelectorAll(`[name="${nome}"]`)];
    if (alvo[0].type === 'radio') alvo.forEach((r) => (r.checked = r.value === valor));
    else if (alvo[0].type === 'checkbox') alvo[0].checked = valor;
    else alvo[0].value = valor;
    for (const t of ['input', 'change']) alvo[0].dispatchEvent(new w.Event(t, { bubbles: true }));
  };
  const encher = (o) => Object.entries(o).forEach(([k, v]) => por(k, v));
  const adicionar = () => form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  const linhas = () => [...sec.querySelectorAll('.item-pedido:not(.removido)')];
  const clicar = (s, em = sec) => em.querySelector(s).click();
  return { w, V, sec, form, por, encher, adicionar, linhas, clicar, enviados, editados, avisos, dados, conta, painel, I: w.Itens, q: (s) => sec.querySelector(s) };
}
const espera = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const RASPADOR = { tipo: 'raspador', perfil_raspador: 'metal', medida: 'peca', un: 'pol', di: '2', de: '2 1/2', alt: '1/4', alt2: '3/8', qtd: '3' };

test('bancada: itens iguais somam, diferentes ficam separados e a ficha mantém tipo e unidade', async () => {
  const t = comBancada();
  t.V.abrir();
  t.encher(GAXETA);
  assert.equal(t.q('[data-adicionar]').textContent, 'Adicionar gaxeta');
  t.adicionar();
  assert.equal(t.linhas().length, 1);
  assert.equal(t.form.elements.di.value, '');
  t.encher({ ...GAXETA, di: '50,0', qtd: '3' });
  t.adicionar();
  assert.equal(t.linhas().length, 1);
  assert.match(t.linhas()[0].textContent, /5 peças/);
  t.encher({ ...GAXETA, perfil_gaxeta: 'v' });
  t.adicionar();
  t.encher(RASPADOR);
  assert.equal(t.q('[data-adicionar]').textContent, 'Adicionar raspador');
  t.adicionar();
  assert.equal(t.linhas().length, 3);
  assert.equal(t.form.querySelector('[name="tipo"]:checked').value, 'raspador');
  assert.equal(t.form.querySelector('[name="un"]:checked').value, 'pol');
});

test('bancada: sem medida mostra o que falta e oferece A conferir', () => {
  const t = comBancada();
  t.V.abrir();
  t.encher({ perfil_gaxeta: 'u', di: '50' });
  assert.ok(t.q('[data-erro="de"]').hidden, 'não acusa antes de tentar');
  t.adicionar();
  assert.equal(t.linhas().length, 0);
  assert.match(t.q('[data-erro="de"]').textContent, /Falta o externo/);
  t.clicar('[data-erro="de"] [data-marcar]');
  t.adicionar();
  assert.equal(t.linhas().length, 1);
  assert.match(t.linhas()[0].textContent, /A conferir: falta externo, altura/);
});

test('bancada: rascunho volta inteiro na mesma conta, inclusive o tipo escondido, e não vaza para outra', () => {
  const dados = {};
  let t = comBancada(dados);
  t.V.abrir();
  t.encher(GAXETA);
  t.adicionar();
  t.encher(RASPADOR);
  t.encher({ tipo: 'gaxeta', perfil_gaxeta: 'outro', livre_gaxeta: 'com asa' });
  t = comBancada(dados);
  t.V.restaurar(...((r) => [r.itens, r.obs])(JSON.parse(dados.avedacoes)));
  t.V.abrir();
  assert.equal(t.linhas().length, 1);
  assert.equal(t.form.elements.livre_gaxeta.value, 'com asa');
  t.por('tipo', 'raspador');
  assert.deepEqual([t.form.elements.alt2.value, t.form.querySelector('[name="perfil_raspador"]:checked').value], ['3/8', 'metal']);
  t.V.reset();
  assert.equal(t.linhas().length, 0);
  assert.equal(t.form.elements.livre_gaxeta.value + t.form.elements.alt2.value, '');
  assert.equal(JSON.parse(dados.avedacoes).itens.length, 1, 'sair não apaga o rascunho gravado');
  assert.equal(dados.bvedacoes, undefined);
});

test('bancada: editar item devolve os campos e salva no mesmo lugar; cancelar não muda nada', () => {
  const t = comBancada();
  t.V.abrir();
  t.encher(GAXETA);
  t.adicionar();
  t.encher(RASPADOR);
  t.adicionar();
  t.clicar('[data-editar]', t.linhas()[1]);
  assert.deepEqual([t.form.elements.de.value, t.form.elements.alt2.value, t.form.elements.qtd.value], ['2 1/2', '3/8', '3']);
  t.por('de', '2 3/4');
  t.clicar('[data-a="cancelar-item"]');
  assert.equal(t.q('[name="perfil_raspador"]:checked'), null, 'a ficha guardada volta sem perfil escolhido');
  assert.match(t.linhas()[1].textContent, /2 1\/2/);
  t.clicar('[data-editar]', t.linhas()[1]);
  t.por('de', '2 3/4');
  t.adicionar();
  assert.equal(t.linhas().length, 2);
  assert.match(t.linhas()[1].textContent, /2 3\/4/);
  t.clicar('[data-remover]', t.linhas()[0]);
  assert.equal(t.linhas().length, 1);
  t.clicar('[data-a="desfazer"]');
  assert.match(t.linhas()[0].textContent, /Gaxeta/);
});

test('bancada: enviar entrega os itens completos e limpa só depois de gravar', async () => {
  const t = comBancada();
  t.V.abrir();
  t.encher(RASPADOR);
  t.adicionar();
  t.clicar('[data-a="revisar"]');
  await espera(400);
  t.painel.querySelector('[data-r="enviar"]').click();
  await espera(10);
  const [cat, itens] = t.enviados[0];
  assert.equal(cat, 'vedacoes');
  assert.deepEqual([itens[0].qtd, itens[0].esp.un, itens[0].esp.alt2], [3, 'pol', '3/8']);
  assert.equal(t.I.erroItem('vedacoes', itens[0]), '');
  assert.equal(t.linhas().length, 0);
});

test('bancada: repetir copia os itens e alterar pedido salva sem tocar o rascunho', async () => {
  const t = comBancada();
  t.V.abrir();
  t.encher(GAXETA);
  t.adicionar();
  const meu = simples(JSON.parse(t.dados.avedacoes).itens);
  const outro = [t.I.montar('vedacoes', { qtd: 4, esp: { v: 1, tipo: 'raspador', perfil: 'lábio duplo', medida: 'alojamento', un: 'mm', di: '40', de: '48.6', alt: '6.3', conferir: true, duvida: 'medir o lábio' } })];
  await t.V.restaurar(outro, 'urgente', { modo: 'editar', pedido: { id: '12345678-0000', autor_nome: 'Fulano' } });
  assert.match(t.linhas()[0].textContent, /48,6 mm.*medir o lábio/s);
  t.clicar('[data-editar]', t.linhas()[0]);
  t.por('de', '48,8');
  t.adicionar();
  t.clicar('[data-a="revisar"]');
  await espera(10);
  assert.equal(t.editados.length, 1);
  assert.deepEqual([t.editados[0][1][0].esp.de, t.editados[0][2]], ['48.8', 'urgente']);
  assert.deepEqual(JSON.parse(t.dados.avedacoes).itens, meu);
  await t.V.restaurar(outro, 'de novo', { modo: 'repetir' });
  assert.equal(t.linhas().length, 1);
  assert.deepEqual(JSON.parse(t.dados.avedacoes).itens, simples(outro));
  assert.match(t.linhas()[0].textContent, /4 peças/);
});
