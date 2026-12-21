// Minimaler PDF-Generator (A4, Helvetica, WinAnsi) für Anschreiben – ohne externe Bibliotheken.
import { letterParts } from './logic.js';

// Helvetica-Laufweiten (1/1000 em) für ASCII 32–126
const W = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
// Unicode → WinAnsi-Byte (+ Breite)
const EXT = {
  'ä': [0xe4, 556], 'ö': [0xf6, 556], 'ü': [0xfc, 556], 'Ä': [0xc4, 667], 'Ö': [0xd6, 778], 'Ü': [0xdc, 722], 'ß': [0xdf, 611],
  'é': [0xe9, 556], 'è': [0xe8, 556], 'à': [0xe0, 556], 'á': [0xe1, 556], 'ç': [0xe7, 500], 'ñ': [0xf1, 556], 'ó': [0xf3, 556], 'ô': [0xf4, 556], 'î': [0xee, 278], 'ê': [0xea, 556],
  'É': [0xc9, 667], '€': [0x80, 556], '–': [0x96, 556], '—': [0x97, 1000], '„': [0x84, 333], '“': [0x93, 333], '”': [0x94, 333],
  '‚': [0x82, 222], '‘': [0x91, 222], '’': [0x92, 222], '•': [0x95, 350], '…': [0x85, 1000], '·': [0xb7, 278], '°': [0xb0, 400], '§': [0xa7, 556],
  '\u00a0': [0x20, 278], '²': [0xb2, 333], '³': [0xb3, 333], '½': [0xbd, 834], '×': [0xd7, 584],
};

function enc(ch) {
  const c = ch.charCodeAt(0);
  if (c >= 32 && c <= 126) return [c, W[c - 32]];
  if (EXT[ch]) return EXT[ch];
  if (c >= 0xa0 && c <= 0xff) return [c, 556];
  return [0x3f, 556]; // '?'
}

export function textWidth(s, size, bold = false) {
  let w = 0; for (const ch of String(s)) w += enc(ch)[1];
  return (w * size * (bold ? 1.06 : 1)) / 1000;
}

export function wrap(text, size, maxW, bold = false) {
  const out = []; let line = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const t = line ? line + ' ' + word : word;
    if (textWidth(t, size, bold) <= maxW || !line) line = t; else { out.push(line); line = word; }
  }
  if (line) out.push(line);
  return out;
}

const pdfStr = (s) => {
  let o = '';
  for (const ch of String(s)) {
    const b = enc(ch)[0];
    o += b === 0x28 || b === 0x29 || b === 0x5c ? '\\' + String.fromCharCode(b) : String.fromCharCode(b);
  }
  return '(' + o + ')';
};

// Baut aus Seiten (Liste von Zeichenoperationen) ein gültiges PDF; liefert Uint8Array.
export function buildPdf(pages, title = 'Dokument') {
  const objs = [];
  const add = (s) => { objs.push(s); return objs.length; };
  const catalog = add(null); const pagesId = add(null);
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids = [];
  for (const ops of pages) {
    const content = ops.map((o) => `BT /${o.bold ? 'F2' : 'F1'} ${o.size} Tf ${o.x.toFixed(2)} ${o.y.toFixed(2)} Td ${pdfStr(o.text)} Tj ET`).join('\n');
    const cId = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${cId} 0 R >>`));
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
  const info = add(`<< /Title ${pdfStr(title)} /Producer (Job-App) >>`);
  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}

// Anschreiben im Geschäftsbrief-Layout (angelehnt an DIN 5008)
export function letterPdf(profile, app, date) {
  const P = letterParts(profile, app, date);
  const L = 70.9; const R = 595.28 - 56.7; const maxW = R - L; const size = 11; const lh = 15.5; const bottom = 70;
  const pages = [[]]; let y = 790;
  const page = () => pages[pages.length - 1];
  const put = (text, opts = {}) => page().push({ x: opts.x ?? L, y, text, size: opts.size || size, bold: !!opts.bold });
  const need = (h) => { if (y - h < bottom) { pages.push([]); y = 790; } };

  // Absender (rechtsbündig oben)
  P.sender.forEach((s, i) => { const sz = i === 0 ? 12 : 9.5; put(s, { x: R - textWidth(s, sz, i === 0), size: sz, bold: i === 0 }); y -= i === 0 ? 15 : 12; });
  // Empfänger
  y = Math.min(y - 30, 700);
  P.recipient.forEach((s) => { put(s); y -= lh; });
  // Datum
  y = Math.min(y - 20, 590);
  put(P.date, { x: R - textWidth(P.date, size) }); y -= 34;
  // Betreff
  wrap(P.subject, 11.5, maxW, true).forEach((s) => { need(lh); put(s, { bold: true, size: 11.5 }); y -= lh; });
  y -= 14; need(lh); put(P.salutation); y -= lh + 6;
  for (const para of P.body) {
    for (const s of wrap(para, size, maxW)) { need(lh); put(s); y -= lh; }
    y -= 7;
  }
  y -= 6; need(lh * 5); put(P.closing); y -= lh * 3.2; if (P.name) { put(P.name); y -= lh; }
  if (P.enclosure) { y -= lh; need(lh); put(P.enclosure, { size: 9.5 }); }
  return buildPdf(pages, P.subject || 'Anschreiben');
}
