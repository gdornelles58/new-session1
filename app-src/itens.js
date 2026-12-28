'use strict';
/* Contrato dos itens de pedido: categorias, medidas exatas, identidade para somar compras e textos.
   Todo item guarda forn (até 40), desc (até 200) e qtd inteira, como as versões anteriores.
   Mangueiras e vedações guardam também esp, com a especificação completa.
   Regras: comprimento é inteiro em milímetros; medida de vedação é o texto digitado, normalizado, com a unidade.
   Nada é convertido de unidade nem somado entre especificações diferentes. */
window.Itens = (() => {
  const CATEGORIAS = {
    terminais: { k: 'term', nome: 'Terminais', titulo: 'TERMINAIS' },
    engates: { k: 'eng', nome: 'Engates / Pinos', titulo: 'ENGATES / PINOS' },
    mangueiras: { k: 'mang', nome: 'Mangueiras', titulo: 'MANGUEIRAS' },
    vedacoes: { k: 'rep', nome: 'Gaxetas e raspadores', titulo: 'GAXETAS E RASPADORES' },
  };
  const nomeCategoria = (c) => CATEGORIAS[c]?.nome || String(c || 'Outros');
  // Tira quebras, controles, marcas invisíveis e inversão de leitura; não corta um caractere ao meio.
  const limpo = (v, max = 200) =>
    String(v ?? '')
      .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
      .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '')
      .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ')
      .normalize('NFC')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max)
      .replace(/[\ud800-\udbff]$/, '')
      .trim();
  const norma = (v) => limpo(v).toUpperCase();
  const plural = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);

  /* ---------- comprimento: texto -> milímetros inteiros, sem conta com ponto flutuante ---------- */
  function lerComprimento(txt, un = 'm') {
    const s = limpo(txt, 20);
    if (!s) return { erro: 'Informe o comprimento.' };
    if (un === 'mm') {
      if (!/^\d{1,7}$/.test(s)) return { erro: 'Use milímetros inteiros, por exemplo 850.' };
      return Number(s) > 0 ? { mm: Number(s) } : { erro: 'O comprimento precisa ser maior que zero.' };
    }
    if (/^\d{1,3}(\.\d{3})+$/.test(s))
      return { erro: 'Use vírgula nos decimais: 1,5 para um metro e meio ou 1500 para mil e quinhentos metros.' };
    const m = s.match(/^(\d{1,4})(?:[.,](\d{1,3}))?$/);
    if (!m) return { erro: 'Use metros com até três decimais, por exemplo 1,50.' };
    const mm = Number(m[1]) * 1000 + Number((m[2] || '').padEnd(3, '0'));
    return mm > 0 ? { mm } : { erro: 'O comprimento precisa ser maior que zero.' };
  }
  // 1500 -> "1,50 m"; 1505 -> "1,505 m"
  function metros(mm) {
    const n = BigInt(mm),
      int = String(n / 1000n),
      dec = String(n % 1000n).padStart(3, '0');
    return int + ',' + (dec.endsWith('0') ? dec.slice(0, 2) : dec) + ' m';
  }

  /* ---------- medida de vedação: mm decimal ou polegada (decimal ou fração) ---------- */
  function lerMedida(txt, un = 'mm') {
    const s = limpo(txt, 20).replace(/["”″]/g, '').trim();
    if (!s) return { erro: 'Informe a medida.' };
    if (un === 'pol') {
      const f = s.match(/^(?:(\d{1,3})[ .-])?(\d{1,3})\/(\d{1,3})$/);
      if (f) {
        const [, i, a, b] = f;
        if (!Number(b) || !Number(a) || Number(a) >= Number(b)) return { erro: 'Fração inválida. Exemplo: 2 1/2.' };
        return { v: (i && Number(i) ? Number(i) + ' ' : '') + Number(a) + '/' + Number(b) };
      }
    }
    if (un !== 'pol' && /^\d{1,3}\.\d{3}$/.test(s))
      return { erro: 'Use vírgula nos decimais: 1,25 para um milímetro e um quarto ou 1250 para mil duzentos e cinquenta.' };
    const casas = un === 'pol' ? 4 : 3,
      m = s.match(/^(\d{1,4})(?:[.,](\d+))?$/);
    if (!m || (m[2] || '').length > casas)
      return { erro: un === 'pol' ? 'Use polegadas, por exemplo 2 1/2 ou 2,5.' : 'Use milímetros, por exemplo 50 ou 50,8.' };
    const dec = (m[2] || '').replace(/0+$/, ''),
      v = Number(m[1]) + (dec ? '.' + dec : '');
    return Number(v) > 0 ? { v } : { erro: 'A medida precisa ser maior que zero.' };
  }
  // Fração exata [numerador, denominador] reduzida: 2 1/2 e 2.5 são a mesma medida em polegadas.
  function razao(v) {
    const mdc = (a, b) => (b ? mdc(b, a % b) : a);
    let a, b;
    const f = String(v).match(/^(?:(\d+) )?(\d+)\/(\d+)$/);
    if (f) [a, b] = [Number(f[1] || 0) * Number(f[3]) + Number(f[2]), Number(f[3])];
    else {
      const [i, d = ''] = String(v).split('.');
      [a, b] = [Number(i + d), 10 ** d.length];
    }
    const g = mdc(a, b) || 1;
    return a / g + '/' + b / g;
  }
  const valor = (v) => Number(razao(v).split('/')[0]) / Number(razao(v).split('/')[1]);
  // A medida está escrita como lerMedida escreve? (a mesma regra de medida_valor no banco)
  function medidaOk(v, un) {
    if (typeof v !== 'string') return false;
    if (/^(0|[1-9]\d{0,3})(\.\d*[1-9])?$/.test(v)) return (v.split('.')[1] || '').length <= (un === 'pol' ? 4 : 3) && Number(v) > 0;
    const f = un === 'pol' && v.match(/^(?:[1-9]\d{0,2} )?([1-9]\d{0,2})\/([1-9]\d{0,2})$/);
    return !!f && Number(f[1]) < Number(f[2]);
  }
  const medida = (v) => String(v ?? '').replace('.', ',');

  /* ---------- identidade: só soma o que é exatamente a mesma compra ---------- */
  function chave(cat, i) {
    const e = i.esp || {};
    if (cat === 'mangueiras' && i.esp)
      return JSON.stringify([
        cat, e.forma, norma(e.ref), norma(e.familia), norma(e.bitola), Number(e.comp_mm), norma(e.lado_a), norma(e.lado_b),
        e.angulo ?? '', norma(e.aplicacao), !!e.conferir, norma(e.duvida),
      ]);
    if (cat === 'vedacoes' && i.esp)
      return JSON.stringify([
        cat, e.tipo, norma(e.perfil), norma(e.ref), norma(e.material), norma(e.aplicacao), e.medida, e.un,
        ...['di', 'de', 'alt', 'alt2'].map((k) => (e[k] ? razao(e[k]) : '')), !!e.conferir, norma(e.duvida),
      ]);
    // Engates: a mesma Ref. existe em produtos diferentes. Sem o código, a descrição separa.
    if (cat === 'terminais' || cat === 'engates' || !cat) return JSON.stringify([cat, i.forn, i.cod || (cat === 'engates' && i.desc) || '']);
    const { qtd, ...resto } = i; // categoria desconhecida: nunca junta itens que diferem em algo
    return JSON.stringify([cat, resto]);
  }
  const conferir = (i) => !!i?.esp?.conferir;

  /* ---------- descrições ---------- */
  const TIPO = { gaxeta: 'Gaxeta', raspador: 'Raspador' };
  const APLIC = { haste: 'haste', pistao: 'pistão' };
  function nome(cat, i) {
    const e = i.esp;
    if (cat === 'mangueiras' && e)
      return ['Mangueira' + (e.forma === 'montada' ? ' montada' : ''), e.familia, e.bitola, e.ref && 'ref. ' + e.ref].filter(Boolean).join(' ');
    if (cat === 'vedacoes' && e)
      return [TIPO[e.tipo] || 'Vedação', e.perfil && 'perfil ' + e.perfil, e.ref && 'ref. ' + e.ref].filter(Boolean).join(', ');
    return i.forn;
  }
  // Uma linha de lista: quantidade, comprimento e nome, sempre com o que diferencia a peça.
  function curto(cat, i) {
    if (cat === 'mangueiras' && i.esp?.comp_mm) return i.qtd + ' × ' + metros(i.esp.comp_mm) + ' de ' + nome(cat, i).replace(/^Mangueira/, 'mangueira');
    const t = cat === 'engates' ? i.desc || i.forn : nome(cat, i);
    return i.qtd + ' × ' + (t.length > 90 ? t.slice(0, 88).trimEnd() + '…' : t);
  }
  function detalhe(cat, i) {
    const e = i.esp;
    if (cat === 'mangueiras' && e) {
      if (e.forma !== 'montada') return e.aplicacao || '';
      return ['lado A: ' + (e.lado_a || 'não informado'), 'lado B: ' + (e.lado_b || 'não informado'), e.angulo != null ? 'orientação ' + e.angulo + '°, sentido horário visto do lado A' : '', e.aplicacao].filter(Boolean).join(' · ');
    }
    if (cat === 'vedacoes' && e) {
      const un = e.un === 'pol' ? '"' : ' mm';
      const m = [e.di && 'interno ' + medida(e.di) + un, e.de && 'externo ' + medida(e.de) + un, e.alt && 'altura ' + medida(e.alt) + un, e.alt2 && 'altura total ' + medida(e.alt2) + un].filter(Boolean);
      return [m.join(' × '), m.length ? (e.medida === 'alojamento' ? 'medidas do alojamento' : 'medidas da peça') : '', e.material, APLIC[e.aplicacao] || e.aplicacao].filter(Boolean).join(' · ');
    }
    return i.desc || '';
  }
  function quantidade(cat, i) {
    const q = Number(i.qtd), e = i.esp;
    if (cat === 'mangueiras' && Number.isInteger(e?.comp_mm))
      return plural(q, e.forma === 'montada' ? 'peça' : 'corte', e.forma === 'montada' ? 'peças' : 'cortes') + ' de ' + metros(e.comp_mm) + ' · total ' + metros(BigInt(q) * BigInt(e.comp_mm));
    if (cat === 'vedacoes') return plural(q, 'peça', 'peças');
    return plural(q, 'unidade', 'unidades');
  }
  // HTML para a tela: "1,50 m" e "R2AT-08" não se partem no fim da linha. Os caracteres são os mesmos do texto copiado.
  const tela = (s) =>
    String(s ?? '')
      .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
      .replace(/\d[\d.,/]*(?:&quot;)? (?:mm?|un\.|peças?|cortes?|itens|item)(?![\wÀ-ú])|[\w/().]+-[\w/().-]+/g, (t) => (/\d/.test(t) ? '<span class="nq">' + t + '</span>' : t));
  const aviso = (i) => (conferir(i) ? 'A CONFERIR' + (i.esp.duvida ? ': ' + i.esp.duvida : '') : '');
  // Uma linha completa para copiar, enviar e exportar.
  function linha(cat, i) {
    if (i.esp && (cat === 'mangueiras' || cat === 'vedacoes')) {
      const a = aviso(i);
      return (a ? '[' + a + '] ' : '') + [nome(cat, i), detalhe(cat, i)].filter(Boolean).join(' — ') + ' (' + quantidade(cat, i) + ')';
    }
    const ref = cat === 'engates' || i.cod ? 'Ref.: ' + (i.ref || i.forn || '—') + ' | Cód.: ' + (i.cod || '—') : i.forn;
    return ref + (i.desc ? ' — ' + i.desc : '') + ' (' + quantidade(cat, i) + ')';
  }

  /* ---------- compatibilidade: forn e desc que as versões 1.3.0 e anteriores mostram ---------- */
  function marca(s) {
    let h = 2166136261;
    for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
    return h.toString(36).padStart(7, '0').slice(-4);
  }
  // Só os campos da categoria, com os textos limpos e no tamanho certo.
  function limparEsp(cat, e) {
    const t = (k) => limpo(e[k], TXT[k]);
    if (cat === 'mangueiras') {
      const r = { v: 1, forma: e.forma, ref: t('ref'), familia: t('familia'), bitola: t('bitola'), comp_mm: e.comp_mm, lado_a: '', lado_b: '', aplicacao: t('aplicacao'), conferir: !!e.conferir, duvida: e.conferir ? t('duvida') : '' };
      if (e.forma === 'montada') {
        Object.assign(r, { lado_a: t('lado_a'), lado_b: t('lado_b') });
        if (e.angulo != null && e.angulo !== '') r.angulo = Number(e.angulo);
      }
      return r;
    }
    return { v: 1, tipo: e.tipo, perfil: t('perfil'), ref: t('ref'), material: t('material'), aplicacao: t('aplicacao'), medida: e.medida, un: e.un, di: limpo(e.di, 20), de: limpo(e.de, 20), alt: limpo(e.alt, 20), alt2: limpo(e.alt2, 20), conferir: !!e.conferir, duvida: e.conferir ? t('duvida') : '' };
  }
  // Recebe { qtd, esp } e devolve o item pronto para gravar. No desc, o que não pode faltar vem antes:
  // aviso, nome e medidas. Se passar de 200, só o fim do texto livre é cortado, com reticências.
  function montar(cat, i) {
    const e = limparEsp(cat, i.esp), it = { qtd: Number(i.qtd), esp: e }, un = e.un === 'pol' ? '"' : '';
    const comp = cat === 'mangueiras' && Number.isInteger(e.comp_mm) ? metros(e.comp_mm) : '';
    const medidas = [e.di, e.de, e.alt].filter(Boolean).map((v) => medida(v) + un).join('x');
    const cabeca = cat === 'mangueiras' ? [e.ref || e.familia, e.bitola].filter(Boolean).join(' ') || 'Mangueira' : [TIPO[e.tipo], e.ref || e.perfil].filter(Boolean).join(' ');
    const fim = (comp || medidas ? ' ' + (comp.replace(' ', '') || medidas) : '') + ' ~' + marca(chave(cat, it));
    const curtas = [['int.', e.di], ['ext.', e.de], ['alt.', e.alt], ['alt. total', e.alt2]].filter(([, v]) => v).map(([r, v]) => r + ' ' + medida(v) + un).join(' x ');
    const partes = cat === 'mangueiras'
      ? [nome(cat, it), comp && (e.forma === 'montada' ? 'comprimento ' : 'corte de ') + comp, detalhe(cat, it)]
      : [nome(cat, it), curtas && (e.medida === 'alojamento' ? 'alojamento: ' : 'peça: ') + curtas + (e.un === 'pol' ? '' : ' mm'), e.material, APLIC[e.aplicacao] || e.aplicacao];
    const desc = (e.conferir ? '[A CONFERIR] ' : '') + [...partes, e.duvida && 'dúvida: ' + e.duvida].filter(Boolean).join(' — ');
    return { forn: limpo(cabeca, 40 - fim.length) + fim, desc: desc.length > 200 ? limpo(desc, 199) + '…' : desc, ...it };
  }

  /* ---------- validação: a mesma regra existe no banco (migração 005) ---------- */
  const TXT = { ref: 40, familia: 40, bitola: 20, lado_a: 60, lado_b: 60, aplicacao: 60, perfil: 40, material: 40, duvida: 120 };
  const CAMPOS = {
    mangueiras: ['v', 'forma', 'ref', 'familia', 'bitola', 'comp_mm', 'lado_a', 'lado_b', 'angulo', 'aplicacao', 'conferir', 'duvida'],
    vedacoes: ['v', 'tipo', 'perfil', 'ref', 'material', 'aplicacao', 'medida', 'un', 'di', 'de', 'alt', 'alt2', 'conferir', 'duvida'],
  };
  const cabe = (v, max) => v == null || (typeof v !== 'object' && String(v).length <= max);
  function erroItem(cat, i) {
    if (!i || !/^[1-9]\d{0,5}$/.test(String(i.qtd))) return 'use uma quantidade inteira de 1 a 999999.';
    if (typeof i.forn !== 'string' || !i.forn.trim() || i.forn.length > 40) return 'confira o código.';
    if (!cabe(i.desc, 200) || !cabe(i.nosso, 60) || !cabe(i.ref, 200) || !cabe(i.cod, 200)) return 'descrição longa demais.';
    if (cat !== 'mangueiras' && cat !== 'vedacoes')
      return i.esp != null || / ~[0-9a-z]{4}$/.test(i.forn) ? 'este item é de Mangueiras ou de Gaxetas e raspadores. Refaça na aba dele.' : '';
    const e = i.esp;
    if (typeof i.qtd !== 'number') return 'use uma quantidade inteira de 1 a 999999.';
    if (!e || typeof e !== 'object' || Array.isArray(e)) return 'falta a especificação.';
    if (e.v !== 1 || Object.keys(e).some((k) => !CAMPOS[cat].includes(k))) return 'especificação desconhecida. Atualize o aplicativo.';
    for (const [k, max] of Object.entries(TXT)) {
      if (e[k] == null) continue;
      if (typeof e[k] !== 'string') return 'texto inválido em ' + k + '.';
      if (e[k].length > max) return 'texto longo demais em ' + k + '.';
      if (limpo(e[k], max) !== e[k]) return 'texto inválido em ' + k + '.';
    }
    if (e.conferir != null && typeof e.conferir !== 'boolean') return 'marque ou desmarque A conferir.';
    if (cat === 'mangueiras') {
      if (!['corte', 'montada'].includes(e.forma)) return 'escolha metro cortado ou mangueira montada.';
      if (!Number.isInteger(e.comp_mm) || e.comp_mm < 1 || e.comp_mm > 9999999) return 'informe o comprimento.';
      if (!e.ref && !e.familia && !(e.conferir && e.duvida)) return 'informe a referência ou a família da mangueira, ou marque A conferir e escreva a dúvida.';
      if (e.angulo != null && (e.forma !== 'montada' || !Number.isInteger(e.angulo) || e.angulo < 0 || e.angulo > 359)) return 'use um ângulo inteiro de 0 a 359, só em mangueira montada.';
      if (!e.conferir && !e.bitola) return 'informe a bitola ou marque A conferir.';
      if (e.forma === 'montada' && !e.conferir && !(e.lado_a && e.lado_b)) return 'informe os terminais dos lados A e B ou marque A conferir.';
      return '';
    }
    if (!['gaxeta', 'raspador'].includes(e.tipo)) return 'escolha gaxeta ou raspador.';
    if (!['mm', 'pol'].includes(e.un)) return 'escolha a unidade das medidas.';
    if (!['peca', 'alojamento'].includes(e.medida)) return 'diga se mediu a peça ou o alojamento.';
    for (const k of ['di', 'de', 'alt', 'alt2']) if (e[k] != null && e[k] !== '' && !medidaOk(e[k], e.un)) return 'confira as medidas.';
    if (!e.ref && !e.perfil && !(e.di || e.de) && !(e.conferir && e.duvida)) return 'informe a referência, o perfil ou as medidas, ou marque A conferir e escreva a dúvida.';
    if (e.di && e.de && valor(e.di) >= valor(e.de)) return 'o diâmetro interno precisa ser menor que o externo.';
    if (!e.conferir && !e.ref && !(e.perfil && e.di && e.de && e.alt)) return 'complete perfil e medidas, informe a referência ou marque A conferir.';
    return '';
  }
  // Totais em unidades que não se misturam: peças de um lado, metros cortados do outro.
  function totais(pares) {
    let pecas = 0, mm = 0n, cortes = 0;
    for (const [cat, i] of pares) {
      if (cat === 'mangueiras' && i.esp?.forma === 'corte') {
        cortes += Number(i.qtd);
        if (Number.isInteger(i.esp.comp_mm)) mm += BigInt(i.qtd) * BigInt(i.esp.comp_mm);
      } else pecas += Number(i.qtd);
    }
    return { pecas, cortes, mm: Number(mm), texto: [pecas ? plural(pecas, 'peça', 'peças') : '', cortes ? plural(cortes, 'corte', 'cortes') + ', ' + metros(mm) : ''].filter(Boolean).join(' e ') || '0 peças' };
  }
  return { CATEGORIAS, nomeCategoria, limpo, lerComprimento, metros, lerMedida, razao, valor, medida, chave, conferir, tela, nome, curto, detalhe, quantidade, aviso, linha, limparEsp, montar, medidaOk, erroItem, totais, TXT };
})();
