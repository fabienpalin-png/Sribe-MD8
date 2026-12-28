// ScribeMD 8 - page de relecture web : contenu complet en lecture seule,
// seuls les commentaires sont actifs ; le nom du commentateur est demandé.

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(ts) {
  if (!ts) return '';
  try { return new Date(ts).toLocaleString('fr-FR'); } catch (e) { return ''; }
}

function decodePayload(hash) {
  try {
    const raw = String(hash || '').replace(/^#/, '');
    const match = raw.match(/(?:^|&)data=([^&]+)/);
    if (!match) return null;
    let encoded = decodeURIComponent(match[1]).replace(/-/g, '+').replace(/_/g, '/');
    while (encoded.length % 4) encoded += '=';
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const json = new TextDecoder().decode(bytes);
    const payload = JSON.parse(json);
    if (!payload || payload.type !== 'review') return null;
    if (!Array.isArray(payload.comments)) payload.comments = [];
    return payload;
  } catch (e) {
    return null;
  }
}

function renderInline(text, images) {
  const raw = String(text == null ? '' : text);
  let out = escapeHtml(raw);
  // images inline
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)(?:\{[^}]*\})?/g, function (m, alt, src) {
    if (/^img:/i.test(src)) {
      const id = src.slice(4);
      if (images && images[id]) return '<img src="' + images[id] + '" alt="' + alt + '" style="max-width:100%;height:auto">';
      return '<span class="image-missing">Image indisponible : ' + (alt || id) + '</span>';
    }
    if (/^(https?:|data:image\/)/i.test(src)) return '<img src="' + src + '" alt="' + alt + '" style="max-width:100%;height:auto">';
    return '[' + (alt || src) + ']';
  });
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  out = out.replace(/~~([^~]+)~~/g, '<s>$1</s>');
  out = out.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  out = out.replace(/(^|[^_\w])_([^_\s][^_]*)_(?![_\w])/g, '$1<em>$2</em>');
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, label, target) {
    if (/^(https?:|mailto:)/i.test(target)) return '<a href="' + target + '" target="_blank" rel="noopener">' + label + '</a>';
    return label;
  });
  return out;
}

function isTableSeparator(line) {
  const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) { return c.trim(); });
  return cells.length > 0 && cells.every(function (c) { return /^:?-{3,}:?$/.test(c); });
}

function splitTableRow(line) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) { return c.trim(); });
}

function renderMarkdown(markdown, images) {
  const lines = String(markdown == null ? '' : markdown).replace(/\r\n?/g, '\n').split('\n');
  let html = '';
  let i = 0;
  let listType = '';
  function closeList() { if (listType) { html += '</' + listType + '>'; listType = ''; } }
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) { closeList(); i += 1; continue; }
    // Tableau GFM
    if (trimmed.indexOf('|') !== -1 && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      closeList();
      const header = splitTableRow(line);
      html += '<table><thead><tr>' + header.map(function (c) { return '<th>' + renderInline(c, images) + '</th>'; }).join('') + '</tr></thead><tbody>';
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].trim().indexOf('|') !== -1) {
        html += '<tr>' + splitTableRow(lines[i]).map(function (c) { return '<td>' + renderInline(c, images) + '</td>'; }).join('') + '</tr>';
        i += 1;
      }
      html += '</tbody></table>';
      continue;
    }
    const imageMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)\)(?:\{[^}]*\})?$/);
    if (imageMatch) {
      closeList();
      const alt = imageMatch[1]; const src = imageMatch[2];
      if (/^img:/i.test(src)) {
        const id = src.slice(4);
        html += '<figure>' + (images && images[id] ? '<img src="' + images[id] + '" alt="' + escapeHtml(alt) + '">' : '<span class="image-missing">Image indisponible : ' + escapeHtml(alt || id) + '</span>') +
          (alt ? '<figcaption>' + escapeHtml(alt) + '</figcaption>' : '') + '</figure>';
      } else if (/^(https?:|data:image\/)/i.test(src)) {
        html += '<figure><img src="' + escapeHtml(src) + '" alt="' + escapeHtml(alt) + '">' + (alt ? '<figcaption>' + escapeHtml(alt) + '</figcaption>' : '') + '</figure>';
      } else {
        html += '<p class="image-missing">Image indisponible : ' + escapeHtml(alt || src) + '</p>';
      }
      i += 1;
      continue;
    }
    let m = line.match(/^(#{1,4})\s+(.*)$/);
    if (m) { closeList(); html += '<h' + m[1].length + '>' + renderInline(m[2], images) + '</h' + m[1].length + '>'; i += 1; continue; }
    if (/^\s*(---+|\*\*\*+|___+)\s*$/.test(line)) { closeList(); html += '<hr>'; i += 1; continue; }
    m = line.match(/^>\s?(.*)$/);
    if (m) {
      closeList();
      const parts = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) { parts.push(renderInline(lines[i].replace(/^>\s?/, ''), images)); i += 1; }
      html += '<blockquote>' + parts.join('<br>') + '</blockquote>';
      continue;
    }
    m = line.match(/^\s*[-*+]\s+(.*)$/);
    if (m) {
      if (listType !== 'ul') { closeList(); html += '<ul>'; listType = 'ul'; }
      html += '<li>' + renderInline(m[1], images) + '</li>'; i += 1; continue;
    }
    m = line.match(/^\s*\d+\.\s+(.*)$/);
    if (m) {
      if (listType !== 'ol') { closeList(); html += '<ol>'; listType = 'ol'; }
      html += '<li>' + renderInline(m[1], images) + '</li>'; i += 1; continue;
    }
    closeList();
    const para = [line];
    i += 1;
    while (i < lines.length && lines[i].trim() && !/^(#{1,4})\s+/.test(lines[i]) && !/^>\s?/.test(lines[i]) && !/^\s*[-*+]\s+/.test(lines[i]) && !/^\s*\d+\.\s+/.test(lines[i])) {
      para.push(lines[i]); i += 1;
    }
    html += '<p>' + renderInline(para.join(' '), images) + '</p>';
  }
  closeList();
  return html;
}

function localKey(hash) {
  let h = 0;
  for (let i = 0; i < hash.length; i++) h = ((h << 5) - h + hash.charCodeAt(i)) | 0;
  return 'scribemd_review_comments_' + Math.abs(h).toString(36);
}

function render() {
  const app = document.getElementById('review-app');
  const head = document.getElementById('review-head');
  if (!app) return;
  const payload = decodePayload(window.location.hash);
  if (!payload) {
    if (head) head.hidden = true;
    app.innerHTML = '<div class="empty">Lien de relecture invalide ou incomplet.</div>';
    return;
  }
  const title = payload.title || 'Sans titre';
  document.title = title + ' — Relecture';
  if (head) {
    head.hidden = false;
    document.getElementById('review-title').textContent = title;
    document.getElementById('review-meta').textContent = 'Relecture demandée à ' + (payload.reviewer || 'Lecteur') + ' · contenu en lecture seule, commentaires actifs';
  }
  const storageKey = localKey(window.location.hash);
  let localComments = [];
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (Array.isArray(saved)) localComments = saved;
  } catch (e) { localComments = []; }
  let selectedQuote = '';

  function allComments() {
    return (payload.comments || []).concat(localComments).slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  }

  function commentCard(comment) {
    const resolved = Boolean(comment.resolved);
    return '<article class="comment' + (resolved ? ' is-resolved' : '') + '">' +
      '<div class="comment-head"><span class="badge">' + (resolved ? 'Résolu' : 'Commentaire') + '</span>' +
        '<span>' + escapeHtml(comment.author || 'Auteur du document') + ' · ' + escapeHtml(formatDate(comment.createdAt)) + '</span></div>' +
      (comment.quote ? '<blockquote class="quote">« ' + escapeHtml(comment.quote) + ' »</blockquote>' : '') +
      '<p class="message">' + escapeHtml(comment.message || '') + '</p>' +
      (comment.proposal && comment.proposal !== comment.quote
        ? '<div class="proposal"><strong>Proposition de modification</strong>' + escapeHtml(comment.proposal) + '</div>'
        : '') +
    '</article>';
  }

  app.innerHTML =
    '<div class="review-layout">' +
      '<article class="document-content" id="review-content">' + renderMarkdown(payload.markdown || '', payload.images || {}) + '</article>' +
      '<aside class="comments-aside" id="review-comments">' +
        '<h2>Commentaires</h2>' +
        '<p class="comment-summary" id="review-comment-count"></p>' +
        '<div id="review-comment-list"></div>' +
        '<form class="review-comment-form" id="review-comment-form">' +
          '<label>Nom du commentateur<input id="reviewer-name" type="text" required placeholder="Votre nom" value="' + escapeHtml(payload.reviewer || '') + '"></label>' +
          '<div class="review-selected-quote" id="review-selected-quote"></div>' +
          '<label>Votre commentaire<textarea id="review-message" rows="3" required placeholder="Écrire un commentaire sur le passage sélectionné…"></textarea></label>' +
          '<button type="submit">Ajouter le commentaire</button>' +
          '<p class="review-notice" id="review-comment-status"></p>' +
        '</form>' +
      '</aside>' +
    '</div>';

  function refreshComments() {
    const comments = allComments();
    const countEl = document.getElementById('review-comment-count');
    if (countEl) countEl.textContent = comments.length + ' commentaire' + (comments.length > 1 ? 's' : '');
    const listEl = document.getElementById('review-comment-list');
    if (listEl) listEl.innerHTML = comments.length ? comments.map(commentCard).join('') : '<div class="empty">Aucun commentaire pour le moment.</div>';
  }
  refreshComments();

  const content = document.getElementById('review-content');
  if (content) {
    content.addEventListener('mouseup', function () {
      try {
        const sel = window.getSelection();
        const text = sel ? String(sel.toString() || '').trim() : '';
        if (text && content.contains(sel.anchorNode)) {
          selectedQuote = text.slice(0, 300);
          const quoteEl = document.getElementById('review-selected-quote');
          if (quoteEl) quoteEl.textContent = 'Passage : « ' + selectedQuote + ' »';
        }
      } catch (e) { /* ignore */ }
    });
  }
  const form = document.getElementById('review-comment-form');
  if (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      const nameEl = document.getElementById('reviewer-name');
      const messageEl = document.getElementById('review-message');
      const statusEl = document.getElementById('review-comment-status');
      const author = String(nameEl ? nameEl.value : '').trim();
      const message = String(messageEl ? messageEl.value : '').trim();
      if (!author) {
        if (statusEl) statusEl.textContent = 'Indiquez le nom du commentateur.';
        if (nameEl) nameEl.focus();
        return;
      }
      if (!message) {
        if (statusEl) statusEl.textContent = 'Écrivez votre commentaire.';
        if (messageEl) messageEl.focus();
        return;
      }
      localComments.unshift({ author: author, message: message, quote: selectedQuote, createdAt: Date.now(), resolved: false });
      try { localStorage.setItem(storageKey, JSON.stringify(localComments)); } catch (e) { /* stockage indisponible */ }
      selectedQuote = '';
      if (messageEl) messageEl.value = '';
      const quoteEl = document.getElementById('review-selected-quote');
      if (quoteEl) quoteEl.textContent = '';
      if (statusEl) statusEl.textContent = 'Commentaire ajouté sur cette page.';
      refreshComments();
    });
  }
}

render();
window.addEventListener('hashchange', render);
