import { MultiFormatReader, BinaryBitmap, HybridBinarizer, RGBLuminanceSource } from '@zxing/library';
import { zipSync, strToU8 } from 'fflate';
import { jsPDF } from 'jspdf';
export function decodificar(canvas) {
  const { width, height } = canvas;
  const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  const cinza = new Uint8ClampedArray(width * height);
  for (let i = 0; i < cinza.length; i++)
    cinza[i] = (pixels[i * 4] + 2 * pixels[i * 4 + 1] + pixels[i * 4 + 2]) >> 2;
  const bitmap = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(cinza, width, height)));
  return new MultiFormatReader().decodeWithState(bitmap).getText().trim().slice(0, 40);
}

/* ---------- planilha ----------
   Usa Itens e Pedidos, que o aplicativo já carregou. Quantidade, comprimento e metros são números em
   colunas próprias; código, referência e medida em polegada são texto, para o Excel não mudar nada. */
const xml = (v) =>
  String(v ?? '')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
const numero = (v) => ({ n: v, s: 0 });
const metros = (mm) => (Number.isInteger(mm) ? { n: mm / 1000, s: 2 } : '');
const dia = (iso) => {
  const d = new Date(iso);
  return isNaN(d) ? '' : { n: Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5 + 25569, s: 3 };
};
const quantidade = (v) => (/^\d+$/.test(String(v)) ? numero(Number(v)) : String(v ?? '') + ' (quantidade inválida)');

const comEsp = { mangueiras: 1, vedacoes: 1 };
const sem = (t) => String(t ?? '').replace(/ ~[0-9a-z]{4}$/, '');
// [título, largura, valor(categoria, item, especificação)]
const COLUNAS = [
  ['Categoria', 20, (c) => Itens.nomeCategoria(c)],
  ['Situação', 13, (c, i) => (Itens.conferir(i) ? 'A conferir' : 'Confirmado')],
  ['Referência', 24, (c, i, e) => (comEsp[c] && i.esp ? e.ref : i.ref || sem(i.forn))],
  ['Código', 18, (c, i) => i.cod],
  ['Descrição', 46, (c, i) => (comEsp[c] && i.esp ? Itens.nome(c, i) : i.desc)],
  ['Quantidade', 12, (c, i) => quantidade(i.qtd)],
  ['Unidade', 10, (c, i, e) => (e.forma === 'corte' ? 'cortes' : 'peças')],
  ['Comprimento de cada (m)', 15, (c, i, e) => metros(e.comp_mm)],
  ['Total de metros cortados', 15, (c, i, e) => (e.forma === 'corte' && Number.isInteger(i.qtd) ? metros(i.qtd * e.comp_mm) : '')],
  ['Família', 18, (c, i, e) => e.familia],
  ['Bitola', 10, (c, i, e) => e.bitola],
  ['Lado A', 24, (c, i, e) => e.lado_a],
  ['Lado B', 24, (c, i, e) => e.lado_b],
  ['Orientação (graus)', 12, (c, i, e) => (Number.isInteger(e.angulo) ? numero(e.angulo) : '')],
  ['Tipo', 12, (c, i, e) => ({ gaxeta: 'Gaxeta', raspador: 'Raspador' })[e.tipo]],
  ['Perfil', 14, (c, i, e) => e.perfil],
  ['Material', 14, (c, i, e) => e.material],
  ['Aplicação', 18, (c, i, e) => ({ haste: 'Haste', pistao: 'Pistão' })[e.aplicacao] || e.aplicacao],
  ['Medidas tiradas de', 14, (c, i, e) => ({ peca: 'Peça', alojamento: 'Alojamento' })[e.medida]],
  ['Unidade da medida', 12, (c, i, e) => ({ mm: 'mm', pol: 'polegada' })[e.un]],
  ...[['Interno', 'di'], ['Externo', 'de'], ['Altura', 'alt'], ['Altura total', 'alt2']].map(([t, k]) => [
    t, 11, (c, i, e) => (e[k] && e.un === 'mm' && Number.isFinite(Number(e[k])) ? numero(Number(e[k])) : e[k]),
  ]),
  ['Dúvida', 30, (c, i, e) => e.duvida],
];
const celulas = (cat, i) => COLUNAS.map(([, , valor]) => valor(cat, i, i.esp || {}));

function folha(titulos, larguras, linhas) {
  const celula = (v, cab) => {
    if (v && typeof v === 'object') return Number.isFinite(v.n) ? '<c s="' + v.s + '"><v>' + v.n + '</v></c>' : '<c/>';
    return v == null || v === '' ? '<c/>' : '<c s="' + (cab ? 1 : 4) + '" t="inlineStr"><is><t xml:space="preserve">' + xml(v) + '</t></is></c>';
  };
  const linha = (l, cab) => '<row>' + l.map((v) => celula(v, cab)).join('') + '</row>';
  let col = '';
  for (let n = titulos.length; n; n = Math.floor((n - 1) / 26)) col = String.fromCharCode(65 + ((n - 1) % 26)) + col;
  return (
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' +
    larguras.map((w, n) => '<col min="' + (n + 1) + '" max="' + (n + 1) + '" width="' + w + '" customWidth="1"/>').join('') +
    '</cols><sheetData>' + linha(titulos, true) + linhas.map((l) => linha(l)).join('') +
    '</sheetData><autoFilter ref="A1:' + col + (linhas.length + 1) + '"/>'
  );
}
function excel(folhas) {
  const ns = 'http://schemas.openxmlformats.org/',
    main = ns + 'spreadsheetml/2006/main',
    rel = ns + 'officeDocument/2006/relationships',
    tipo = 'application/vnd.openxmlformats-officedocument.spreadsheetml.',
    topo = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const relacoes = (lista) =>
    '<Relationships xmlns="' + ns + 'package/2006/relationships">' +
    lista.map(([t, alvo], n) => '<Relationship Id="rId' + (n + 1) + '" Type="' + rel + '/' + t + '" Target="' + alvo + '"/>').join('') +
    '</Relationships>';
  const arquivos = {
    '[Content_Types].xml':
      '<Types xmlns="' + ns + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="' + tipo + 'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="' + tipo + 'styles+xml"/>' +
      folhas.map((_, n) => '<Override PartName="/xl/worksheets/sheet' + (n + 1) + '.xml" ContentType="' + tipo + 'worksheet+xml"/>').join('') + '</Types>',
    '_rels/.rels': relacoes([['officeDocument', 'xl/workbook.xml']]),
    'xl/_rels/workbook.xml.rels': relacoes([...folhas.map((_, n) => ['worksheet', 'worksheets/sheet' + (n + 1) + '.xml']), ['styles', 'styles.xml']]),
    'xl/workbook.xml':
      '<workbook xmlns="' + main + '" xmlns:r="' + rel + '"><sheets>' +
      folhas.map(([nome], n) => '<sheet name="' + xml(nome) + '" sheetId="' + (n + 1) + '" r:id="rId' + (n + 1) + '"/>').join('') + '</sheets></workbook>',
    // 0 número, 1 título, 2 metros, 3 data, 4 texto
    'xl/styles.xml':
      '<styleSheet xmlns="' + main + '"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00#"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>' +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="5">' +
      [[0, 0], [0, 1], [164, 0], [165, 0], [49, 0]]
        .map(([fmt, fonte], n) => '<xf numFmtId="' + fmt + '" fontId="' + fonte + '" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyAlignment="1"><alignment vertical="top"' + (n === 1 || n === 4 ? ' wrapText="1"' : '') + '/></xf>')
        .join('') + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
  };
  folhas.forEach(([, conteudo], n) => (arquivos['xl/worksheets/sheet' + (n + 1) + '.xml'] = '<worksheet xmlns="' + main + '">' + conteudo + '</worksheet>'));
  return zipSync(Object.fromEntries(Object.entries(arquivos).map(([k, v]) => [k, strToU8(topo + v)])));
}
const titulos = COLUNAS.map((c) => c[0]),
  larguras = COLUNAS.map((c) => c[1]);
function excelPedidos(lista) {
  const linhas = lista.flatMap((o) =>
    (o.itens || []).map((i) => [
      String(o.id || '').slice(0, 8).toUpperCase(), dia(o.criado_em), o.autor_nome || 'Conta removida', Pedidos.estados[o.etapa] || '',
      ...celulas(o.categoria || i.categoria, i), o.obs,
    ])
  );
  return excel([['Pedidos', folha(['Pedido', 'Data', 'Solicitante', 'Etapa', ...titulos, 'Observação do pedido'], [11, 12, 24, 22, ...larguras, 40], linhas)]]);
}
// Compra: o que falta conferir vai em outra aba, para não ser somado com o confirmado.
function excelCompra(c) {
  const aba = (grupos) =>
    folha([...titulos, 'Pedidos'], [...larguras, 30], grupos.flatMap((g) => g.linhas.map((i) => [...celulas(i.categoria, i), (i.pedidos || []).map((id) => String(id).slice(0, 8).toUpperCase()).join(', ')])));
  return excel([['Compra', aba(c.grupos)], ...(c.conferir.length ? [['A conferir', aba(c.conferir)]] : [])]);
}

/* ---------- PDF ----------
   A fonte padrão do PDF só tem as letras do Windows ocidental: troca o que falta por um equivalente legível. */
const TROCA = { '″': '"', '′': "'", '≤': '<=', '≥': '>=', '→': '->', '←': '<-', '−': '-', '‐': '-', '‑': '-', '⌀': 'Ø', '∅': 'Ø', '≈': '~', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8', '⅓': '1/3', '⅔': '2/3', '\u00a0': ' ' };
const EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
const legivel = (c) => (c >= ' ' && c <= '~') || (c >= '\u00a1' && c <= '\u00ff') || EXTRA.includes(c);
const paraPdf = (t) =>
  Array.from(String(t ?? '').normalize('NFC').replace(/(\d)([⅛⅜⅝⅞⅓⅔])/g, '$1 $2'), (c) => {
    const r = TROCA[c] ?? c;
    if ([...r].every(legivel)) return r;
    const simples = c.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    return simples && [...simples].every(legivel) ? simples : /\s/.test(c) ? ' ' : '?';
  }).join('');
function pdf(titulo, blocos) {
  const doc = new jsPDF(),
    esq = 14,
    largura = 182,
    fim = 278;
  let y = 0;
  const topo = () => {
    doc.setFont('helvetica', 'bold').setFontSize(14).setTextColor(20, 108, 46).text('Dorneles Mango Hidráulica', esq, 16);
    doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(90, 90, 90).text(paraPdf(titulo), esq, 22);
    doc.setDrawColor(20, 108, 46).line(esq, 25, esq + largura, 25);
    y = 33;
  };
  const cabe = (altura) => y + altura <= fim || (doc.addPage(), topo(), false);
  // Escreve com quebra; à direita, um valor curto na primeira linha.
  const escrever = (t, { tam = 10, forte = false, cinza = false, direita = '', recuo = 0 } = {}) => {
    const passo = tam * 0.48;
    const estilo = () => doc.setFont('helvetica', forte ? 'bold' : 'normal').setFontSize(tam).setTextColor(...(cinza ? [90, 90, 90] : [25, 30, 26]));
    estilo();
    const dir = paraPdf(direita),
      linhas = doc.splitTextToSize(paraPdf(t), largura - recuo - (dir ? doc.getTextWidth(dir) + 6 : 0));
    linhas.forEach((l, n) => {
      if (!cabe(passo)) estilo();
      doc.text(l, esq + recuo, y);
      if (dir && !n) doc.text(dir, esq + largura, y, { align: 'right' });
      y += passo;
    });
  };
  topo();
  for (const b of blocos) {
    cabe(18); // o título não fica sozinho no fim da página
    escrever(b.titulo, { tam: 12, forte: true, direita: b.total });
    for (const t of b.notas || []) escrever(t, { tam: 9, cinza: true });
    y += 2;
    for (const [nome, det, qtd] of b.linhas) {
      cabe(11);
      escrever(nome, { forte: true, direita: qtd });
      if (det) escrever(det, { tam: 9, cinza: true });
      doc.setDrawColor(215, 220, 215).line(esq, y - 1.5, esq + largura, y - 1.5);
      y += 3.5;
    }
    y += 5;
  }
  const paginas = doc.getNumberOfPages();
  for (let n = 1; n <= paginas; n++) {
    doc.setPage(n);
    doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(90, 90, 90).text('Página ' + n + ' de ' + paginas, esq + largura, 289, { align: 'right' });
  }
  return new Uint8Array(doc.output('arraybuffer'));
}
const linhaPdf = (cat, i) => {
  const e = i.esp && comEsp[cat] ? i.esp : null;
  if (!e) return [i.ref ? 'Ref. ' + i.ref : sem(i.forn), [i.cod && 'Cód. ' + i.cod, i.desc].filter(Boolean).join(' · '), /^\d+$/.test(String(i.qtd)) ? Itens.quantidade(cat, i) : 'quantidade inválida'];
  return [(e.conferir ? '[A conferir] ' : '') + Itens.nome(cat, i), [Itens.detalhe(cat, i), e.duvida && 'dúvida: ' + e.duvida].filter(Boolean).join(' · '), Itens.quantidade(cat, i)];
};
const hoje = () => new Date().toLocaleDateString('pt-BR');
const pdfPedidos = (lista) =>
  pdf('Pedidos, ' + hoje(), lista.map((o) => ({
    titulo: 'Pedido ' + String(o.id || '').slice(0, 8).toUpperCase(),
    total: Itens.nomeCategoria(o.categoria),
    notas: [[o.criado_em && new Date(o.criado_em).toLocaleDateString('pt-BR'), o.autor_nome || 'conta removida', Pedidos.estados[o.etapa]].filter(Boolean).join(' · '), o.obs && 'Observação: ' + o.obs].filter(Boolean),
    linhas: (o.itens || []).map((i) => linhaPdf(o.categoria || i.categoria, i)),
  })));
// PDF do fornecedor: só o que está confirmado.
const pdfCompra = (c) => pdf('Compra, ' + hoje(), c.grupos.map((g) => ({ titulo: g.titulo, total: g.totais.texto, linhas: g.linhas.map((i) => linhaPdf(i.categoria, i)) })));

// dados: lista de pedidos ou a compra montada por Operacao.compra
export function gerar(tipo, dados) {
  const pedidos = Array.isArray(dados);
  if (tipo === 'excel') return pedidos ? excelPedidos(dados) : excelCompra(dados);
  return pedidos ? pdfPedidos(dados) : pdfCompra(dados);
}
// Devolve o nome do arquivo quando o Windows grava em Downloads. O aviso na tela é de quem chama.
export async function salvar(tipo, dados) {
  const bytes = gerar(tipo, dados),
    ext = tipo === 'excel' ? 'xlsx' : 'pdf';
  if (window.__TAURI__) return (await window.__TAURI__.core.invoke('exportar', { ext, bytes: Array.from(bytes) })) || 'compras.' + ext;
  if (window.Capacitor?.isNativePlatform()) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
    await window.Capacitor.Plugins.Relatorio.salvar({ ext, dados: btoa(bin) });
    return '';
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: ext === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = (Array.isArray(dados) ? 'pedidos-' : 'compra-') + new Date().toLocaleDateString('sv-SE') + '.' + ext;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return '';
}
