// ScribeMD 8 - fonctions Markdown pures (testables sous Node).
// Le Markdown est la source ; les blocs sont un modele simple pour l'editeur.

export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderInline(text) {
  let html = escapeHtml(text);
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  html = html.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  html = html.replace(/(^|[^_\w])_([^_\s][^_]*)_(?![_\w])/g, '$1<em>$2</em>');
  html = html.replace(/~~([^~]+)~~/g, '<s>$1</s>');
  html = html.replace(/(!?)\[([^\]]*)\]\(([^)\s]+)\)/g, function (match, bang, label, target) {
    const href = String(target || '');
    if (bang) {
      if (!/^(https?:\/\/|img:|data:image\/)/i.test(href)) return match;
      const alt = String(label || '').replace(/<[^>]+>/g, '');
      if (/^img:/i.test(href)) {
        const id = href.slice(4);
        return '<img class="md-inline-image md-image-pending" data-image-id="' + escapeHtml(id) + '" data-image-src="' + escapeHtml(href) + '" alt="' + alt + '">';
      }
      return '<img class="md-inline-image" src="' + href + '" alt="' + alt + '">';
    }
    if (/^doc:/i.test(href)) {
      const rest = href.slice(4);
      const hashIndex = rest.indexOf('#');
      const id = hashIndex >= 0 ? rest.slice(0, hashIndex) : rest;
      const anchor = hashIndex >= 0 ? rest.slice(hashIndex + 1) : '';
      return '<a href="doc:' + escapeHtml(rest) + '" data-doc-id="' + escapeHtml(id) + '"' +
        (anchor ? ' data-doc-anchor="' + escapeHtml(anchor) + '"' : '') +
        ' class="md-doc-link">' + label + '</a>';
    }
    if (/^https?:\/\//i.test(href)) {
      return '<a href="' + href + '" target="_blank" rel="noopener">' + label + '</a>';
    }
    if (/^mailto:/i.test(href)) {
      return '<a href="' + href + '">' + label + '</a>';
    }
    return match;
  });
  return html;
}

const IMAGE_LINE_RE = /^!\[([^\]]*)\]\(([^)\s]+)\)(?:\{([^}]*)\})?\s*$/;

export function parseImageMarkdown(line) {
  const match = String(line == null ? '' : line).trim().match(IMAGE_LINE_RE);
  if (!match) return null;
  const src = match[2];
  if (!/^(https?:\/\/|img:|data:image\/)/i.test(src)) return null;
  let size = 'md';
  let align = 'center';
  let color = 'color';
  String(match[3] || '').split(/\s+/).forEach(function (pair) {
    const parts = pair.split('=');
    if (parts[0] === 'size' && /^(sm|md|lg)$/.test(parts[1] || '')) size = parts[1];
    if (parts[0] === 'align' && /^(left|center|right)$/.test(parts[1] || '')) align = parts[1];
    if (parts[0] === 'color' && /^(color|bw|sepia)$/.test(parts[1] || '')) color = parts[1];
  });
  return { alt: match[1], src: src, size: size, align: align, color: color };
}

export function formatImageMarkdown(alt, src, size, align, color) {
  const cleanAlt = String(alt == null ? '' : alt).replace(/\r?\n/g, ' ').replace(/\]/g, '');
  const cleanSrc = String(src == null ? '' : src).trim().replace(/\s/g, '');
  let out = '![' + cleanAlt + '](' + cleanSrc + ')';
  const attrs = [];
  if (size && size !== 'md') attrs.push('size=' + size);
  if (align && align !== 'center') attrs.push('align=' + align);
  if (color && color !== 'color') attrs.push('color=' + color);
  if (attrs.length) out += '{' + attrs.join(' ') + '}';
  return out;
}

export function slugifyHeading(text) {
  const base = String(text == null ? '' : text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'titre';
}

export function headingAnchors(blocks) {
  const list = Array.isArray(blocks) ? blocks : [];
  const seen = {};
  const anchors = [];
  list.forEach(function (block, index) {
    if (!block) return;
    if (block.type !== 'h1' && block.type !== 'h2' && block.type !== 'h3' && block.type !== 'h4') return;
    const base = slugifyHeading(block.text || '');
    const count = (seen[base] || 0) + 1;
    seen[base] = count;
    const anchor = count > 1 ? base + '-' + count : base;
    const level = block.type === 'h1' ? 1 : (block.type === 'h2' ? 2 : (block.type === 'h3' ? 3 : 4));
    const text = String(block.text || '').replace(/[*_`\[\]]/g, '').trim();
    anchors.push({ index: index, level: level, text: text, anchor: anchor });
  });
  return anchors;
}

export function splitTableRow(line) {
  let s = String(line == null ? '' : line).trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\' && s[i + 1] === '|') {
      cur += '|';
      i += 1;
    } else if (ch === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function isTableSeparator(cells) {
  return cells.length > 0 && cells.every(function (cell) { return /^:?-{3,}:?$/.test(cell); });
}

export function parseTableMarkdown(text) {
  const lines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n').map(function (line) { return line.trim(); }).filter(Boolean);
  if (lines.length < 2) return null;
  const header = splitTableRow(lines[0]);
  const separator = splitTableRow(lines[1]);
  if (!header.length || !isTableSeparator(separator)) return null;
  const cols = header.length;
  const aligns = [];
  for (let i = 0; i < cols; i++) {
    const cell = separator[i] || '---';
    if (/^:.*:$/.test(cell)) aligns.push('center');
    else if (/:$/.test(cell)) aligns.push('right');
    else aligns.push('left');
  }
  const rows = [header.slice(0, cols)];
  for (let i = 2; i < lines.length; i++) {
    if (lines[i].indexOf('|') === -1) break;
    const cells = splitTableRow(lines[i]);
    while (cells.length < cols) cells.push('');
    rows.push(cells.slice(0, cols));
  }
  return { rows: rows, aligns: aligns };
}

export function formatTableMarkdown(rows, aligns) {
  const source = Array.isArray(rows) && rows.length ? rows : [['Colonne 1', 'Colonne 2'], ['', '']];
  const cleanRows = source.map(function (row) {
    return (Array.isArray(row) ? row : [row]).map(function (cell) {
      return String(cell == null ? '' : cell).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim();
    });
  });
  const cols = Math.max(1, cleanRows[0].length);
  const header = cleanRows[0].slice();
  while (header.length < cols) header.push('');
  const separator = [];
  for (let i = 0; i < cols; i++) {
    const align = aligns && aligns[i] ? aligns[i] : 'left';
    if (align === 'center') separator.push(':---:');
    else if (align === 'right') separator.push('---:');
    else separator.push('---');
  }
  const lines = ['| ' + header.join(' | ') + ' |', '| ' + separator.join(' | ') + ' |'];
  cleanRows.slice(1).forEach(function (row) {
    const cells = row.slice();
    while (cells.length < cols) cells.push('');
    lines.push('| ' + cells.slice(0, cols).join(' | ') + ' |');
  });
  return lines.join('\n');
}

export function detectPrefixTransform(text) {
  const raw = String(text == null ? '' : text);
  if (raw === '---' || raw === '***' || raw === '___') return { type: 'hr', rest: '' };
  const match = raw.match(/^(#{1,4}|>|[-*+]|\d+\.)\s(.*)$/);
  if (!match) return null;
  const map = { '#': 'h1', '##': 'h2', '###': 'h3', '####': 'h4', '>': 'quote', '-': 'li', '*': 'li', '+': 'li' };
  const type = /^\d+\.$/.test(match[1]) ? 'oli' : map[match[1]];
  return { type: type, rest: match[2] };
}

export function parseMarkdown(markdown) {
  const lines = String(markdown == null ? '' : markdown).replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trimEnd();
    if (!line.trim()) continue;
    // Tableau Markdown (GFM) : en-tete + ligne de separation + lignes de donnees.
    if (line.indexOf('|') !== -1 && i + 1 < lines.length) {
      const nextLine = lines[i + 1].trim();
      if (nextLine.indexOf('|') !== -1) {
        const headerCells = splitTableRow(line);
        const separatorCells = splitTableRow(nextLine);
        if (headerCells.length && separatorCells.length === headerCells.length && isTableSeparator(separatorCells)) {
          const tableLines = [line.trim(), nextLine];
          let j = i + 2;
          while (j < lines.length) {
            const rowLine = lines[j].trim();
            if (!rowLine || rowLine.indexOf('|') === -1) break;
            if (/^#{1,4}\s/.test(rowLine) || /^>\s?/.test(rowLine)) break;
            tableLines.push(rowLine);
            j += 1;
          }
          blocks.push({ type: 'table', text: tableLines.join('\n') });
          i = j - 1;
          continue;
        }
      }
    }
    const image = parseImageMarkdown(line);
    if (image) {
      blocks.push({ type: 'image', text: line.trim(), src: image.src, alt: image.alt, size: image.size, align: image.align, color: image.color });
      continue;
    }
    if (/^\s*(---+|\*\*\*+|___+)\s*$/.test(line)) {
      blocks.push({ type: 'hr', text: '' });
      continue;
    }
    let match = line.match(/^####\s+(.*)$/);
    if (match) { blocks.push({ type: 'h4', text: match[1].trim() }); continue; }
    match = line.match(/^###\s+(.*)$/);
    if (match) { blocks.push({ type: 'h3', text: match[1].trim() }); continue; }
    match = line.match(/^##\s+(.*)$/);
    if (match) { blocks.push({ type: 'h2', text: match[1].trim() }); continue; }
    match = line.match(/^#\s+(.*)$/);
    if (match) { blocks.push({ type: 'h1', text: match[1].trim() }); continue; }
    match = line.match(/^>\s?(.*)$/);
    if (match) { blocks.push({ type: 'quote', text: match[1].trim() }); continue; }
    match = line.match(/^\s*\d+\.\s+(.*)$/);
    if (match) { blocks.push({ type: 'oli', text: match[1].trim() }); continue; }
    match = line.match(/^\s*[-*+]\s+(.*)$/);
    if (match) { blocks.push({ type: 'li', text: match[1].trim() }); continue; }
    blocks.push({ type: 'p', text: line.trim() });
  }
  if (blocks.length === 0) blocks.push({ type: 'p', text: '' });
  return blocks;
}

function blockToMarkdown(block) {
  const text = String(block.text || '');
  switch (block.type) {
    case 'h1': return '# ' + text;
    case 'h2': return '## ' + text;
    case 'h3': return '### ' + text;
    case 'h4': return '#### ' + text;
    case 'quote': return '> ' + text;
    case 'li': return '- ' + text;
    case 'oli': return '1. ' + text;
    case 'hr': return '---';
    case 'image': return text || formatImageMarkdown(block.alt || '', block.src || '', block.size, block.align, block.color);
    case 'table': return text || formatTableMarkdown(block.rows || [], block.aligns);
    default: return text;
  }
}

export function blocksToMarkdown(blocks) {
  const list = Array.isArray(blocks) ? blocks : [];
  let out = '';
  let prevType = '';
  let orderedIndex = 0;
  for (const block of list) {
    if (!block) continue;
    const type = block.type || 'p';
    if (type === 'hr') {
      out += (out ? '\n\n' : '') + '---';
      prevType = type;
      orderedIndex = 0;
      continue;
    }
    let md;
    if (type === 'oli') {
      orderedIndex = prevType === 'oli' ? orderedIndex + 1 : 1;
      md = orderedIndex + '. ' + String(block.text || '');
    } else {
      orderedIndex = 0;
      md = blockToMarkdown(block);
    }
    const listLike = type === 'li' || type === 'oli';
    if (listLike && prevType === type) {
      out += '\n' + md;
    } else {
      out += (out ? '\n\n' : '') + md;
    }
    prevType = type;
  }
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

function imageBlockHtml(block, id, reading) {
  const parsed = (block && (block.src || block.alt != null)) ? block : (parseImageMarkdown(block && block.text) || { alt: '', src: '', size: 'md', align: 'center', color: 'color' });
  const alt = String(parsed.alt || '');
  const src = String(parsed.src || '');
  const size = /^(sm|md|lg)$/.test(parsed.size) ? parsed.size : 'md';
  const align = /^(left|center|right)$/.test(parsed.align) ? parsed.align : 'center';
  const color = /^(color|bw|sepia)$/.test(parsed.color) ? parsed.color : 'color';
  const safeSrc = /^(https?:\/\/|img:|data:image\/)/i.test(src) ? src : '';
  let imgTag = '<span class="image-missing">Image manquante</span>';
  if (/^img:/i.test(safeSrc)) {
    const imgId = safeSrc.slice(4);
    imgTag = '<img class="md-block-image md-image-pending" data-image-id="' + escapeHtml(imgId) + '" data-image-src="' + escapeHtml(safeSrc) + '" alt="' + escapeHtml(alt) + '">';
  } else if (safeSrc) {
    imgTag = '<img class="md-block-image" src="' + escapeHtml(safeSrc) + '" alt="' + escapeHtml(alt) + '">';
  }
  const toolbar = reading ? '' :
    '<div class="image-toolbar" role="toolbar" aria-label="Gestion de l\'image">' +
      '<span class="it-label">Image</span>' +
      '<button type="button" class="it-btn' + (size === 'sm' ? ' is-active' : '') + '" data-img-action="size-sm" title="Petite">S</button>' +
      '<button type="button" class="it-btn' + (size === 'md' ? ' is-active' : '') + '" data-img-action="size-md" title="Moyenne">M</button>' +
      '<button type="button" class="it-btn' + (size === 'lg' ? ' is-active' : '') + '" data-img-action="size-lg" title="Grande">L</button>' +
      '<span class="it-sep"></span>' +
      '<button type="button" class="it-btn' + (align === 'left' ? ' is-active' : '') + '" data-img-action="align-left" title="Aligner à gauche">Gauche</button>' +
      '<button type="button" class="it-btn' + (align === 'center' ? ' is-active' : '') + '" data-img-action="align-center" title="Centrer">Centre</button>' +
      '<button type="button" class="it-btn' + (align === 'right' ? ' is-active' : '') + '" data-img-action="align-right" title="Aligner à droite">Droite</button>' +
      '<span class="it-sep"></span>' +
      '<select class="it-select" data-img-color aria-label="Couleur de l’image">' +
        '<option value="color"' + (color === 'color' ? ' selected' : '') + '>Couleur</option>' +
        '<option value="bw"' + (color === 'bw' ? ' selected' : '') + '>Noir et blanc</option>' +
        '<option value="sepia"' + (color === 'sepia' ? ' selected' : '') + '>Sépia</option>' +
      '</select>' +
      '<span class="it-sep"></span>' +
      '<label class="it-check"><input type="checkbox" data-img-caption-toggle' + (alt ? ' checked' : '') + '> Légende</label>' +
      '<button type="button" class="it-btn" data-img-action="replace">Remplacer</button>' +
      '<button type="button" class="it-btn danger" data-img-action="delete">Supprimer</button>' +
    '</div>';
  return '<figure class="blk md-image-block book-figure size-' + size + ' align-' + align + ' color-' + color + (alt ? ' has-caption' : '') + '" data-type="image" data-id="' + id + '" data-src="' + escapeHtml(safeSrc) + '" data-alt="' + escapeHtml(alt) + '" data-size="' + size + '" data-align="' + align + '" data-color="' + color + '" contenteditable="false">' +
    '<div class="fig-frame"><div class="book-image">' + imgTag + '</div></div>' +
    '<figcaption' + (reading ? '' : ' contenteditable="true" data-img-caption="1"') + '>' + escapeHtml(alt) + '</figcaption>' +
    toolbar +
  '</figure>';
}

function tableBlockHtml(block, id, reading) {
  const parsed = parseTableMarkdown(block && block.text) || { rows: [['Colonne 1', 'Colonne 2'], ['', '']], aligns: ['left', 'left'] };
  const rows = parsed.rows;
  const aligns = parsed.aligns;
  function cellHtml(tag, text, col) {
    const align = aligns[col] && aligns[col] !== 'left' ? ' style="text-align:' + aligns[col] + '"' : '';
    const editable = reading ? '' : ' contenteditable="true"';
    return '<' + tag + editable + ' data-col="' + col + '"' + align + '>' + escapeHtml(text || '') + '</' + tag + '>';
  }
  const header = '<tr>' + rows[0].map(function (cell, col) { return cellHtml('th', cell, col); }).join('') + '</tr>';
  const body = rows.slice(1).map(function (row) {
    return '<tr>' + row.map(function (cell, col) { return cellHtml('td', cell, col); }).join('') + '</tr>';
  }).join('');
  const toolbar = reading ? '' :
    '<div class="md-table-toolbar" contenteditable="false" role="toolbar" aria-label="Gestion du tableau">' +
      '<span class="it-label">Tableau</span>' +
      '<button type="button" class="it-btn" data-table-action="add-row">+ Ligne</button>' +
      '<button type="button" class="it-btn" data-table-action="remove-row">− Ligne</button>' +
      '<button type="button" class="it-btn" data-table-action="add-col">+ Colonne</button>' +
      '<button type="button" class="it-btn" data-table-action="remove-col">− Colonne</button>' +
      '<span class="it-sep"></span>' +
      '<button type="button" class="it-btn danger" data-table-action="delete">Supprimer le tableau</button>' +
    '</div>';
  return '<div class="blk md-table-block" data-type="table" data-id="' + id + '" data-aligns="' + escapeHtml(aligns.join(',')) + '"' + (reading ? '' : ' contenteditable="false"') + '>' +
    toolbar +
    '<div class="md-table-wrap"><table class="md-table"><thead>' + header + '</thead><tbody>' + body + '</tbody></table></div>' +
  '</div>';
}

export function blocksToHtml(blocks, options) {
  const list = Array.isArray(blocks) ? blocks : [];
  const reading = Boolean(options && options.reading);
  const anchors = {};
  headingAnchors(list).forEach(function (item) { anchors[item.index] = item.anchor; });
  return list.map(function (block, index) {
    const type = block && block.type ? block.type : 'p';
    const id = 'blk-' + index;
    if (type === 'hr') {
      return '<div class="blk md-hr" data-type="hr" data-id="' + id + '" contenteditable="false"><hr></div>';
    }
    if (type === 'image') return imageBlockHtml(block, id, reading);
    if (type === 'table') return tableBlockHtml(block, id, reading);
    const tagMap = { p: 'p', h1: 'h1', h2: 'h2', h3: 'h3', h4: 'h4', quote: 'blockquote', li: 'div', oli: 'div' };
    const tag = tagMap[type] || 'p';
    const cls = type === 'li' ? 'blk md-li' : (type === 'oli' ? 'blk md-oli' : 'blk');
    const anchorAttr = anchors[index] ? ' data-anchor="' + escapeHtml(anchors[index]) + '"' : '';
    return '<' + tag + ' class="' + cls + '" data-type="' + type + '" data-id="' + id + '"' + anchorAttr + '>' + renderInline(block.text || '') + '</' + tag + '>';
  }).join('');
}

export function tocFromBlocks(blocks) {
  const items = [];
  const list = Array.isArray(blocks) ? blocks : [];
  list.forEach(function (block, index) {
    if (!block) return;
    if (block.type === 'h1' || block.type === 'h2' || block.type === 'h3' || block.type === 'h4') {
      const level = block.type === 'h1' ? 1 : (block.type === 'h2' ? 2 : (block.type === 'h3' ? 3 : 4));
      const text = String(block.text || '').replace(/[*_`\[\]]/g, '').trim();
      if (text) items.push({ level: level, text: text, index: index });
    }
  });
  return items;
}

export function countWords(blocks) {
  const list = Array.isArray(blocks) ? blocks : [];
  const text = list.map(function (b) {
    if (!b) return '';
    if (b.type === 'image') return b.alt || '';
    if (b.type === 'table') {
      const parsed = parseTableMarkdown(b.text || '');
      return parsed ? parsed.rows.map(function (row) { return row.join(' '); }).join(' ') : '';
    }
    return b.text ? b.text : '';
  }).join(' ');
  const words = text.trim().match(/\S+/g);
  return words ? words.length : 0;
}

export function inlineToMarkdown(text) {
  return String(text == null ? '' : text);
}
