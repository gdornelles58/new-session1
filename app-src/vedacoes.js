'use strict';
/* Aba "Gaxetas e raspadores": campos, desenho de onde medir e leitura do item.
   Lista, rascunho, revisão e envio são da bancada (bancada.js); medidas, chave e textos são de itens.js.
   Os perfis têm nome genérico, sem código de fornecedor. O desenho é esquemático: mostra onde medir,
   não confirma que a peça serve. Nenhuma medida é convertida nem trocada sem a pessoa pedir. */
window.Vedacoes = (A) => {
  const { esc } = A;

  /* ---------- perfis: chave -> [valor gravado, nome na tela] ---------- */
  const PERFIS = {
    gaxeta: {
      u: ['U', 'U (copo)'],
      bloco: ['bloco com anel de borracha', 'Bloco com anel'],
      v: ['jogo V (chevron)', 'Jogo V (chevron)'],
      compacta: ['compacta de pistão', 'Compacta de pistão'],
    },
    raspador: {
      simples: ['simples de encaixe', 'Simples de encaixe'],
      metal: ['com capa metálica', 'Com capa metálica'],
      duplo: ['lábio duplo', 'Lábio duplo'],
    },
  };
  const MATERIAIS = ['Poliuretano (PU)', 'Borracha nitrílica (NBR)', 'Viton (FKM)', 'PTFE (Teflon)'];
  const MEDIDAS = { di: 'Interno', de: 'Externo', alt: 'Altura', alt2: 'Altura total' };

  /* ---------- desenho em corte ----------
     O anel aparece deitado e cortado ao meio: os dois lados do corte, o vão do meio e a altura.
     Só o lado esquerdo é desenhado; o direito é o mesmo, espelhado no eixo (x = 200).
     Face externa em x = 98, face interna em x = 142 e base em y = 140. As cotas partem da parte reta:
     os lábios abrem para fora da medida e não servem de referência.
     A figura tem sempre a mesma altura, para a página não pular ao trocar de peça para alojamento. */
  const BASE = 140;
  const caminho = (classe, d) => `<path class="${classe}" d="${d}"/>`;
  const FORMAS = {
    u: { topo: 86, d: caminho('c-peca', 'M98 140V106L93 88L101 86L117 116Q120 121 123 116L139 86L147 88L142 106V140Z') },
    bloco: {
      topo: 86,
      d: caminho('c-peca', 'M98 140V102L94 88L104 86L109 92A12 12 0 1 0 131 92L136 86L146 88L142 102V140Z') + '<circle class="c-anel" cx="120" cy="97" r="9.5"/>',
    },
    v: {
      topo: 86,
      d: caminho('c-peca2', 'M98 86H142V91L120 104L98 91Z') +
        [93, 103, 113].map((y) => caminho('c-peca', `M98 ${y}L120 ${y + 13}L142 ${y}V${y + 8}L120 ${y + 21}L98 ${y + 8}Z`)).join('') +
        caminho('c-peca2', 'M98 123L120 136L142 123V140H98Z'),
    },
    compacta: { topo: 86, d: caminho('c-anel', 'M120 86H142V140H120Z') + caminho('c-peca', 'M98 101H118V125H98Z') + caminho('c-peca2', 'M98 86H118V99H98ZM98 127H118V140H98Z') },
    simples: { topo: 100, ponta: 70, d: caminho('c-peca', 'M98 140V100H118L140 70L147 73L142 100V140Z') },
    metal: { topo: 92, ponta: 70, d: caminho('c-metal', 'M98 92H104V134H137V140H98Z') + caminho('c-peca', 'M104 134V104H120L140 70L147 73L142 100V134Z') },
    duplo: { topo: 100, ponta: 70, interno: 106, d: caminho('c-peca', 'M98 140V100H118L140 70L147 73L142 98V112L132 119L147 137L140 140Z') },
    outraGaxeta: { topo: 86, d: caminho('c-peca c-indef', 'M98 86H142V140H98Z') },
    outroRaspador: { topo: 100, ponta: 70, d: caminho('c-peca c-indef', 'M98 140V100H118L140 70L147 73L142 100V140Z') },
  };
  const forma = (tipo, perfil) => FORMAS[perfil] || FORMAS[tipo === 'raspador' ? 'outroRaspador' : 'outraGaxeta'];
  const espelho = (d) => d + `<g transform="matrix(-1 0 0 1 400 0)">${d}</g>`;
  const mini = (tipo, perfil) => `<svg viewBox="86 67 68 75" aria-hidden="true">${forma(tipo, perfil).d}</svg>`;

  // Cota = linha com setas, nome e valor digitado.
  const seta = (x, y, dx, dy) => (dx ? `M${x + dx} ${y - 4}L${x} ${y}L${x + dx} ${y + 4}` : `M${x - 4} ${y + dy}L${x} ${y}L${x + 4} ${y + dy}`);
  const deitada = (a, b, y) => `M${a} ${y}H${b}` + seta(a, y, 7, 0) + seta(b, y, -7, 0);
  const empe = (x, a, b) => `M${x} ${a}V${b}` + seta(x, a, 0, 7) + seta(x, b, 0, -7);
  // Nome em uma ou mais linhas e o valor embaixo; `junto` põe o valor na mesma linha do nome.
  const cota = (k, linhas, x, y, ancora, nome, junto) =>
    `<g class="c-cota" data-cota="${k}">${caminho('c-linha', linhas)}<text text-anchor="${ancora}" x="${x}" y="${y}">` +
    nome.map((n, i) => `<tspan x="${x}" dy="${i ? 23 : 0}">${n}</tspan>`).join('') + `<tspan class="c-valor" ${junto ? 'dx="7"' : `x="${x}" dy="24"`}></tspan></text></g>`;

  // "Compacta de pistão" sem aplicação informada é desenhada no pistão.
  const noPistao = (e) => e.tipo === 'gaxeta' && (e.aplicacao === 'pistao' || (e.perfil === 'compacta' && e.aplicacao !== 'haste'));
  const semLugar = (e) => e.tipo === 'gaxeta' && !e.aplicacao && e.perfil !== 'compacta';

  // Com a letra do aparelho no dobro, os nomes no meio do desenho saem para cima ou para baixo da peça: as linhas não os cortam.
  function afastar(svg) {
    // O passo entre as linhas de um nome acompanha a altura da letra ("altura" e "total").
    for (const t of svg.querySelectorAll('.c-cota tspan[dy]')) if (+t.getAttribute('dy') && t.parentNode.getNumberOfChars()) t.setAttribute('dy', Math.max(23, Math.round(t.parentNode.getExtentOfChar(0).height * 0.78)));
    const meio = [...svg.querySelectorAll('.c-cota text[text-anchor="middle"]')];
    for (const t of meio) t.setAttribute('y', (t.dataset.y ||= t.getAttribute('y')));
    if (!document.documentElement.classList.contains('letra-grande')) return;
    const riscos = [...svg.querySelectorAll('path')].map((p) => p.getBBox());
    let alto = Math.min(...riscos.map((r) => r.y)) - 6, baixo = Math.max(...riscos.map((r) => r.y + r.height)) + 6;
    const centro = (alto + baixo) / 2;
    for (const [t, c] of meio.map((t) => [t, t.getBBox()]).sort((a, b) => a[1].y - b[1].y)) {
      const cima = c.y + c.height / 2 < centro, dy = cima ? alto - c.y - c.height : baixo - c.y;
      t.setAttribute('y', Math.round(+t.dataset.y + dy));
      if (cima) alto -= c.height;
      else baixo += c.height;
    }
  }
  // Letra grande do aparelho também aumenta o nome das cotas: o quadro cresce até caber tudo, sem cortar palavra.
  function enquadrar(svg) {
    if (svg?.getBBox) afastar(svg);
    const b = svg?.getBBox?.();
    if (!b?.width) return;
    const x = Math.min(-18, b.x - 4), y = Math.min(42, b.y - 4);
    const quadro = [x, y, Math.max(426, b.x + b.width + 4) - x, Math.max(218, b.y + b.height + 4) - y].map(Math.round).join(' ');
    if (svg.getAttribute('viewBox') !== quadro) svg.setAttribute('viewBox', quadro);
  }
  // A legenda muda de tamanho junto com a letra.
  const letra = typeof ResizeObserver === 'function' && new ResizeObserver((l) => l.forEach((x) => enquadrar(x.target.parentElement?.querySelector('svg'))));

  function desenhar(e) {
    const f = forma(e.tipo, e.perfil), canal = e.medida === 'alojamento', pistao = noPistao(e);
    const aberto = canal && e.perfil === 'metal'; // capa metálica entra por pressão num alojamento aberto
    const total = e.tipo === 'raspador' && !canal;
    const topo = canal ? 86 : f.topo, yi = canal ? 126 : f.interno || 128, ye = canal ? 188 : 170, xa = canal ? 328 : 316;
    let corpo, oque;
    if (!canal) {
      corpo = caminho('c-fundo', `M142 ${BASE}H258`) + espelho(f.d);
      oque = e.tipo + ' em corte';
    } else if (pistao) {
      corpo = caminho('c-parede', 'M107 58H293V86H258V140H293V168H107V140H142V86H107Z') + espelho(caminho('c-parede', 'M84 50H98V176H84Z'));
      oque = 'canal do pistão e parede da camisa';
    } else {
      // O raspador fica na ponta do cilindro: ombro da frente mais aberto, para o lábio passar.
      const parede = aberto ? 'M84 86H98V140H139V168H84Z' : e.tipo === 'raspador' ? 'M84 72H128V86H98V140H139V168H84Z' : 'M84 58H139V86H98V140H139V168H84Z';
      corpo = caminho('c-eixo', 'M142 50H258V176H142Z') + espelho(caminho('c-parede', parede));
      oque = aberto ? 'haste e alojamento aberto do raspador' : e.tipo === 'raspador' ? 'haste e canal do raspador' : 'haste e canal da gaxeta';
    }
    const cotas =
      cota('di', deitada(142, 258, yi), 200, yi - 30, 'middle', ['interno']) +
      cota('de', `M98 ${BASE}V${ye + 6}M302 ${BASE}V${ye + 6}` + deitada(98, 302, ye), 200, ye + 22, 'middle', ['externo'], true) +
      cota('alt', `M304 ${topo}H${xa + 6}M304 ${BASE}H${xa + 6}` + empe(xa, topo, BASE), xa + 11, 108, 'start', ['altura']) +
      (total ? cota('alt2', `M138 ${f.ponta}H78M96 ${BASE}H78` + empe(84, f.ponta, BASE), 73, 88, 'end', ['altura', 'total']) : '');
    return `<svg viewBox="-18 42 444 176" font-size="25" role="img" aria-label="Onde medir: ${oque}, com interno, externo e altura${total ? ' do corpo, e altura total até a ponta do lábio' : ''}.">${corpo}${cotas}</svg>`;
  }

  /* ---------- onde medir, em palavras ---------- */
  function dicas(e) {
    if (e.medida === 'alojamento') {
      const pistao = noPistao(e), nd = semLugar(e);
      return {
        di: nd ? 'Haste ou fundo do canal' : pistao ? 'Fundo do canal' : 'Diâmetro da haste',
        de: nd ? 'Fundo do canal ou camisa' : pistao ? 'Diâmetro da camisa' : e.perfil === 'metal' ? 'Furo do alojamento' : 'Fundo do canal',
        alt: e.perfil === 'metal' ? 'Profundidade' : 'Largura do canal',
      };
    }
    return e.tipo === 'raspador'
      ? { di: 'Sem o lábio', de: 'No corpo', alt: 'Só o corpo', alt2: 'Até a ponta do lábio' }
      : { di: 'Sem os lábios', de: 'Sem os lábios', alt: e.perfil === 'v' ? 'Jogo inteiro montado' : 'De face a face' };
  }
  const legenda = (e) =>
    (e.medida === 'alojamento' && semLugar(e) ? 'Exemplo na haste. No pistão, o canal fica no lado de dentro. ' : '') + 'Sem escala. Mostra só onde medir.';

  /* ---------- campos ---------- */
  const recados = (k) => `<p class="campo-aviso" data-aviso="${k}" hidden></p><p class="campo-erro" data-erro="${k}" hidden></p>`;
  const escolha = (nome, titulo, opcoes, marcado, classe = '') =>
    `<fieldset class="seletor${classe}"><legend>${titulo}</legend>` +
    opcoes.map(([v, t]) => `<label><input type="radio" name="${nome}" value="${v}"${v === marcado ? ' checked' : ''}><span>${t}</span></label>`).join('') + '</fieldset>';
  const texto = (nome, rotulo, max, extra = '', depois = '') =>
    `<div class="campo" data-campo="${nome}"><label for="vd_${nome}">${rotulo}</label><input id="vd_${nome}" name="${nome}" maxlength="${max}" autocomplete="off"${extra}>${depois}${recados(nome)}</div>`;
  const perfis = (tipo) =>
    `<div data-so="${tipo}"><fieldset class="perfis"><legend>Perfil</legend>` +
    [...Object.entries(PERFIS[tipo]).map(([k, [, t]]) => [k, t]), ['outro', 'Outro ou não sei']]
      .map(([k, t]) => `<label><input type="radio" name="perfil_${tipo}" value="${k}"><span>${mini(tipo, k)}${t}</span></label>`).join('') +
    `</fieldset>${recados('perfil_' + tipo)}<div data-livre="${tipo}">${texto('livre_' + tipo, 'Como é o perfil', Itens.TXT.perfil)}</div></div>`;
  const campoMedida = (k) =>
    texto(k, MEDIDAS[k] + (k === 'alt2' ? ' <span class="opc">opcional</span>' : ''), 20, ` inputmode="decimal" enterkeyhint="next"`, `<p class="campo-ajuda" id="vd_${k}-ajuda"></p>`);

  // Ordem do balcão: o que é, referência, perfil, medidas ao lado do desenho com a quantidade; o resto em uma linha.
  const formulario = () =>
    '<div class="campos">' + escolha('tipo', 'O que você precisa?', [['gaxeta', 'Gaxeta<small>Veda o óleo</small>'], ['raspador', 'Raspador<small>Limpa a haste</small>']], 'gaxeta') +
    texto('ref', 'Referência gravada na peça <span class="opc">opcional</span>', Itens.TXT.ref, ' autocapitalize="characters" spellcheck="false" list="vd_ref-lista"', '<datalist id="vd_ref-lista" data-lista="ref"></datalist><p class="campo-ajuda" id="vd_ref-ajuda">Com ela, perfil e medidas são opcionais.</p>') + '</div>' +
    perfis('gaxeta') + perfis('raspador') +
    '<div class="medir"><figure class="corte"><div data-desenho></div><figcaption></figcaption></figure><div class="campos tres">' +
    escolha('un', 'Unidade', [['mm', 'mm'], ['pol', 'pol']], 'mm', ' compacto') + Object.keys(MEDIDAS).map(campoMedida).join('') +
    texto('qtd', 'Quantidade', 6, ' inputmode="numeric" value="1"', '<p class="campo-ajuda" id="vd_qtd-ajuda">Peças</p>') + '</div></div>' +
    '<p class="campo-ajuda" data-guardado role="status"></p><div data-sugestoes role="status"></div>' +
    `<div class="linha"><div data-so="gaxeta">${escolha('aplicacao', 'Onde trabalha', [['haste', 'Haste'], ['pistao', 'Pistão'], ['', 'Não sei']], '', ' compacto')}${recados('aplicacao')}</div>` +
    escolha('medida', 'Você mediu', [['peca', 'A peça'], ['alojamento', 'O alojamento']], 'peca', ' compacto') +
    `<div class="campo" data-campo="material"><label for="vd_material">Material</label><select id="vd_material" name="material"><option value="">Não sei</option>${MATERIAIS.map((m) => `<option>${m}</option>`).join('')}<option value="outro">Outro</option></select></div></div>` +
    `<div data-outro-material>${texto('material_livre', 'Qual material', Itens.TXT.material)}</div>` +
    '<label class="marcar"><input type="checkbox" name="conferir"><span><b>A conferir</b><small>O pedido segue, mas esta peça não vai ao fornecedor como confirmada.</small></span></label>' +
    `<div data-motivo>${texto('duvida', 'O que falta conferir', Itens.TXT.duvida)}</div>`;

  /* ---------- leitura ---------- */
  const val = (form, nome) => {
    const c = form.elements[nome];
    if (!c) return '';
    return c.value !== undefined && c.tagName ? c.value : [...c].find((r) => r.checked)?.value || '';
  };
  function situacao(form) {
    const tipo = val(form, 'tipo') || 'gaxeta';
    return { tipo, perfil: val(form, 'perfil_' + tipo), aplicacao: tipo === 'gaxeta' ? val(form, 'aplicacao') : '', medida: val(form, 'medida') || 'peca', un: val(form, 'un') || 'mm' };
  }
  const usadas = (e) => ['di', 'de', 'alt', ...(e.tipo === 'raspador' && e.medida === 'peca' ? ['alt2'] : [])];
  const numero = (x, casas) => x.toLocaleString('pt-BR', { maximumFractionDigits: casas });

  function analisar(form) {
    const e = situacao(form), erros = [], avisos = [], sugestoes = [], m = {}, n = {};
    const falha = (campo, msg, extra) => erros.push({ campo, texto: msg, ...extra });
    for (const k of usadas(e)) {
      const txt = Itens.limpo(val(form, k), 20);
      if (!txt) continue;
      const r = Itens.lerMedida(txt, e.un);
      if (r.v) {
        m[k] = r.v;
        n[k] = Itens.valor(r.v);
        continue;
      }
      falha(k, r.erro);
      if (e.un === 'mm' && /\//.test(Itens.lerMedida(txt, 'pol').v || '')) sugestoes.push(['un:pol', 'Fração é medida em polegada.', 'Trocar para polegada']);
    }
    if (n.di && n.de && n.di >= n.de) {
      falha('de', 'Precisa ser maior que o interno.');
      if (n.di > n.de) sugestoes.push(['inverter', 'Interno e externo parecem invertidos.', 'Inverter os dois']);
    }
    if (n.alt && n.alt2 && n.alt2 < n.alt) falha('alt2', 'Inclui o lábio: não pode ser menor que a altura.');

    // Pedem conferência, não impedem. Limites: faixas citadas em catálogo (parede de 1,5 mm a 1 pol; haste a partir de 6 mm).
    const mm = e.un === 'pol' ? 25.4 : 1, parede = n.de > n.di ? ((n.de - n.di) / 2) * mm : 0;
    // Sem campo: a pergunta aparece como sugestão; se a pessoa não trocar, a dúvida segue com o item.
    if (e.un === 'mm' && [n.di, n.de].some((x) => x && x < 6)) avisos.push({ campo: '', motivo: 'diâmetro menor que 6 mm' });
    if (e.un === 'pol' && [n.di, n.de].some((x) => x >= 20)) avisos.push({ campo: '', motivo: 'diâmetro de 20 polegadas ou mais' });
    if (e.un === 'mm' && [n.di, n.de].some((x) => x && x < 6)) sugestoes.push(['un:pol', 'Diâmetro menor que 6 mm. Você mediu em polegada?', 'Trocar para polegada']);
    else if (e.un === 'pol' && [n.di, n.de].some((x) => x >= 20)) sugestoes.push(['un:mm', 'Diâmetro de 20 polegadas ou mais. Você mediu em milímetro?', 'Trocar para milímetro']);
    else if (parede && (parede < 1.5 || parede > 25.4)) avisos.push({ campo: 'de', motivo: `parede do anel de ${numero(parede, 1)} mm`, texto: `A parede do anel dá ${numero(parede, 1)} mm. Confira o interno e o externo.` });
    if (e.perfil === 'compacta' && e.aplicacao === 'haste') avisos.push({ campo: 'aplicacao', motivo: 'perfil de pistão com aplicação na haste', texto: 'O perfil escolhido é de pistão e a aplicação é haste.' });

    const mat = val(form, 'material');
    const esp = {
      v: 1, tipo: e.tipo,
      perfil: PERFIS[e.tipo][e.perfil]?.[0] || (e.perfil ? Itens.limpo(val(form, 'livre_' + e.tipo), Itens.TXT.perfil) : ''),
      ref: Itens.limpo(val(form, 'ref'), Itens.TXT.ref),
      material: mat === 'outro' ? Itens.limpo(val(form, 'material_livre'), Itens.TXT.material) : mat,
      aplicacao: e.aplicacao, medida: e.medida, un: e.un,
      di: m.di || '', de: m.de || '', alt: m.alt || '', alt2: m.alt2 || '',
      conferir: form.elements.conferir.checked, duvida: '',
    };
    const falta = [[(e.perfil === 'outro' ? 'livre_' : 'perfil_') + e.tipo, esp.perfil, 'perfil', e.perfil === 'outro' ? 'Escreva como é o perfil.' : 'Escolha o perfil.'], ['di', esp.di, 'interno', 'Falta o interno.'], ['de', esp.de, 'externo', 'Falta o externo.'], ['alt', esp.alt, 'altura', 'Falta a altura.']].filter(([, v]) => !v);
    if (esp.conferir) {
      // Sem motivo escrito, o motivo é o que de fato ficou em branco.
      esp.duvida = Itens.limpo(val(form, 'duvida'), Itens.TXT.duvida) || (!esp.ref && falta.length ? 'falta ' + falta.map((f) => f[2]).join(', ') : '');
      if (!esp.ref && !esp.perfil && !esp.di && !esp.de && !val(form, 'duvida').trim()) falha('duvida', 'Escreva o que você sabe dela: marca, medida aproximada, onde é usada.', { falta: true });
      else if (!esp.duvida) falha('duvida', 'Escreva o que falta conferir.', { falta: true });
    } else if (!esp.ref) {
      // Ficha vazia: um recado só. Começada: cada campo diz o que falta e o primeiro oferece A conferir.
      if (falta.length === 4 && !e.perfil && !erros.length) falha('ref', 'Informe a referência, ou o perfil e as medidas.', { falta: true });
      else falta.filter(([campo]) => !erros.some((x) => x.campo === campo)).forEach(([campo, , , msg], i) => falha(campo, msg, { falta: true, ...(i ? {} : { marcar: 'conferir' }) }));
    }
    const q = val(form, 'qtd').trim(), qtd = Pedidos.qtd(q);
    if (!qtd) falha('qtd', 'Use um número inteiro de 1 a 999999.');
    let item = erros.length ? null : { qtd, esp };
    const geral = item && Itens.erroItem('vedacoes', Itens.montar('vedacoes', item)); // mesma regra que o banco aplica
    if (geral) {
      falha('ref', geral[0].toUpperCase() + geral.slice(1));
      item = null;
    }
    return { item, erros, avisos, sugestoes, efeito: efeito(esp, n, qtd) };
  }
  function ler(form) {
    const { item, erros, avisos, efeito } = analisar(form);
    return { item, erros, avisos, efeito };
  }
  function efeito(esp, n, qtd) {
    if (!esp.ref && !esp.perfil && !esp.di && !esp.de && !esp.alt) return '';
    const i = { qtd: qtd || 1, esp }, pol = esp.un === 'pol', tem = ['di', 'de', 'alt', 'alt2'].filter((k) => n[k]);
    const medidas = tem.map((k) => MEDIDAS[k].toLowerCase() + ' ' + Itens.medida(esp[k]) + (pol ? '"' : '')).join(' × ') + (tem.length && !pol ? ' mm' : '');
    return `<b>${qtd ? esc(Itens.quantidade('vedacoes', i)) + ' · ' : ''}${esc(Itens.nome('vedacoes', i))}</b>${medidas ? `<span>${esc(medidas)}</span>` : ''}` +
      (pol && tem.length ? `<small>Para comparar: ${tem.map((k) => numero(n[k] * 25.4, 3)).join(' × ')} mm</small>` : '');
  }

  /* ---------- tela ---------- */
  const marcar = (form, nome, v) => form.querySelectorAll(`[name="${nome}"]`).forEach((r) => (r.checked = r.value === v));
  function ajustar(form) {
    const e = situacao(form), d = dicas(e), usa = usadas(e), q = (s) => form.querySelector(s);
    form.querySelectorAll('[data-so]').forEach((x) => (x.hidden = x.dataset.so !== e.tipo));
    form.querySelectorAll('[data-livre]').forEach((x) => (x.hidden = val(form, 'perfil_' + x.dataset.livre) !== 'outro'));
    q('[data-outro-material]').hidden = val(form, 'material') !== 'outro';
    q('[data-motivo]').hidden = !form.elements.conferir.checked;
    const caixa = q('[data-desenho]'), chave = [e.tipo, e.perfil, e.aplicacao, e.medida].join('|');
    if (caixa.dataset.chave !== chave) {
      caixa.dataset.chave = chave;
      caixa.innerHTML = desenhar(e);
      q('.corte figcaption').textContent = legenda(e);
      if (letra) letra.observe(q('.corte figcaption'));
      destacar(form, form.ownerDocument.activeElement?.name);
    }
    for (const k of Object.keys(MEDIDAS)) {
      const c = form.elements[k];
      q(`[data-campo="${k}"]`).hidden = !usa.includes(k);
      if (d[k]) q(`#vd_${k}-ajuda`).textContent = d[k];
      c.inputMode = e.un === 'pol' ? 'text' : 'decimal'; // o teclado decimal não tem a barra da fração
      const v = q(`[data-cota="${k}"] .c-valor`), lida = Itens.lerMedida(c.value, e.un).v;
      if (v) v.textContent = lida ? Itens.medida(lida) + (e.un === 'pol' ? '"' : '') : '';
    }
    enquadrar(caixa.querySelector('svg'));
    const total = val(form, 'alt2').trim();
    q('[data-guardado]').textContent = total && !usa.includes('alt2') ? `A altura total ${total} está guardada e volta com Raspador medido na peça.` : '';
  }
  // Uma sugestão por ação. Aparece ao sair do campo; durante a digitação só some.
  function sugerir(form, soTirar) {
    const caixa = form.querySelector('[data-sugestoes]'), vistas = new Set();
    let lista = analisar(form).sugestoes.filter(([acao]) => !vistas.has(acao) && vistas.add(acao));
    if (soTirar) lista = lista.filter(([acao]) => caixa.querySelector(`[data-sugestao="${acao}"]`));
    const html = lista.map(([acao, msg, rotulo]) => `<p class="campo-aviso">${esc(msg)} <button type="button" class="link" data-sugestao="${acao}">${esc(rotulo)}</button></p>`).join('');
    if (caixa.innerHTML !== html) caixa.innerHTML = html;
  }
  const destacar = (form, k) => form.querySelectorAll('[data-cota]').forEach((g) => g.classList.toggle('ativa', g.dataset.cota === k));

  function ligar(form, api) {
    // A bancada chama ajustar() a cada mudança; aqui ficam só as sugestões, o foco e os toques no desenho.
    form.addEventListener('input', () => sugerir(form, true));
    // Um aviso que entra no meio do clique empurra a tela e o clique se perde: espera o clique terminar.
    const doc = form.ownerDocument;
    let apertado = false, espera = false;
    const soltar = () => {
      apertado = false;
      if (espera) sugerir(form);
      espera = false;
    };
    doc.addEventListener('pointerdown', () => (apertado = true));
    doc.addEventListener('pointerup', () => setTimeout(soltar, 350)); // arrastou para fora: não há clique
    for (const t of ['click', 'pointercancel']) doc.addEventListener(t, soltar);
    form.addEventListener('change', () => (apertado ? (espera = true) : sugerir(form)));
    form.addEventListener('focusin', (ev) => destacar(form, ev.target.name));
    form.addEventListener('focusout', () => destacar(form, ''));
    form.addEventListener('click', (ev) => {
      const el = form.elements, acao = ev.target.closest('[data-sugestao]')?.dataset.sugestao, tocada = ev.target.closest('[data-cota]');
      if (tocada) return el[tocada.dataset.cota].focus();
      if (!acao) return;
      if (acao === 'inverter') {
        [el.di.value, el.de.value] = [el.de.value, el.di.value];
        el.di.focus();
      } else {
        marcar(form, 'un', acao.slice(3));
        form.querySelector('[name="un"]:checked').focus();
      }
      sugerir(form);
      api.mudou();
    });
    ajustar(form);
  }

  function limpar(form) {
    const el = form.elements;
    for (const k of ['ref', 'livre_gaxeta', 'livre_raspador', 'material', 'material_livre', 'duvida', ...Object.keys(MEDIDAS)]) el[k].value = '';
    for (const k of ['perfil_gaxeta', 'perfil_raspador', 'aplicacao']) marcar(form, k, '');
    el.conferir.checked = false;
    el.qtd.value = '1';
    ajustar(form);
    sugerir(form);
  }
  // Depois de adicionar: ficam o tipo, a unidade e o que foi medido. O resto começa em branco.
  function depois(form) {
    limpar(form);
    return 'ref';
  }
  // Rascunho: além de repor os valores, volta a deixar sem marca o perfil que não estava escolhido.
  function repor(form, o) {
    for (const c of form.elements) {
      if (c.type === 'radio') {
        if (c.name in o || c.name.startsWith('perfil_')) c.checked = c.value === o[c.name];
      } else if (c.type === 'checkbox') c.checked = !!o[c.name];
      else if (c.name && c.name in o) c.value = String(o[c.name] ?? '');
    }
  }
  function preencher(form, item) {
    const e = item.esp || {}, el = form.elements, tipo = PERFIS[e.tipo] ? e.tipo : 'gaxeta';
    const igual = (a, b) => Itens.limpo(a).toUpperCase() === Itens.limpo(b).toUpperCase();
    limpar(form);
    marcar(form, 'tipo', tipo);
    const k = Object.entries(PERFIS[tipo]).find(([, [v]]) => igual(v, e.perfil))?.[0] || (e.perfil ? 'outro' : '');
    marcar(form, 'perfil_' + tipo, k);
    el['livre_' + tipo].value = k === 'outro' ? e.perfil : '';
    marcar(form, 'aplicacao', ['haste', 'pistao'].includes(e.aplicacao) ? e.aplicacao : '');
    marcar(form, 'medida', e.medida === 'alojamento' ? 'alojamento' : 'peca');
    marcar(form, 'un', e.un === 'pol' ? 'pol' : 'mm');
    for (const m of Object.keys(MEDIDAS)) el[m].value = Itens.medida(e[m]);
    const mat = MATERIAIS.find((x) => igual(x, e.material));
    el.material.value = mat || (e.material ? 'outro' : '');
    el.material_livre.value = mat ? '' : e.material || '';
    el.ref.value = e.ref || '';
    el.qtd.value = item.qtd || 1;
    el.conferir.checked = !!e.conferir;
    el.duvida.value = e.duvida || '';
    ajustar(form);
    sugerir(form);
  }

  return Bancada(A, {
    categoria: 'vedacoes', secao: 'vedacoes', titulo: 'Gaxetas e raspadores',
    novo: 'Nova peça', efeitoVazio: 'Informe a referência, ou o perfil e as medidas.', lembrar: ['ref'],
    rotuloAdicionar: (form) => 'Adicionar ' + situacao(form).tipo,
    formulario, ligar, ler, preencher, limpar, repor, ajustar, depois,
  });
};
