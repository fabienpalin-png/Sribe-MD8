// Mini-site ScribeMD 8 - liens configurables, derniere version publiee, demande d'acces de test.
(function () {
  var cfg = window.MD8_SITE_CONFIG || {};
  var cloudUrl = String(cfg.cloudUrl == null ? '' : cfg.cloudUrl).replace(/\/+$/, '');
  var appUrl = String(cfg.appUrl == null ? '' : cfg.appUrl);
  var piUrl = String(cfg.piUrl == null ? '' : cfg.piUrl);

  function $(id) { return document.getElementById(id); }

  function setAppLink(el, url) {
    if (!el) return;
    if (url) {
      el.href = url;
      el.classList.remove('is-disabled');
    } else {
      el.href = '#';
      el.textContent = 'Bientôt disponible';
      el.classList.add('is-disabled');
    }
  }

  setAppLink($('top-open-app'), appUrl);
  setAppLink($('hero-open-app'), appUrl);
  setAppLink($('download-web'), appUrl);
  setAppLink($('download-android-pwa'), appUrl);
  setAppLink($('download-ios-pwa'), appUrl);
  var piLink = $('pi-link');
  if (piLink) {
    if (piUrl) piLink.href = piUrl;
    else { piLink.removeAttribute('href'); piLink.textContent = 'non configuré'; }
  }

  var downloads = cfg.downloads || {};
  document.querySelectorAll('[data-download]').forEach(function (el) {
    var key = el.getAttribute('data-download');
    var url = downloads[key];
    if (url) {
      el.href = url;
      el.textContent = 'Télécharger';
      el.classList.remove('is-disabled');
      el.setAttribute('target', '_blank');
      el.setAttribute('rel', 'noopener');
    } else {
      el.href = '#';
      el.classList.add('is-disabled');
      el.textContent = 'Bientôt disponible';
    }
  });

  // Derniere version publiee par le serveur cloud (Pi/OVH).
  if (cloudUrl) {
    fetch(cloudUrl + '/update.php', { headers: { Accept: 'application/json' }, cache: 'no-store' })
      .then(function (res) { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
      .then(function (data) {
        if (!data || !data.version) return;
        var versionEl = $('latest-version');
        var notesEl = $('latest-notes');
        if (versionEl) versionEl.textContent = data.version + (data.build ? ' · ' + data.build : '');
        if (notesEl && data.notes) notesEl.textContent = '— ' + String(data.notes).split('\n')[0];
        if (data.download_url && $('hero-open-app')) {
          var dl = document.createElement('a');
          dl.className = 'btn';
          dl.href = data.download_url;
          dl.target = '_blank';
          dl.rel = 'noopener';
          dl.textContent = 'Télécharger ScribeMD ' + data.version;
          var actions = document.querySelector('.hero-actions');
          if (actions) actions.appendChild(dl);
        }
      })
      .catch(function () { /* serveur optionnel : le mini-site reste statique */ });
  }

  // Enregistrement du service worker PWA.
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('service-worker.js')
      .then(function () { })
      .catch(function () { });
  }

  var form = $('access-form');
  if (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var status = $('access-status');
      var submit = $('access-submit');
      var name = $('req-name').value.trim();
      var email = $('req-email').value.trim();
      var message = $('req-message').value.trim();
      var website = form.querySelector('[name="website"]').value;
      if (!name || !email) {
        if (status) { status.textContent = 'Indiquez votre nom et votre adresse e-mail.'; status.className = 'form-status is-error'; }
        return;
      }
      if (status) { status.textContent = 'Envoi de la demande…'; status.className = 'form-status'; }
      if (submit) submit.disabled = true;
      var endpoint = (cloudUrl || '') + '/request.php';
      fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ name: name, email: email, message: message, website: website })
      })
        .then(function (res) { return res.json().then(function (data) { return { ok: res.ok, data: data }; }); })
        .then(function (result) {
          if (result.ok && result.data && result.data.ok) {
            if (status) { status.textContent = result.data.message || 'Demande envoyée.'; status.className = 'form-status is-ok'; }
            form.reset();
          } else {
            if (status) { status.textContent = (result.data && (result.data.error || result.data.message)) || 'Envoi impossible.'; status.className = 'form-status is-error'; }
          }
        })
        .catch(function () {
          if (status) { status.textContent = 'Serveur de demande injoignable pour le moment.'; status.className = 'form-status is-error'; }
        })
        .then(function () { if (submit) submit.disabled = false; });
    });
  }
})();
