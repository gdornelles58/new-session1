/* Catálogo Multi Conexões: terminais prensáveis e adaptadores usados pela empresa.
   Fonte: catálogo "multiconexoes141014" (páginas 04 a 10).
   Usado pelo protótipo e pela versão com servidor. */
(function () {
  // [código do fornecedor, nossa família, ângulo, extras, descrição do catálogo]
  const TABLE = [
    ['100FJ', 'FJ', '', {}, 'Fêmea giratória reta JIC 37°'],
    ['145FJ', 'FJ', '45', {}, 'Fêmea giratória 45° JIC 37°'],
    ['190FJ', 'FJ', '90', {}, 'Fêmea giratória 90° JIC 37°'],
    ['100MJ', 'MJ', '', {}, 'Macho fixo reto JIC 37°'],
    ['100FBJ', 'FP', '', {}, 'Fêmea giratória reta BSP JIC'],
    ['190FBJ', 'FP', '90', {}, 'Fêmea giratória 90° BSP JIC'],
    ['100MM', 'MM', '', { t: 1 }, 'Macho fixo reto métrico c/ rosca de vedação cone 24°'],
    ['100FD', 'FA', '', { t: 1 }, 'Fêmea reta DKO-DIN 2353 métrica'],
    ['145FD', 'FA', '45', { t: 1 }, 'Fêmea 45° DKO-DIN 2353 métrica'],
    ['190FD', 'FA', '90', { t: 1 }, 'Fêmea 90° DKO-DIN 2353 métrica'],
    ['100BM', 'OL', '', {}, 'Banjo métrico reto (olhal)'],
    ['190BM', 'OL', '90', {}, 'Banjo métrico 90° (olhal)'],
    ['100FM', 'FM', '', {}, 'Fêmea reta giratória métrica boleada'],
    ['190FM', 'FM', '90', {}, 'Fêmea 90° giratória métrica boleada'],
    ['100MO', 'MSP', '', {}, 'Macho fixo reto ORFS'],
    ['100FO', 'SP', '', {}, 'Fêmea giratória reta ORFS'],
    ['145FO', 'SP', '45', {}, 'Fêmea giratória 45° ORFS'],
    ['190FO', 'SP', '90', {}, 'Fêmea giratória 90° ORFS'],
    ['100FB', 'FB', '', {}, 'Fêmea giratória reta BSP vedação boleada 60°'],
    ['145FB', 'FB', '45', {}, 'Fêmea giratória 45° BSP vedação boleada 60°'],
    ['190FB', 'FB', '90', {}, 'Fêmea giratória 90° BSP vedação boleada 60°'],
    ['100MN', 'MN', '', {}, 'Macho fixo reto rosca NPTF (cônica)'],
    ['100F3', 'FL', '', { psi: 3000 }, 'Flange reto 3000 PSI'],
    ['145F3', 'FL', '45', { psi: 3000 }, 'Flange 45° 3000 PSI'],
    ['190F3', 'FL', '90', { psi: 3000 }, 'Flange 90° 3000 PSI'],
    ['100F6', 'FL', '', { psi: 6000 }, 'Flange reto 6000 PSI'],
    ['145F6', 'FL', '45', { psi: 6000 }, 'Flange 45° 6000 PSI'],
    ['190F6', 'FL', '90', { psi: 6000 }, 'Flange 90° 6000 PSI'],
    ['100F9', 'FL', '', { psi: 9000 }, 'Flange reto 9000 PSI Super Cat 14 mm'],
    ['145F9', 'FL', '45', { psi: 9000 }, 'Flange 45° 9000 PSI Super Cat 14 mm'],
    ['190F9', 'FL', '90', { psi: 9000 }, 'Flange 90° 9000 PSI Super Cat 14 mm'],
  ];
  // Adaptadores: "NOSSO1 xx - NOSSO2 xx" -> código do fornecedor
  const DOUBLE = {
    'MN-MJ': ['200NJ', 'Adaptador macho NPT × macho JIC'],
    'MO-MJ': ['200OJ', 'Adaptador macho O-ring × macho JIC'],
    'MM-MJ': ['200MJ', 'Adaptador macho métrico × macho JIC'],
    'MN-MN': ['210N', 'Niple duplo NPT'],
    'MJ-MJ': ['210J', 'Niple duplo JIC'],
  };
  const IMBMJ = ['200BJ', 'Adaptador macho BSP × macho JIC'];

  // Medidas que existem no catálogo (traço da rosca - traço da mangueira [-Tubo] [-L])
  const L = s => s.split(' ');
  const CODES = {
    '100MJ': L('04-04 05-04 06-04 06-06 08-06 08-08 10-06 10-08 10-10 12-08 12-10 12-12 16-12 16-16 20-16 20-20 24-24 32-32'),
    '100FJ': L('04-04 04-06 05-04 06-04 06-05 06-06 06-08 08-04 08-06 08-08 08-10 10-06 10-08 10-10 10-12 12-08 12-10 12-12 12-16 16-12 16-16 20-16 20-20 24-20 24-24 32-32'),
    '145FJ': L('04-04 05-04 06-04 06-06 08-06 08-08 10-10 12-08 12-10 12-12 16-12 16-16 20-20 24-24'),
    '190FJ': L('04-04 04-04-L 05-04 06-04 06-04-L 06-06 06-06-L 06-08 08-04 08-06 08-06-L 08-08 08-08-L 08-10 10-06 10-08 10-08-L 10-10 10-12 12-08 12-10 12-10-L 12-12 12-12-L 12-16 16-12 16-16 16-16-L 20-16 20-20 24-24 32-32'),
    '100FBJ': L('04-04 06-04 06-06 08-04 08-06 08-08 12-12 16-16'),
    '190FBJ': L('04-04 06-06 08-06 08-08 12-12'),
    '100MM': L('12-04-T06 14-04-T06 14-04-T08 14-06-T08 16-04-T10 16-06-T10 18-06-T10 18-06-T12 18-08-T12 20-06-T12 20-08-T12 22-06-T15 22-08-T14 22-08-T15 22-10-T15 24-06-T16 24-08-T16 24-10-T16 26-08-T18 26-10-T18 28-10-T19 28-12-T19 30-10-T20 30-12-T20 30-12-T22 34-12-T25 34-16-T25 36-12-T25 36-16-T25 36-16-T28 42-16-T30 42-16-T32'),
    '100FD': L('12-04-T06 14-04-T06 14-04-T08 14-06-T08 16-04-T08 16-06-T08 16-06-T10 18-04-T12 18-06-T10 18-06-T12 18-08-T12 20-06-T12 20-08-T12 22-06-T14 22-06-T15 22-08-T14 22-08-T15 22-10-T15 24-06-T16 24-08-T16 24-10-T16 26-08-T18 26-10-T18 28-10-T19 28-12-T19 30-10-T20 30-10-T21 30-10-T22 30-12-T20 30-12-T22 34-12-T25 34-16-T25 36-12-T25 36-12-T28 36-16-T25 36-16-T28 42-16-T30 42-16-T32 42-20-T30 45-20-T35 48-20-T38 52-20-T38 52-20-T42 52-24-T38 52-24-T42'),
    '145FD': L('12-04-T06 14-04-T08 16-04-T10 16-06-T10 18-06-T12 20-08-T12 22-08-T15 24-08-T16 26-10-T18 28-10-T19 30-10-T20 30-12-T22 36-12-T25 36-16-T28 42-16-T30 45-20-T35 52-20-T38 52-24-T42'),
    '190FD': L('12-04-T06 14-04-T06 14-04-T08 16-04-T08 16-04-T10 16-06-T10 18-06-T12 18-08-T12 20-06-T12 20-08-T12 22-06-T14 22-06-T15 22-08-T15 22-10-T15 24-06-T16 24-08-T16 24-10-T16 26-08-T18 26-10-T18 28-10-T19 28-12-T19 30-10-T20 30-10-T22 30-12-T20 30-12-T22 34-12-T25 34-16-T25 36-12-T25 36-12-T28 36-16-T25 36-16-T28 42-16-T30 42-16-T32 42-20-T30 45-20-T35 52-20-T38'),
    '100BM': L('10-04 12-04 12-06 14-04 14-06 16-04 16-06 18-06 18-08'),
    '190BM': L('14-04 16-06'),
    '100FM': L('12-04 14-04 16-04 16-06 18-06 20-06 22-06 22-08 24-08 26-10'),
    '190FM': L('12-04 14-04 16-04 16-06 18-06 20-06 22-08 24-08'),
    '100MO': L('04-04 06-04 06-06 08-06 08-08 10-08 10-10 12-10 12-12 16-12 16-16'),
    '100FO': L('04-04 04-06 06-04 06-06 06-08 08-06 08-08 08-10 10-08 10-10 10-12 12-08 12-10 12-12 12-16 16-12 16-16 20-16 20-20 24-24'),
    '145FO': L('04-04 06-04 06-06 08-06 08-08 10-08 10-10 12-10 12-12 16-12 16-16 20-16 20-20'),
    '190FO': L('04-04 06-04 06-06 06-06-L 06-08 08-06 08-08 08-08-L 08-10 10-10 10-10-L 10-12 12-08 12-10 12-12 12-12-L 16-12 16-16 16-16-L 20-16 20-20'),
    '100FB': L('04-04 04-06 06-04 06-06 08-04 08-06 08-08 10-08 10-10 12-08 12-10 12-12 16-12 16-16 20-20 24-24 32-32'),
    '145FB': L('04-04 06-06 08-08 10-08 10-10 12-12 16-16'),
    '190FB': L('04-04 04-06 06-04 06-06 08-06 08-08 10-08 10-10 12-08 12-10 16-12 16-16 20-20 24-24 32-32'),
    '100MN': L('02-04 04-04 04-06 06-04 06-06 06-08 08-04 08-06 08-08 08-10 08-12 12-08 12-10 12-12 12-16 16-12 16-16 20-16 20-20 24-24 32-32'),
    '100F3': L('08-08 12-08 12-10 12-12 12-16 16-12 16-16 16-20 20-16 20-20 24-20 24-24 32-32'),
    '145F3': L('12-08 12-10 12-12 16-12 16-16 20-16 20-20 24-20 24-24 32-32'),
    '190F3': L('08-08 12-08 12-10 12-12 12-12-L 12-16 16-12 16-12-L 16-16 16-16-L 16-20 20-16 20-20 24-20 24-24 32-32'),
    '100F6': L('12-12 16-12 16-16 20-16 20-20 24-24'),
    '145F6': L('12-12 16-12 16-16 20-16 20-20 24-24'),
    '190F6': L('12-12 16-12 16-16 16-16-L 20-16 20-20 20-20-L 24-24'),
    '100F9': L('12-12 16-12 16-16 20-16 20-20 24-24'),
    '145F9': L('16-12 16-16 20-16'),
    '190F9': L('12-12 12-12-L 16-12 16-12-L 16-16 16-16-L 20-16 20-16-L 20-20 20-20-L 24-24'),
    '200NJ': L('02-04 02-06 04-04 04-05 04-06 04-08 06-04 06-06 06-08 06-10 08-06 08-08 08-10 08-12 12-08 12-10 12-12 12-16 16-12 16-16 16-20 20-16 20-20 20-24 24-20 24-24 24-32 32-32'),
    '200OJ': L('04-04 04-06 05-05 05-06 06-06 06-08 06-10 08-06 08-08 08-10 08-12 10-06 10-08 10-10 10-12 10-16 12-08 12-10 12-12 12-16 16-10 16-12 16-16 16-20 20-16 20-20 24-24'),
    '200BJ': L('04-04 04-06 06-06 06-08 06-10 08-06 08-08 08-10 08-12 12-10 12-12 12-16 16-12 16-16 20-20 24-24'),
    '200MJ': L('12-04 14-04 14-06 16-06 16-08 18-06 18-08 18-10 20-06 20-08 22-08 22-10 22-12'),
    '210N': L('02-02 04-02 04-04 06-04 06-06 08-04 08-06 08-08 12-08 12-12 16-12 16-16 20-20 24-24 32-32'),
    '210J': L('04-04 06-06 08-08 10-10 12-12 16-16 20-20'),
  };

  const pad = n => String(n).padStart(2, '0');
  const check = (forn, med) => (CODES[forn] || []).includes(med);
  const sugest = (forn, med) => {
    const [a] = med.split('-');
    return (CODES[forn] || []).filter(c => c.startsWith(a + '-')).slice(0, 6);
  };
  function result(nosso, forn, med, desc) {
    const ok = check(forn, med);
    return { nosso, forn: `${forn}-${med}`, desc, noCatalogo: ok, sugestoes: ok ? [] : sugest(forn, med) };
  }

  function convert(raw) {
    const s = String(raw || '').toUpperCase().replace(/[–—_]/g, '-').replace(/\s+/g, ' ').trim()
      // digitado sem separador: FJ0606, FJ450606
      .replace(/^(MSP|FJ|MJ|FP|MM|FA|OL|FM|SP|FB|MN|FL) ?(45|90)? ?([0-3]\d)([0-3]\d)(?!\d|.*-)/, '$1$2 $3-$4');
    if (!s) return null;
    let m;
    if ((m = s.match(/^(MN|MO|MM|MJ) ?(\d{1,2}) ?- ?(MJ|MN) ?(\d{1,2})$/))) {
      const d = DOUBLE[m[1] + '-' + m[3]];
      if (!d) return { err: 'Esta combinação de adaptador não está na tabela de conversão.' };
      const a = pad(m[2]), b = pad(m[4]);
      return result(`${m[1]} ${a} - ${m[3]} ${b}`, d[0], `${a}-${b}`, d[1]);
    }
    if ((m = s.match(/^IMBMJ ?(\d{1,2}) ?- ?(\d{1,2})$/))) {
      const a = pad(m[1]), b = pad(m[2]);
      return result(`IMBMJ ${a}-${b}`, IMBMJ[0], `${a}-${b}`, IMBMJ[1]);
    }
    // código do fornecedor digitado direto: 100FJ-06-06, 190FD-16-06-T10, 190FJ-06-06-L, 200NJ-04-06
    if ((m = s.match(/^([12]\d{2}[A-Z]{1,3}\d?) ?-? ?(\d{2}) ?-? ?(\d{2})(?: ?-? ?T ?(\d{1,2}))?( ?-? ?L)?$/))) {
      const row = TABLE.find(r => r[0] === m[1]);
      if (row) {
        const t = m[4] ? ' T' + pad(m[4]) : '', psi = row[3].psi ? ` ${row[3].psi}psi` : '', l = m[5] ? ' L' : '';
        return convert(`${row[1]}${row[2]} ${m[2]}-${m[3]}${t}${psi}${l}`);
      }
      const dbl = Object.entries(DOUBLE).find(([, v]) => v[0] === m[1]);
      if (dbl) { const [x, y] = dbl[0].split('-'); return convert(`${x} ${m[2]} - ${y} ${m[3]}`); }
      if (m[1] === '200BJ') return convert(`IMBMJ ${m[2]}-${m[3]}`);
    }
    m = s.match(/^(MSP|FJ|MJ|FP|MM|FA|OL|FM|SP|FB|MN|FL) ?(45|90)? ?(\d{1,2}) ?- ?(\d{1,2})(?: ?-? ?T ?(\d{1,2}))?(?: ?(3000|6000|9000) ?PSI)?( ?-? ?L)?$/);
    if (!m) return { err: 'Não reconheci o código. Use o formato da caixinha, ex.: FJ 06-06.' };
    const [, fam, ang = '', a0, b0, t, psi, lng] = m, a = pad(a0), b = pad(b0);
    const rows = TABLE.filter(r => r[1] === fam && r[2] === ang);
    if (!rows.length) return { err: `${fam}${ang} não existe na tabela de conversão.` };
    let row = rows[0];
    if (fam === 'FL') {
      if (!psi) return { err: 'Flange: informe a pressão no final (3000psi, 6000psi ou 9000psi).' };
      row = rows.find(r => r[3].psi == psi);
    }
    if (row[3].t && !t) {
      const opts = (CODES[row[0]] || []).filter(c => c.startsWith(`${a}-${b}-`)).map(c => c.split('-')[2]);
      return { err: `${fam}${ang} precisa do Txx (tubo) no final.${opts.length ? ' No catálogo existe: ' + opts.map(o => `${fam}${ang} ${a}-${b} ${o}`).join(', ') + '.' : ''}` };
    }
    const tt = t ? ' T' + pad(t) : '', ll = lng ? ' L' : '';
    const med = `${a}-${b}${t ? '-T' + pad(t) : ''}${lng ? '-L' : ''}`;
    return result(`${fam}${ang} ${a}-${b}${tt}${psi ? ' ' + psi + 'psi' : ''}${ll}`, row[0], med, `${row[4]}${lng ? ' (versão L, longa)' : ''}`);
  }

  const PROMPT_FOTO = `Você recebe a foto de uma caixinha de terminal hidráulico prensável (conexão de mangueira) OU do próprio terminal sem caixa.
Tarefa: descobrir o código do terminal no padrão interno da empresa.

Padrão interno (família, ângulo opcional 45 ou 90, depois "rosca-mangueira" em traços de 2 dígitos):
${TABLE.map(r => `- ${r[1]}${r[2]} xx-xx${r[3].t ? ' Txx' : ''}${r[3].psi ? ' ' + r[3].psi + 'psi' : ''}: ${r[4]} (fornecedor ${r[0]})`).join('\n')}
- MN XX - MJ XX: adaptador macho NPT × macho JIC (200NJ)
- MO XX - MJ XX: adaptador macho O-ring × macho JIC (200OJ)
- MM XX - MJ XX: adaptador macho métrico × macho JIC (200MJ)
- MN XX - MN XX: niple duplo NPT (210N)
- MJ XX - MJ XX: niple duplo JIC (210J)
- IMBMJ XX-XX: adaptador macho BSP × macho JIC (200BJ)
Alguns curvos 90° têm versão longa, marcada com L no final (ex.: FJ90 06-06 L).

A etiqueta pode trazer o código do fornecedor (ex.: 100FJ-06-06, 190FD-16-06-T10). Nesse caso devolva-o exatamente como está.
Se houver etiqueta: leia SOMENTE o código do terminal, ignore lote, marca, código de barras e outras palavras. Traços sempre com 2 dígitos (6 -> 06).
Se não houver etiqueta: examine a peça (macho ou fêmea, porca giratória, cone JIC 37°, vedação boleada 60°, face plana ORFS com anel, rosca métrica DKO com tubo, rosca cônica NPT, banjo/olhal, flange, ângulo reto/45°/90°) e estime o código. Se as medidas forem estimadas, a confiança deve ser no máximo 0.5.

Responda só JSON: {"codigo":"string ou null","origem":"etiqueta|peca","confianca":0.0-1.0,"observacao":"frase curta em português"}`;

  window.CATALOGO = { TABLE, DOUBLE, IMBMJ, CODES, convert, PROMPT_FOTO };
})();
