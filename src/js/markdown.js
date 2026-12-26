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
  html = html.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  return html;
}

export function detectPrefixTransform(text) {
  const raw = String(text == null ? '' : text);
  if (raw === '---') return { type: 'hr', rest: '' };
  const match = raw.match(/^(#{1,3}|>|-)\s(.*)$/);
  if (!match) return null;
  const map = { '#': 'h1', '##': 'h2', '###': 'h3', '>': 'quote', '-': 'li' };
  return { type: map[match[1]], rest: match[2] };
}

export function parseMarkdown(markdown) {
  const lines = String(markdown == null ? '' : markdown).replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim()) continue;
    if (/^\s*---+\s*$/.test(line)) {
      blocks.push({ type: 'hr', text: '' });
      continue;
    }
    let match = line.match(/^###\s+(.*)$/);
    if (match) { blocks.push({ type: 'h3', text: match[1].trim() }); continue; }
    match = line.match(/^##\s+(.*)$/);
    if (match) { blocks.push({ type: 'h2', text: match[1].trim() }); continue; }
    match = line.match(/^#\s+(.*)$/);
    if (match) { blocks.push({ type: 'h1', text: match[1].trim() }); continue; }
    match = line.match(/^>\s?(.*)$/);
    if (match) { blocks.push({ type: 'quote', text: match[1].trim() }); continue; }
    match = line.match(/^[-*]\s+(.*)$/);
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
    case 'quote': return '> ' + text;
    case 'li': return '- ' + text;
    case 'hr': return '---';
    default: return text;
  }
}

export function blocksToMarkdown(blocks) {
  const list = Array.isArray(blocks) ? blocks : [];
  let out = '';
  let prevType = '';
  for (const block of list) {
    if (!block) continue;
    const type = block.type || 'p';
    if (type === 'hr') {
      out += (out ? '\n\n' : '') + '---';
      prevType = type;
      continue;
    }
    const md = blockToMarkdown({ type, text: block.text || '' });
    if (type === 'li' && prevType === 'li') {
      out += '\n' + md;
    } else {
      out += (out ? '\n\n' : '') + md;
    }
    prevType = type;
  }
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

export function blocksToHtml(blocks) {
  const list = Array.isArray(blocks) ? blocks : [];
  return list.map(function (block, index) {
    const type = block && block.type ? block.type : 'p';
    const id = 'blk-' + index;
    if (type === 'hr') {
      return '<div class="blk md-hr" data-type="hr" data-id="' + id + '" contenteditable="false"><hr></div>';
    }
    const tagMap = { p: 'p', h1: 'h1', h2: 'h2', h3: 'h3', quote: 'blockquote', li: 'div' };
    const tag = tagMap[type] || 'p';
    const cls = type === 'li' ? 'blk md-li' : 'blk';
    return '<' + tag + ' class="' + cls + '" data-type="' + type + '" data-id="' + id + '">' + renderInline(block.text || '') + '</' + tag + '>';
  }).join('');
}

export function tocFromBlocks(blocks) {
  const items = [];
  const list = Array.isArray(blocks) ? blocks : [];
  list.forEach(function (block, index) {
    if (!block) return;
    if (block.type === 'h1' || block.type === 'h2' || block.type === 'h3') {
      const text = String(block.text || '').replace(/[*_`\[\]]/g, '').trim();
      if (text) items.push({ level: block.type === 'h1' ? 1 : (block.type === 'h2' ? 2 : 3), text: text, index: index });
    }
  });
  return items;
}

export function countWords(blocks) {
  const list = Array.isArray(blocks) ? blocks : [];
  const text = list.map(function (b) { return b && b.text ? b.text : ''; }).join(' ');
  const words = text.trim().match(/\S+/g);
  return words ? words.length : 0;
}

export function inlineToMarkdown(text) {
  return String(text == null ? '' : text);
}
