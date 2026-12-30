// ScribeMD 8 - conversions d'import et d'export (module pur, testable sous Node).
// Formats d'export : Markdown, HTML, DOCX, ODT, RTF, PDF, LaTeX, EPUB.
// Formats d'import : Markdown/TXT, DOCX, ODT, RTF, HTML, EPUB, LaTeX.

import { parseMarkdown, parseTableMarkdown, escapeHtml } from './markdown.js?v=8.0.3i';
import { buildZip, readZip } from './zip.js?v=8.0.3i';

// ------------------------------------------------------------
// Utilitaires texte
// ------------------------------------------------------------

function textToBytes(value) {
  return new TextEncoder().encode(String(value == null ? '' : value));
}

function bytesToText(bytes) {
  return new TextDecoder('utf-8').decode(bytes);
}

function toBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  if (typeof input === 'string') return textToBytes(input);
  return new Uint8Array(0);
}

function inputToText(input) {
  if (typeof input === 'string') return input;
  return bytesToText(toBytes(input));
}

const ENTITY_MAP = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', hellip: '\u2026', mdash: '\u2014', ndash: '\u2013', laquo: '\u00ab', raquo: '\u00bb', rsquo: '\u2019', lsquo: '\u2018', ldquo: '\u201c', rdquo: '\u201d', oelig: '\u0153', OElig: '\u0152', euro: '\u20ac' };

function decodeEntities(value) {
  return String(value == null ? '' : value).replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[A-Za-z][A-Za-z0-9]+);/g, function (match, body) {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10FFFF) {
        try { return String.fromCodePoint(code); } catch (e) { return match; }
      }
      return match;
    }
    return Object.prototype.hasOwnProperty.call(ENTITY_MAP, body) ? ENTITY_MAP[body] : match;
  });
}

function xmlEscape(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeTitle(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
}

// ------------------------------------------------------------
// Analyse Markdown enrichie (runs de style)
// ------------------------------------------------------------

export function parseInlineRuns(value) {
  const out = [];
  function push(text, style) {
    if (text) out.push(Object.assign({ text: text }, style || {}));
  }
  function parse(str, style) {
    let i = 0;
    let buf = '';
    function flush() {
      if (buf) { push(buf, style); buf = ''; }
    }
    while (i < str.length) {
      const rest = str.slice(i);
      let match;
      if (rest[0] === '\\' && rest.length > 1 && /[\\`*_{}\[\]()#+\-.!~|>]/.test(rest[1])) {
        buf += rest[1]; i += 2; continue;
      }
      if (rest[0] === '`') {
        const end = rest.indexOf('`', 1);
        if (end > 1) {
          flush();
          parse(rest.slice(1, end), Object.assign({}, style, { code: true }));
          i += end + 1;
          continue;
        }
      }
      if ((match = rest.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:[^)]*)\)/))) {
        flush();
        out.push({ text: match[1] || match[2], image: true, src: match[2] });
        i += match[0].length;
        continue;
      }
      if ((match = rest.match(/^\[([^\]]*)\]\(([^)\s]+)\)/))) {
        flush();
        parse(match[1] || match[2], Object.assign({}, style, { link: match[2] }));
        i += match[0].length;
        continue;
      }
      if (rest.startsWith('**') || rest.startsWith('__')) {
        const marker = rest.slice(0, 2);
        const end = rest.indexOf(marker, 2);
        if (end > 0) {
          flush();
          parse(rest.slice(2, end), Object.assign({}, style, { bold: true }));
          i += end + 2;
          continue;
        }
      }
      if (rest.startsWith('~~')) {
        const end = rest.indexOf('~~', 2);
        if (end > 0) {
          flush();
          parse(rest.slice(2, end), Object.assign({}, style, { strike: true }));
          i += end + 2;
          continue;
        }
      }
      if (rest[0] === '*' || rest[0] === '_') {
        const marker = rest[0];
        let end = -1;
        if (rest.length > 2 && !/\s/.test(rest[1])) {
          end = rest.indexOf(marker, 1);
          while (end > 0 && /\s/.test(rest[end - 1])) end = rest.indexOf(marker, end + 1);
          if (marker === '_' && end > 0 && /[A-Za-z0-9]/.test(rest[end + 1] || '')) end = -1;
        }
        if (end > 1) {
          flush();
          parse(rest.slice(1, end), Object.assign({}, style, { italic: true }));
          i += end + 1;
          continue;
        }
      }
      buf += rest[0];
      i += 1;
    }
    flush();
  }
  parse(String(value == null ? '' : value), {});
  if (!out.length) out.push({ text: '' });
  return out;
}

function plainInline(value) {
  return parseInlineRuns(value).map(function (run) { return run.text; }).join('');
}

function documentBlocks(title, markdown) {
  const blocks = parseMarkdown(markdown);
  const cleanTitle = normalizeTitle(title);
  if (cleanTitle && !(blocks[0] && blocks[0].type === 'h1')) {
    blocks.unshift({ type: 'h1', text: cleanTitle });
  }
  return blocks;
}

function tableData(block) {
  return parseTableMarkdown(block && block.text) || { rows: [], aligns: [] };
}

// ------------------------------------------------------------
// Export HTML
// ------------------------------------------------------------

function htmlInline(runs) {
  return runs.map(function (run) {
    let inner = escapeHtml(run.text);
    if (run.code) inner = '<code>' + inner + '</code>';
    if (run.italic) inner = '<em>' + inner + '</em>';
    if (run.bold) inner = '<strong>' + inner + '</strong>';
    if (run.strike) inner = '<s>' + inner + '</s>';
    if (run.link) {
      const href = String(run.link);
      if (/^(https?:\/\/|mailto:|#)/i.test(href)) inner = '<a href="' + escapeHtml(href) + '">' + inner + '</a>';
    }
    if (run.image) inner = '[Image : ' + inner + ']';
    return inner;
  }).join('');
}

function renderTableHtml(block, xhtml) {
  const table = tableData(block);
  if (!table.rows.length) return '';
  let html = '<table><thead><tr>';
  table.rows[0].forEach(function (cell, idx) {
    const align = table.aligns[idx] && table.aligns[idx] !== 'left' ? ' style="text-align:' + table.aligns[idx] + '"' : '';
    html += '<th' + align + '>' + htmlInline(parseInlineRuns(cell)) + '</th>';
  });
  html += '</tr></thead><tbody>';
  for (let r = 1; r < table.rows.length; r++) {
    html += '<tr>';
    table.rows[r].forEach(function (cell, idx) {
      const align = table.aligns[idx] && table.aligns[idx] !== 'left' ? ' style="text-align:' + table.aligns[idx] + '"' : '';
      html += '<td' + align + '>' + htmlInline(parseInlineRuns(cell)) + '</td>';
    });
    html += '</tr>';
  }
  html += '</tbody></table>';
  return html;
}

export function renderBlocksHtml(blocks, options) {
  const opts = options || {};
  const xhtml = Boolean(opts.xhtml);
  const withIds = Boolean(opts.ids);
  let html = '';
  let index = 0;
  let headingId = 0;
  let orderedIndex = 0;
  let listOpen = '';
  function closeList() {
    if (listOpen) { html += '</' + listOpen + '>'; listOpen = ''; }
  }
  blocks.forEach(function (block) {
    const type = block.type || 'p';
    if (type === 'li' || type === 'oli') {
      const wanted = type === 'li' ? 'ul' : 'ol';
      if (listOpen !== wanted) { closeList(); html += '<' + wanted + '>'; listOpen = wanted; }
      html += '<li>' + htmlInline(parseInlineRuns(block.text)) + '</li>';
      return;
    }
    closeList();
    if (type === 'oli') orderedIndex += 1; else orderedIndex = 0;
    if (type === 'h1' || type === 'h2' || type === 'h3' || type === 'h4') {
      const idAttr = withIds ? ' id="h-' + (headingId++) + '"' : '';
      html += '<' + type + idAttr + '>' + htmlInline(parseInlineRuns(block.text)) + '</' + type + '>';
    } else if (type === 'quote') {
      html += '<blockquote><p>' + htmlInline(parseInlineRuns(block.text)) + '</p></blockquote>';
    } else if (type === 'hr') {
      html += xhtml ? '<hr />' : '<hr>';
    } else if (type === 'image') {
      const src = String(block.src || '');
      const alt = String(block.alt || '');
      const safeSrc = /^(https?:|data:image\/|img:|\.|\/)/i.test(src) ? src : '';
      if (safeSrc) {
        const img = '<img src="' + escapeHtml(safeSrc) + '" alt="' + escapeHtml(alt) + '"' + (xhtml ? ' /' : '') + '>';
        html += '<figure>' + img + (alt ? '<figcaption>' + escapeHtml(alt) + '</figcaption>' : '') + '</figure>';
      } else {
        html += '<p class="image-placeholder">[Image : ' + escapeHtml(alt || src) + ']</p>';
      }
    } else if (type === 'table') {
      html += renderTableHtml(block, xhtml);
    } else {
      html += '<p>' + htmlInline(parseInlineRuns(block.text)) + '</p>';
    }
    index += 1;
  });
  closeList();
  return html;
}

export function markdownToHtml(title, markdown) {
  const blocks = documentBlocks(title, markdown);
  const docTitle = normalizeTitle(title) || 'Sans titre';
  return '<!DOCTYPE html>\n' +
    '<html lang="fr">\n<head>\n<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '<title>' + escapeHtml(docTitle) + '</title>\n' +
    '<style>\n' +
    'body{margin:0;background:#f6f4ef;color:#22201c;font-family:Georgia,"Times New Roman",serif;line-height:1.65;}\n' +
    'main{max-width:46rem;margin:0 auto;padding:3rem 1.5rem 5rem;}\n' +
    'h1,h2,h3,h4{font-family:system-ui,sans-serif;line-height:1.25;margin:2rem 0 .7rem;}\n' +
    'h1{font-size:2rem;}h2{font-size:1.55rem;}h3{font-size:1.25rem;}h4{font-size:1.05rem;}\n' +
    'p{margin:0 0 1rem;}blockquote{margin:1.2rem 0;padding:.4rem 1rem;border-left:3px solid #b08b5a;color:#555;}\n' +
    'code{font-family:Consolas,"Courier New",monospace;background:#eae6dc;padding:.1em .3em;border-radius:4px;font-size:.9em;}\n' +
    'pre{background:#eae6dc;padding:1rem;overflow:auto;border-radius:6px;}\n' +
    'figure{margin:1.5rem 0;text-align:center;}figure img{max-width:100%;height:auto;}figcaption{font-size:.85rem;color:#666;margin-top:.4rem;}\n' +
    'table{border-collapse:collapse;width:100%;margin:1.2rem 0;font-family:system-ui,sans-serif;font-size:.92rem;}\n' +
    'th,td{border:1px solid #cfc8b8;padding:.4rem .6rem;text-align:left;}th{background:#eae6dc;}\n' +
    'hr{border:0;border-top:1px solid #cfc8b8;margin:2rem 0;}\n' +
    '@media print{body{background:#fff;}main{max-width:none;padding:0;}}\n' +
    '</style>\n</head>\n<body>\n<main>\n' +
    renderBlocksHtml(blocks) +
    '\n</main>\n</body>\n</html>\n';
}

// ------------------------------------------------------------
// Export RTF
// ------------------------------------------------------------

function rtfEscape(value) {
  const text = String(value == null ? '' : value);
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const code = text.charCodeAt(i);
    if (ch === '\\' || ch === '{' || ch === '}') out += '\\' + ch;
    else if (ch === '\n') out += '\\line ';
    else if (ch === '\t') out += '\\tab ';
    else if (code < 128) out += ch;
    else out += '\\u' + (code > 32767 ? code - 65536 : code) + '?';
  }
  return out;
}

function rtfInline(runs) {
  return runs.map(function (run) {
    if (run.image) return rtfEscape('[Image : ' + run.text + ']');
    let prefix = '';
    let suffix = '';
    if (run.link) suffix += ' (' + run.link + ')';
    if (run.code) { prefix += '\\f1 '; suffix = '\\f0 ' + suffix; }
    if (run.bold) { prefix += '\\b '; suffix = '\\b0 ' + suffix; }
    if (run.italic) { prefix += '\\i '; suffix = '\\i0 ' + suffix; }
    if (run.strike) { prefix += '\\strike '; suffix = '\\strike0 ' + suffix; }
    return prefix + rtfEscape(run.text) + suffix;
  }).join('');
}

function rtfTable(block) {
  const table = tableData(block);
  if (!table.rows.length) return '';
  const cols = Math.max(1, table.rows[0].length);
  const width = Math.floor(9360 / cols);
  let out = '';
  table.rows.forEach(function (row) {
    out += '\\trowd\\trgaph108';
    for (let c = 0; c < cols; c++) out += '\\cellx' + ((c + 1) * width);
    row.forEach(function (cell) {
      out += '\\pard\\intbl\\sa0 ' + rtfInline(parseInlineRuns(cell)) + '\\cell ';
    });
    out += '\\row\n';
  });
  out += '\\pard\n';
  return out;
}

export function markdownToRtf(title, markdown) {
  const blocks = documentBlocks(title, markdown);
  const docTitle = normalizeTitle(title) || 'Sans titre';
  let body = '';
  let ordered = 0;
  blocks.forEach(function (block) {
    const type = block.type || 'p';
    if (type === 'h1' || type === 'h2' || type === 'h3' || type === 'h4') {
      ordered = 0;
      const size = type === 'h1' ? 36 : type === 'h2' ? 30 : type === 'h3' ? 26 : 23;
      body += '\\pard\\sa180\\sb160\\b\\fs' + size + ' ' + rtfInline(parseInlineRuns(block.text)) + '\\b0\\par\n';
    } else if (type === 'quote') {
      ordered = 0;
      body += '\\pard\\li540\\ri400\\sa120\\i ' + rtfInline(parseInlineRuns(block.text)) + '\\i0\\par\n';
    } else if (type === 'li') {
      ordered = 0;
      body += '\\pard\\li420\\fi-240\\sa80 ' + rtfInline(parseInlineRuns('- ' + block.text)) + '\\par\n';
    } else if (type === 'oli') {
      ordered += 1;
      body += '\\pard\\li420\\fi-240\\sa80 ' + rtfInline(parseInlineRuns(ordered + '. ' + block.text)) + '\\par\n';
    } else if (type === 'hr') {
      ordered = 0;
      body += '\\pard\\sa160\\brdrb\\brdrs\\brdrw10\\brsp20 \\par\n';
    } else if (type === 'image') {
      ordered = 0;
      body += '\\pard\\qc\\i ' + rtfEscape('[Image : ' + (block.alt || block.src || '') + ']') + '\\i0\\par\n';
    } else if (type === 'table') {
      ordered = 0;
      body += rtfTable(block);
    } else {
      ordered = 0;
      body += '\\pard\\sa120 ' + rtfInline(parseInlineRuns(block.text)) + '\\par\n';
    }
  });
  return '{\\rtf1\\ansi\\ansicpg1252\\deff0' +
    '{\\fonttbl{\\f0\\froman\\fcharset0 Georgia;}{\\f1\\fmodern\\fcharset0 Courier New;}}' +
    '{\\info{\\title ' + rtfEscape(docTitle) + '}}' +
    '\\paperw11906\\paperh16838\\margl1134\\margr1134\\margt1134\\margb1134\n' +
    body + '}';
}

// ------------------------------------------------------------
// Export LaTeX
// ------------------------------------------------------------

function latexEscape(value) {
  return String(value == null ? '' : value)
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([{}])/g, '\\$1')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}')
    .replace(/&/g, '\\&')
    .replace(/%/g, '\\%')
    .replace(/\$/g, '\\$')
    .replace(/#/g, '\\#')
    .replace(/_/g, '\\_');
}

function latexInline(runs) {
  return runs.map(function (run) {
    if (run.image) return '\\textit{[Image : ' + latexEscape(run.text) + ']}';
    let text = latexEscape(run.text);
    if (run.code) text = '\\texttt{' + text + '}';
    if (run.bold) text = '\\textbf{' + text + '}';
    if (run.italic) text = '\\emph{' + text + '}';
    if (run.strike) text = '\\sout{' + text + '}';
    if (run.link) text = '\\href{' + latexEscape(run.link).replace(/\\textbackslash\{\}/g, '\\') + '}{' + text + '}';
    return text;
  }).join('');
}

function latexTable(block) {
  const table = tableData(block);
  if (!table.rows.length) return '';
  const cols = table.rows[0].length;
  const spec = table.aligns.map(function (a) { return a === 'center' ? 'c' : a === 'right' ? 'r' : 'l'; }).join('') || 'l';
  let out = '\\begin{center}\n\\begin{tabular}{' + spec + '}\n';
  table.rows.forEach(function (row, r) {
    const cells = row.map(function (cell) { return latexInline(parseInlineRuns(cell)); });
    out += cells.join(' & ') + ' \\\\\n';
    if (r === 0) out += '\\hline\n';
  });
  out += '\\end{tabular}\n\\end{center}\n\n';
  return out;
}

export function markdownToLatex(title, markdown) {
  const blocks = documentBlocks(title, markdown);
  let body = '';
  let ordered = 0;
  let openList = '';
  function closeList() {
    if (openList) { body += '\\end{' + openList + '}\n\n'; openList = ''; }
  }
  blocks.forEach(function (block) {
    const type = block.type || 'p';
    if (type === 'li' || type === 'oli') {
      const wanted = type === 'li' ? 'itemize' : 'enumerate';
      if (openList !== wanted) { closeList(); body += '\\begin{' + wanted + '}\n'; openList = wanted; }
      body += '  \\item ' + latexInline(parseInlineRuns(block.text)) + '\n';
      return;
    }
    closeList();
    if (type === 'h1') body += '\\section{' + latexInline(parseInlineRuns(block.text)) + '}\n\n';
    else if (type === 'h2') body += '\\subsection{' + latexInline(parseInlineRuns(block.text)) + '}\n\n';
    else if (type === 'h3') body += '\\subsubsection{' + latexInline(parseInlineRuns(block.text)) + '}\n\n';
    else if (type === 'h4') body += '\\paragraph{' + latexInline(parseInlineRuns(block.text)) + '}\n\n';
    else if (type === 'quote') body += '\\begin{quote}\n' + latexInline(parseInlineRuns(block.text)) + '\n\\end{quote}\n\n';
    else if (type === 'hr') body += '\\begin{center}\\rule{0.5\\linewidth}{0.4pt}\\end{center}\n\n';
    else if (type === 'image') body += '\\begin{center}\\textit{[Image : ' + latexEscape(block.alt || block.src || '') + ']}\\end{center}\n\n';
    else if (type === 'table') body += latexTable(block);
    else body += latexInline(parseInlineRuns(block.text)) + '\n\n';
  });
  closeList();
  return '\\documentclass[11pt,a4paper]{article}\n' +
    '\\usepackage[utf8]{inputenc}\n' +
    '\\usepackage[T1]{fontenc}\n' +
    '\\usepackage[french]{babel}\n' +
    '\\usepackage[margin=2.2cm]{geometry}\n' +
    '\\usepackage{graphicx}\n' +
    '\\usepackage[normalem]{ulem}\n' +
    '\\usepackage[hidelinks]{hyperref}\n' +
    '\\title{' + latexEscape(normalizeTitle(title) || 'Sans titre') + '}\n' +
    '\\date{}\n' +
    '\\begin{document}\n' +
    '\\maketitle\n\n' +
    body.replace(/\\section\{[^\n]*\}\n\n/, '') + // le titre est deja rendu par \maketitle
    '\\end{document}\n';
}

// ------------------------------------------------------------
// Export DOCX
// ------------------------------------------------------------

function docxRun(text, style, state) {
  const s = style || {};
  let inner = xmlEscape(text);
  if (s.code) inner = '<w:t xml:space="preserve">' + inner + '</w:t>';
  else inner = '<w:t xml:space="preserve">' + inner + '</w:t>';
  let props = '';
  if (s.bold) props += '<w:b/>';
  if (s.italic) props += '<w:i/>';
  if (s.strike) props += '<w:strike/>';
  if (s.code) props += '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="20"/>';
  if (s.link) props += '<w:color w:val="0563C1"/><w:u w:val="single"/>';
  if (state && state.runExtra) props += state.runExtra;
  return '<w:r>' + (props ? '<w:rPr>' + props + '</w:rPr>' : '') + inner + '</w:r>';
}

function docxInline(runs, state) {
  let out = '';
  runs.forEach(function (run) {
    if (run.image) {
      out += docxRun('[Image : ' + run.text + ']', { italic: true }, state);
      return;
    }
    if (run.link && /^(https?:|mailto:)/i.test(run.link) && state && state.addRel) {
      const rid = state.addRel(run.link);
      out += '<w:hyperlink r:id="' + rid + '" w:history="1">' + docxRun(run.text, Object.assign({}, run, { link: true }), state) + '</w:hyperlink>';
      return;
    }
    out += docxRun(run.text, run, state);
  });
  return out;
}

function docxParagraph(runs, styleId, state, extraProps) {
  const styleMap = { h1: ['Heading1', '<w:sz w:val="36"/><w:b/>'], h2: ['Heading2', '<w:sz w:val="30"/><w:b/>'], h3: ['Heading3', '<w:sz w:val="26"/><w:b/>'], h4: ['Heading4', '<w:sz w:val="23"/><w:b/>'] };
  const mapped = styleMap[styleId];
  const pStyle = mapped ? mapped[0] : (styleId || 'Normal');
  const extra = mapped ? mapped[1] : '';
  const localState = Object.assign({}, state, { runExtra: extra + (state && state.runExtra ? state.runExtra : '') });
  const pPr = '<w:pPr><w:pStyle w:val="' + pStyle + '"/>' + (extraProps || '') + '</w:pPr>';
  return '<w:p>' + pPr + docxInline(runs, localState) + '</w:p>';
}

function docxTable(block, state) {
  const table = tableData(block);
  if (!table.rows.length) return '';
  const cols = Math.max(1, table.rows[0].length);
  let xml = '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>' +
    '<w:top w:val="single" w:sz="4" w:color="BFBFBF"/><w:left w:val="single" w:sz="4" w:color="BFBFBF"/>' +
    '<w:bottom w:val="single" w:sz="4" w:color="BFBFBF"/><w:right w:val="single" w:sz="4" w:color="BFBFBF"/>' +
    '<w:insideH w:val="single" w:sz="4" w:color="BFBFBF"/><w:insideV w:val="single" w:sz="4" w:color="BFBFBF"/>' +
    '</w:tblBorders></w:tblPr>';
  table.rows.forEach(function (row, r) {
    xml += '<w:tr>';
    for (let c = 0; c < cols; c++) {
      const cell = row[c] || '';
      const runs = parseInlineRuns(cell).map(function (run) { return r === 0 ? Object.assign({}, run, { bold: true }) : run; });
      xml += '<w:tc><w:tcPr><w:tcW w:w="' + Math.floor(9000 / cols) + '" w:type="dxa"/></w:tcPr>' +
        docxParagraph(runs, 'Normal', state, '<w:spacing w:before="40" w:after="40"/>') + '</w:tc>';
    }
    xml += '</w:tr>';
  });
  xml += '</w:tbl><w:p><w:pPr><w:spacing w:after="80"/></w:pPr></w:p>';
  return xml;
}

export function markdownToDocx(title, markdown) {
  const blocks = documentBlocks(title, markdown);
  const docTitle = normalizeTitle(title) || 'Sans titre';
  const rels = [];
  let nextRel = 2;
  const state = {
    runExtra: '',
    addRel: function (url) {
      const id = 'rId' + nextRel++;
      rels.push({ id: id, url: url });
      return id;
    }
  };
  let bodyXml = '';
  let ordered = 0;
  blocks.forEach(function (block) {
    const type = block.type || 'p';
    if (type === 'h1' || type === 'h2' || type === 'h3' || type === 'h4') {
      ordered = 0;
      bodyXml += docxParagraph(parseInlineRuns(block.text), type, state);
    } else if (type === 'li') {
      ordered = 0;
      bodyXml += docxParagraph(parseInlineRuns('- ' + block.text), 'ListParagraph', state);
    } else if (type === 'oli') {
      ordered += 1;
      bodyXml += docxParagraph(parseInlineRuns(ordered + '. ' + block.text), 'ListParagraph', state);
    } else if (type === 'quote') {
      ordered = 0;
      bodyXml += docxParagraph(parseInlineRuns(block.text), 'Quote', state);
    } else if (type === 'hr') {
      ordered = 0;
      bodyXml += '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="BFBFBF"/></w:pBdr></w:pPr></w:p>';
    } else if (type === 'image') {
      ordered = 0;
      bodyXml += docxParagraph(parseInlineRuns('[Image : ' + (block.alt || block.src || '') + ']'), 'Quote', state);
    } else if (type === 'table') {
      ordered = 0;
      bodyXml += docxTable(block, state);
    } else {
      ordered = 0;
      bodyXml += docxParagraph(parseInlineRuns(block.text), 'Normal', state);
    }
  });
  const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<w:body>' + bodyXml +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>' +
    '</w:body></w:document>';
  const stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:cs="Georgia"/><w:sz w:val="22"/><w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="160"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="220" w:after="120"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="100"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading4"><w:name w:val="heading 4"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="180" w:after="80"/><w:outlineLvl w:val="3"/></w:pPr><w:rPr><w:b/><w:sz w:val="23"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="520" w:right="360"/></w:pPr><w:rPr><w:i/><w:color w:val="555555"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="360" w:hanging="180"/><w:spacing w:after="80"/></w:pPr></w:style>' +
    '</w:styles>';
  const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '</Types>';
  const rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';
  function relid(n) { return 'rId' + (n + 2); }
  let docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>';
  rels.forEach(function (rel) {
    docRels += '<Relationship Id="' + rel.id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="' + xmlEscape(rel.url) + '" TargetMode="External"/>';
  });
  docRels += '</Relationships>';
  return buildZip([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rootRels },
    { name: 'word/document.xml', data: documentXml },
    { name: 'word/styles.xml', data: stylesXml },
    { name: 'word/_rels/document.xml.rels', data: docRels }
  ]);
}

// ------------------------------------------------------------
// Export ODT
// ------------------------------------------------------------

function odtInline(runs) {
  return runs.map(function (run) {
    if (run.image) return xmlEscape('[Image : ' + run.text + ']');
    let inner = xmlEscape(run.text);
    if (run.code) inner = '<text:span text:style-name="TCode">' + inner + '</text:span>';
    if (run.italic) inner = '<text:span text:style-name="TItalic">' + inner + '</text:span>';
    if (run.bold) inner = '<text:span text:style-name="TBold">' + inner + '</text:span>';
    if (run.strike) inner = '<text:span text:style-name="TStrike">' + inner + '</text:span>';
    if (run.link) inner = '<text:a xlink:type="simple" xlink:href="' + xmlEscape(run.link) + '">' + inner + '</text:a>';
    return inner;
  }).join('');
}

export function markdownToOdt(title, markdown) {
  const blocks = documentBlocks(title, markdown);
  const docTitle = normalizeTitle(title) || 'Sans titre';
  let body = '';
  let listType = '';
  let orderedCount = 0;
  function closeList() {
    if (listType) { body += '</text:list>'; listType = ''; orderedCount = 0; }
  }
  let tableIndex = 0;
  blocks.forEach(function (block) {
    const type = block.type || 'p';
    if (type === 'li' || type === 'oli') {
      const wanted = type === 'li' ? 'bullet' : 'number';
      if (listType !== wanted) {
        closeList();
        listType = wanted;
        body += '<text:list text:style-name="' + (wanted === 'bullet' ? 'LBullet' : 'LNumber') + '">';
      }
      const pStyle = type === 'oli' ? 'PNumber' : 'PList';
      body += '<text:list-item><text:p text:style-name="' + pStyle + '">' + odtInline(parseInlineRuns(block.text)) + '</text:p></text:list-item>';
      return;
    }
    closeList();
    if (type === 'h1' || type === 'h2' || type === 'h3' || type === 'h4') {
      const level = type === 'h1' ? 1 : type === 'h2' ? 2 : type === 'h3' ? 3 : 4;
      body += '<text:h text:style-name="PH' + level + '" text:outline-level="' + level + '">' + odtInline(parseInlineRuns(block.text)) + '</text:h>';
    } else if (type === 'quote') {
      body += '<text:p text:style-name="PQuote">' + odtInline(parseInlineRuns(block.text)) + '</text:p>';
    } else if (type === 'hr') {
      body += '<text:p text:style-name="PHr">—</text:p>';
    } else if (type === 'image') {
      body += '<text:p text:style-name="PImage">' + xmlEscape('[Image : ' + (block.alt || block.src || '') + ']') + '</text:p>';
    } else if (type === 'table') {
      tableIndex += 1;
      const name = 'Table' + tableIndex;
      const table = tableData(block);
      if (table.rows.length) {
        body += '<table:table table:name="' + name + '"><table:table-column table:number-columns-repeated="' + Math.max(1, table.rows[0].length) + '"/>';
        table.rows.forEach(function (row, r) {
          body += '<table:table-row>';
          row.forEach(function (cell) {
            const runs = parseInlineRuns(cell).map(function (run) { return r === 0 ? Object.assign({}, run, { bold: true }) : run; });
            body += '<table:table-cell office:value-type="string"><text:p text:style-name="PTableCell">' + odtInline(runs) + '</text:p></table:table-cell>';
          });
          body += '</table:table-row>';
        });
        body += '</table:table><text:p text:style-name="PStandard"></text:p>';
      }
    } else {
      body += '<text:p text:style-name="PStandard">' + odtInline(parseInlineRuns(block.text)) + '</text:p>';
    }
  });
  closeList();

  const autoStyles = '<office:automatic-styles>' +
    '<style:style style:name="PStandard" style:family="paragraph"><style:paragraph-properties fo:margin-bottom="0.18cm"/></style:style>' +
    '<style:style style:name="PH1" style:family="paragraph"><style:paragraph-properties fo:margin-top="0.5cm" fo:margin-bottom="0.2cm"/><style:text-properties fo:font-size="18pt" fo:font-weight="bold"/></style:style>' +
    '<style:style style:name="PH2" style:family="paragraph"><style:paragraph-properties fo:margin-top="0.4cm" fo:margin-bottom="0.16cm"/><style:text-properties fo:font-size="15pt" fo:font-weight="bold"/></style:style>' +
    '<style:style style:name="PH3" style:family="paragraph"><style:paragraph-properties fo:margin-top="0.35cm" fo:margin-bottom="0.14cm"/><style:text-properties fo:font-size="13pt" fo:font-weight="bold"/></style:style>' +
    '<style:style style:name="PH4" style:family="paragraph"><style:paragraph-properties fo:margin-top="0.3cm" fo:margin-bottom="0.12cm"/><style:text-properties fo:font-size="11.5pt" fo:font-weight="bold"/></style:style>' +
    '<style:style style:name="PQuote" style:family="paragraph"><style:paragraph-properties fo:margin-left="1cm" fo:margin-right="0.6cm" fo:margin-bottom="0.2cm" fo:border-left="0.08cm solid #b08b5a" fo:padding-left="0.3cm"/><style:text-properties fo:font-style="italic" fo:color="#555555"/></style:style>' +
    '<style:style style:name="PHr" style:family="paragraph"><style:paragraph-properties fo:text-align="center" fo:margin-bottom="0.3cm"/><style:text-properties fo:color="#aaaaaa"/></style:style>' +
    '<style:style style:name="PImage" style:family="paragraph"><style:paragraph-properties fo:text-align="center" fo:margin-bottom="0.3cm"/><style:text-properties fo:font-style="italic" fo:color="#666666"/></style:style>' +
    '<style:style style:name="PList" style:family="paragraph"><style:paragraph-properties fo:margin-left="0.6cm" fo:text-indent="-0.35cm" fo:margin-bottom="0.08cm"/></style:style>' +
    '<style:style style:name="PNumber" style:family="paragraph"><style:paragraph-properties fo:margin-left="0.6cm" fo:text-indent="-0.35cm" fo:margin-bottom="0.08cm"/></style:style>' +
    '<style:style style:name="PTableCell" style:family="paragraph"><style:paragraph-properties fo:margin="0.05cm" fo:padding="0.1cm" fo:border="0.02cm solid #bfbfbf"/></style:style>' +
    '<style:style style:name="TBold" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>' +
    '<style:style style:name="TItalic" style:family="text"><style:text-properties fo:font-style="italic"/></style:style>' +
    '<style:style style:name="TStrike" style:family="text"><style:text-properties style:text-line-through-style="solid"/></style:style>' +
    '<style:style style:name="TCode" style:family="text"><style:text-properties style:font-name="Consolas" fo:font-size="10pt" fo:background-color="#eeeeee"/></style:style>' +
    '<text:list-style style:name="LBullet"><text:list-level-style-bullet text:level="1" text:bullet-char="•"><style:list-level-properties text:space-before="0.5cm" text:min-label-width="0.35cm"/></text:list-level-style-bullet></text:list-style>' +
    '<text:list-style style:name="LNumber"><text:list-level-style-number text:level="1" style:num-format="1"><style:list-level-properties text:space-before="0.5cm" text:min-label-width="0.4cm"/></text:list-level-style-number></text:list-style>' +
    '</office:automatic-styles>';

  const contentXml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" office:version="1.3">' +
    autoStyles + '<office:body><office:text>' + body + '</office:text></office:body></office:document-content>';
  const stylesXml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.3">' +
    '<office:font-face-decls><style:font-face style:name="Georgia" svg:font-family="Georgia" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"/><style:font-face style:name="Consolas" svg:font-family="Consolas" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"/></office:font-face-decls>' +
    '<office:styles><style:default-style style:family="paragraph"><style:paragraph-properties fo:margin-bottom="0.18cm"/><style:text-properties style:font-name="Georgia" fo:font-size="11pt"/></style:default-style></office:styles>' +
    '<office:automatic-styles><style:page-layout style:name="Mpm1"><style:page-layout-properties fo:page-width="21cm" fo:page-height="29.7cm" style:print-orientation="portrait" fo:margin-top="2cm" fo:margin-bottom="2cm" fo:margin-left="2cm" fo:margin-right="2cm"/></style:page-layout></office:automatic-styles>' +
    '<office:master-styles><style:master-page style:name="Standard" style:page-layout-name="Mpm1"/></office:master-styles></office:document-styles>';
  const manifestXml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">' +
    '<manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/>' +
    '<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>' +
    '<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>' +
    '<manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>' +
    '</manifest:manifest>';
  const metaXml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" office:version="1.3">' +
    '<office:meta><dc:title>' + xmlEscape(docTitle) + '</dc:title><meta:generator>ScribeMD 8</meta:generator></office:meta></office:document-meta>';
  return buildZip([
    { name: 'mimetype', data: 'application/vnd.oasis.opendocument.text' },
    { name: 'META-INF/manifest.xml', data: manifestXml },
    { name: 'content.xml', data: contentXml },
    { name: 'styles.xml', data: stylesXml },
    { name: 'meta.xml', data: metaXml }
  ]);
}

// ------------------------------------------------------------
// Export EPUB
// ------------------------------------------------------------

function simpleHash(value) {
  let h = 0x811c9dc5;
  const s = String(value || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return ('00000000' + h.toString(16)).slice(-8);
}

export function markdownToEpub(title, markdown) {
  const blocks = documentBlocks(title, markdown);
  const docTitle = normalizeTitle(title) || 'Sans titre';
  const hash = simpleHash(docTitle + '\n' + String(markdown || ''));
  const identifier = 'urn:uuid:' + hash + '-' + hash.slice(0, 4) + '-4' + hash.slice(1, 4) + '-8' + hash.slice(1, 4) + '-' + hash + hash.slice(0, 4);
  const fragment = renderBlocksHtml(blocks, { xhtml: true, ids: true });
  const headings = [];
  let headingIndex = 0;
  blocks.forEach(function (block) {
    if (block.type === 'h1' || block.type === 'h2' || block.type === 'h3' || block.type === 'h4') {
      headings.push({ id: 'h-' + (headingIndex++), text: block.text || '' });
    }
  });
  const xhtmlHead = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n' +
    '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="fr" lang="fr">\n' +
    '<head><meta charset="utf-8"/><title>' + escapeHtml(docTitle) + '</title><link rel="stylesheet" type="text/css" href="style.css"/></head>\n';
  const chapter = xhtmlHead + '<body>\n<section epub:type="chapter">\n' + fragment + '\n</section>\n</body>\n</html>\n';
  const navList = headings.length
    ? '<ol>' + headings.map(function (h) { return '<li><a href="chapter.xhtml#' + h.id + '">' + escapeHtml(h.text) + '</a></li>'; }).join('') + '</ol>'
    : '<ol><li><a href="chapter.xhtml">' + escapeHtml(docTitle) + '</a></li></ol>';
  const nav = xhtmlHead + '<body>\n<nav epub:type="toc" id="toc"><h1>Sommaire</h1>' + navList + '</nav>\n</body>\n</html>\n';
  const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const opf = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="fr">' +
    '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">' +
    '<dc:identifier id="bookid">' + identifier + '</dc:identifier>' +
    '<dc:title>' + escapeHtml(docTitle) + '</dc:title><dc:language>fr</dc:language>' +
    '<meta property="dcterms:modified">' + modified + '</meta>' +
    '</metadata><manifest>' +
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>' +
    '<item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/>' +
    '<item id="style" href="style.css" media-type="text/css"/>' +
    '</manifest><spine><itemref idref="chapter"/></spine></package>';
  const container = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">' +
    '<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>';
  const css = 'body{font-family:Georgia,serif;line-height:1.6;margin:1.2em;color:#222;}h1,h2,h3,h4{font-family:sans-serif;line-height:1.25;}p{margin:0 0 1em;}blockquote{border-left:3px solid #b08b5a;padding-left:1em;color:#555;font-style:italic;}table{border-collapse:collapse;}th,td{border:1px solid #bbb;padding:.3em .5em;}';
  return buildZip([
    { name: 'mimetype', data: 'application/epub+zip' },
    { name: 'META-INF/container.xml', data: container },
    { name: 'OEBPS/content.opf', data: opf },
    { name: 'OEBPS/nav.xhtml', data: nav },
    { name: 'OEBPS/chapter.xhtml', data: chapter },
    { name: 'OEBPS/style.css', data: css }
  ]);
}

// ------------------------------------------------------------
// Export PDF (generateur minimal, polices Type1 standard)
// ------------------------------------------------------------

const CP1252_MAP = { 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x2026: 0x85, 0x20AC: 0x80, 0x0152: 0x8C, 0x0153: 0x9C, 0x2122: 0x99 };

function pdfTextBytes(text) {
  const s = String(text == null ? '' : text);
  const out = [];
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    let byte;
    if (code === 9) byte = 32;
    else if (code < 128) byte = code;
    else if (code >= 160 && code <= 255) byte = code;
    else if (Object.prototype.hasOwnProperty.call(CP1252_MAP, code)) byte = CP1252_MAP[code];
    else byte = 63;
    if (byte === 40 || byte === 41 || byte === 92) out.push(92);
    out.push(byte);
  }
  return String.fromCharCode.apply(null, out);
}

function pdfWrap(text, size, maxWidth, factor) {
  const words = String(text == null ? '' : text).replace(/\t/g, ' ').split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines = [];
  let current = '';
  const limit = Math.max(8, Math.floor(maxWidth / (size * factor)));
  words.forEach(function (word) {
    if (!current.length) {
      while (word.length > limit) { lines.push(word.slice(0, limit)); word = word.slice(limit); }
      current = word;
    } else if ((current.length + 1 + word.length) <= limit) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = '';
      while (word.length > limit) { lines.push(word.slice(0, limit)); word = word.slice(limit); }
      current = word;
    }
  });
  if (current.length) lines.push(current);
  return lines;
}

export function markdownToPdf(title, markdown) {
  const blocks = documentBlocks(title, markdown);
  const pageWidth = 595;
  const pageHeight = 842;
  const margin = 56;
  const maxWidth = pageWidth - margin * 2;
  // items : lignes pre-positionnees avec police (1 Helvetica, 2 gras, 3 oblique, 4 Courier)
  const items = [];
  let ordered = 0;
  blocks.forEach(function (block, blockIndex) {
    const type = block.type || 'p';
    let gap = blockIndex === 0 ? 0 : 10;
    if (type === 'hr') { items.push({ hr: true, gapBefore: 8 }); return; }
    let font = 1;
    let size = 11;
    let prefix = '';
    let indent = 0;
    let factor = 0.5;
    let text = plainInline(block.text || '');
    if (type === 'h1') { font = 2; size = 20; factor = 0.55; gap = 18; }
    else if (type === 'h2') { font = 2; size = 16; factor = 0.55; gap = 16; }
    else if (type === 'h3') { font = 2; size = 13.5; factor = 0.55; gap = 14; }
    else if (type === 'h4') { font = 2; size = 11.5; factor = 0.55; gap = 12; }
    else if (type === 'quote') { font = 3; size = 11; indent = 24; text = text; }
    else if (type === 'li') { ordered = 0; prefix = '- '; indent = 18; }
    else if (type === 'oli') { ordered += 1; prefix = ordered + '. '; indent = 18; }
    else if (type === 'image') { font = 3; text = '[Image : ' + (block.alt || block.src || '') + ']'; gap = 10; }
    else if (type === 'table') {
      ordered = 0;
      const table = tableData(block);
      items.push({ lines: [], gapBefore: gap, empty: true });
      table.rows.forEach(function (row, r) {
        const line = row.join('   |   ');
        const wrapped = pdfWrap(line, 10, maxWidth, 0.5);
        wrapped.forEach(function (l, idx) {
          items.push({ lines: [l], font: r === 0 ? 2 : 4, size: 9.5, x: margin, factor: 0.52, gapBefore: idx === 0 ? 6 : 0, indent: 0, prefix: '', leading: 13 });
        });
      });
      items.push({ lines: [], gapBefore: 4, empty: true });
      return;
    } else {
      ordered = 0;
    }
    const lines = pdfWrap(prefix + text, size, maxWidth - indent, factor).map(function (line, idx) {
      if (idx === 0 || !prefix) return line;
      return ' '.repeat(prefix.length) + line;
    });
    items.push({ lines: lines, font: font, size: size, x: margin + indent, factor: factor, gapBefore: gap, leading: Math.round(size * 1.38) });
  });

  const pages = [];
  let cmds = [];
  let y = pageHeight - margin;
  function newPage() {
    if (cmds.length) pages.push(cmds.join(''));
    cmds = [];
    y = pageHeight - margin;
  }
  items.forEach(function (item) {
    if (item.empty) return;
    if (item.hr) {
      if (y - 12 < margin) newPage();
      y -= 12;
      cmds.push('0.6 w 56 ' + y.toFixed(1) + ' m ' + (pageWidth - margin) + ' ' + y.toFixed(1) + ' l S\n');
      y -= 6;
      return;
    }
    y -= item.gapBefore || 0;
    const leading = item.leading || Math.round(item.size * 1.38);
    item.lines.forEach(function (line) {
      if (y - leading < margin) newPage();
      y -= leading;
      cmds.push('BT /F' + item.font + ' ' + item.size + ' Tf ' + item.x + ' ' + y.toFixed(1) + ' Td (' + pdfTextBytes(line) + ') Tj ET\n');
    });
  });
  if (cmds.length || !pages.length) pages.push(cmds.join(''));

  const objects = [];
  function setObj(n, content) { objects[n] = content; }
  setObj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  const kids = [];
  for (let i = 0; i < pages.length; i++) {
    const pageObj = 7 + i * 2;
    const contentObj = pageObj + 1;
    kids.push(pageObj + ' 0 R');
    setObj(pageObj, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pageWidth + ' ' + pageHeight + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> >> /Contents ' + contentObj + ' 0 R >>');
    const stream = pages[i];
    setObj(contentObj, '<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream');
  }
  setObj(2, '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + pages.length + ' >>');
  setObj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  setObj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  setObj(5, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>');
  setObj(6, '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>');
  for (let i = 0; i < objects.length; i++) if (objects[i] == null) objects[i] = '<< >>';
  const maxObj = objects.length - 1;
  let pdf = '%PDF-1.4\n' + String.fromCharCode(0x25, 0xE2, 0xE3, 0xCF, 0xD3) + '\n';
  const offsets = new Array(maxObj + 1).fill(0);
  for (let i = 1; i <= maxObj; i++) {
    offsets[i] = pdf.length;
    pdf += i + ' 0 obj\n' + objects[i] + '\nendobj\n';
  }
  const xrefOffset = pdf.length;
  pdf += 'xref\n0 ' + (maxObj + 1) + '\n0000000000 65535 f \n';
  for (let i = 1; i <= maxObj; i++) pdf += ('0000000000' + offsets[i]).slice(-10) + ' 00000 n \n';
  pdf += 'trailer\n<< /Size ' + (maxObj + 1) + ' /Root 1 0 R >>\nstartxref\n' + xrefOffset + '\n%%EOF\n';
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xFF;
  return bytes;
}

// ------------------------------------------------------------
// Import : helpers
// ------------------------------------------------------------

function splitImportedMarkdown(markdown, fallbackTitle) {
  let text = String(markdown == null ? '' : markdown).replace(/\r\n?/g, '\n').replace(/^\s+/, '').replace(/\s+$/, '');
  const match = text.match(/^#\s+(.+?)\s*(?:\n+|$)/);
  if (match) {
    const title = match[1].replace(/^#+\s*/, '').trim();
    return { title: title || fallbackTitle, markdown: text.slice(match[0].length).replace(/^\n+/, '').trim() };
  }
  return { title: fallbackTitle, markdown: text };
}

function stripTags(value) {
  return String(value == null ? '' : value).replace(/<[^>]+>/g, '');
}

function nbText(value) {
  return decodeEntities(stripTags(value)).replace(/\s+/g, ' ').trim();
}

// ------------------------------------------------------------
// Import DOCX
// ------------------------------------------------------------

function docxRunMarkdown(runXml) {
  const textParts = [];
  const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>|<w:cr\s*\/>/g;
  let m;
  while ((m = re.exec(runXml))) {
    if (m[0].startsWith('<w:tab')) textParts.push(' ');
    else if (m[0].startsWith('<w:br') || m[0].startsWith('<w:cr')) textParts.push('\n');
    else textParts.push(decodeEntities(m[1]));
  }
  let text = textParts.join('');
  if (!text) return '';
  const boldMatch = runXml.match(/<w:b(?:\s+w:val="([^"]*)")?\s*\/>/);
  const italicMatch = runXml.match(/<w:i(?:\s+w:val="([^"]*)")?\s*\/>/);
  const strikeMatch = runXml.match(/<w:strike(?:\s+w:val="([^"]*)")?\s*\/>/);
  function on(match) { return Boolean(match) && !/^(0|false|off)$/i.test(match[1] || ''); }
  if (on(strikeMatch)) text = '~~' + text + '~~';
  if (on(italicMatch)) text = '*' + text + '*';
  if (on(boldMatch)) text = '**' + text + '**';
  return text;
}

function docxParagraphMarkdown(pXml) {
  const styleMatch = pXml.match(/<w:pStyle\s+w:val="([^"]+)"/i);
  const style = styleMatch ? styleMatch[1] : '';
  let text = '';
  const runRe = /<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g;
  let rm;
  while ((rm = runRe.exec(pXml))) text += docxRunMarkdown(rm[0]);
  text = text.replace(/\*\*\*\*/g, '**').replace(/\n{2,}/g, '\n').trim();
  if (!text) return '';
  let level = 0;
  const hm = style.match(/(?:Heading|Titre|heading)\s*([1-6])/i);
  if (hm) level = Math.min(4, parseInt(hm[1], 10));
  else if (/^(Title|Titre)$/i.test(style)) level = 1;
  if (level) return '#'.repeat(level) + ' ' + text.replace(/\*\*/g, '').replace(/\*/g, '');
  if (/<w:numPr>/.test(pXml)) return '- ' + text;
  return text;
}

function docxCellText(cellXml) {
  const parts = [];
  const pRe = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g;
  let m;
  while ((m = pRe.exec(cellXml))) {
    const p = docxParagraphMarkdown(m[0]);
    if (p) parts.push(p.replace(/^#+\s+|^-\s+/, '').replace(/\*\*|\*|~~/g, ''));
  }
  return parts.join(' ').replace(/\|/g, '\\|').trim();
}

export async function docxToMarkdown(input) {
  const entries = await readZip(toBytes(input));
  const docBytes = entries.get('word/document.xml');
  if (!docBytes) throw new Error('Document DOCX invalide : word/document.xml absent.');
  const xml = bytesToText(docBytes);
  const bodyMatch = xml.match(/<w:body(?:\s[^>]*)?>([\s\S]*)<\/w:body>/);
  const body = bodyMatch ? bodyMatch[1] : xml;
  const lines = [];
  const tokenRe = /<w:tbl(?:\s[^>]*)?>[\s\S]*?<\/w:tbl>|<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>|<w:p\s*\/>/g;
  let m;
  while ((m = tokenRe.exec(body))) {
    const token = m[0];
    if (token.startsWith('<w:tbl')) {
      const rows = [];
      const trRe = /<w:tr(?:\s[^>]*)?>[\s\S]*?<\/w:tr>/g;
      let tr;
      while ((tr = trRe.exec(token))) {
        const cells = [];
        const tcRe = /<w:tc(?:\s[^>]*)?>[\s\S]*?<\/w:tc>/g;
        let tc;
        while ((tc = tcRe.exec(tr[0]))) cells.push(docxCellText(tc[0]));
        if (cells.length) rows.push(cells);
      }
      if (rows.length) {
        const cols = Math.max.apply(null, rows.map(function (r) { return r.length; }));
        const padded = rows.map(function (r) { const c = r.slice(); while (c.length < cols) c.push(''); return c; });
        lines.push('');
        lines.push('| ' + padded[0].join(' | ') + ' |');
        lines.push('| ' + padded[0].map(function () { return '---'; }).join(' | ') + ' |');
        for (let r = 1; r < padded.length; r++) lines.push('| ' + padded[r].join(' | ') + ' |');
        lines.push('');
      }
      continue;
    }
    const p = docxParagraphMarkdown(token);
    if (p) { lines.push(p); lines.push(''); }
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ------------------------------------------------------------
// Import ODT
// ------------------------------------------------------------

export async function odtToMarkdown(input) {
  const entries = await readZip(toBytes(input));
  const contentBytes = entries.get('content.xml');
  if (!contentBytes) throw new Error('Document ODT invalide : content.xml absent.');
  const content = bytesToText(contentBytes);
  const styleMap = {};
  const styleRe = /<style:style\b[^>]*style:name="([^"]+)"[^>]*>([\s\S]*?)<\/style:style>/g;
  let sm;
  while ((sm = styleRe.exec(content))) {
    const body = sm[2];
    styleMap[sm[1]] = {
      bold: /fo:font-weight="bold"|fo:font-weight="700"/.test(body),
      italic: /fo:font-style="italic"/.test(body),
      strike: /text-line-through-style="solid"|fo:text-decoration="line-through"/.test(body)
    };
  }
  const bodyMatch = content.match(/<office:body[\s\S]*?<office:text(?:\s[^>]*)?>([\s\S]*?)<\/office:text>/);
  const xml = bodyMatch ? bodyMatch[1] : content;
  const blocks = [];
  let current = null;
  let listStack = [];
  let orderedCounter = 0;
  let spanStack = [];
  let tableRows = null;
  let tableRow = null;
  let tableCell = null;
  const tokenRe = /<(\/?)([A-Za-z0-9:_-]+)([^>]*?)(\/?)>|([^<]+)/g;
  let tok;
  function append(text) { if (current) current.text += text; }
  while ((tok = tokenRe.exec(xml))) {
    const closing = tok[1] === '/';
    const tag = tok[2];
    const attrs = tok[3] || '';
    // Tableaux ODT : traites avant le flux de paragraphes.
    if (tableRows !== null || (tag === 'table:table' && !closing)) {
      if (tag === 'table:table' && !closing) { tableRows = []; tableRow = null; tableCell = null; continue; }
      if (tag === 'table:table' && closing) {
        if (tableRows.length) {
          const cols = Math.max.apply(null, tableRows.map(function (r) { return r.length; }));
          const padded = tableRows.map(function (r) { const c = r.slice(); while (c.length < cols) c.push(''); return c; });
          const lines = ['| ' + padded[0].map(function (c) { return c.replace(/\|/g, '\\|'); }).join(' | ') + ' |',
            '| ' + padded[0].map(function () { return '---'; }).join(' | ') + ' |'];
          for (let r = 1; r < padded.length; r++) lines.push('| ' + padded[r].map(function (c) { return c.replace(/\|/g, '\\|'); }).join(' | ') + ' |');
          blocks.push({ type: 'table', text: lines.join('\n') });
        }
        tableRows = null; tableRow = null; tableCell = null;
        continue;
      }
      if (tag === 'table:table-row' && !closing) { tableRow = []; continue; }
      if (tag === 'table:table-row' && closing) { if (tableRow) tableRows.push(tableRow); tableRow = null; continue; }
      if (tag === 'table:table-cell' && !closing) { if (tableCell === null) tableCell = ''; continue; }
      if (tag === 'table:table-cell' && closing) {
        if (tableRow && tableCell !== null) tableRow.push(tableCell.replace(/\s+/g, ' ').trim());
        tableCell = null;
        continue;
      }
      if (tag === 'text:p' && !closing) { if (tableCell === null) tableCell = ''; continue; }
      if (tag === 'text:p' && closing) { if (tableCell !== null) tableCell += ' '; continue; }
      if (tok[5] != null) { if (tableCell !== null) tableCell += decodeEntities(tok[5]); continue; }
      if (tag === 'text:line-break') { if (tableCell !== null) tableCell += ' '; continue; }
      continue;
    }
    if (tok[5] != null) {
      append(decodeEntities(tok[5]));
      continue;
    }
    const selfClose = tok[4] === '/' || tag === 'text:line-break' || tag === 'text:tab' || tag === 'text:s' || tag === 'text:soft-page-break';
    if (tag === 'text:h' && !closing && !selfClose) {
      const levelMatch = attrs.match(/text:outline-level="(\d)"/);
      const level = levelMatch ? Math.min(4, Math.max(1, parseInt(levelMatch[1], 10))) : 1;
      current = { type: 'h' + level, text: '' };
    } else if (tag === 'text:p' && !closing && !selfClose) {
      let type = 'p';
      const styleAttr = attrs.match(/text:style-name="([^"]+)"/);
      const styleName = styleAttr ? styleAttr[1] : '';
      if (/Quote/i.test(styleName)) type = 'quote';
      if (listStack.length) type = listStack[listStack.length - 1].ordered ? 'oli' : 'li';
      current = { type: type, text: '' };
    } else if ((tag === 'text:h' || tag === 'text:p') && closing) {
      if (current) {
        const text = current.text.replace(/\s+/g, ' ').trim();
        if (text) blocks.push({ type: current.type, text: text });
      }
      current = null;
      spanStack = [];
    } else if (tag === 'text:list' && !closing) {
      const styleAttr = attrs.match(/text:style-name="([^"]+)"/);
      const ordered = /Number|Num|Ordered|numer/i.test(styleAttr ? styleAttr[1] : '');
      listStack.push({ ordered: ordered, counter: 0 });
    } else if (tag === 'text:list' && closing) {
      listStack.pop();
    } else if (tag === 'text:span' && !closing) {
      const styleAttr = attrs.match(/text:style-name="([^"]+)"/);
      const style = styleAttr ? (styleMap[styleAttr[1]] || {}) : {};
      if (style.bold) append('**');
      if (style.italic) append('*');
      if (style.strike) append('~~');
      spanStack.push({ bold: style.bold, italic: style.italic, strike: style.strike });
    } else if (tag === 'text:span' && closing) {
      const st = spanStack.pop() || {};
      if (st.strike) append('~~');
      if (st.italic) append('*');
      if (st.bold) append('**');
    } else if (tag === 'text:a' && !closing) {
      const hrefMatch = attrs.match(/xlink:href="([^"]*)"/);
      current._href = hrefMatch ? decodeEntities(hrefMatch[1]) : '';
      append('[');
    } else if (tag === 'text:a' && closing) {
      append('](' + (current && current._href ? current._href : '') + ')');
      if (current) current._href = '';
    } else if (tag === 'text:line-break') {
      append('\n');
    } else if (tag === 'text:tab') {
      append('\t');
    } else if (tag === 'text:s') {
      append(' ');
    } else if (tag === 'text:list-item' && closing) {
      // rien : la numerotation est calculee au rendu
    }
  }
  // Mise en forme markdown des blocs (listes contigues, numerotation)
  let out = '';
  let prevType = '';
  listStack = [];
  blocks.forEach(function (block) {
    let line;
    if (block.type === 'li') line = '- ' + block.text;
    else if (block.type === 'oli') {
      orderedCounter = prevType === 'oli' ? orderedCounter + 1 : 1;
      line = orderedCounter + '. ' + block.text;
    } else if (block.type[0] === 'h' && block.type.length === 2) {
      orderedCounter = 0;
      line = '#'.repeat(parseInt(block.type.slice(1), 10)) + ' ' + block.text;
    } else if (block.type === 'quote') {
      orderedCounter = 0;
      line = '> ' + block.text;
    } else if (block.type === 'table') {
      orderedCounter = 0;
      line = block.text;
    } else {
      orderedCounter = 0;
      line = block.text;
    }
    const listLike = block.type === 'li' || block.type === 'oli';
    const prevList = prevType === 'li' || prevType === 'oli';
    if (listLike && block.type === prevType) out += '\n' + line;
    else out += (out ? '\n\n' : '') + line;
    prevType = block.type;
  });
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

// ------------------------------------------------------------
// Import RTF
// ------------------------------------------------------------

const CP1252_DECODE = { 0x80: 0x20AC, 0x82: 0x201A, 0x83: 0x0192, 0x84: 0x201E, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021, 0x88: 0x02C6, 0x89: 0x2030, 0x8A: 0x0160, 0x8B: 0x2039, 0x8C: 0x0152, 0x8E: 0x017D, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201C, 0x94: 0x201D, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014, 0x98: 0x02DC, 0x99: 0x2122, 0x9A: 0x0161, 0x9B: 0x203A, 0x9C: 0x0153, 0x9E: 0x017E, 0x9F: 0x0178 };

function decodeCp1252Byte(byte) {
  return CP1252_DECODE[byte] != null ? String.fromCharCode(CP1252_DECODE[byte]) : String.fromCharCode(byte);
}

const RTF_SKIP_DESTINATIONS = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'object', 'header', 'footer', 'headerl', 'headerr', 'footerl', 'footerr', 'listtable', 'listoverridetable', 'rsidtbl', 'generator', 'xmlnstbl', 'themedata', 'colorschememapping', 'latentstyles', 'datastore', 'fldinst']);

export function rtfToMarkdown(input) {
  const s = String(input == null ? '' : input);
  let out = '';
  let i = 0;
  const stack = [{ skip: false }];
  while (i < s.length) {
    const ch = s[i];
    const state = stack[stack.length - 1];
    if (ch === '{') {
      let skip = state.skip;
      if (!skip && s[i + 1] === '\\') {
        const look = s.slice(i + 1).match(/^\\([a-zA-Z]+)(\s?)/);
        if (look) {
          if (s[i + 1] === '*' || RTF_SKIP_DESTINATIONS.has(look[1])) skip = true;
        }
      }
      stack.push({ skip: skip });
      i += 1;
      if (s[i] === '\\' && s[i + 1] === '*') i += 2;
      continue;
    }
    if (ch === '}') {
      if (stack.length > 1) stack.pop();
      i += 1;
      continue;
    }
    if (ch === '\\') {
      const next = s[i + 1];
      if (next === undefined) break;
      if (next === "'") {
        const hex = s.slice(i + 2, i + 4);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          if (!state.skip) out += decodeCp1252Byte(parseInt(hex, 16));
          i += 4;
        } else i += 2;
        continue;
      }
      if (next === '\\' || next === '{' || next === '}') {
        if (!state.skip) out += next;
        i += 2;
        continue;
      }
      if (next === '~') { if (!state.skip) out += '\u00a0'; i += 2; continue; }
      if (next === '-' || next === '_') { if (!state.skip && next === '_') out += '-'; i += 2; continue; }
      if (next === '*') { i += 2; continue; }
      if (next === '\n' || next === '\r') { if (!state.skip) out += '\n'; i += 2; continue; }
      const wordMatch = s.slice(i + 1).match(/^([a-zA-Z]+)(-?\d+)?( ?)/);
      if (!wordMatch) { i += 2; continue; }
      const word = wordMatch[1];
      const param = wordMatch[2] ? parseInt(wordMatch[2], 10) : 0;
      i += 1 + wordMatch[0].length;
      if (state.skip) continue;
      if (word === 'par' || word === 'sect') out += '\n\n';
      else if (word === 'line') out += '\n';
      else if (word === 'tab') out += '\t';
      else if (word === 'cell') out += ' | ';
      else if (word === 'row') out += '\n';
      else if (word === 'u') {
        const signed = param < 0 ? param + 65536 : param;
        out += String.fromCharCode(signed);
        if (s[i] === '?') i += 1;
        else if (s[i] === '\\' && s[i + 1] === "'") i += 4;
      } else if (word === 'bullet') out += '- ';
      else if (word === 'emdash') out += '\u2014';
      else if (word === 'endash') out += '\u2013';
      else if (word === 'lquote') out += '\u2018';
      else if (word === 'rquote') out += '\u2019';
      else if (word === 'ldblquote') out += '\u201c';
      else if (word === 'rdblquote') out += '\u201d';
      continue;
    }
    if (ch === '\r' || ch === '\n') { i += 1; continue; }
    if (!state.skip) out += ch;
    i += 1;
  }
  const lines = out.replace(/\r\n?/g, '\n').split('\n').map(function (line) { return line.replace(/[ \t]+$/g, '').trim(); });
  const blocks = [];
  let current = [];
  lines.forEach(function (line) {
    if (!line) {
      if (current.length) { blocks.push(current.join(' ')); current = []; }
    } else current.push(line);
  });
  if (current.length) blocks.push(current.join(' '));
  return blocks.filter(Boolean).join('\n\n').trim();
}

// ------------------------------------------------------------
// Import HTML / XHTML
// ------------------------------------------------------------

function inlineHtmlToMarkdown(html) {
  let s = String(html == null ? '' : html);
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<(strong|b)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi, function (m, tag, inner) { return '**' + inner + '**'; });
  s = s.replace(/<(em|i)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi, function (m, tag, inner) { return '*' + inner + '*'; });
  s = s.replace(/<(s|del|strike)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi, function (m, tag, inner) { return '~~' + inner + '~~'; });
  s = s.replace(/<code(?:\s[^>]*)?>([\s\S]*?)<\/code>/gi, function (m, inner) { return '`' + nbText(inner) + '`'; });
  s = s.replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, function (m, href, inner) {
    return '[' + nbText(inner) + '](' + decodeEntities(href) + ')';
  });
  s = s.replace(/<img\b[^>]*alt="([^"]*)"[^>]*src="([^"]*)"[^>]*\/?>/gi, function (m, alt, src) { return '![' + decodeEntities(alt) + '](' + decodeEntities(src) + ')'; });
  s = stripTags(s);
  s = decodeEntities(s);
  return s.replace(/[ \t]+/g, ' ');
}

function htmlTableToMarkdown(tableHtml) {
  const rows = [];
  const trRe = /<tr(?:\s[^>]*)?>([\s\S]*?)<\/tr>/gi;
  let tr;
  while ((tr = trRe.exec(tableHtml))) {
    const cells = [];
    const cellRe = /<t[hd](?:\s[^>]*)?>([\s\S]*?)<\/t[hd]>/gi;
    let cell;
    while ((cell = cellRe.exec(tr[1]))) cells.push(inlineHtmlToMarkdown(cell[1]).replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim());
    if (cells.length) rows.push(cells);
  }
  if (!rows.length) return '';
  const cols = Math.max.apply(null, rows.map(function (r) { return r.length; }));
  const padded = rows.map(function (r) { const c = r.slice(); while (c.length < cols) c.push(''); return c; });
  let out = '\n| ' + padded[0].join(' | ') + ' |\n| ' + padded[0].map(function () { return '---'; }).join(' | ') + ' |\n';
  for (let r = 1; r < padded.length; r++) out += '| ' + padded[r].join(' | ') + ' |\n';
  return out + '\n';
}

export function htmlToMarkdown(input) {
  let s = String(input == null ? '' : input);
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<head\b[\s\S]*?<\/head>/gi, '');
  s = s.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, '');
  s = s.replace(/<table\b[\s\S]*?<\/table>/gi, function (tableHtml) { return htmlTableToMarkdown(tableHtml); });
  s = s.replace(/<h([1-6])(?:\s[^>]*)?>([\s\S]*?)<\/h\1>/gi, function (m, lvl, inner) {
    return '\n\n' + '#'.repeat(Math.min(4, parseInt(lvl, 10))) + ' ' + inlineHtmlToMarkdown(inner).replace(/\s+/g, ' ').trim() + '\n\n';
  });
  s = s.replace(/<blockquote(?:\s[^>]*)?>([\s\S]*?)<\/blockquote>/gi, function (m, inner) {
    const text = inlineHtmlToMarkdown(inner.replace(/<\/p>/gi, '\n\n')).trim();
    return '\n\n' + text.split(/\n+/).filter(function (l) { return l.trim(); }).map(function (l) { return '> ' + l.trim(); }).join('\n') + '\n\n';
  });
  s = s.replace(/<li(?:\s[^>]*)?>([\s\S]*?)<\/li>/gi, function (m, inner) { return '\n- ' + inlineHtmlToMarkdown(inner).trim(); });
  s = s.replace(/<hr\s*\/?>/gi, '\n\n---\n\n');
  s = s.replace(/<\/?(?:p|div|section|article|header|footer|main|ul|ol|figure|figcaption|tr|td|th)(?:\s[^>]*)?>/gi, '\n');
  s = inlineHtmlToMarkdown(s);
  s = s.replace(/\n[ \t]+/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
  return s.trim();
}

// ------------------------------------------------------------
// Import EPUB
// ------------------------------------------------------------

export async function epubToMarkdown(input) {
  const entries = await readZip(toBytes(input));
  const containerBytes = entries.get('META-INF/container.xml');
  let opfPath = '';
  if (containerBytes) {
    const container = bytesToText(containerBytes);
    const m = container.match(/full-path="([^"]+)"/);
    if (m) opfPath = m[1];
  }
  if (!opfPath) {
    const found = Array.from(entries.keys()).find(function (k) { return /\.opf$/i.test(k); });
    if (found) opfPath = found;
  }
  if (!opfPath || !entries.get(opfPath)) throw new Error('EPUB invalide : fichier OPF absent.');
  const opf = bytesToText(entries.get(opfPath));
  const basePath = opfPath.indexOf('/') >= 0 ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  const manifest = {};
  const itemRe = /<item\b[^>]*id="([^"]+)"[^>]*href="([^"]+)"[^>]*\/?>/gi;
  let im;
  while ((im = itemRe.exec(opf))) manifest[im[1]] = im[2];
  const spine = [];
  const refRe = /<itemref\b[^>]*idref="([^"]+)"/gi;
  let rm;
  while ((rm = refRe.exec(opf))) spine.push(rm[1]);
  const parts = [];
  spine.forEach(function (idref) {
    const href = manifest[idref];
    if (!href) return;
    const path = decodeURIComponent(basePath + href);
    const bytes = entries.get(path) || entries.get(basePath + href);
    if (!bytes) return;
    const xhtml = bytesToText(bytes);
    const bodyMatch = xhtml.match(/<body(?:\s[^>]*)?>([\s\S]*?)<\/body>/i);
    parts.push(htmlToMarkdown(bodyMatch ? bodyMatch[1] : xhtml));
  });
  if (!parts.length) {
    // repli : premier XHTML du manifeste
    for (const href of Object.values(manifest)) {
      if (!/\.x?html?$/i.test(href)) continue;
      const bytes = entries.get(basePath + href);
      if (!bytes) continue;
      const xhtml = bytesToText(bytes);
      const bodyMatch = xhtml.match(/<body(?:\s[^>]*)?>([\s\S]*?)<\/body>/i);
      parts.push(htmlToMarkdown(bodyMatch ? bodyMatch[1] : xhtml));
      break;
    }
  }
  return parts.filter(Boolean).join('\n\n').trim();
}

// ------------------------------------------------------------
// Import LaTeX
// ------------------------------------------------------------

export function texToMarkdown(input) {
  let s = String(input == null ? '' : input);
  const begin = s.indexOf('\\begin{document}');
  if (begin >= 0) s = s.slice(begin + '\\begin{document}'.length);
  const end = s.indexOf('\\end{document}');
  if (end >= 0) s = s.slice(0, end);
  s = s.replace(/\\maketitle/g, '').replace(/\\tableofcontents/g, '');
  s = s.replace(/\\section\*?\{([^{}]*)\}/g, '\n\n# $1\n\n');
  s = s.replace(/\\subsection\*?\{([^{}]*)\}/g, '\n\n## $1\n\n');
  s = s.replace(/\\subsubsection\*?\{([^{}]*)\}/g, '\n\n### $1\n\n');
  s = s.replace(/\\paragraph\*?\{([^{}]*)\}/g, '\n\n#### $1\n\n');
  s = s.replace(/\\begin\{itemize\}/g, '\n').replace(/\\end\{itemize\}/g, '\n');
  s = s.replace(/\\begin\{enumerate\}/g, '\n').replace(/\\end\{enumerate\}/g, '\n');
  s = s.replace(/\\item\s+/g, '\n- ');
  s = s.replace(/\\begin\{quote\}/g, '\n\n').replace(/\\end\{quote\}/g, '\n\n');
  s = s.replace(/\\href\{([^{}]*)\}\{([^{}]*)\}/g, '[$2]($1)');
  s = s.replace(/\\textbf\{([^{}]*)\}/g, '**$1**');
  s = s.replace(/\\emph\{([^{}]*)\}/g, '*$1*');
  s = s.replace(/\\textit\{([^{}]*)\}/g, '*$1*');
  s = s.replace(/\\texttt\{([^{}]*)\}/g, '`$1`');
  s = s.replace(/\\sout\{([^{}]*)\}/g, '~~$1~~');
  s = s.replace(/\\label\{[^{}]*\}/g, '');
  s = s.replace(/\\hrulefill|\\rule\{[^{}]*\}\{[^{}]*\}/g, '\n\n---\n\n');
  s = s.replace(/\\(?:vspace|hspace|setlength|newpage|clearpage|centering|noindent|bigskip|medskip|smallskip|par)\*?(?:\{[^{}]*\})?/g, '\n\n');
  s = s.replace(/\\\\/g, '\n');
  s = s.replace(/\\%/g, '%').replace(/\\&/g, '&').replace(/\\_/g, '_').replace(/\\#/g, '#').replace(/\\\$/g, '$').replace(/\\\{/g, '{').replace(/\\\}/g, '}');
  s = s.replace(/\$([^$]+)\$/g, '$1');
  s = s.replace(/\n{3,}/g, '\n\n');
  return s.split('\n').map(function (line) { return line.replace(/[ \t]+$/g, ''); }).join('\n').replace(/^\s+|\s+$/g, '');
}

// ------------------------------------------------------------
// Point d'entree import
// ------------------------------------------------------------

export async function importDocument(fileName, input) {
  const name = String(fileName || 'document');
  const match = name.match(/\.([A-Za-z0-9]+)$/);
  const ext = match ? match[1].toLowerCase() : 'txt';
  const fallbackTitle = name.replace(/\.[^.]+$/, '') || 'Document importé';
  let markdown = '';
  if (ext === 'docx') markdown = await docxToMarkdown(input);
  else if (ext === 'odt') markdown = await odtToMarkdown(input);
  else if (ext === 'epub') markdown = await epubToMarkdown(input);
  else if (ext === 'rtf') markdown = rtfToMarkdown(inputToText(input));
  else if (ext === 'html' || ext === 'htm' || ext === 'xhtml') markdown = htmlToMarkdown(inputToText(input));
  else if (ext === 'tex' || ext === 'latex') markdown = texToMarkdown(inputToText(input));
  else if (ext === 'pdf') throw new Error("L'import PDF n'est pas encore pris en charge. Ouvrez le PDF dans un autre outil ou copiez son texte dans un document.");
  else markdown = inputToText(input);
  const parsed = splitImportedMarkdown(markdown, fallbackTitle);
  return { title: parsed.title, markdown: parsed.markdown, format: ext };
}
