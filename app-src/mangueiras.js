'use strict';
/* Aba Mangueiras: metro cortado ou mangueira montada com terminais.
   Não há catálogo de mangueiras no app: o pedido é manual e estruturado. O que a tela reconhece
   (traço da bitola, código da caixinha do terminal) vira aviso para conferir, nunca aprovação técnica.
   Bitola em traço: 1/16 de polegada por traço, pelo diâmetro interno. SAE 100R5 e R14 usam outra
   conta (tubo externo) e por isso ficam sem conversão. */
window.Mangueiras = (A) => {
  const { campo, escolha } = Bancada;
  const esc = A.esc;
  // Traços de mangueira que aparecem na tabela de terminais da empresa (catalogo.js).
  const BITOLAS = [4, 6, 8, 10, 12, 16, 20, 24, 32];
  const NORMAS = ['SAE 100R1AT', 'SAE 100R2AT', 'SAE 100R12', 'SAE 100R13', 'SAE 100R15', 'EN 853 1SN', 'EN 853 2SN', 'EN 856 4SP', 'EN 856 4SH', 'EN 857 1SC', 'EN 857 2SC'];
  const mdc = (a, b) => (b ? mdc(b, a % b) : a);
  const doisDig = (n) => String(n).padStart(2, '0');
  // 20 -> 1 1/4"
  function polegada(traco) {
    const i = Math.floor(traco / 16),
      r = traco % 16,
      g = mdc(r, 16);
    return [i || '', r ? r / g + '/' + 16 / g : ''].filter(Boolean).join(' ') + '"';
  }
  const FORA_DA_REGRA = /R\s*(5|14)(?!\d)/i;

  /* Devolve o texto padronizado e, quando dá para saber sem dúvida, o traço. */
  function lerBitola(txt, familia = '') {
    const s = Itens.limpo(txt, 20).replace(/[”″“]|''/g, '"');
    if (!s) return { texto: '' };
    const fora = FORA_DA_REGRA.test(familia);
    let m = s.match(/^(?:(\d{1,2})[ .-]\s?)?(\d{1,2})\/(\d{1,2})\s?(?:"|pol\.?)?$/i);
    if (m) {
      const [i, a, b] = [Number(m[1] || 0), Number(m[2]), Number(m[3])];
      if (!a || !b || a >= b) return { texto: s, erro: 'Fração inválida. Exemplo: 1/2 ou 1 1/4.' };
      const traco = ((i * b + a) * 16) / b, texto = (i ? i + ' ' : '') + a + '/' + b + '"';
      if (![2, 4, 8, 16, 32].includes(b)) return { texto, traco: null, motivo: `bitola ${texto} fora do comum`, duvida: `${texto} não é uma fração comum em mangueira. Confira a bitola.` };
      return { texto, traco: !fora && Number.isInteger(traco) ? traco : null };
    }
    if ((m = s.match(/^(\d{1,2})\s?(?:"|pol\.?)$/i)) && Number(m[1])) return { texto: Number(m[1]) + '"', traco: fora ? null : Number(m[1]) * 16 };
    if ((m = s.match(/^(?:-|#|tra[cç]o\s?)\s?(\d{1,2})$/i)) && Number(m[1])) return { texto: '-' + doisDig(Number(m[1])), traco: fora ? null : Number(m[1]) };
    if ((m = s.match(/^(\d{1,2})$/)) && Number(m[1])) {
      const n = Number(m[1]);
      return { texto: s, traco: null, duvida: `Só o número ${s} pode ser traço, polegada ou milímetro. Escreva ${n > 2 ? polegada(n) : n + '"'}, -${doisDig(n)} ou DN ${n}.` };
    }
    return { texto: s, traco: null };
  }

  /* Terminal digitado pelo código da caixinha ou do fornecedor. Texto livre também vale. */
  function lerLado(txt) {
    const bruto = Itens.limpo(txt, 60);
    if (!bruto) return { texto: '' };
    const r = window.CATALOGO.convert(bruto.replace(/\s*\([^)]*\)$/, ''));
    if (!r || r.err) return { texto: bruto, livre: true, curva: /(^|\D)(45|90)(\D|$)|curv|cotovelo|joelho/i.test(bruto), motivo: /^(MSP|FJ|MJ|FP|MM|FA|OL|FM|SP|FB|MN|FL)\s?(45|90)?\s?\d/i.test(bruto) ? r?.err || '' : '' };
    if (r.forn.startsWith('2')) return { texto: bruto, adaptador: r };
    const [, , mang] = r.forn.match(/-(\d{2})-(\d{2})/);
    return { texto: `${r.nosso} (${r.forn})`.slice(0, 60), r, traco: Number(mang), curva: !r.forn.startsWith('100') };
  }
  const LADO = { lado_a: 'lado A', lado_b: 'lado B' };
  function avisoLado(nome, l, bit) {
    if (l.adaptador) return { campo: nome, motivo: `${l.adaptador.nosso} do ${LADO[nome]} é adaptador`, texto: `${l.adaptador.nosso} é um adaptador, não um terminal de mangueira. Confira o código.` };
    if (l.livre) return { campo: nome, tipo: 'info', texto: (l.motivo ? l.motivo + ' ' : 'Código fora da tabela de terminais. ') + 'Vai no pedido como você digitou.' };
    const mang = `mangueira ${polegada(l.traco)} (traço ${doisDig(l.traco)})`;
    if (bit.traco && bit.traco !== l.traco) return { campo: nome, motivo: `${LADO[nome]}: ${l.r.nosso} é para ${polegada(l.traco)} e a bitola é ${bit.texto}`, texto: `${l.r.nosso} é para ${mang} e a bitola digitada é ${bit.texto}.` };
    if (!l.r.noCatalogo) return { campo: nome, motivo: `${l.r.forn} do ${LADO[nome]} fora do catálogo`, texto: `${l.r.forn} não aparece no catálogo de terminais. Confira a medida.` };
    return { campo: nome, tipo: 'info', texto: `${l.r.forn}: ${l.r.desc}, para ${mang}.` };
  }

  /* Onde medir a mangueira montada: ponta reta, até a ponta; terminal curvo, até a linha de centro da vedação
     (guias "How to Order Hydraulic Hose Assembly" e "Hose Selection and Assembly", da Applied). Sem escala. */
  function desenho(curvaA, curvaB) {
    const ponta = (curva, lado) => {
      const g = curva
        ? '<path class="c-peca2" d="M88 34H58Q38 34 38 54V70H54V58Q54 50 62 50H88Z"/><path class="c-peca" d="M32 70H60V88H32Z"/><path class="c-eixo" d="M46 22V98"/>'
        : '<path class="c-peca2" d="M88 34H56V50H88Z"/><path class="c-peca" d="M36 28H56V56H36Z"/>';
      return lado ? `<g transform="matrix(-1 0 0 1 360 0)">${g}</g>` : g;
    };
    const x1 = curvaA ? 46 : 36,
      x2 = 360 - (curvaB ? 46 : 36);
    return (
      `<svg viewBox="0 0 360 104" role="img" aria-label="Onde medir o comprimento total: do lado A, ${curvaA ? 'da linha de centro da vedação' : 'da ponta'}; até o lado B, ${curvaB ? 'na linha de centro da vedação' : 'na ponta'}.">` +
      ponta(curvaA) + ponta(curvaB, true) +
      `<path class="c-parede" d="M88 32H272V52H88Z"/><g class="c-cota"><path class="c-linha" d="M${x1} 6V26M${x2} 6V26M${x1} 13H${x2}M${x1 + 7} 9L${x1} 13L${x1 + 7} 17M${x2 - 7} 9L${x2} 13L${x2 - 7} 17"/>` +
      `<text x="180" y="76" text-anchor="middle" font-size="15">comprimento total</text><text x="${curvaA ? 78 : 46}" y="${curvaA ? 86 : 76}" text-anchor="middle" font-size="15">A</text><text x="${curvaB ? 282 : 314}" y="${curvaB ? 86 : 76}" text-anchor="middle" font-size="15">B</text></g></svg>` +
      '<figcaption>Sem escala. Mostra só onde medir.</figcaption>'
    );
  }

  // Motivos que a própria tela sabe dizer; saem do texto quando o item volta para a ficha.
  const FALTA = { ref: 'referência e norma não informadas', bitola: 'bitola não informada', lado_a: 'terminal do lado A não informado', lado_b: 'terminal do lado B não informado' };
  const semFaltas = (t) =>
    String(t || '')
      .split('; ')
      .filter((p) => !Object.values(FALTA).includes(p))
      .join('; ');

  const el = (form, n) => form.elements[n];
  const val = (form, n, max = 60) => Itens.limpo(el(form, n).value, max);
  const montada = (form) => el(form, 'forma').value === 'montada';
  const marcar = (form, nome, v) => form.querySelectorAll(`[name="${nome}"]`).forEach((r) => (r.checked = r.value === v));

  return Bancada(A, {
    categoria: 'mangueiras',
    secao: 'mangueiras',
    titulo: 'Mangueiras',
    ajuda: 'Metro cortado ou mangueira montada com terminais.',
    novo: 'Nova mangueira',
    nomePedido: 'Pedido de mangueiras',
    efeitoVazio: 'Informe comprimento e quantidade para ver o total.',
    lembrar: ['ref', 'familia', 'aplicacao'],
    sugestoes: { familia: NORMAS },
    formulario: () => `
      ${escolha({ nome: 'forma', rotulo: 'O que você precisa?', id: 'mg-forma', opcoes: [['corte', 'Metro cortado', 'Só a mangueira'], ['montada', 'Mangueira montada', 'Com terminais A e B']] })}
      <div class="campos">
        ${campo({ nome: 'ref', id: 'mg-ref', rotulo: 'Referência', max: 40, lista: true, ajuda: 'Código da mangueira ou do fornecedor.' })}
        ${campo({ nome: 'familia', id: 'mg-familia', rotulo: 'Norma ou família', max: 40, lista: true, ajuda: 'Exemplo: SAE 100R2AT. Basta um dos dois.' })}
        <div class="campo largo" data-campo="bitola"><label for="mg-bitola">Bitola</label>
          <div class="campo-linha"><input id="mg-bitola" name="bitola" type="text" maxlength="20" autocomplete="off" autocapitalize="off" spellcheck="false">
          <div class="chips atalhos" role="group" aria-label="Bitolas comuns">${BITOLAS.map((t) => `<button type="button" data-bitola="${esc(polegada(t))}" aria-pressed="false">${esc(polegada(t))}</button>`).join('')}</div></div>
          <p class="campo-ajuda" id="mg-bitola-ajuda">Em polegada (1/2) ou em traço (-08).</p>
          <p class="campo-aviso" data-aviso="bitola" hidden></p><p class="campo-erro" data-erro="bitola" hidden></p></div>
        <div class="campo" data-campo="comp"><label for="mg-comp" data-rotulo-comp>Comprimento de cada corte</label>
          <div class="campo-caixa"><input id="mg-comp" name="comp" type="text" inputmode="decimal" maxlength="12" autocomplete="off"><div class="seletor compacto un" role="radiogroup" aria-label="Unidade do comprimento"><label><input type="radio" name="un" id="mg-un-m" value="m" checked><span>m</span></label><label><input type="radio" name="un" id="mg-un-mm" value="mm"><span>mm</span></label></div></div>
          <p class="campo-ajuda" id="mg-comp-ajuda"></p><p class="campo-aviso" data-aviso="comp" hidden></p><p class="campo-erro" data-erro="comp" hidden></p></div>
        ${campo({ nome: 'qtd', id: 'mg-qtd', rotulo: 'Quantidade', max: 6, modo: 'numeric', valor: '1', passo: true })}
      </div>
      <div class="campos" data-so-montada hidden>
        ${campo({ nome: 'lado_a', id: 'mg-lado-a', rotulo: 'Terminal do lado A', max: 60, ajuda: 'Código da caixinha. Exemplo: FJ 08-08' })}
        ${campo({ nome: 'lado_b', id: 'mg-lado-b', rotulo: 'Terminal do lado B', max: 60, ajuda: 'Se não souber o código, descreva o terminal.' })}
        ${campo({ nome: 'angulo', id: 'mg-angulo', rotulo: 'Orientação entre as curvas', opcional: true, max: 3, modo: 'numeric', classe: 'largo', un: '<span class="un">graus</span>', ajuda: 'De 0 a 359, no sentido horário, olhando pelo lado A.' })}
      </div>
      <figure class="corte montada-medir" data-so-montada data-medir hidden></figure>
      <div class="campos">
        ${campo({ nome: 'aplicacao', id: 'mg-aplicacao', rotulo: 'Máquina ou aplicação', opcional: true, max: 60, lista: true })}
        <label class="marcar"><input type="checkbox" name="conferir" id="mg-conferir"><span><b>A conferir</b><small>Falta confirmar algo antes da compra.</small></span></label>
      </div>
      <div data-so-conferir hidden>${campo({ nome: 'duvida', id: 'mg-duvida', rotulo: 'O que falta conferir', max: 120 })}</div>`,

    ligar(form, api) {
      form.querySelector('.atalhos').addEventListener('click', (e) => {
        const b = e.target.closest('[data-bitola]');
        if (!b) return;
        el(form, 'bitola').value = b.dataset.bitola;
        api.mudou();
        el(form, 'comp').focus();
      });
    },
    ajustar(form) {
      const m = montada(form),
        mm = el(form, 'un').value === 'mm',
        bit = lerBitola(el(form, 'bitola').value).texto;
      form.querySelectorAll('[data-so-montada]').forEach((x) => (x.hidden = !m));
      form.querySelector('[data-so-conferir]').hidden = !el(form, 'conferir').checked;
      const pontas = ['lado_a', 'lado_b'].map((n) => !!(m && lerLado(el(form, n).value).curva)),
        fig = form.querySelector('[data-medir]'),
        chave = pontas.join();
      form.querySelector('[data-campo="angulo"]').hidden = !pontas.every(Boolean);
      if (m && fig.dataset.chave !== chave) {
        fig.dataset.chave = chave;
        fig.innerHTML = desenho(...pontas);
      }
      form.querySelector('[data-rotulo-comp]').textContent = m ? 'Comprimento total' : 'Comprimento de cada corte';
      form.querySelector('#mg-comp-ajuda').textContent = (m ? (pontas.some(Boolean) ? 'No terminal curvo, meça até a linha de centro da vedação. ' : 'De ponta a ponta, com os terminais. ') : '') + (mm ? 'Número inteiro. Exemplo: 1500' : 'Use vírgula. Exemplo: 1,50');
      el(form, 'comp').inputMode = mm ? 'numeric' : 'decimal';
      form.querySelector('[for="mg-qtd"]').textContent = m ? 'Quantidade de peças' : 'Quantidade de cortes';
      form.querySelectorAll('[data-bitola]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.bitola === bit)));
    },
    ler(form) {
      const erros = [],
        avisos = [],
        m = montada(form),
        conferir = el(form, 'conferir').checked,
        ref = val(form, 'ref', 40),
        familia = val(form, 'familia', 40),
        bit = lerBitola(el(form, 'bitola').value, familia + ' ' + ref),
        un = el(form, 'un').value,
        comp = Itens.lerComprimento(el(form, 'comp').value, un),
        qtdTxt = val(form, 'qtd', 12),
        qtd = Pedidos.qtd(qtdTxt),
        a = m ? lerLado(el(form, 'lado_a').value) : { texto: '' },
        b = m ? lerLado(el(form, 'lado_b').value) : { texto: '' },
        curvas = m && a.curva && b.curva, // orientação só existe entre duas curvas
        angulo = m ? val(form, 'angulo', 3) : '';
      if (!ref && !familia && !conferir) erros.push({ campo: 'ref', falta: true, marcar: 'conferir', texto: 'Informe a referência ou a norma, ou marque A conferir.' });
      if (bit.erro) erros.push({ campo: 'bitola', texto: bit.erro });
      else if (!bit.texto && !conferir) erros.push({ campo: 'bitola', falta: true, marcar: 'conferir', texto: 'Informe a bitola ou marque A conferir.' });
      if (bit.duvida) avisos.push({ campo: 'bitola', motivo: bit.motivo || `bitola escrita só como ${bit.texto}`, texto: bit.duvida });
      else if (bit.traco) avisos.push({ campo: 'bitola', tipo: 'info', texto: bit.texto.startsWith('-') ? `Traço ${doisDig(bit.traco)} é ${polegada(bit.traco)}` : `${bit.texto} é traço ${doisDig(bit.traco)}` });
      if (comp.erro) erros.push({ campo: 'comp', falta: !val(form, 'comp'), texto: comp.erro });
      else if (un === 'm' && comp.mm >= 100000) avisos.push({ campo: 'comp', motivo: `${Itens.metros(comp.mm)} em cada ${m ? 'peça' : 'corte'}`, texto: `São ${Itens.metros(comp.mm)} em cada ${m ? 'peça' : 'corte'}. Se a medida está em milímetros, troque a unidade.` });
      if (!qtd) erros.push({ campo: 'qtd', falta: !qtdTxt, texto: 'Use uma quantidade inteira de 1 a 999999.' });
      if (m) {
        for (const [nome, l, letra] of [['lado_a', a, 'A'], ['lado_b', b, 'B']]) {
          if (l.texto) avisos.push(avisoLado(nome, l, bit));
          else if (!conferir) erros.push({ campo: nome, falta: true, marcar: 'conferir', texto: `Informe o terminal do lado ${letra} ou marque A conferir.` });
        }
        if (angulo && curvas && !(/^\d{1,3}$/.test(angulo) && Number(angulo) <= 359)) erros.push({ campo: 'angulo', texto: 'Use graus inteiros de 0 a 359.' });
        else if (!angulo && curvas) avisos.push({ campo: 'angulo', motivo: 'orientação entre as curvas não informada', texto: 'Os dois terminais são curvos. Informe a orientação.' });
      }
      const faltas = conferir ? [!ref && !familia && FALTA.ref, !bit.texto && FALTA.bitola, m && !a.texto && FALTA.lado_a, m && !b.texto && FALTA.lado_b].filter(Boolean) : [],
        escrita = conferir ? val(form, 'duvida', 120) : '';
      // Sem referência nem norma, quem compra só tem o que a pessoa escrever.
      if (conferir && !escrita && !ref && !familia) erros.push({ campo: 'duvida', falta: true, texto: 'Escreva o que você sabe dela: marca, cor, onde é usada.' });
      else if (conferir && !escrita && !faltas.length) erros.push({ campo: 'duvida', falta: true, texto: 'Escreva o que precisa ser conferido.' });
      let efeito = '';
      if (comp.mm && qtd) {
        const [cada, total] = Itens.quantidade('mangueiras', { qtd, esp: { forma: m ? 'montada' : 'corte', comp_mm: comp.mm } }).split(' · ');
        efeito = `<b>${esc(cada)}</b><span>${esc(total)}</span>`;
      } else if (comp.mm) efeito = `<b>${m ? 'Peças' : 'Cortes'} de ${esc(Itens.metros(comp.mm))}</b><span>falta a quantidade</span>`;
      if (erros.length) return { item: null, erros, avisos, efeito };
      const esp = {
        v: 1,
        forma: m ? 'montada' : 'corte',
        ref,
        familia,
        bitola: bit.texto,
        comp_mm: comp.mm,
        lado_a: a.texto,
        lado_b: b.texto,
        aplicacao: val(form, 'aplicacao', 60),
        conferir,
        duvida: [escrita, ...faltas].filter(Boolean).join('; ').slice(0, 120),
      };
      if (angulo && curvas) esp.angulo = Number(angulo);
      return { item: { qtd, esp }, erros, avisos, efeito };
    },
    preencher(form, item) {
      const e = item.esp;
      marcar(form, 'forma', e.forma);
      for (const k of ['ref', 'familia', 'bitola', 'lado_a', 'lado_b', 'aplicacao']) el(form, k).value = e[k] || '';
      marcar(form, 'un', 'm');
      el(form, 'comp').value = Itens.metros(e.comp_mm).replace(' m', '');
      el(form, 'qtd').value = item.qtd;
      el(form, 'angulo').value = e.angulo ?? '';
      el(form, 'conferir').checked = !!e.conferir;
      el(form, 'duvida').value = semFaltas(e.duvida);
    },
    limpar(form) {
      marcar(form, 'forma', 'corte');
      for (const k of ['ref', 'familia', 'bitola', 'comp', 'lado_a', 'lado_b', 'angulo', 'aplicacao', 'duvida']) el(form, k).value = '';
      marcar(form, 'un', 'm');
      el(form, 'qtd').value = '1';
      el(form, 'conferir').checked = false;
    },
    // Outra medida da mesma mangueira: só comprimento e quantidade mudam. "A conferir" fica se ainda falta algo.
    depois(form) {
      const falta = !val(form, 'bitola') || (montada(form) && !(val(form, 'lado_a') && val(form, 'lado_b')));
      el(form, 'comp').value = '';
      el(form, 'qtd').value = '1';
      if (!falta) {
        el(form, 'conferir').checked = false;
        el(form, 'duvida').value = '';
      }
      return 'comp';
    },
  });
};
