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
const xml = (v) =>
  String(v ?? '')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
function excel(linhas) {
  const ns = 'http://schemas.openxmlformats.org/';
  const main = ns + 'spreadsheetml/2006/main',
    rel = ns + 'officeDocument/2006/relationships';
  const rels = (tipo, target) =>
    '<Relationships xmlns="' +
    ns +
    'package/2006/relationships"><Relationship Id="rId1" Type="' +
    rel +
    '/' +
    tipo +
    '" Target="' +
    target +
    '"/></Relationships>';
  const rows = linhas
    .map(
      (row) =>
        '<row>' +
        row
          .map((v) =>
            typeof v === 'number'
              ? '<c><v>' + v + '</v></c>'
              : '<c t="inlineStr"><is><t>' + xml(v) + '</t></is></c>'
          )
          .join('') +
        '</row>'
    )
    .join('');
  return zipSync({
    '[Content_Types].xml': strToU8(
      '<Types xmlns="' +
        ns +
        'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'
    ),
    '_rels/.rels': strToU8(rels('officeDocument', 'xl/workbook.xml')),
    'xl/_rels/workbook.xml.rels': strToU8(rels('worksheet', 'worksheets/sheet1.xml')),
    'xl/workbook.xml': strToU8(
      '<workbook xmlns="' +
        main +
        '" xmlns:r="' +
        rel +
        '"><sheets><sheet name="Compras" sheetId="1" r:id="rId1"/></sheets></workbook>'
    ),
    'xl/worksheets/sheet1.xml': strToU8(
      '<worksheet xmlns="' +
        main +
        '"><cols><col min="1" max="9" width="26" customWidth="1"/></cols><sheetData>' +
        rows +
        '</sheetData></worksheet>'
    ),
  });
}
export function gerar(tipo, lista) {
  const linhas = lista.flatMap((o) =>
    o.itens.map((i) => [
      o.id?.slice(0, 8) || 'Consolidado',
      o.autor_nome || '',
      o.criado_em ? new Date(o.criado_em).toLocaleDateString('pt-BR') : '',
      o.categoria || i.categoria,
      i.forn,
      i.cod || '',
      i.desc || '',
      Number(i.qtd),
      o.obs || '',
    ])
  );
  if (tipo === 'excel')
    return excel([
      [
        'Pedido',
        'Solicitante',
        'Data',
        'Categoria',
        'Referência',
        'Código',
        'Descrição',
        'Quantidade',
        'Observações',
      ],
      ...linhas,
    ]);
  const doc = new jsPDF();
  let y;
  function cabecalho() {
    doc.setTextColor(20, 108, 46).setFontSize(16).text('Dorneles Mango   |   Compras', 14, 18);
    y = 30;
  }
  cabecalho();
  for (const [id, nome, data, cat, ref, cod, desc, qtd, obs] of linhas) {
    doc.setFontSize(10);
    const linhasItem = doc.splitTextToSize(
      [id, nome, data, cat, desc, obs].filter(Boolean).join('   /   '),
      180
    );
    if (y + 10 + linhasItem.length * 5 > 280) {
      doc.addPage();
      cabecalho();
      doc.setFontSize(10);
    }
    doc.setTextColor(20, 108, 46).text(qtd + ' un.   ' + ref + '   ' + cod, 14, y);
    doc.setTextColor(40, 40, 40).text(linhasItem, 14, y + 5);
    y += 12 + linhasItem.length * 5;
  }
  return new Uint8Array(doc.output('arraybuffer'));
}
export async function salvar(tipo, lista) {
  const bytes = gerar(tipo, lista),
    ext = tipo === 'excel' ? 'xlsx' : 'pdf';
  if (window.__TAURI__) {
    const nome = await window.__TAURI__.core.invoke('exportar', { ext, bytes: Array.from(bytes) });
    alert('Arquivo salvo em Downloads: ' + (nome || 'compras.' + ext));
    return;
  }
  if (window.Capacitor?.isNativePlatform()) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
    await window.Capacitor.Plugins.Relatorio.salvar({ ext, dados: btoa(bin) });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes]));
  a.download = 'compras.' + ext;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
