// ScribeMD 8 - page de relecture web épurée : uniquement les commentaires.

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
    if (!payload || payload.type !== 'review' || !Array.isArray(payload.comments)) return null;
    return payload;
  } catch (e) {
    return null;
  }
}

function render() {
  const app = document.getElementById('review-app');
  if (!app) return;
  const payload = decodePayload(window.location.hash);
  if (!payload) {
    app.innerHTML = '<div class="empty">Lien de relecture invalide ou incomplet.</div>';
    return;
  }
  document.title = (payload.title || 'Document') + ' — Relecture';
  const comments = payload.comments.slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  const cards = comments.length
    ? comments.map(function (comment) {
        const resolved = Boolean(comment.resolved);
        return '<article class="comment' + (resolved ? ' is-resolved' : '') + '">' +
          '<div class="comment-head"><span class="badge">' + (resolved ? 'Résolu' : 'Commentaire') + '</span>' +
            '<span>' + escapeHtml(formatDate(comment.createdAt)) + '</span></div>' +
          '<blockquote class="quote">« ' + escapeHtml(comment.quote || '') + ' »</blockquote>' +
          '<p class="message">' + escapeHtml(comment.message || '') + '</p>' +
          (comment.proposal && comment.proposal !== comment.quote
            ? '<div class="proposal"><strong>Proposition de modification</strong>' + escapeHtml(comment.proposal) + '</div>'
            : '') +
        '</article>';
      }).join('')
    : '<div class="empty">Aucun commentaire pour ce document.</div>';
  app.innerHTML =
    '<header><div><p class="kicker">Relecture web</p><h1>' + escapeHtml(payload.title || 'Sans titre') + '</h1>' +
      '<p class="meta">' + comments.length + ' commentaire' + (comments.length > 1 ? 's' : '') + ' · vue épurée, sans texte éditable</p></div></header>' +
    cards;
}

render();
window.addEventListener('hashchange', render);
