// ScribeMD 8 - page de relecture hébergée : contenu complet en lecture seule,
// commentaires enregistrés côté serveur.
(function () {
  var app = document.getElementById('review-app');
  var dataEl = document.getElementById('review-data');
  if (!app || !dataEl) return;
  var payload = null;
  try { payload = JSON.parse(dataEl.textContent || '{}'); } catch (e) { payload = null; }
  if (!payload || typeof payload.title !== 'string') {
    app.innerHTML = '<div class="empty">Lien de relecture invalide ou incomplet.</div>';
    return;
  }
  var comments = Array.isArray(payload.comments) ? payload.comments.slice() : [];
  var selectedQuote = '';

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function formatDate(ts) {
    if (!ts) return '';
    try { return new Date(Number(ts) * 1000).toLocaleString('fr-FR'); } catch (e) { return ''; }
  }
  function renderInline(text, images) {
    var out = escapeHtml(text == null ? '' : text);
    out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)(?:\{[^}]*\})?/g, function (m, alt, src) {
      if (/^img:/i.test(src)) {
        var id = src.slice(4);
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
    var cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) { return c.trim(); });
    return cells.length > 0 && cells.every(function (c) { return /^:?-{3,}:?$/.test(c); });
  }
  function splitTableRow(line) {
    return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) { return c.trim(); });
  }
  function renderMarkdown(markdown, images) {
    var lines = String(markdown == null ? '' : markdown).replace(/\r\n?/g, '\n').split('\n');
    var html = '';
    var i = 0;
    var listType = '';
    function closeList() { if (listType) { html += '</' + listType + '>'; listType = ''; } }
    while (i < lines.length) {
      var line = lines[i];
      var trimmed = line.trim();
      if (!trimmed) { closeList(); i += 1; continue; }
      if (trimmed.indexOf('|') !== -1 && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        closeList();
        var header = splitTableRow(line);
        html += '<table><thead><tr>' + header.map(function (c) { return '<th>' + renderInline(c, images) + '</th>'; }).join('') + '</tr></thead><tbody>';
        i += 2;
        while (i < lines.length && lines[i].trim() && lines[i].trim().indexOf('|') !== -1) {
          html += '<tr>' + splitTableRow(lines[i]).map(function (c) { return '<td>' + renderInline(c, images) + '</td>'; }).join('') + '</tr>';
          i += 1;
        }
        html += '</tbody></table>';
        continue;
      }
      var imageMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)\)(?:\{[^}]*\})?$/);
      if (imageMatch) {
        closeList();
        var alt = imageMatch[1]; var src = imageMatch[2];
        if (/^img:/i.test(src)) {
          var id = src.slice(4);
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
      var m = line.match(/^(#{1,4})\s+(.*)$/);
      if (m) { closeList(); html += '<h' + m[1].length + '>' + renderInline(m[2], images) + '</h' + m[1].length + '>'; i += 1; continue; }
      if (/^\s*(---+|\*\*\*+|___+)\s*$/.test(line)) { closeList(); html += '<hr>'; i += 1; continue; }
      m = line.match(/^>\s?(.*)$/);
      if (m) {
        closeList();
        var parts = [];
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
      var para = [line];
      i += 1;
      while (i < lines.length && lines[i].trim() && !/^(#{1,4})\s+/.test(lines[i]) && !/^>\s?/.test(lines[i]) && !/^\s*[-*+]\s+/.test(lines[i]) && !/^\s*\d+\.\s+/.test(lines[i])) {
        para.push(lines[i]); i += 1;
      }
      html += '<p>' + renderInline(para.join(' '), images) + '</p>';
    }
    closeList();
    return html;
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
          '<button type="submit" id="review-comment-submit">Ajouter le commentaire</button>' +
          '<p class="review-notice" id="review-comment-status"></p>' +
        '</form>' +
      '</aside>' +
    '</div>';

  function commentCard(comment) {
    var resolved = Boolean(comment.resolved);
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
  function refreshComments() {
    var countEl = document.getElementById('review-comment-count');
    if (countEl) countEl.textContent = comments.length + ' commentaire' + (comments.length > 1 ? 's' : '') + ' · serveur';
    var listEl = document.getElementById('review-comment-list');
    if (listEl) listEl.innerHTML = comments.length ? comments.map(commentCard).join('') : '<div class="empty">Aucun commentaire pour le moment.</div>';
  }
  refreshComments();

  var content = document.getElementById('review-content');
  if (content) {
    content.addEventListener('mouseup', function () {
      try {
        var sel = window.getSelection();
        var text = sel ? String(sel.toString() || '').trim() : '';
        if (text && content.contains(sel.anchorNode)) {
          selectedQuote = text.slice(0, 300);
          var quoteEl = document.getElementById('review-selected-quote');
          if (quoteEl) quoteEl.textContent = 'Passage : « ' + selectedQuote + ' »';
        }
      } catch (e) { /* ignore */ }
    });
  }

  var form = document.getElementById('review-comment-form');
  if (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var nameEl = document.getElementById('reviewer-name');
      var messageEl = document.getElementById('review-message');
      var statusEl = document.getElementById('review-comment-status');
      var submitEl = document.getElementById('review-comment-submit');
      var author = String(nameEl ? nameEl.value : '').trim();
      var message = String(messageEl ? messageEl.value : '').trim();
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
      if (submitEl) submitEl.disabled = true;
      if (statusEl) statusEl.textContent = 'Enregistrement…';
      fetch(payload.actionUrl || '', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ author: author, quote: selectedQuote, message: message })
      }).then(function (res) {
        return res.json().then(function (data) { return { ok: res.ok, data: data }; });
      }).then(function (result) {
        if (result.ok && result.data && result.data.ok && result.data.comment) {
          comments.unshift(result.data.comment);
          selectedQuote = '';
          if (messageEl) messageEl.value = '';
          var quoteEl = document.getElementById('review-selected-quote');
          if (quoteEl) quoteEl.textContent = '';
          if (statusEl) statusEl.textContent = 'Commentaire enregistré sur le serveur.';
          refreshComments();
        } else {
          if (statusEl) statusEl.textContent = (result.data && (result.data.error || result.data.message)) || 'Enregistrement impossible.';
        }
      }).catch(function () {
        if (statusEl) statusEl.textContent = 'Serveur injoignable, commentaire non enregistré.';
      }).then(function () {
        if (submitEl) submitEl.disabled = false;
      });
    });
  }
})();
