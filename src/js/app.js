// ScribeMD 8 - application bureau prototype (vanilla ES modules).
// Demarrage direct sur le dernier document, Markdown vivant, stockage local.

import {
  parseMarkdown, blocksToMarkdown, blocksToHtml, renderInline,
  detectPrefixTransform, tocFromBlocks, countWords, escapeHtml,
  parseImageMarkdown, formatImageMarkdown, parseTableMarkdown, formatTableMarkdown,
  headingAnchors
} from './markdown.js?v=8.0.3i';
import { storage, newId } from './storage.js?v=8.0.3i';
import { diffTexts } from './diff.js?v=8.0.3i';
import { buildZip, dataUrlToBytes } from './zip.js?v=8.0.3i';
import { markdownToHtml, markdownToRtf, markdownToLatex, markdownToDocx, markdownToOdt, markdownToPdf, markdownToEpub, importDocument } from './convert.js?v=8.0.3i';
import { SHORTCUT_DEFS, DEFAULT_SHORTCUTS, comboFromKeyEvent, formatShortcutCombo, mergeShortcuts, findShortcutConflict, actionForCombo } from './shortcuts.js?v=8.0.3i';
import { normalizeServerUrl, normalizeWorkspace, createCloudClient } from './cloud.js?v=8.0.3i';
import { deviceLabelFromUserAgent, formatDeviceDate } from './cloud-auth.js?v=8.0.3i';
import { APP_VERSION, APP_BUILD } from './version.js?v=8.0.3i';
import { computeStatistics, formatDecimal, escapeRegExp, countWordOccurrences } from './stats.js?v=8.0.3i';
import { predictCompletions, predictNextWords, currentWordContext, setDictionary, isDictionaryLoaded, isDictionaryWord } from './prediction.js?v=8.0.3i';
import { collectMediaReferences, mediaLockedBy } from './media-lock.js?v=8.0.3i';

const $ = function (id) { return document.getElementById(id); };

const state = {
  docs: [],
  trash: [],
  current: null,
  view: 'editor',
  trashView: false,
  settings: {
    autosave: true,
    font: 'serif',
    size: 18,
    lh: 182,
    width: 41,
    theme: 'light',
    panels: true,
    prediction: true,
    readingPages: false,
    recenterCursor: false,
    sideWidth: 218,
    tocWidth: 232
  },
  panelSide: true,
  panelToc: true,
  saveTimer: null,
  dirty: false,
  saving: false,
  paletteMode: 'commands',
  paletteItems: [],
  paletteIndex: 0,
  slashOpen: false,
  slashQuery: '',
  slashBlock: null,
  slashItems: [],
  slashIndex: 0,
  sourceMode: false,
  leftTab: 'documents',
  pendingDocAction: null,
  docFolders: {},
  customFolders: [],
  docFolderPath: '',
  rightPanelTab: 'toc',
  previousRightTab: 'toc',
  contextPanel: null,
  toolView: '',
  panelLinkAnchor: null,
  panelLinkRange: null,
  panelHistorySelected: '',
  excludeStopwords: true,
  lastStats: null,
  currentHighlightTerm: '',
  statsHighlightRanges: [],
  statsHighlightTerm: '',
  readingPagesEnabled: false,
  readingPages: [],
  readingPageIndex: 0,
  readingRebuildTimer: null,
  statsTimer: null,
  proofBusy: false,
  proofAnalyzed: false,
  proofStale: false,
  proofMatches: [],
  proofIgnored: new Set(),
  proofMap: null,
  proofText: '',
  proofSource: 'dom',
  proofError: '',
  proofCurrentIndex: -1,
  proofTimer: null,
  proofGeneration: 0,
  docDictionary: [],
  docHistory: [],
  docComments: [],
  proofTab: 'corrections',
  currentCommentId: '',
  currentCommentTarget: null,
  linkedFiles: {},
  pendingOpenLinked: false,
  contextWord: null,
  contextRange: null,
  contextLink: null,
  images: [],
  attachments: [],
  customFonts: [],
  fontFaces: {},
  pendingFontDeleteId: '',
  shortcuts: mergeShortcuts(null),
  shortcutCapture: null,
  cloudConfig: { url: '', email: '', token: '', deviceId: '', autoSync: false, lastSyncAt: 0, revision: 0, lastError: '', serverMode: 'personal', pendingRequest: false, pendingAt: 0 },
  cloudSyncing: false,
  cloudSyncTimer: null,
  cloudSyncDebounce: null,
  cloudSyncQueued: false,
  cloudDirty: false,
  cloudApplying: false,
  cloudLocalVersion: 0,
  cloudStatusOverride: null,
  cloudDevices: [],
  cloudDevicesLoaded: false,
  cloudDevicesLoading: false,
  cloudDevicesError: '',
  updateManifest: null,
  updateDismissed: '',
  expandedDocId: '',
  dragPayload: null,
  statsSearchOnly: false,
  helpOpen: false,
  mobilePanel: '',
  expandedFolders: {},
  expandedMediaFolders: {},
  docExportOptionsId: '',
  lastDocClick: null,
  storageConfig: { mode: 'local', provider: 'nextcloud', folderName: '', folderPath: '', nextcloudUrl: '', nextcloudUser: '', nextcloudPassword: '' },
  backupDirectoryHandle: null,
  folderExportOpen: false,
  readOnlyDoc: false,
  mediaFolders: [],
  mediaFolderPath: '',
  pendingAttachmentDeleteId: '',
  imageCache: {},
  selectedImageFigure: null,
  activeTableCell: null,
  pendingImageMode: null,
  pendingImageInsert: null,
  pendingImageReplace: null,
  pendingImageOptions: null,
  pendingImageDeleteId: '',
  prediction: { items: [], index: 0, context: null, suppress: false },
  storageMode: 'localStorage',
  readingReturn: 'editor'
};

// ------------------------------------------------------------
// Utilitaires
// ------------------------------------------------------------

function normalizeText(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function formatRelative(ts) {
  if (!ts) return '';
  const diff = Date.now() - ts;
  if (diff < 60000) return 'à l’instant';
  if (diff < 3600000) return 'il y a ' + Math.round(diff / 60000) + ' min';
  if (diff < 86400000) return 'il y a ' + Math.round(diff / 3600000) + ' h';
  const d = new Date(ts);
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

function formatDateLong(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

function formatTime(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function wordCountOfMarkdown(markdown) {
  const words = String(markdown || '').replace(/[#>*`_\-\[\]()!]/g, ' ').trim().match(/\S+/g);
  return words ? words.length : 0;
}

function wordCountOfDoc(doc) {
  if (!doc) return 0;
  return wordCountOfMarkdown(doc.markdown || '');
}

// ------------------------------------------------------------
// Reglages
// ------------------------------------------------------------

// ------------------------------------------------------------
// Synchronisation cloud (profil serveur local-first)
// ------------------------------------------------------------

async function loadCloudConfig() {
  const cfg = { url: '', email: '', token: '', deviceId: '', autoSync: false, lastSyncAt: 0, revision: 0, lastError: '', serverMode: 'personal', pendingRequest: false, pendingAt: 0 };
  try {
    const raw = JSON.parse(await storage.getSetting('cloud_config_v1', '{}'));
    if (raw && typeof raw === 'object') Object.assign(cfg, raw);
  } catch (e) { /* configuration par defaut */ }
  if (cfg.serverMode === 'beta' && (!cfg.url || cfg.url === 'https://arts-vivants.fr/jeux/MD8-Cloud')) {
    cfg.url = OVH_BETA_SERVER_URL;
    await storage.setSetting('cloud_config_v1', JSON.stringify(cfg));
  }
  if (!cfg.deviceId) {
    cfg.deviceId = newId('device');
    await storage.setSetting('cloud_config_v1', JSON.stringify(cfg));
  }
  return cfg;
}

async function persistCloudConfig() {
  await storage.setSetting('cloud_config_v1', JSON.stringify(state.cloudConfig || {}));
}

function cloudSetStatus(message, kind) {
  state.cloudStatusOverride = { text: message || '', kind: kind || '' };
  const el = $('cloud-status');
  if (el) {
    el.textContent = message || '';
    el.className = 'tool-status' + (kind ? ' is-' + kind : '');
  }
}

function renderCloudPanel() {
  const cfg = state.cloudConfig || {};
  const serverModeSel = $('cloud-server-mode');
  if (serverModeSel) serverModeSel.value = cfg.serverMode === 'beta' ? 'beta' : 'personal';
  const urlInput = $('cloud-url');
  if (urlInput && document.activeElement !== urlInput) urlInput.value = cfg.url || '';
  const emailInput = $('cloud-email');
  if (emailInput && document.activeElement !== emailInput) emailInput.value = cfg.email || '';
  const auto = $('cloud-auto-sync');
  if (auto) auto.checked = Boolean(cfg.autoSync);
  const syncBtn = $('cloud-sync-btn');
  if (syncBtn) syncBtn.disabled = !cfg.token || state.cloudSyncing;
  const discBtn = $('cloud-disconnect-btn');
  if (discBtn) discBtn.disabled = !cfg.token;
  const connectBtn = $('cloud-connect-btn');
  if (connectBtn) {
    connectBtn.classList.toggle('hidden', Boolean(cfg.token));
    connectBtn.disabled = Boolean(state.cloudSyncing);
  }
  const requestBtn = $('cloud-request-link-btn');
  if (requestBtn) {
    requestBtn.classList.toggle('hidden', Boolean(cfg.token));
    requestBtn.textContent = cfg.pendingRequest ? 'Redemander un lien de connexion' : 'Recevoir un lien de connexion';
  }
  const loginField = $('cloud-login-field');
  if (loginField) loginField.classList.toggle('hidden', Boolean(cfg.token));
  const loginInput = $('cloud-login-link');
  if (loginInput && cfg.token) loginInput.value = '';
  const status = $('cloud-status');
  if (status) {
    if (state.cloudStatusOverride) {
      status.textContent = state.cloudStatusOverride.text;
      status.className = 'tool-status' + (state.cloudStatusOverride.kind ? ' is-' + state.cloudStatusOverride.kind : '');
    } else if (state.cloudSyncing) {
      status.textContent = 'Synchronisation en cours…';
      status.className = 'tool-status is-busy';
    } else if (cfg.lastError) {
      status.textContent = 'Dernière erreur : ' + cfg.lastError;
      status.className = 'tool-status is-error';
    } else if (cfg.token) {
      status.textContent = 'Connecté : ' + (cfg.email || 'compte') +
        (cfg.lastSyncAt ? ' — dernière synchronisation : ' + new Date(cfg.lastSyncAt).toLocaleString('fr-FR') : ' — jamais synchronisé');
      status.className = 'tool-status is-ok';
    } else if (cfg.pendingRequest) {
      status.textContent = 'Demande en cours de validation par l’administrateur.';
      status.className = 'tool-status';
    } else {
      status.textContent = 'Local — aucune connexion requise.';
      status.className = 'tool-status';
    }
  }
  const info = $('cloud-sync-info');
  if (info) {
    const parts = [];
    if (cfg.revision) parts.push('Révision serveur : ' + cfg.revision);
    if (cfg.deviceId) parts.push('Appareil : ' + cfg.deviceId);
    info.textContent = parts.join(' · ');
  }
  renderCloudDevices();
  renderWebBanner();
}

function renderCloudDevices() {
  const cfg = state.cloudConfig || {};
  const block = $('cloud-devices-block');
  const list = $('cloud-device-list');
  if (!block || !list) return;
  const connected = Boolean(cfg.token);
  block.classList.toggle('hidden', !connected);
  if (!connected) {
    list.innerHTML = '';
    return;
  }
  if (state.cloudDevicesLoading) {
    list.innerHTML = '<li class="cloud-device-empty">Chargement des appareils…</li>';
    return;
  }
  if (state.cloudDevicesError) {
    list.innerHTML = '<li class="cloud-device-empty">' + escapeHtml(state.cloudDevicesError) + '</li>';
    return;
  }
  const devices = state.cloudDevices || [];
  if (!devices.length) {
    list.innerHTML = '<li class="cloud-device-empty">Aucun appareil connecté.</li>';
    return;
  }
  list.innerHTML = devices.map(function (device) {
    const label = device.label || ('Appareil ' + (device.device_id || ''));
    const current = device.current ? ' <span class="cloud-device-current">cet appareil</span>' : '';
    const lastSeen = formatDeviceDate(device.last_seen);
    return '<li class="cloud-device-item">' +
      '<div class="cloud-device-main"><strong>' + escapeHtml(label) + current + '</strong>' +
      '<span class="cloud-device-meta">' + escapeHtml(lastSeen ? 'Dernière activité : ' + lastSeen : '') + '</span></div>' +
      '<div class="cloud-device-actions">' +
      '<button type="button" class="btn btn-ghost" data-cloud-device-action="revoke" data-device-id="' + escapeHtml(String(device.id)) + '">Révoquer</button>' +
      '<button type="button" class="btn btn-ghost" data-cloud-device-action="renew" data-device-id="' + escapeHtml(String(device.id)) + '">Renouveler le lien</button>' +
      '</div></li>';
  }).join('');
}

async function cloudRefreshDevices() {
  const cfg = state.cloudConfig || {};
  if (!cfg.token) {
    state.cloudDevices = [];
    state.cloudDevicesLoaded = false;
    state.cloudDevicesLoading = false;
    state.cloudDevicesError = '';
    renderCloudDevices();
    return;
  }
  if (state.cloudDevicesLoading) return;
  state.cloudDevicesLoading = true;
  state.cloudDevicesError = '';
  renderCloudDevices();
  try {
    const client = createCloudClient(cfg);
    const result = await client.listDevices();
    state.cloudDevices = Array.isArray(result.devices) ? result.devices : [];
    state.cloudDevicesLoaded = true;
  } catch (error) {
    state.cloudDevicesError = 'Appareils indisponibles : ' + String(error && error.message ? error.message : error);
    state.cloudDevices = [];
    state.cloudDevicesLoaded = true;
  } finally {
    state.cloudDevicesLoading = false;
    renderCloudDevices();
  }
}

async function cloudDeviceAction(id, action) {
  const cfg = state.cloudConfig || {};
  if (!cfg.token || !id) return;
  const device = (state.cloudDevices || []).find(function (d) { return Number(d.id) === Number(id); });
  if (!device) return;
  const isCurrent = Boolean(device.current);
  const renew = action === 'renew';
  const ok = await confirmDialog(
    renew ? 'Renouveler le lien de connexion' : 'Révoquer l’appareil',
    renew
      ? 'Révoquer cet appareil et renvoyer un nouveau lien de connexion à ' + (cfg.email || 'votre adresse e-mail') + ' ? Les données locales de ce navigateur seront effacées (pensez à exporter une sauvegarde).'
      : 'Révoquer cet appareil ? Vous devrez vous reconnecter avec un nouveau lien. Les données locales de ce navigateur seront effacées (pensez à exporter une sauvegarde).',
    renew ? 'Renouveler' : 'Révoquer',
    true
  );
  if (!ok) return;
  cloudSetStatus('Mise à jour de l’appareil…', 'busy');
  try {
    const client = createCloudClient(cfg);
    const result = renew ? await client.renewDevice(id) : await client.revokeDevice(id);
    if (renew) {
      const msg = (result && result.message) || 'Appareil révoqué. Nouveau lien envoyé par e-mail.';
      const kind = result && result.mail_sent === false ? 'warn' : 'ok';
      if (isCurrent) {
        await cloudDisconnect({ skipConfirm: true });
        cloudSetStatus(msg, kind);
        return;
      }
      cloudSetStatus(msg, kind);
      await cloudRefreshDevices();
      renderCloudPanel();
    } else {
      if (isCurrent) {
        await cloudDisconnect({ skipConfirm: true });
        cloudSetStatus('Appareil révoqué — reconnexion nécessaire.', 'ok');
        return;
      }
      cloudSetStatus('Appareil révoqué.', 'ok');
      await cloudRefreshDevices();
      renderCloudPanel();
    }
  } catch (error) {
    cloudSetStatus('Action impossible : ' + String(error && error.message ? error.message : error), 'error');
  }
}

function renderWebBanner() {
  const banner = $('web-local-banner');
  if (!banner) return;
  const cfg = state.cloudConfig || {};
  const show = !isTauriApp() && !cfg.token;
  banner.classList.toggle('hidden', !show);
}

function openCloudLoginModal() {
  if (isTauriApp()) return;
  const cfg = state.cloudConfig || {};
  const serverUrl = OVH_BETA_SERVER_URL;
  const card = showModal(
    '<h2>Connexion au serveur bêta-test</h2>' +
    '<p class="tool-hint">Serveur : ' + escapeHtml(serverUrl) + '</p>' +
    '<label class="field-label" for="modal-cloud-email">E-mail :</label>' +
    '<input class="modal-input" id="modal-cloud-email" type="email" placeholder="vous@exemple.fr" autocomplete="username" value="' + escapeHtml(cfg.email || '') + '">' +
    '<button class="btn btn-accent" id="modal-cloud-request-btn" type="button">Recevoir un lien de connexion</button>' +
    '<label class="field-label" for="modal-cloud-link">Lien de connexion (ou code) :</label>' +
    '<input class="modal-input" id="modal-cloud-link" type="text" placeholder="Collez le lien reçu ou le code à 8 caractères" autocomplete="off" spellcheck="false">' +
    '<p class="tool-status" id="modal-cloud-status"></p>' +
    '<div class="modal-actions">' +
    '<button class="btn btn-ghost" id="modal-cloud-close-btn" type="button">Fermer</button>' +
    '<button class="btn btn-accent" id="modal-cloud-connect-btn" type="button">Se connecter</button>' +
    '</div>'
  );
  const emailInput = card.querySelector('#modal-cloud-email');
  const linkInput = card.querySelector('#modal-cloud-link');
  const statusEl = card.querySelector('#modal-cloud-status');
  function setModalStatus(text, kind) {
    if (!statusEl) return;
    statusEl.textContent = text || '';
    statusEl.className = 'tool-status' + (kind ? ' is-' + kind : '');
  }
  function emailValue() { return String(emailInput ? emailInput.value : '').trim(); }
  function linkValue() { return String(linkInput ? linkInput.value : '').trim(); }
  card.querySelector('#modal-cloud-close-btn').addEventListener('click', hideModal);
  card.querySelector('#modal-cloud-request-btn').addEventListener('click', async function () {
    const email = emailValue();
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setModalStatus('Indiquez une adresse e-mail valide.', 'error');
      return;
    }
    setModalStatus('Demande de lien de connexion…', 'busy');
    try {
      const client = createCloudClient({ url: serverUrl });
      const result = await client.requestLoginLink(email, '');
      cfg.email = email;
      cfg.url = serverUrl;
      cfg.serverMode = 'beta';
      cfg.pendingRequest = true;
      cfg.pendingAt = Date.now();
      cfg.lastError = '';
      await persistCloudConfig();
      setModalStatus((result && result.message) || 'Demande en cours de validation par l’administrateur.', 'ok');
      renderCloudPanel();
    } catch (error) {
      setModalStatus('Demande impossible : ' + String(error && error.message ? error.message : error), 'error');
    }
  });
  card.querySelector('#modal-cloud-connect-btn').addEventListener('click', async function () {
    const value = linkValue();
    if (!value) {
      setModalStatus('Collez le lien de connexion ou le code reçu par e-mail.', 'error');
      return;
    }
    setModalStatus('Connexion au serveur…', 'busy');
    try {
      const client = createCloudClient({ url: serverUrl });
      await client.health();
      const result = await client.exchangeLoginLink(value, cfg.deviceId, deviceLabelFromUserAgent(navigator.userAgent || '', isTauriApp()));
      if (!result || !result.token) throw new Error('Réponse invalide.');
      cfg.url = serverUrl;
      cfg.serverMode = 'beta';
      cfg.token = result.token;
      cfg.email = (result.user && result.user.email) || emailValue() || cfg.email || '';
      cfg.pendingRequest = false;
      cfg.pendingAt = 0;
      cfg.lastError = '';
      cfg.autoSync = true;
      state.cloudDevices = [];
      state.cloudDevicesLoaded = false;
      state.cloudDevicesError = '';
      await persistCloudConfig();
      hideModal();
      cloudSetStatus('Connecté : ' + cfg.email + '. Synchronisation automatique lancée…', 'ok');
      renderCloudPanel();
      setupCloudAutoSync();
      cloudRefreshDevices();
      cloudSyncNow({ silent: false });
    } catch (error) {
      setModalStatus('Connexion impossible : ' + String(error && error.message ? error.message : error), 'error');
    }
  });
  if (emailInput) emailInput.focus();
}

// Lien profond Tauri : scribemd8://login?token=...
function handleCloudDeepLink(url) {
  const value = String(url || '').trim();
  if (!/^scribemd8:\/\//i.test(value)) return;
  const cfg = state.cloudConfig || {};
  cfg.serverMode = 'beta';
  cfg.url = OVH_BETA_SERVER_URL;
  const urlInput = $('cloud-url');
  if (urlInput) urlInput.value = OVH_BETA_SERVER_URL;
  const linkInput = $('cloud-login-link');
  if (linkInput) linkInput.value = value;
  renderCloudPanel();
  cloudConnect();
}

function setupCloudDeepLink() {
  if (!isTauriApp() || !window.__TAURI__ || !window.__TAURI__.core) return;
  const invoke = window.__TAURI__.core.invoke;
  if (typeof invoke === 'function') {
    Promise.resolve(invoke('md8_deep_link_startup')).then(function (urls) {
      if (Array.isArray(urls)) urls.forEach(handleCloudDeepLink);
    }).catch(function () {});
  }
  if (window.__TAURI__.event && typeof window.__TAURI__.event.listen === 'function') {
    Promise.resolve(window.__TAURI__.event.listen('md8-deep-link', function (event) {
      const urls = event && event.payload;
      if (Array.isArray(urls)) urls.forEach(handleCloudDeepLink);
      else if (typeof urls === 'string') handleCloudDeepLink(urls);
    })).catch(function () {});
  }
}

async function buildLocalWorkspace() {
  await flushSave();
  const docs = [];
  const docMetas = await storage.listDocs(true);
  for (let i = 0; i < docMetas.length; i++) {
    const full = await storage.loadDoc(docMetas[i].id);
    if (!full) continue;
    docs.push({
      id: full.id,
      title: full.title || 'Sans titre',
      markdown: full.markdown || '',
      createdAt: full.createdAt || 0,
      updatedAt: full.updatedAt || 0,
      pinned: Boolean(full.pinned),
      deletedAt: full.deletedAt != null ? full.deletedAt : null,
      folder: normalizeFolderPath(state.docFolders[full.id] || '')
    });
  }
  const images = [];
  const imageMetas = await storage.listImages();
  for (let i = 0; i < imageMetas.length; i++) {
    const full = await storage.getImage(imageMetas[i].id);
    if (!full) continue;
    images.push({
      id: full.id,
      name: full.name || 'image',
      mime: full.mime || '',
      size: full.size || 0,
      width: full.width || 0,
      height: full.height || 0,
      createdAt: full.createdAt || 0,
      folder: normalizeFolderPath(full.folder || ''),
      data: full.data || ''
    });
  }
  const files = [];
  const fileMetas = await storage.listAttachments();
  for (let i = 0; i < fileMetas.length; i++) {
    const full = await storage.getAttachment(fileMetas[i].id);
    if (!full) continue;
    files.push({
      id: full.id,
      name: full.name || 'fichier',
      mime: full.mime || '',
      size: full.size || 0,
      createdAt: full.createdAt || 0,
      folder: normalizeFolderPath(full.folder || ''),
      data: full.data || ''
    });
  }
  return normalizeWorkspace({
    docs: docs,
    images: images,
    files: files,
    customFolders: state.customFolders || [],
    mediaFolders: state.mediaFolders || []
  });
}

async function applyCloudWorkspace(merged) {
  const ws = normalizeWorkspace(merged);
  const currentId = state.current && state.current.id;
  const currentBefore = currentId ? await storage.loadDoc(currentId) : null;

  const keepDocs = {};
  ws.docs.forEach(function (doc) { keepDocs[doc.id] = true; });
  const existingDocs = await storage.listDocs(true);
  for (let i = 0; i < existingDocs.length; i++) {
    if (!keepDocs[existingDocs[i].id]) await storage.deleteDoc(existingDocs[i].id);
  }
  for (let i = 0; i < ws.docs.length; i++) {
    const doc = ws.docs[i];
    const existing = await storage.loadDoc(doc.id);
    const saved = await storage.saveDoc({
      id: doc.id,
      title: doc.title || 'Sans titre',
      markdown: doc.markdown || '',
      createdAt: doc.createdAt || Date.now(),
      updatedAt: doc.updatedAt || Date.now()
    });
    await storage.setPinned(saved.id, Boolean(doc.pinned));
    if (doc.deletedAt != null) {
      if (!existing || existing.deletedAt == null) await storage.trashDoc(saved.id);
    } else if (existing && existing.deletedAt != null) {
      await storage.restoreDoc(saved.id);
    }
    if (doc.folder) state.docFolders[saved.id] = doc.folder;
    else delete state.docFolders[saved.id];
  }
  Object.keys(state.docFolders || {}).forEach(function (id) { if (!keepDocs[id]) delete state.docFolders[id]; });

  const keepImages = {};
  ws.images.forEach(function (item) { keepImages[item.id] = true; });
  const localImages = await storage.listImages();
  for (let i = 0; i < localImages.length; i++) {
    if (!keepImages[localImages[i].id]) {
      await storage.deleteImage(localImages[i].id);
      delete state.imageCache[localImages[i].id];
    }
  }
  for (let i = 0; i < ws.images.length; i++) {
    const image = ws.images[i];
    const current = await storage.getImage(image.id);
    const changed = !current || current.data !== image.data || current.name !== image.name ||
      normalizeFolderPath(current.folder || '') !== normalizeFolderPath(image.folder || '') ||
      Number(current.width || 0) !== Number(image.width || 0) || Number(current.height || 0) !== Number(image.height || 0);
    if (changed) {
      await storage.saveImage(image);
      state.imageCache[image.id] = image.data || '';
    }
  }

  const keepFiles = {};
  ws.files.forEach(function (item) { keepFiles[item.id] = true; });
  const localFiles = await storage.listAttachments();
  for (let i = 0; i < localFiles.length; i++) {
    if (!keepFiles[localFiles[i].id]) await storage.deleteAttachment(localFiles[i].id);
  }
  for (let i = 0; i < ws.files.length; i++) {
    const file = ws.files[i];
    const current = await storage.getAttachment(file.id);
    const changed = !current || current.data !== file.data || current.name !== file.name ||
      normalizeFolderPath(current.folder || '') !== normalizeFolderPath(file.folder || '');
    if (changed) await storage.saveAttachment(file);
  }

  state.customFolders = ws.customFolders || [];
  state.mediaFolders = ws.mediaFolders || [];
  await persistDocFolders();
  await persistMediaFolders();

  await refreshDocs();
  await ensureImagesLoaded();
  await ensureAttachmentsLoaded();
  updateLibraryCounts();
  if (state.leftTab === 'files') await renderImagesPanel();
  else if (state.leftTab === 'documents') renderDocSwitcher();
  else if (state.leftTab === 'trash') renderTrashList();
  else if (state.leftTab === 'history') renderHistoryDiff();

  if (currentId) {
    const after = await storage.loadDoc(currentId);
    if (!after || after.deletedAt != null) {
      const next = state.docs.find(function (d) { return d.deletedAt == null; });
      if (next) await openDoc(next.id, { skipSave: true });
    } else if (!currentBefore || currentBefore.title !== after.title || currentBefore.markdown !== after.markdown) {
      if (state.current && !state.dirty) await openDoc(after.id, { skipSave: true });
    }
  }
  hydrateImages($('editor-surface'));
}

async function cloudTestServer() {
  if (state.cloudSyncing) return;
  const urlInput = $('cloud-url');
  const url = normalizeServerUrl(urlInput ? urlInput.value : '');
  if (!url) { cloudSetStatus('Adresse du serveur requise.', 'error'); return; }
  cloudSetStatus('Test du serveur…', 'busy');
  try {
    const client = createCloudClient({ url: url });
    const health = await client.health();
    state.cloudConfig.url = url;
    await persistCloudConfig();
    const label = health && (health.server || health.name)
      ? ' (' + (health.server || health.name) + (health.version ? ' ' + health.version : '') + ')'
      : '';
    cloudSetStatus('Serveur joignable' + label + '.', 'ok');
    renderCloudPanel();
  } catch (error) {
    cloudSetStatus('Serveur injoignable : ' + String(error && error.message ? error.message : error), 'error');
    renderCloudPanel();
  }
}

async function cloudConnect() {
  if (state.cloudSyncing) return;
  const cfg = state.cloudConfig;
  const urlInput = $('cloud-url');
  const emailInput = $('cloud-email');
  const linkInput = $('cloud-login-link');
  const url = normalizeServerUrl(urlInput ? urlInput.value : '') || (cfg.serverMode === 'beta' ? OVH_BETA_SERVER_URL : '');
  const email = String(emailInput ? emailInput.value : (cfg.email || '')).trim();
  const value = String(linkInput ? linkInput.value : '').trim();
  if (!url) {
    cloudSetStatus('Adresse du serveur requise.', 'error');
    renderCloudPanel();
    return;
  }
  if (!value) {
    cloudSetStatus('Collez le lien de connexion ou le code reçu par e-mail.', 'error');
    renderCloudPanel();
    return;
  }
  cfg.url = url;
  cfg.email = email || cfg.email || '';
  await persistCloudConfig();
  cloudSetStatus('Connexion au serveur…', 'busy');
  renderCloudPanel();
  try {
    const client = createCloudClient({ url: url });
    await client.health();
    const result = await client.exchangeLoginLink(value, cfg.deviceId, deviceLabelFromUserAgent(navigator.userAgent || '', isTauriApp()));
    cfg.token = result.token;
    cfg.email = (result.user && result.user.email) || cfg.email || email || '';
    cfg.pendingRequest = false;
    cfg.pendingAt = 0;
    cfg.lastError = '';
    cfg.autoSync = true;
    state.cloudDevices = [];
    state.cloudDevicesLoaded = false;
    state.cloudDevicesError = '';
    await persistCloudConfig();
    if (linkInput) linkInput.value = '';
    cloudSetStatus('Connecté : ' + cfg.email + '. Synchronisation automatique lancée…', 'ok');
    renderCloudPanel();
    setupCloudAutoSync();
    cloudRefreshDevices();
    cloudSyncNow({ silent: false });
  } catch (error) {
    cfg.lastError = String(error && error.message ? error.message : error);
    await persistCloudConfig();
    cloudSetStatus('Connexion impossible : ' + cfg.lastError, 'error');
    renderCloudPanel();
  }
}

function confirmDisconnectDialog(browser) {
  return new Promise(function (resolve) {
    const card = showModal(
      '<h2>Se déconnecter et effacer le cache ?</h2>' +
      '<p><strong>Avertissement :</strong> la déconnexion efface toutes les données locales de ' + (browser ? 'ce navigateur' : 'cette application') + ' (documents, images, fichiers, dossiers, historique, réglages). Les modifications non synchronisées seront perdues ; les données déjà synchronisées restent sur le serveur.</p>' +
      '<p class="tool-hint">Conseil : exportez d’abord une sauvegarde JSON des données locales.</p>' +
      '<p class="tool-status" id="modal-disconnect-status"></p>' +
      '<div class="modal-actions">' +
      '<button class="btn btn-ghost" id="modal-cancel-btn" type="button">Annuler</button>' +
      '<button class="btn btn-ghost" id="modal-export-btn" type="button">Exporter une sauvegarde (JSON)</button>' +
      '<button class="btn btn-accent" id="modal-ok-btn" type="button">Se déconnecter et effacer</button></div>'
    );
    let done = false;
    function finish(value) { if (done) return; done = true; hideModal(); resolve(value); }
    card.querySelector('#modal-ok-btn').addEventListener('click', function () { finish(true); });
    card.querySelector('#modal-cancel-btn').addEventListener('click', function () { finish(false); });
    card.querySelector('#modal-export-btn').addEventListener('click', async function () {
      const status = card.querySelector('#modal-disconnect-status');
      if (status) { status.textContent = 'Préparation de la sauvegarde…'; status.className = 'tool-status is-busy'; }
      try {
        await exportAllData();
        if (status) { status.textContent = 'Sauvegarde exportée. Vous pouvez maintenant vous déconnecter.'; status.className = 'tool-status is-ok'; }
      } catch (error) {
        if (status) { status.textContent = 'Export impossible : ' + String(error && error.message ? error.message : error); status.className = 'tool-status is-error'; }
      }
    });
    $('modal-overlay').onclick = function (event) { if (event.target === $('modal-overlay')) finish(false); };
  });
}

async function cloudDisconnect(options) {
  const opts = options || {};
  const browser = !storage.isNative();
  if (!opts.skipConfirm) {
    const ok = await confirmDisconnectDialog(browser);
    if (!ok) return false;
  }
  const cfg = state.cloudConfig;
  if (cfg.token) {
    try {
      await createCloudClient(cfg).logout();
    } catch (error) { /* serveur injoignable ou jeton deja revoque : on efface quand meme le jeton local */ }
  }
  stopCloudAutoSync();
  if (state.saveTimer) clearTimeout(state.saveTimer);
  if (browser) {
    try { localStorage.clear(); sessionStorage.clear(); } catch (e) { /* stockage indisponible */ }
    try {
      if (typeof caches !== 'undefined' && caches.keys) {
        const keys = await caches.keys();
        await Promise.all(keys.map(function (key) { return caches.delete(key); }));
      }
    } catch (e) { /* cache indisponible */ }
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(function (reg) { return reg.unregister(); }));
      }
    } catch (e) { /* service worker indisponible */ }
  } else {
    await storage.clearAll();
  }
  window.location.reload();
  return true;
}

function showCloudInstallHelp() {
  infoDialog('Installer l’API sur un serveur personnel',
    'Déployez le dossier server/ de ScribeMD 8 sur un hébergement PHP 8.1+ avec MySQL : copiez db.local.example.php vers db.local.php, lancez « php install.php email motdepasse » en ligne de commande, puis ouvrez admin.php pour la console d’administration. Indiquez ensuite l’adresse publique du dossier dans « Adresse du serveur » ci-dessus. Le guide complet se trouve dans server/README.md.');
}

async function changeCloudServerMode() {
  const sel = $('cloud-server-mode');
  const cfg = state.cloudConfig;
  cfg.serverMode = sel && sel.value === 'beta' ? 'beta' : 'personal';
  if (cfg.serverMode === 'beta') {
    cfg.url = OVH_BETA_SERVER_URL;
    const urlInput = $('cloud-url');
    if (urlInput) urlInput.value = OVH_BETA_SERVER_URL;
  } else if (cfg.url === OVH_BETA_SERVER_URL) {
    cfg.url = '';
    const urlInput = $('cloud-url');
    if (urlInput && document.activeElement !== urlInput) urlInput.value = '';
  }
  await persistCloudConfig();
  renderCloudPanel();
}

async function requestCloudLink() {
  const cfg = state.cloudConfig;
  const urlInput = $('cloud-url');
  const emailInput = $('cloud-email');
  const url = normalizeServerUrl(urlInput ? urlInput.value : '') || (cfg.serverMode === 'beta' ? OVH_BETA_SERVER_URL : '');
  const email = String(emailInput ? emailInput.value : (cfg.email || '')).trim();
  if (!url) {
    cloudSetStatus('Adresse du serveur requise.', 'error');
    renderCloudPanel();
    return;
  }
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    cloudSetStatus('Indiquez une adresse e-mail valide pour demander le lien de connexion.', 'error');
    renderCloudPanel();
    return;
  }
  cfg.url = url;
  cfg.email = email;
  cfg.pendingRequest = false;
  cfg.pendingAt = 0;
  await persistCloudConfig();
  cloudSetStatus('Demande de lien de connexion…', 'busy');
  renderCloudPanel();
  try {
    const client = createCloudClient({ url: url });
    const result = await client.requestLoginLink(email, '');
    cfg.pendingRequest = true;
    cfg.pendingAt = Date.now();
    cfg.lastError = '';
    await persistCloudConfig();
    cloudSetStatus((result && result.message) || 'Demande en cours de validation par l’administrateur.', 'ok');
    renderCloudPanel();
  } catch (error) {
    cfg.lastError = String(error && error.message ? error.message : error);
    await persistCloudConfig();
    cloudSetStatus('Demande impossible : ' + cfg.lastError, 'error');
    renderCloudPanel();
  }
}

function markCloudDirty() {
  if (state.cloudApplying) return;
  state.cloudLocalVersion = (state.cloudLocalVersion || 0) + 1;
  const cfg = state.cloudConfig || {};
  if (!cfg.url || !cfg.token) return;
  state.cloudDirty = true;
  if (state.cloudSyncing) {
    state.cloudSyncQueued = true;
    return;
  }
  if (cfg.autoSync) scheduleCloudSync('local');
}

function scheduleCloudSync(reason) {
  const cfg = state.cloudConfig || {};
  if (!cfg.url || !cfg.token || !cfg.autoSync) return;
  if (state.cloudSyncDebounce) clearTimeout(state.cloudSyncDebounce);
  state.cloudSyncDebounce = setTimeout(function () {
    state.cloudSyncDebounce = null;
    cloudSyncNow({ silent: true, force: true, reason: reason || 'auto' });
  }, 50);
}

async function applyCloudConflictHistory(conflicts) {
  const list = Array.isArray(conflicts) ? conflicts : [];
  for (const conflict of list) {
    if (!conflict || conflict.kind !== 'doc' || conflict.action !== 'history') continue;
    if (!conflict.id || typeof conflict.historyMarkdown !== 'string') continue;
    const label = conflict.historyLabel || 'Conflit de synchronisation';
    let history = [];
    try {
      const parsed = JSON.parse(await storage.getSetting('doc_history_' + conflict.id, '[]'));
      if (Array.isArray(parsed)) history = parsed;
    } catch (e) { history = []; }
    const exists = history.some(function (entry) {
      return entry && entry.label === label && entry.markdown === conflict.historyMarkdown;
    });
    if (!exists) {
      history.unshift(createHistoryEntry(label, conflict.historyMarkdown, conflict.historyTitle || conflict.title || 'Sans titre'));
      history.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
      await storage.setSetting('doc_history_' + conflict.id, JSON.stringify(history.slice(0, HISTORY_LIMIT)));
    }
    if (state.current && state.current.id === conflict.id) {
      state.docHistory = await loadDocHistory(conflict.id);
      if (state.leftTab === 'history') renderHistoryPanel();
    }
  }
}

async function cloudSyncNow(options) {
  const opts = options || {};
  const cfg = state.cloudConfig;
  const force = opts.force !== false;
  if (state.cloudSyncing) {
    state.cloudSyncQueued = true;
    if (!opts.silent) cloudSetStatus('Synchronisation déjà en cours…', 'busy');
    return null;
  }
  if (!cfg.url || !cfg.token) {
    if (!opts.silent) cloudSetStatus('Connectez-vous à un serveur avant de synchroniser.', 'error');
    renderCloudPanel();
    return null;
  }
  state.cloudSyncing = true;
  renderCloudPanel();
  try {
    const client = createCloudClient(cfg);
    if (!force && !state.cloudDirty) {
      const remoteRevision = await client.revision();
      if (Number(remoteRevision) === Number(cfg.revision || 0)) return null;
    }
    const localVersion = state.cloudLocalVersion || 0;
    if (!opts.silent) cloudSetStatus('Synchronisation en cours…', 'busy');
    const local = await buildLocalWorkspace();
    let baseline = { docs: {}, images: {}, files: {} };
    try {
      const raw = JSON.parse(await storage.getSetting('cloud_baseline_v1', '{}'));
      if (raw && typeof raw === 'object') baseline = raw;
    } catch (e) { baseline = { docs: {}, images: {}, files: {} }; }
    const result = await client.syncOnce(local, baseline, {});
    await storage.setSetting('cloud_baseline_v1', JSON.stringify(result.baseline));
    cfg.revision = result.revision;
    cfg.lastSyncAt = Date.now();
    cfg.lastError = '';
    if ((state.cloudLocalVersion || 0) !== localVersion) {
      state.cloudDirty = true;
      state.cloudSyncQueued = true;
      await persistCloudConfig();
      return null;
    }
    state.cloudApplying = true;
    try {
      await applyCloudWorkspace(result.merged);
    } finally {
      state.cloudApplying = false;
    }
    await applyCloudConflictHistory(result.conflicts || []);
    state.cloudDirty = false;
    await persistCloudConfig();
    const conflictCount = (result.conflicts || []).length;
    cloudSetStatus('Synchronisé — ' + new Date(cfg.lastSyncAt).toLocaleTimeString('fr-FR') +
      (conflictCount ? ' · ' + conflictCount + ' conflit(s) conservé(s) dans l\'historique' : ''), conflictCount ? 'warn' : 'ok');
    renderCloudPanel();
    return result;
  } catch (error) {
    cfg.lastError = String(error && error.message ? error.message : error);
    await persistCloudConfig();
    if (!opts.silent) cloudSetStatus('Échec de la synchronisation : ' + cfg.lastError, 'error');
    renderCloudPanel();
    return null;
  } finally {
    state.cloudSyncing = false;
    if (state.cloudSyncQueued) {
      state.cloudSyncQueued = false;
      setTimeout(function () { cloudSyncNow({ silent: true, force: true }); }, 10);
    }
    renderCloudPanel();
  }
}

function stopCloudAutoSync() {
  if (state.cloudSyncTimer) {
    clearInterval(state.cloudSyncTimer);
    state.cloudSyncTimer = null;
  }
  if (state.cloudSyncDebounce) {
    clearTimeout(state.cloudSyncDebounce);
    state.cloudSyncDebounce = null;
  }
}

function setupCloudAutoSync() {
  stopCloudAutoSync();
  const cfg = state.cloudConfig || {};
  if (!cfg.autoSync || !cfg.token) return;
  state.cloudSyncTimer = setInterval(function () {
    const current = state.cloudConfig || {};
    if (current.autoSync && current.token && !state.cloudSyncing) cloudSyncNow({ silent: true, force: false });
  }, 500);
}

function bindCloudEvents() {
  const updateCheckBtn = $('update-check-btn');
  if (updateCheckBtn) updateCheckBtn.addEventListener('click', function () { checkForUpdates({ silent: false }); });
  const updateInstallBtn = $('update-alert-install-btn');
  if (updateInstallBtn) updateInstallBtn.addEventListener('click', runUpdateInstall);
  const updateCloseBtn = $('update-alert-close-btn');
  if (updateCloseBtn) updateCloseBtn.addEventListener('click', dismissUpdateAlert);
  const updateDownloadBtn = $('update-download-btn');
  if (updateDownloadBtn) {
    updateDownloadBtn.addEventListener('click', function (event) {
      event.preventDefault();
      runUpdateInstall();
    });
  }
  const cloudServerMode = $('cloud-server-mode');
  if (cloudServerMode) cloudServerMode.addEventListener('change', changeCloudServerMode);
  const cloudInstallLink = $('cloud-install-link');
  if (cloudInstallLink) cloudInstallLink.addEventListener('click', showCloudInstallHelp);
  const requestLinkBtn = $('cloud-request-link-btn');
  if (requestLinkBtn) requestLinkBtn.addEventListener('click', requestCloudLink);
  const testBtn = $('cloud-test-btn');
  if (testBtn) testBtn.addEventListener('click', cloudTestServer);
  const connectBtn = $('cloud-connect-btn');
  if (connectBtn) connectBtn.addEventListener('click', cloudConnect);
  const syncBtn = $('cloud-sync-btn');
  if (syncBtn) syncBtn.addEventListener('click', function () { cloudSyncNow({ silent: false }); });
  const discBtn = $('cloud-disconnect-btn');
  if (discBtn) discBtn.addEventListener('click', cloudDisconnect);
  const auto = $('cloud-auto-sync');
  if (auto) {
    auto.addEventListener('change', async function () {
      state.cloudConfig.autoSync = Boolean(auto.checked);
      await persistCloudConfig();
      setupCloudAutoSync();
    });
  }
  const loginInput = $('cloud-login-link');
  if (loginInput) {
    loginInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') { event.preventDefault(); cloudConnect(); }
    });
  }
  const deviceList = $('cloud-device-list');
  if (deviceList) {
    deviceList.addEventListener('click', function (event) {
      const btn = event.target && event.target.closest ? event.target.closest('[data-cloud-device-action]') : null;
      if (!btn) return;
      const id = Number(btn.getAttribute('data-device-id')) || 0;
      const action = btn.getAttribute('data-cloud-device-action');
      if (id && action) cloudDeviceAction(id, action);
    });
  }
  window.addEventListener('online', function () {
    const cfg = state.cloudConfig || {};
    if (cfg.autoSync && cfg.token && !state.cloudSyncing) cloudSyncNow({ silent: true, force: true });
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    const cfg = state.cloudConfig || {};
    if (cfg.autoSync && cfg.token && !state.cloudSyncing) cloudSyncNow({ silent: true, force: false });
  });
  window.addEventListener('focus', function () {
    const cfg = state.cloudConfig || {};
    if (cfg.autoSync && cfg.token && !state.cloudSyncing) cloudSyncNow({ silent: true, force: false });
  });
  if (state.cloudConfig && state.cloudConfig.token) cloudRefreshDevices();
  const bannerLogin = $('web-banner-login-btn');
  if (bannerLogin) bannerLogin.addEventListener('click', openCloudLoginModal);
  const bannerInstall = $('web-banner-install-btn');
  if (bannerInstall) bannerInstall.addEventListener('click', showCloudInstallHelp);
  const bannerExport = $('web-banner-export-btn');
  if (bannerExport) bannerExport.addEventListener('click', exportAllData);
}

const OVH_BETA_SERVER_URL = 'https://arts-vivants.fr/MD8-Cloud';

async function loadStorageConfig() {
  const cfg = { mode: 'local', provider: 'nextcloud', folderName: '', folderPath: '', nextcloudUrl: '', nextcloudUser: '', nextcloudPassword: '' };
  try {
    const raw = JSON.parse(await storage.getSetting('storage_config_v1', '{}'));
    if (raw && typeof raw === 'object') Object.assign(cfg, raw);
  } catch (e) { /* configuration par defaut */ }
  return cfg;
}

async function persistStorageConfig() {
  await storage.setSetting('storage_config_v1', JSON.stringify(state.storageConfig || {}));
}

const STORAGE_PROVIDER_HINTS = {
  nextcloud: 'Synchronisation Nextcloud / WebDAV : renseignez l’adresse du nuage, l’identifiant et un mot de passe d’application.',
  googledrive: 'Google Drive : la connexion OAuth sera proposée dans une prochaine étape ; la configuration est conservée localement.',
  onedrive: 'OneDrive : la connexion OAuth sera proposée dans une prochaine étape ; la configuration est conservée localement.',
  dropbox: 'Dropbox : la connexion OAuth sera proposée dans une prochaine étape ; la configuration est conservée localement.',
  icloud: 'iCloud Drive : sur iPad/iOS, utilisez le sélecteur de fichiers/iCloud Drive ; la synchronisation automatique viendra plus tard.'
};

function renderStoragePanel() {
  const cfg = state.storageConfig || {};
  const modeSel = $('storage-mode-select');
  if (modeSel) modeSel.value = cfg.mode === 'cloud' ? 'cloud' : 'local';
  const localFields = $('storage-local-fields');
  const cloudFields = $('storage-cloud-fields');
  if (localFields) localFields.classList.toggle('hidden', cfg.mode === 'cloud');
  if (cloudFields) cloudFields.classList.toggle('hidden', cfg.mode !== 'cloud');
  const pathEl = $('backup-folder-path');
  if (pathEl) pathEl.textContent = cfg.folderPath || cfg.folderName || 'Aucun dossier choisi';
  const providerSel = $('storage-provider-select');
  if (providerSel) providerSel.value = cfg.provider || 'nextcloud';
  const ncFields = $('storage-nextcloud-fields');
  if (ncFields) ncFields.classList.toggle('hidden', (cfg.provider || 'nextcloud') !== 'nextcloud');
  const hint = $('storage-provider-hint');
  if (hint) hint.textContent = STORAGE_PROVIDER_HINTS[cfg.provider || 'nextcloud'] || '';
  const setVal = function (id, value) { const el = $(id); if (el && document.activeElement !== el) el.value = value || ''; };
  setVal('storage-nc-url', cfg.nextcloudUrl);
  setVal('storage-nc-user', cfg.nextcloudUser);
  setVal('storage-nc-password', cfg.nextcloudPassword);
}

function setStorageStatus(text, kind) {
  const el = $('storage-status');
  if (!el) return;
  el.textContent = text || '';
  el.className = 'tool-status' + (kind ? ' is-' + kind : '');
}

async function chooseBackupFolder() {
  const cfg = state.storageConfig;
  try {
    if (isTauriApp() && window.__TAURI__ && typeof window.__TAURI__.core.invoke === 'function') {
      const picked = await tauriInvoke('md_folder_pick_dialog');
      if (!picked) return;
      cfg.folderPath = String(picked);
      cfg.folderName = basenamePath(String(picked));
      await persistStorageConfig();
      renderStoragePanel();
      setStorageStatus('Dossier de sauvegarde local : ' + cfg.folderPath, 'ok');
      return;
    }
    if (typeof window.showDirectoryPicker === 'function') {
      const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
      if (!handle) return;
      state.backupDirectoryHandle = handle;
      cfg.folderName = handle.name || 'Dossier choisi';
      cfg.folderPath = handle.name || '';
      await persistStorageConfig();
      renderStoragePanel();
      setStorageStatus('Dossier de sauvegarde local choisi : ' + cfg.folderName, 'ok');
      return;
    }
    await infoDialog('Choix du dossier', 'Le sélecteur de dossier n’est pas disponible dans cet aperçu. Utilisez l’application bureau ou exportez le JSON depuis le bouton ci-dessous.');
  } catch (error) {
    if (error && error.name === 'AbortError') return;
    setStorageStatus('Impossible de choisir le dossier : ' + String(error && error.message ? error.message : error), 'error');
  }
}

async function saveStorageCloudConfig() {
  const cfg = state.storageConfig;
  cfg.provider = $('storage-provider-select') ? $('storage-provider-select').value : 'nextcloud';
  if (cfg.provider === 'nextcloud') {
    cfg.nextcloudUrl = $('storage-nc-url') ? $('storage-nc-url').value.trim() : '';
    cfg.nextcloudUser = $('storage-nc-user') ? $('storage-nc-user').value.trim() : '';
    cfg.nextcloudPassword = $('storage-nc-password') ? $('storage-nc-password').value : '';
  }
  await persistStorageConfig();
  renderStoragePanel();
  const labels = { nextcloud: 'Nextcloud / WebDAV', googledrive: 'Google Drive', onedrive: 'OneDrive', dropbox: 'Dropbox', icloud: 'iCloud Drive' };
  setStorageStatus('Configuration enregistrée pour ' + (labels[cfg.provider] || cfg.provider) + '.', 'ok');
}

function bindStorageEvents() {
  const modeSel = $('storage-mode-select');
  if (modeSel) {
    modeSel.addEventListener('change', async function () {
      state.storageConfig.mode = modeSel.value === 'cloud' ? 'cloud' : 'local';
      await persistStorageConfig();
      renderStoragePanel();
      setStorageStatus('');
    });
  }
  const folderBtn = $('backup-folder-choose-btn');
  if (folderBtn) folderBtn.addEventListener('click', chooseBackupFolder);
  const providerSel = $('storage-provider-select');
  if (providerSel) {
    providerSel.addEventListener('change', async function () {
      state.storageConfig.provider = providerSel.value;
      await persistStorageConfig();
      renderStoragePanel();
      setStorageStatus('');
    });
  }
  const saveBtn = $('storage-save-config-btn');
  if (saveBtn) saveBtn.addEventListener('click', saveStorageCloudConfig);
}

async function loadSettings() {
  const s = state.settings;
  s.autosave = (await storage.getSetting('ui_autosave', 'true')) !== 'false';
  s.liveMd = (await storage.getSetting('ui_liveMd', 'true')) !== 'false';
  s.font = await storage.getSetting('ui_font', 'serif');
  s.size = parseInt(await storage.getSetting('ui_size', '18'), 10) || 18;
  s.lh = parseInt(await storage.getSetting('ui_lh', '182'), 10) || 182;
  s.width = parseInt(await storage.getSetting('ui_width', '41'), 10) || 41;
  s.theme = await storage.getSetting('ui_theme', 'light');
  s.panels = (await storage.getSetting('ui_panels', 'true')) !== 'false';
  s.prediction = (await storage.getSetting('ui_prediction', 'true')) !== 'false';
  s.readingPages = (await storage.getSetting('ui_readingPages', 'false')) === 'true';
  s.recenterCursor = (await storage.getSetting('ui_recenterCursor', 'false')) === 'true';
  state.readingPagesEnabled = s.readingPages;
  state.excludeStopwords = (await storage.getSetting('ui_stats_stopwords', 'true')) !== 'false';
  s.sideWidth = parseInt(await storage.getSetting('ui_sideWidth', '218'), 10) || 218;
  s.tocWidth = parseInt(await storage.getSetting('ui_tocWidth', '232'), 10) || 232;
  state.panelSide = (await storage.getSetting('ui_panelSide', s.panels ? 'true' : 'false')) === 'true';
  state.panelToc = (await storage.getSetting('ui_panelToc', s.panels ? 'true' : 'false')) === 'true';
  try { state.docFolders = JSON.parse(await storage.getSetting('doc_folders_v1', '{}')) || {}; } catch (e) { state.docFolders = {}; }
  try { state.customFolders = JSON.parse(await storage.getSetting('custom_folders_v1', '[]')) || []; } catch (e) { state.customFolders = []; }
  try { state.mediaFolders = JSON.parse(await storage.getSetting('media_folders_v1', '[]')) || []; } catch (e) { state.mediaFolders = []; }
  try {
    const parsedShortcuts = JSON.parse(await storage.getSetting('shortcuts_v1', '{}'));
    state.shortcuts = mergeShortcuts(parsedShortcuts);
  } catch (e) { state.shortcuts = mergeShortcuts(null); }
  state.customFonts = await storage.listFonts();
  state.cloudConfig = await loadCloudConfig();
  state.cloudDirty = Boolean(state.cloudConfig.token);
  state.cloudSyncQueued = false;
  state.updateDismissed = await storage.getSetting('update_dismissed_v1', '');
  state.storageConfig = await loadStorageConfig();
}

async function saveSetting(key, value) {
  state.settings[key] = value;
  await storage.setSetting('ui_' + key, String(value));
}

const SYSTEM_FONTS = ['Georgia', 'Garamond', 'Palatino Linotype', 'Book Antiqua', 'Times New Roman', 'Cambria', 'Segoe UI', 'Calibri', 'Arial', 'Helvetica', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Consolas', 'Courier New'];
const FONT_MIMES = { ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2' };
const MAX_FONT_BYTES = 5 * 1024 * 1024;

function fontCssFamily(meta) {
  if (!meta) return 'ScribeFont';
  return meta.cssFamily || ('ScribeFont_' + String(meta.id || '').replace(/[^A-Za-z0-9_]/g, '_'));
}

function customFontById(id) {
  return (state.customFonts || []).find(function (meta) { return meta.id === id; }) || null;
}

function registerFontFace(meta, dataUrl) {
  if (!meta || !dataUrl || typeof FontFace === 'undefined' || !document.fonts || !document.fonts.add) {
    return Promise.resolve(false);
  }
  try {
    const bytes = dataUrlToBytes(dataUrl);
    const face = new FontFace(fontCssFamily(meta), bytes.buffer);
    return face.load().then(function () {
      document.fonts.add(face);
      state.fontFaces[meta.id] = face;
      return true;
    }).catch(function () { return false; });
  } catch (e) {
    return Promise.resolve(false);
  }
}

async function registerCustomFonts() {
  const list = state.customFonts || [];
  for (let i = 0; i < list.length; i++) {
    const meta = list[i];
    try {
      const full = await storage.getFont(meta.id);
      if (full && full.data) await registerFontFace(meta, full.data);
    } catch (e) { /* police ignoree */ }
  }
}

function fontStackFor(value) {
  const builtins = {
    serif: "var(--serif)",
    sans: "var(--sans)",
    mono: "var(--mono)",
    dys: "'OpenDyslexic', var(--sans)"
  };
  if (builtins[value]) return builtins[value];
  if (value && value.indexOf('sys:') === 0) {
    const name = value.slice(4).trim().replace(/["\\]/g, '');
    if (name) return '"' + name + '", var(--serif)';
  }
  if (value && value.indexOf('custom:') === 0) {
    const meta = customFontById(value.slice(7));
    if (meta) return '"' + fontCssFamily(meta) + '", var(--serif)';
  }
  return builtins.serif;
}

function populateFontSelects(selectedValue) {
  const value = selectedValue || state.settings.font || 'serif';
  const systemNames = SYSTEM_FONTS.slice();
  if (value.indexOf('sys:') === 0) {
    const current = value.slice(4).trim();
    if (current && systemNames.indexOf(current) === -1) systemNames.unshift(current);
  }
  let html = '<option value="serif">Serif (Literata)</option>' +
    '<option value="sans">Sans</option>' +
    '<option value="mono">Mono</option>' +
    '<option value="dys">Dyslexie (OpenDyslexic)</option>' +
    '<optgroup label="Polices système">' + systemNames.map(function (name) {
      return '<option value="sys:' + escapeHtml(name) + '">' + escapeHtml(name) + ' (système)</option>';
    }).join('') + '</optgroup>';
  const customFonts = state.customFonts || [];
  if (customFonts.length) {
    html += '<optgroup label="Polices importées (manuelles)">' + customFonts.map(function (meta) {
      return '<option value="custom:' + escapeHtml(meta.id) + '">' + escapeHtml(meta.name || 'Police') + '</option>';
    }).join('') + '</optgroup>';
  }
  ['set-font', 'reading-font'].forEach(function (id) {
    const select = $(id);
    if (!select) return;
    select.innerHTML = html;
    select.value = value;
    if (select.value !== value) select.value = 'serif';
  });
}

function renderFontCustomList() {
  const host = $('font-custom-list');
  const count = $('font-custom-count');
  const list = state.customFonts || [];
  if (count) count.textContent = list.length ? list.length + (list.length > 1 ? ' polices' : ' police') : '';
  if (!host) return;
  if (!list.length) {
    host.innerHTML = '<p class="tool-hint">Aucune police importée.</p>';
    return;
  }
  host.innerHTML = list.map(function (meta) {
    const id = meta.id;
    const active = state.settings.font === 'custom:' + id;
    const armed = state.pendingFontDeleteId === id;
    return '<div class="font-custom-row' + (active ? ' is-active' : '') + '">' +
      '<span class="font-custom-name" style="font-family:\'' + escapeHtml(fontCssFamily(meta)) + '\', var(--serif)">' + escapeHtml(meta.name || 'Police') + '</span>' +
      '<div class="font-custom-row-actions">' +
        '<button class="btn btn-' + (active ? 'accent' : 'ghost') + '" type="button" data-font-action="use" data-font-id="' + escapeHtml(id) + '">' + (active ? 'Active' : 'Utiliser') + '</button>' +
        '<button class="btn btn-quiet' + (armed ? ' is-armed' : '') + '" type="button" data-font-action="delete" data-font-id="' + escapeHtml(id) + '">' + (armed ? 'Confirmer ?' : 'Supprimer') + '</button>' +
      '</div>' +
    '</div>';
  }).join('');
}

function renderShortcutsEditor() {
  const host = $('shortcut-editor-list');
  if (!host) return;
  host.innerHTML = SHORTCUT_DEFS.map(function (def) {
    const combo = state.shortcuts[def.id] || def.defaultCombo;
    const capturing = Boolean(state.shortcutCapture && state.shortcutCapture.action === def.id);
    const isDefault = combo === def.defaultCombo;
    return '<div class="shortcut-editor-row' + (capturing ? ' is-capturing' : '') + '">' +
      '<span class="shortcut-editor-label">' + escapeHtml(def.label) + '</span>' +
      '<button type="button" class="shortcut-editor-key" data-shortcut-action="' + def.id + '" title="Cliquer puis appuyer sur la nouvelle combinaison">' +
        (capturing ? 'Appuyez sur les touches…' : escapeHtml(formatShortcutCombo(combo))) +
      '</button>' +
      '<button type="button" class="lib-icon-btn" data-shortcut-reset="' + def.id + '" title="Raccourci par défaut"' + (isDefault ? ' disabled' : '') + '>↺</button>' +
    '</div>';
  }).join('');
}

function endShortcutCapture() {
  if (state.shortcutCapture && state.shortcutCapture.handler) {
    document.removeEventListener('keydown', state.shortcutCapture.handler, true);
  }
  state.shortcutCapture = null;
}

function persistShortcuts() {
  refreshShortcutLabels();
  return storage.setSetting('shortcuts_v1', JSON.stringify(state.shortcuts));
}

function beginShortcutCapture(actionId) {
  endShortcutCapture();
  const handler = function (event) {
    if (!comboFromKeyEvent(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.stopImmediatePropagation) event.stopImmediatePropagation();
    if (event.key === 'Escape' && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey) {
      endShortcutCapture();
      renderShortcutsEditor();
      return;
    }
    const combo = comboFromKeyEvent(event);
    const conflict = findShortcutConflict(state.shortcuts, combo, actionId);
    if (conflict) {
      endShortcutCapture();
      renderShortcutsEditor();
      infoDialog('Raccourci déjà utilisé', formatShortcutCombo(combo) + ' est déjà attribué à « ' + conflict.label + ' ». Modifiez d’abord cet autre raccourci.');
      return;
    }
    state.shortcuts[actionId] = combo;
    persistShortcuts();
    endShortcutCapture();
    renderShortcutsEditor();
  };
  state.shortcutCapture = { action: actionId, handler: handler };
  document.addEventListener('keydown', handler, true);
  renderShortcutsEditor();
}

function runShortcutAction(id) {
  if (state.helpOpen && id !== 'help') closeHelpView();
  switch (id) {
    case 'source': if (state.view !== 'editor') showView('editor'); setSourceMode(!state.sourceMode); return true;
    case 'settings': toggleSettingsDrawer(); return true;
    case 'palette': openPalette('commands'); return true;
    case 'docs': openPalette('docs'); return true;
    case 'save': saveManual(); return true;
    case 'export': openExportDialog(); return true;
    case 'new-doc': newDocument(); return true;
    case 'reading': if (state.view === 'reading') exitReading(); else openReading(); return true;
    case 'dictionary': openDictionaryModal(); return true;
    case 'find': if (state.view !== 'editor') showView('editor'); openFindReplace(); return true;
    case 'history': openHistoryModal(); return true;
    case 'proof': openProofreadPanel('corrections'); return true;
    case 'help': if (state.helpOpen) closeHelpView(); else showHelp(); return true;
    case 'fullscreen': toggleFullscreen(); return true;
    default: return false;
  }
}

async function applySystemFont(name) {
  const clean = String(name == null ? '' : name).trim().replace(/["\\]/g, '');
  if (!clean) return;
  await saveSetting('font', 'sys:' + clean);
  applySettings();
}

async function handleFontImportFile(file) {
  if (!file) return;
  if (file.size > MAX_FONT_BYTES) {
    await infoDialog('Police trop volumineuse', 'La taille maximale est de 5 Mo par police.');
    return;
  }
  const match = String(file.name || '').match(/\.([A-Za-z0-9]+)$/);
  const ext = match ? match[1].toLowerCase() : '';
  if (!FONT_MIMES[ext]) {
    await infoDialog('Format de police non reconnu', 'Utilisez un fichier .ttf, .otf, .woff ou .woff2.');
    return;
  }
  try {
    const dataUrl = await readFileAsDataUrl(file);
    const id = newId('font');
    const baseName = String(file.name || 'Police').replace(/\.[^.]+$/, '') || 'Police';
    const cssFamily = 'ScribeFont_' + id.replace(/[^A-Za-z0-9_]/g, '_');
    const meta = {
      id: id,
      name: baseName,
      fileName: file.name || (baseName + '.' + ext),
      mime: file.type || FONT_MIMES[ext],
      size: file.size || 0,
      createdAt: Date.now(),
      cssFamily: cssFamily
    };
    const loaded = await registerFontFace(meta, dataUrl);
    if (!loaded) {
      await infoDialog('Police illisible', 'Le fichier « ' + (file.name || 'police') + ' » n’a pas pu être chargé comme police.');
      return;
    }
    const saved = await storage.saveFont(Object.assign({}, meta, { data: dataUrl }));
    state.customFonts = await storage.listFonts();
    state.pendingFontDeleteId = '';
    await saveSetting('font', 'custom:' + saved.id);
    applySettings();
  } catch (error) {
    await infoDialog('Import de police impossible', String(error && error.message ? error.message : error));
  }
}

async function deleteCustomFont(id) {
  if (!id) return;
  const wasCurrent = state.settings.font === 'custom:' + id;
  const face = state.fontFaces[id];
  if (face && document.fonts && typeof document.fonts.delete === 'function') {
    try { document.fonts.delete(face); } catch (e) { /* ignore */ }
  }
  delete state.fontFaces[id];
  await storage.deleteFont(id);
  state.customFonts = await storage.listFonts();
  state.pendingFontDeleteId = '';
  if (wasCurrent) await saveSetting('font', 'serif');
  applySettings();
}

const DEFAULT_UPDATE_URLS = [
  'https://fabiencloud.duckdns.org/MD8-Cloud',
  'https://arts-vivants.fr/MD8-Cloud'
];

function updateEndpoints() {
  const urls = [];
  const configured = state.cloudConfig && state.cloudConfig.url ? normalizeServerUrl(state.cloudConfig.url) : '';
  if (configured) urls.push(configured);
  DEFAULT_UPDATE_URLS.forEach(function (url) {
    if (urls.indexOf(url) === -1) urls.push(url);
  });
  return urls;
}

function compareVersions(a, b) {
  const pa = String(a || '').split('.').map(function (n) { return parseInt(n, 10) || 0; });
  const pb = String(b || '').split('.').map(function (n) { return parseInt(n, 10) || 0; });
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

async function fetchUpdateManifest(baseUrl) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(function () { if (controller) controller.abort(); }, 5000);
  try {
    const response = await fetch(baseUrl + '/update.php', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: controller ? controller.signal : undefined
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const data = await response.json();
    if (!data || !data.version) throw new Error('Réponse invalide');
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function renderUpdatesPanel() {
  const current = $('update-current-version');
  if (current) current.textContent = APP_VERSION + ' (' + APP_BUILD + ')';
}

function isUpdateNewer(manifest) {
  if (!manifest) return false;
  const cmp = compareVersions(manifest.version, APP_VERSION);
  if (cmp > 0) return true;
  return cmp === 0 && Boolean(manifest.build) && manifest.build !== APP_BUILD;
}

function updateKey(manifest) {
  return manifest ? (manifest.version || '') + '|' + (manifest.build || '') : '';
}

function setUpdateAlert(manifest) {
  const alertEl = $('update-alert');
  if (!alertEl) return;
  if (!isTauriApp() || !manifest || !isUpdateNewer(manifest) || state.updateDismissed === updateKey(manifest)) {
    alertEl.classList.add('hidden');
    return;
  }
  const text = $('update-alert-text');
  if (text) {
    const build = manifest.build ? ' (' + manifest.build + ')' : '';
    text.textContent = 'Mise a jour disponible : ' + (manifest.version || '?') + build + (manifest.notes ? ' — ' + manifest.notes : '');
  }
  const installBtn = $('update-alert-install-btn');
  if (installBtn) installBtn.classList.toggle('hidden', !manifest.download_url);
  alertEl.classList.remove('hidden');
}

async function dismissUpdateAlert() {
  const manifest = state.updateManifest;
  if (!manifest) return;
  state.updateDismissed = updateKey(manifest);
  await storage.setSetting('update_dismissed_v1', state.updateDismissed);
  setUpdateAlert(manifest);
}

async function runUpdateInstall() {
  const manifest = state.updateManifest;
  const status = $('update-status');
  if (!manifest || !manifest.download_url) {
    if (status) {
      status.textContent = 'Aucun lien de telechargement publie pour cette mise a jour.';
      status.className = 'tool-status is-error';
    }
    return;
  }
  const url = manifest.download_url;
  if (isTauriApp() && window.__TAURI__ && window.__TAURI__.core) {
    if (status) {
      status.textContent = 'Telechargement de la mise a jour...';
      status.className = 'tool-status is-busy';
    }
    try {
      await window.__TAURI__.core.invoke('md_update_install', { url: url });
      if (status) {
        status.textContent = 'Installation lancee... L application va redemarrer automatiquement.';
        status.className = 'tool-status is-busy';
      }
    } catch (error) {
      const message = String(error && error.message ? error.message : error);
      if (status) {
        status.textContent = 'Mise a jour impossible : ' + message;
        status.className = 'tool-status is-error';
      }
      await infoDialog('Mise a jour impossible', message);
    }
  } else {
    window.open(url, '_blank', 'noopener');
  }
}

async function checkForUpdates(options) {
  const opts = options || {};
  const silent = Boolean(opts.silent);
  const status = $('update-status');
  const notes = $('update-notes');
  const download = $('update-download-btn');
  if (!silent) {
    if (status) {
      status.textContent = 'Recherche des mises a jour...';
      status.className = 'tool-status is-busy';
    }
    if (notes) notes.textContent = '';
    if (download) download.classList.add('hidden');
  }
  const endpoints = updateEndpoints();
  let found = null;
  let lastError = '';
  for (let i = 0; i < endpoints.length; i++) {
    try {
      found = await fetchUpdateManifest(endpoints[i]);
      break;
    } catch (error) {
      lastError = String(error && error.message ? error.message : error);
    }
  }
  if (!found) {
    if (!silent) {
      state.updateManifest = null;
      setUpdateAlert(null);
      if (status) {
        status.textContent = 'Serveur de mise a jour injoignable (Pi/OVH). ' + lastError;
        status.className = 'tool-status is-error';
      }
    }
    return;
  }
  const newer = isUpdateNewer(found);
  state.updateManifest = newer ? found : null;
  setUpdateAlert(found);
  if (notes) notes.textContent = found.notes || '';
  if (newer) {
    if (status) {
      status.textContent = 'Mise a jour disponible : version ' + found.version + (found.build ? ' (' + found.build + ')' : '') + '.';
      status.className = 'tool-status is-warn';
    }
    if (download) {
      if (found.download_url) {
        download.href = found.download_url;
        download.classList.remove('hidden');
      } else {
        download.classList.add('hidden');
      }
    }
  } else if (compareVersions(found.version, APP_VERSION) < 0) {
    if (status) {
      status.textContent = 'Version publiee anterieure (' + found.version + '). Version actuelle conservee : ' + APP_VERSION + '.';
      status.className = 'tool-status is-ok';
    }
    if (download) download.classList.add('hidden');
  } else {
    if (status) {
      status.textContent = 'Application a jour : version ' + APP_VERSION + ' (' + APP_BUILD + ').';
      status.className = 'tool-status is-ok';
    }
    if (download) download.classList.add('hidden');
  }
}

const CMD_SHORTCUT_ACTIONS = {
  'new-doc': 'new-doc',
  'open-library': 'docs',
  'save': 'save',
  'export-doc': 'export',
  'find-replace': 'find',
  'relecteur': 'proof',
  'dictionary': 'dictionary',
  'toggle-source': 'source',
  'reading': 'reading',
  'fullscreen': 'fullscreen',
  'history': 'history',
  'settings': 'settings',
  'palette': 'palette',
  'help': 'help'
};

function shortcutComboForAction(actionId) {
  const combo = (state.shortcuts && state.shortcuts[actionId]) || DEFAULT_SHORTCUTS[actionId] || '';
  return formatShortcutCombo(combo);
}

function shortcutKbdHtml(actionId) {
  const combo = shortcutComboForAction(actionId);
  if (!combo) return '';
  return combo.split('+').map(function (part) { return '<kbd>' + escapeHtml(part) + '</kbd>'; }).join('+');
}

function shortcutHintForCommand(cmdId) {
  const action = CMD_SHORTCUT_ACTIONS[cmdId];
  return action ? shortcutComboForAction(action) : '';
}

function refreshShortcutLabels() {
  document.querySelectorAll('.main-menu-pop [data-cmd]').forEach(function (el) {
    const cmd = el.getAttribute('data-cmd');
    const action = CMD_SHORTCUT_ACTIONS[cmd];
    if (!action) return;
    const combo = shortcutComboForAction(action);
    let key = el.querySelector('.key');
    if (combo) {
      if (!key) {
        key = document.createElement('span');
        key.className = 'key';
        el.appendChild(key);
      }
      key.textContent = combo;
    } else if (key) {
      key.remove();
    }
  });
  const footKbd = document.querySelector('.editor-foot .kbd');
  if (footKbd) footKbd.innerHTML = shortcutKbdHtml('palette') + ' Commandes · ' + shortcutKbdHtml('save') + ' Enregistrer';
  const libBtn = $('open-library-btn');
  if (libBtn) libBtn.title = 'Documents (' + shortcutComboForAction('docs') + ')';
  const palBtn = $('palette-open-btn');
  if (palBtn) palBtn.title = 'Menu et commandes (' + shortcutComboForAction('palette') + ')';
  const helpBtn = $('help-open-btn');
  if (helpBtn) helpBtn.title = 'Aide et à propos (' + shortcutComboForAction('help') + ')';
  const paletteOverlay = $('palette-overlay');
  if (paletteOverlay && !paletteOverlay.classList.contains('hidden')) {
    const paletteInput = $('palette-input');
    renderPalette(paletteInput ? paletteInput.value : '');
  }
  if (state.helpOpen) renderHelpTool();
}

function applySettings() {
  const s = state.settings;
  document.documentElement.classList.toggle('dark', s.theme === 'dark');
  const root = document.documentElement.style;
  root.setProperty('--app-font', fontStackFor(s.font));
  root.setProperty('--app-size', s.size + 'px');
  root.setProperty('--app-lh', String(s.lh / 100));
  const page = $('editor-page');
  if (page) page.style.width = 'min(' + s.width + 'rem, 100%)';

  populateFontSelects(s.font);
  renderFontCustomList();
  renderShortcutsEditor();
  renderCloudPanel();
  renderStoragePanel();
  renderUpdatesPanel();
  refreshShortcutLabels();
  const set = function (id, value) { const el = $(id); if (el) el.value = value; };
  set('set-size', s.size);
  set('set-lh', s.lh);
  set('set-width', s.width);
  set('set-theme', s.theme);
  const autosave = $('set-autosave'); if (autosave) autosave.checked = s.autosave;
  const liveMdToggle = $('set-live-md'); if (liveMdToggle) liveMdToggle.checked = s.liveMd !== false;
  const predictionToggle = $('set-prediction'); if (predictionToggle) predictionToggle.checked = s.prediction;
  if (!s.prediction) hidePredictionBar();
  const panels = $('set-panels'); if (panels) panels.checked = state.panelSide || state.panelToc;
  const recenter = $('set-recenter'); if (recenter) recenter.checked = Boolean(s.recenterCursor);
  const sizeVal = $('set-size-val'); if (sizeVal) sizeVal.textContent = s.size + ' px';
  const lhVal = $('set-lh-val'); if (lhVal) lhVal.textContent = (s.lh / 100).toFixed(1).replace('.', ',');
  const widthVal = $('set-width-val'); if (widthVal) widthVal.textContent = s.width + ' rem';
  applyPanels();
  syncReadingControls();
  if (state.view === 'reading' && state.readingPagesEnabled) scheduleReadingPagesRebuild();
}

const PANEL_SIDE_MIN = 160;
const PANEL_SIDE_MAX = 380;
const PANEL_TOC_MIN = 170;
const PANEL_TOC_MAX = 520;
const PANEL_CENTER_MIN = 260;

function clampPanelWidth(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function minTocWidthForMode() {
  const shell = $('editor-shell');
  if (shell && shell.classList.contains('proof-open')) return 316;
  if (shell && shell.classList.contains('tool-open')) return 320;
  return PANEL_TOC_MIN;
}

function layoutMetrics() {
  const layout = $('editor-layout');
  if (!layout) return { side: 218, toc: 232 };
  const shell = $('editor-shell');
  const settingsOpen = shell && shell.classList.contains('settings-open');
  const drawer = $('settings-drawer');
  const drawerWidth = settingsOpen ? ((drawer && drawer.offsetWidth) || 344) : 0;
  const total = layout.clientWidth || 0;
  let side = clampPanelWidth(state.settings.sideWidth || 218, PANEL_SIDE_MIN, PANEL_SIDE_MAX);
  const tocBase = clampPanelWidth(state.settings.tocWidth || 232, PANEL_TOC_MIN, PANEL_TOC_MAX);
  let toc = Math.max(tocBase, minTocWidthForMode());
  if (total > 0) {
    const sideVisible = state.panelSide;
    const tocVisible = state.panelToc && !settingsOpen;
    if (sideVisible && tocVisible) {
      const maxCombined = total - PANEL_CENTER_MIN - drawerWidth;
      if (side + toc > maxCombined) {
        let excess = side + toc - maxCombined;
        const cutToc = Math.min(excess, Math.max(0, toc - PANEL_TOC_MIN));
        toc -= cutToc;
        excess -= cutToc;
        side = Math.max(PANEL_SIDE_MIN, side - excess);
      }
    } else if (sideVisible) {
      const maxSide = total - PANEL_CENTER_MIN - drawerWidth;
      if (side > maxSide) side = Math.max(PANEL_SIDE_MIN, maxSide);
    } else if (tocVisible) {
      const maxToc = total - PANEL_CENTER_MIN;
      if (toc > maxToc) toc = Math.max(PANEL_TOC_MIN, maxToc);
    }
  }
  return { side: Math.round(side), toc: Math.round(toc) };
}

function applyPanelWidths() {
  const layout = $('editor-layout');
  if (!layout) return;
  const metrics = layoutMetrics();
  layout.style.setProperty('--side-w', metrics.side + 'px');
  layout.style.setProperty('--toc-w', metrics.toc + 'px');
}

function persistPanelVisibility() {
  const panels = $('set-panels');
  if (panels) panels.checked = state.panelSide || state.panelToc;
  storage.setSetting('ui_panelSide', String(state.panelSide));
  storage.setSetting('ui_panelToc', String(state.panelToc));
}

function isCompactPanelLayout() {
  try { return window.matchMedia('(max-width: 980px), (orientation: portrait)').matches; }
  catch (e) { return false; }
}

function applyPanels() {
  const layout = $('editor-layout');
  if (!layout) return;
  const compact = isCompactPanelLayout();
  layout.classList.toggle('is-compact', compact);
  if (compact) {
    layout.classList.remove('no-side', 'no-toc');
    layout.classList.toggle('mobile-side-open', state.mobilePanel === 'side');
    layout.classList.toggle('mobile-toc-open', state.mobilePanel === 'toc');
    const dock = $('mobile-panel-dock');
    if (dock) {
      dock.querySelectorAll('[data-mobile-panel]').forEach(function (btn) {
        btn.classList.toggle('is-active', btn.getAttribute('data-mobile-panel') === state.mobilePanel);
      });
    }
  } else {
    layout.classList.remove('mobile-side-open', 'mobile-toc-open');
    layout.classList.toggle('no-side', !state.panelSide);
    layout.classList.toggle('no-toc', !state.panelToc);
  }
  applyPanelWidths();
}

function startPanelResize(which, event) {
  if (event.button != null && event.button !== 0) return;
  const layout = $('editor-layout');
  if (!layout) return;
  event.preventDefault();
  const handle = which === 'side' ? $('resize-side') : $('resize-toc');
  const shell = $('editor-shell');
  const drawer = $('settings-drawer');
  const startX = event.clientX;
  const pointerId = event.pointerId;
  const metrics = layoutMetrics();
  const startSide = metrics.side;
  const startToc = metrics.toc;
  const settingsOpen = shell && shell.classList.contains('settings-open');
  const drawerWidth = settingsOpen ? ((drawer && drawer.offsetWidth) || 344) : 0;
  const total = layout.clientWidth || window.innerWidth;
  const minToc = minTocWidthForMode();
  if (handle) handle.classList.add('is-dragging');
  document.body.classList.add('is-col-resizing');
  try { if (handle && handle.setPointerCapture) handle.setPointerCapture(pointerId); } catch (e) { /* ignore */ }
  function onMove(ev) {
    ev.preventDefault();
    const dx = ev.clientX - startX;
    if (which === 'side') {
      const maxByCenter = total - (state.panelToc ? startToc : 0) - drawerWidth - PANEL_CENTER_MIN;
      const maxW = Math.min(PANEL_SIDE_MAX, Math.max(PANEL_SIDE_MIN, maxByCenter));
      state.settings.sideWidth = Math.round(clampPanelWidth(startSide + dx, PANEL_SIDE_MIN, maxW));
    } else {
      const minW = minToc;
      const maxByCenter = total - (state.panelSide ? startSide : 0) - PANEL_CENTER_MIN;
      const maxW = Math.min(PANEL_TOC_MAX, Math.max(minW, maxByCenter));
      state.settings.tocWidth = Math.round(clampPanelWidth(startToc - dx, minW, maxW));
    }
    applyPanelWidths();
  }
  function onUp() {
    if (handle) {
      handle.classList.remove('is-dragging');
      try { if (handle.releasePointerCapture) handle.releasePointerCapture(pointerId); } catch (e) { /* ignore */ }
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
    }
    document.body.classList.remove('is-col-resizing');
    saveSetting('sideWidth', state.settings.sideWidth);
    saveSetting('tocWidth', state.settings.tocWidth);
  }
  if (handle) {
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  }
}

function resetPanelWidth(which) {
  if (which === 'side') state.settings.sideWidth = 218;
  else state.settings.tocWidth = 232;
  applyPanelWidths();
  saveSetting(which === 'side' ? 'sideWidth' : 'tocWidth', which === 'side' ? state.settings.sideWidth : state.settings.tocWidth);
}

function nudgePanelWidth(which, event) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home') return;
  event.preventDefault();
  const layout = $('editor-layout');
  if (!layout) return;
  const shell = $('editor-shell');
  const drawer = $('settings-drawer');
  const settingsOpen = shell && shell.classList.contains('settings-open');
  const drawerWidth = settingsOpen ? ((drawer && drawer.offsetWidth) || 344) : 0;
  const total = layout.clientWidth || 0;
  const minToc = minTocWidthForMode();
  const metrics = layoutMetrics();
  if (which === 'side') {
    if (event.key === 'Home') {
      state.settings.sideWidth = 218;
    } else {
      const delta = event.key === 'ArrowLeft' ? -12 : 12;
      const maxByCenter = total - (state.panelToc ? metrics.toc : 0) - drawerWidth - PANEL_CENTER_MIN;
      const maxW = Math.min(PANEL_SIDE_MAX, Math.max(PANEL_SIDE_MIN, maxByCenter));
      state.settings.sideWidth = Math.round(clampPanelWidth(metrics.side + delta, PANEL_SIDE_MIN, maxW));
    }
  } else {
    const minW = minToc;
    if (event.key === 'Home') {
      state.settings.tocWidth = 232;
    } else {
      // Un glisser vers la gauche élargit le panneau de droite : flèche gauche = +12.
      const step = event.key === 'ArrowLeft' ? 12 : -12;
      const maxByCenter = total - (state.panelSide ? metrics.side : 0) - PANEL_CENTER_MIN;
      const maxW = Math.min(PANEL_TOC_MAX, Math.max(minW, maxByCenter));
      state.settings.tocWidth = Math.round(clampPanelWidth(metrics.toc + step, minW, maxW));
    }
  }
  applyPanelWidths();
  saveSetting(which === 'side' ? 'sideWidth' : 'tocWidth', which === 'side' ? state.settings.sideWidth : state.settings.tocWidth);
}

function bindPanelResize() {
  const sideHandle = $('resize-side');
  const tocHandle = $('resize-toc');
  if (sideHandle) {
    sideHandle.addEventListener('pointerdown', function (event) { startPanelResize('side', event); });
    sideHandle.addEventListener('dblclick', function () { resetPanelWidth('side'); });
    sideHandle.addEventListener('keydown', function (event) { nudgePanelWidth('side', event); });
  }
  if (tocHandle) {
    tocHandle.addEventListener('pointerdown', function (event) { startPanelResize('toc', event); });
    tocHandle.addEventListener('dblclick', function () { resetPanelWidth('toc'); });
    tocHandle.addEventListener('keydown', function (event) { nudgePanelWidth('toc', event); });
  }
  window.addEventListener('resize', function () { applyPanelWidths(); });
}

// ------------------------------------------------------------
// Liste des documents / stockage
// ------------------------------------------------------------

async function refreshDocs() {
  state.docs = await storage.listDocs(false);
  state.trash = await storage.listDocs(true).then(function (all) {
    return all.filter(function (d) { return d.deletedAt != null; });
  });
  renderDocSwitcher();
  updateLibraryCounts();
  markCloudDirty();
}

function updateTabTooltip(tab, label, count) {
  const btn = document.querySelector('#left-panel-tabs [data-left-tab="' + tab + '"]');
  if (!btn) return;
  const text = count == null ? label : label + ' (' + count + ')';
  btn.setAttribute('data-tip', text);
  btn.setAttribute('aria-label', text);
}

function updateLibraryCounts() {
  const docCount = $('side-doc-count'); if (docCount) docCount.textContent = String(state.docs.length);
  const trashCount = $('side-trash-count'); if (trashCount) trashCount.textContent = String(state.trash.length);
  const imageCount = $('side-image-count'); if (imageCount) imageCount.textContent = String((state.images || []).length + (state.attachments || []).length);
  updateTabTooltip('documents', 'Docs', state.docs.length);
  updateTabTooltip('trash', 'Corbeille', state.trash.length);
  updateTabTooltip('files', 'Fichiers', (state.images || []).length + (state.attachments || []).length);
  updateTabTooltip('history', 'Historique des versions');
  const count = $('library-count');
  if (count) {
    const n = state.trashView ? state.trash.length : state.docs.length;
    count.textContent = n + (n > 1 ? ' documents' : ' document');
  }
  const title = $('library-title');
  if (title) title.textContent = state.trashView ? 'Corbeille' : 'Documents';
}

function openLeftTab(tab) {
  const valid = ['documents', 'files', 'trash', 'history', 'params'];
  const next = valid.indexOf(tab) !== -1 ? tab : 'documents';
  if (!state.panelSide) {
    state.panelSide = true;
    persistPanelVisibility();
  }
  if (isCompactPanelLayout()) state.mobilePanel = 'side';
  applyPanels();
  state.leftTab = next;
  applyLeftTab();
  setHistoryDiffVisible(next === 'history');
  if (next === 'documents') renderDocSwitcher();
  else if (next === 'files') renderImagesPanel();
  else if (next === 'trash') renderTrashList();
  else if (next === 'history') renderHistoryDiff();
  else if (next === 'params') applySettings();
}

function applyLeftTab() {
  const tabs = document.querySelectorAll('#left-panel-tabs [data-left-tab]');
  tabs.forEach(function (btn) {
    const active = btn.getAttribute('data-left-tab') === state.leftTab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  const panels = {
    documents: 'left-documents-panel',
    files: 'left-files-panel',
    trash: 'left-trash-panel',
    history: 'left-history-panel',
    params: 'left-params-panel'
  };
  Object.keys(panels).forEach(function (name) {
    const el = $(panels[name]);
    if (el) el.classList.toggle('hidden', name !== state.leftTab);
  });
  const title = $('left-panel-title');
  if (title) {
    title.textContent = state.leftTab === 'params' ? 'Paramètres' : '';
    const head = title.closest('.panel-head');
    if (head) head.classList.toggle('hidden', state.leftTab !== 'params');
  }
}

function normalizeFolderPath(value) {
  return String(value == null ? '' : value).split('/').map(function (part) { return part.trim(); }).filter(Boolean).join('/');
}

function folderParent(path) {
  const parts = normalizeFolderPath(path).split('/').filter(Boolean);
  parts.pop();
  return parts.join('/');
}

function folderDisplayName(path) {
  const parts = normalizeFolderPath(path).split('/').filter(Boolean);
  return parts.length ? parts[parts.length - 1] : 'Racine';
}

function allFolderPaths() {
  const set = {};
  function addPath(raw) {
    const path = normalizeFolderPath(raw);
    if (!path) return;
    let cur = '';
    path.split('/').forEach(function (part) {
      cur = cur ? cur + '/' + part : part;
      set[cur] = true;
    });
  }
  (state.customFolders || []).forEach(addPath);
  Object.keys(state.docFolders || {}).forEach(function (id) { addPath(state.docFolders[id]); });
  return Object.keys(set).sort(function (a, b) { return a.localeCompare(b, 'fr'); });
}

function childFolders(path) {
  const base = normalizeFolderPath(path);
  const prefix = base ? base + '/' : '';
  return allFolderPaths().filter(function (folder) {
    if (!base) return folder.indexOf('/') === -1;
    return folder.indexOf(prefix) === 0 && folder.slice(prefix.length).indexOf('/') === -1;
  });
}

function folderDocs(path, recursive) {
  const base = normalizeFolderPath(path);
  return state.docs.filter(function (doc) {
    const folder = normalizeFolderPath(state.docFolders[doc.id] || '');
    if (!base) return recursive ? true : folder === '';
    return recursive ? (folder === base || folder.indexOf(base + '/') === 0) : folder === base;
  });
}

async function persistDocFolders() {
  if (!state.cloudApplying) state.cloudLocalVersion = (state.cloudLocalVersion || 0) + 1;
  await storage.setSetting('doc_folders_v1', JSON.stringify(state.docFolders || {}));
  await storage.setSetting('custom_folders_v1', JSON.stringify(state.customFolders || []));
  markCloudDirty();
}

function renderBreadcrumbHtml(path, attrName) {
  const base = normalizeFolderPath(path);
  if (!base) return '';
  const parts = base.split('/');
  let html = '<button type="button" class="crumb-btn" ' + attrName + '="" title="Revenir à la racine (glisser un élément ici pour le remettre à la racine)">Racine</button>';
  let cur = '';
  parts.forEach(function (part, index) {
    cur = cur ? cur + '/' + part : part;
    const last = index === parts.length - 1;
    html += '<span class="crumb-sep">/</span>';
    if (last) html += '<span class="crumb-current">' + escapeHtml(part) + '</span>';
    else html += '<button type="button" class="crumb-btn" ' + attrName + '="' + escapeHtml(cur) + '">' + escapeHtml(part) + '</button>';
  });
  return html;
}

function docFolderOptionsHtml(current) {
  return '<option value="">Racine</option>' + allFolderPaths().map(function (folder) {
    return '<option value="' + escapeHtml(folder) + '"' + (folder === current ? ' selected' : '') + '>' + escapeHtml(folder) + '</option>';
  }).join('');
}

async function moveDocToFolder(docId, targetFolder) {
  const target = normalizeFolderPath(targetFolder);
  if (!docId) return;
  if (target) state.docFolders[docId] = target;
  else delete state.docFolders[docId];
  await persistDocFolders();
  renderDocSwitcher();
}

async function moveDocFolderTo(oldPath, newParent) {
  const oldFolder = normalizeFolderPath(oldPath);
  const parent = normalizeFolderPath(newParent);
  if (!oldFolder) return;
  if (parent === oldFolder || parent.indexOf(oldFolder + '/') === 0) return;
  const nextPath = parent ? parent + '/' + folderDisplayName(oldFolder) : folderDisplayName(oldFolder);
  if (nextPath === oldFolder) return;
  const oldPrefix = oldFolder + '/';
  Object.keys(state.docFolders || {}).forEach(function (id) {
    const current = normalizeFolderPath(state.docFolders[id]);
    if (current === oldFolder) state.docFolders[id] = nextPath;
    else if (current.indexOf(oldPrefix) === 0) state.docFolders[id] = nextPath + '/' + current.slice(oldPrefix.length);
  });
  state.customFolders = (state.customFolders || []).map(function (item) {
    const p = normalizeFolderPath(item);
    if (p === oldFolder) return nextPath;
    if (p.indexOf(oldPrefix) === 0) return nextPath + '/' + p.slice(oldPrefix.length);
    return item;
  });
  const currentPath = normalizeFolderPath(state.docFolderPath);
  if (currentPath === oldFolder) state.docFolderPath = nextPath;
  else if (currentPath.indexOf(oldPrefix) === 0) state.docFolderPath = nextPath + '/' + currentPath.slice(oldPrefix.length);
  await persistDocFolders();
  renderDocSwitcher();
}

const SHARE_LINK_STORAGE_KEY = 'doc_share_links_v1';

async function shareTokenForDoc(docId) {
  let map = {};
  try { map = JSON.parse(await storage.getSetting(SHARE_LINK_STORAGE_KEY, '{}')) || {}; } catch (e) { map = {}; }
  if (!map[docId]) {
    const bytes = new Uint8Array(12);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    map[docId] = Array.from(bytes).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    await storage.setSetting(SHARE_LINK_STORAGE_KEY, JSON.stringify(map));
  }
  return map[docId];
}

async function buildDocShareLink(docId) {
  const token = await shareTokenForDoc(docId);
  const cfg = state.cloudConfig || {};
  if (cfg.url) {
    return normalizeServerUrl(cfg.url) + '/share.php?doc=' + encodeURIComponent(docId) + '&t=' + encodeURIComponent(token);
  }
  const base = window.location.href.split('#')[0];
  return base + '?partage=' + encodeURIComponent(docId) + '&t=' + encodeURIComponent(token);
}

async function openShareLinkDialog(docId) {
  const doc = state.docs.find(function (d) { return d.id === docId; }) || await storage.loadDoc(docId);
  if (!doc) return;
  const link = await buildDocShareLink(docId);
  const cfg = state.cloudConfig || {};
  const note = cfg.url
    ? 'Lien cloud unique pour « ' + (doc.title || 'Sans titre') + ' » (serveur : ' + cfg.url + ').'
    : 'Lien unique pour « ' + (doc.title || 'Sans titre') + ' ». Connectez un serveur dans Paramètres pour obtenir un lien cloud partageable.';
  const card = showModal(
    '<h2>Lien de partage</h2>' +
    '<p>' + escapeHtml(note) + '</p>' +
    '<input class="modal-input" id="share-link-input" type="text" readonly value="' + escapeHtml(link) + '">' +
    '<p class="tool-status" id="share-link-status"></p>' +
    '<div class="modal-actions">' +
      '<button class="btn btn-ghost" id="share-link-copy-btn" type="button">Copier le lien</button>' +
      '<button class="btn btn-ghost" id="share-link-open-btn" type="button">Ouvrir</button>' +
      '<button class="btn btn-primary" id="share-link-close-btn" type="button">Fermer</button>' +
    '</div>'
  );
  const input = card.querySelector('#share-link-input');
  const status = card.querySelector('#share-link-status');
  const copy = async function () {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(link);
      else { input.select(); document.execCommand('copy'); }
      if (status) { status.textContent = 'Lien copié dans le presse-papiers.'; status.classList.remove('is-error'); }
    } catch (e) {
      input.select();
      if (status) status.textContent = 'Sélectionnez le lien puis copiez-le (Ctrl+C).';
    }
  };
  card.querySelector('#share-link-copy-btn').addEventListener('click', copy);
  card.querySelector('#share-link-open-btn').addEventListener('click', function () {
    if (/^https?:\/\//i.test(link)) window.open(link, '_blank', 'noopener');
    else { input.select(); copy(); }
  });
  card.querySelector('#share-link-close-btn').addEventListener('click', hideModal);
  $('modal-overlay').onclick = function (event) { if (event.target === $('modal-overlay')) hideModal(); };
  setTimeout(function () { input.focus(); input.select(); }, 30);
}

function exportFormatOptionsHtml(selected) {
  return EXPORT_FORMATS.map(function (item) {
    return '<option value="' + item.id + '"' + (item.id === (selected || 'md') ? ' selected' : '') + '>' + escapeHtml(item.label) + ' ' + item.ext + '</option>';
  }).join('');
}

function renderDocSwitcher() {
  const host = $('doc-switch-list');
  if (!host) return;
  const basePath = normalizeFolderPath(state.docFolderPath);
  const pathEl = $('doc-folder-path');
  if (pathEl) pathEl.innerHTML = renderBreadcrumbHtml(basePath, 'data-crumb');
  const searchEl = $('side-library-search');
  const query = searchEl ? normalizeText(searchEl.value || '') : '';

  function renderDocTileHtml(doc, depth) {
    const active = state.current && doc.id === state.current.id;
    const words = wordCountOfDoc(doc);
    const armedTrash = state.pendingDocAction && state.pendingDocAction.type === 'trash' && state.pendingDocAction.id === doc.id;
    const folder = normalizeFolderPath(state.docFolders[doc.id] || '');
    const expanded = state.expandedDocId === doc.id;
    const showFolderMeta = folder && (query || (basePath === '' && depth === 0));
    const folderMeta = showFolderMeta ? ' · ' + escapeHtml(folder) : '';
    const starSvg = doc.pinned
      ? '<svg viewBox="0 0 20 20" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" aria-hidden="true"><path d="m10 2.8 2.2 4.5 4.9.7-3.6 3.5.9 4.9L10 14.1l-4.4 2.3.9-4.9L2.9 8l4.9-.7L10 2.8Z"/></svg>'
      : '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><path d="m10 2.8 2.2 4.5 4.9.7-3.6 3.5.9 4.9L10 14.1l-4.4 2.3.9-4.9L2.9 8l4.9-.7L10 2.8Z"/></svg>';
    const cloudSvg = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.2 15h8.1a3.1 3.1 0 0 0 .5-6.16A4.7 4.7 0 0 0 5.9 7.4 3.9 3.9 0 0 0 6.2 15Z"/></svg>';
    const trashSvg = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.5h11M8 6.5V5h4v1.5M6 6.5l.6 9h6.8l.6-9M8.5 9v4M11.5 9v4"/></svg>';
    return '<div class="switch-item lib-side-item doc-tile' + (active ? ' is-active' : '') + (expanded ? ' is-expanded' : '') + (depth > 0 ? ' is-nested' : '') + '" data-doc-id="' + escapeHtml(doc.id) + '" draggable="true"' + (depth > 0 ? ' style="margin-left:' + (Math.min(depth, 2) * 8) + 'px"' : '') + '>' +
      '<div class="lib-side-top">' +
        '<span class="lib-side-main">' +
          '<span class="switch-title">' + escapeHtml(doc.title || 'Sans titre') + '</span>' +
          '<span class="switch-meta">' + escapeHtml(formatRelative(doc.updatedAt)) + ' · ' + words + ' mot' + (words > 1 ? 's' : '') + folderMeta + '</span>' +
        '</span>' +
        '<div class="lib-side-actions doc-tile-quick">' +
          '<button type="button" class="lib-icon-btn' + (doc.pinned ? ' is-starred' : '') + '" data-doc-action="pin" data-id="' + escapeHtml(doc.id) + '" title="Étoile : toujours visible à la racine">' + starSvg + '</button>' +
          '<button type="button" class="lib-icon-btn" data-doc-action="share" data-id="' + escapeHtml(doc.id) + '" title="Créer un lien cloud de partage">' + cloudSvg + '</button>' +
          '<button type="button" class="lib-icon-btn' + (expanded ? ' is-active' : '') + '" data-doc-action="toggle" data-id="' + escapeHtml(doc.id) + '" title="Options du document">' + (expanded ? '▾' : '▸') + '</button>' +
          '<button type="button" class="lib-icon-btn danger' + (armedTrash ? ' is-armed' : '') + '" data-doc-action="trash" data-id="' + escapeHtml(doc.id) + '" title="Mettre à la corbeille">' + (armedTrash ? 'Confirmer ?' : trashSvg) + '</button>' +
        '</div>' +
      '</div>' +
      (expanded ? '<div class="doc-tile-expanded">' +
        '<div class="doc-tile-actions">' +
          '<button type="button" class="btn btn-ghost" data-doc-action="rename" data-id="' + escapeHtml(doc.id) + '">Renommer</button>' +
          '<button type="button" class="btn btn-ghost" data-doc-action="export" data-id="' + escapeHtml(doc.id) + '">Exporter</button>' +
          '<button type="button" class="btn btn-ghost" data-doc-action="share" data-id="' + escapeHtml(doc.id) + '">Lien de partage</button>' +
          '<button type="button" class="btn btn-ghost" data-doc-action="duplicate" data-id="' + escapeHtml(doc.id) + '">Dupliquer</button>' +
        '</div>' +
        '<label class="doc-tile-folder-label"><span>Dossier</span>' +
          '<select class="doc-folder-select doc-tile-folder-select" data-doc-folder-select="' + escapeHtml(doc.id) + '" aria-label="Dossier du document">' + docFolderOptionsHtml(folder) + '</select>' +
        '</label>' +
        (state.docExportOptionsId === doc.id ? '<div class="doc-tile-export-panel" data-doc-export-panel="' + escapeHtml(doc.id) + '">' +
          '<label class="folder-export-field"><span>Format</span><select class="app-select" data-doc-export-format="' + escapeHtml(doc.id) + '">' + exportFormatOptionsHtml('md') + '</select></label>' +
          '<label class="cloud-check"><input type="checkbox" data-doc-export-images="' + escapeHtml(doc.id) + '" checked> Associer les images</label>' +
          '<div class="doc-tile-actions">' +
            '<button type="button" class="btn btn-accent" data-doc-action="export-run" data-id="' + escapeHtml(doc.id) + '">Exporter</button>' +
            '<button type="button" class="btn btn-ghost" data-doc-action="export-cancel" data-id="' + escapeHtml(doc.id) + '">Annuler</button>' +
          '</div>' +
        '</div>' : '') +
      '</div>' : '') +
    '</div>';
  }

  function renderDocFolderRows(parentPath, depth) {
    let html = '';
    childFolders(parentPath).forEach(function (folder) {
      const name = folderDisplayName(folder);
      const count = folderDocs(folder, true).length;
      const children = childFolders(folder);
      const hasChildren = children.length > 0 || folderDocs(folder, false).length > 0;
      const expanded = Boolean(state.expandedFolders[folder]);
      const armed = state.pendingDocAction && state.pendingDocAction.type === 'folder-delete' && state.pendingDocAction.id === folder;
      const toggle = '<button type="button" class="folder-toggle" data-folder-toggle="' + escapeHtml(folder) + '" title="Développer ou réduire le dossier" aria-label="Développer ou réduire le dossier"' + (hasChildren ? '' : ' disabled') + '>' + (hasChildren ? (expanded ? '▾' : '▸') : '▸') + '</button>';
      html += '<div class="folder-row lib-side-item' + (expanded ? ' is-expanded' : '') + '" data-folder="' + escapeHtml(folder) + '" draggable="true" style="margin-left:' + (Math.min(depth, 2) * 8) + 'px">' +
        toggle +
        '<button type="button" class="folder-open-btn" draggable="true" data-folder-open-btn="' + escapeHtml(folder) + '">' +
          '<svg class="folder-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 6h5l1.5 1.5h6.5v7.5h-13V6Z"/></svg>' +
          '<span class="folder-name">' + escapeHtml(name) + '</span>' +
          '<span class="folder-count">' + count + '</span>' +
        '</button>' +
        '<div class="lib-side-actions">' +
          '<button type="button" class="lib-icon-btn" data-folder-action="rename" data-folder="' + escapeHtml(folder) + '" title="Renommer le dossier">✎</button>' +
          '<button type="button" class="lib-icon-btn danger' + (armed ? ' is-armed' : '') + '" data-folder-action="delete" data-folder="' + escapeHtml(folder) + '" title="Supprimer le dossier">' + (armed ? 'Confirmer ?' : '✕') + '</button>' +
        '</div>' +
      '</div>';
      if (expanded) {
        html += renderDocFolderRows(folder, depth + 1);
        folderDocs(folder, false).forEach(function (doc) {
          if (basePath === '' && doc.pinned) return;
          html += renderDocTileHtml(doc, depth + 1);
        });
      }
    });
    return html;
  }

  let html = '';
  let docs = [];
  let foldersCount = 0;
  if (query) {
    docs = state.docs.filter(function (doc) {
      return normalizeText((doc.title || '') + ' ' + (doc.preview || '') + ' ' + (state.docFolders[doc.id] || '')).indexOf(query) !== -1;
    });
    docs.forEach(function (doc) { html += renderDocTileHtml(doc, 0); });
  } else {
    html += renderDocFolderRows(basePath, 0);
    foldersCount += childFolders(basePath).length;
    docs = folderDocs(basePath, false);
    if (basePath === '') {
      const rootDocs = state.docs.filter(function (doc) {
        return normalizeFolderPath(state.docFolders[doc.id] || '') === '' || doc.pinned;
      });
      docs = rootDocs;
    }
    docs.forEach(function (doc) { html += renderDocTileHtml(doc, 0); });
  }
  if (!docs.length && !foldersCount && !query) {
    html += '<div class="side-empty">Ce dossier est vide. Créez un document ou un sous-dossier.</div>';
  } else if (query && !docs.length) {
    html = '<div class="side-empty">Aucun document ne correspond à cette recherche.</div>';
  }
  host.innerHTML = html;
}

function startInlineDocFolder(row, doc) {
  const main = row && row.querySelector ? row.querySelector('.lib-side-main') : null;
  if (!main || main.querySelector('.doc-folder-select')) return;
  const meta = main.querySelector('.switch-meta');
  const select = document.createElement('select');
  select.className = 'doc-folder-select';
  select.setAttribute('aria-label', 'Dossier du document');
  const current = normalizeFolderPath(state.docFolders[doc.id] || '');
  select.innerHTML = '<option value="">Racine</option>' + allFolderPaths().map(function (folder) {
    return '<option value="' + escapeHtml(folder) + '"' + (folder === current ? ' selected' : '') + '>' + escapeHtml(folder) + '</option>';
  }).join('');
  if (meta) meta.replaceWith(select); else main.appendChild(select);
  select.focus();
  let done = false;
  const finish = async function (save) {
    if (done) return;
    done = true;
    if (save) {
      const target = normalizeFolderPath(select.value);
      if (target) state.docFolders[doc.id] = target;
      else delete state.docFolders[doc.id];
      await persistDocFolders();
    }
    renderDocSwitcher();
  };
  select.addEventListener('change', function () { finish(true); });
  select.addEventListener('blur', function () { finish(true); });
  select.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(false); }
  });
  select.addEventListener('click', function (event) { event.stopPropagation(); });
}

function startInlineFolderRename(folderRow, folder) {
  const btn = folderRow && folderRow.querySelector ? folderRow.querySelector('.folder-open-btn') : null;
  if (!btn) return;
  const oldName = folderDisplayName(folder);
  const parent = folderParent(folder);
  const input = document.createElement('input');
  input.className = 'lib-side-rename-input folder-rename-input';
  input.type = 'text';
  input.value = oldName;
  input.setAttribute('aria-label', 'Nom du dossier');
  const nameEl = btn.querySelector('.folder-name');
  if (nameEl) nameEl.replaceWith(input);
  input.focus();
  input.select();
  let done = false;
  const finish = async function (save) {
    if (done) return;
    done = true;
    const name = normalizeFolderPath(input.value).replace(/\//g, ' ');
    if (save && name && name !== oldName) {
      const nextPath = parent ? parent + '/' + name : name;
      const oldPrefix = folder + '/';
      Object.keys(state.docFolders).forEach(function (id) {
        const current = normalizeFolderPath(state.docFolders[id]);
        if (current === folder) state.docFolders[id] = nextPath;
        else if (current.indexOf(oldPrefix) === 0) state.docFolders[id] = nextPath + '/' + current.slice(oldPrefix.length);
      });
      state.customFolders = (state.customFolders || []).map(function (item) {
        const p = normalizeFolderPath(item);
        if (p === folder) return nextPath;
        if (p.indexOf(oldPrefix) === 0) return nextPath + '/' + p.slice(oldPrefix.length);
        return item;
      });
      await persistDocFolders();
    }
    renderDocSwitcher();
  };
  input.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') { event.preventDefault(); finish(true); }
    else if (event.key === 'Escape') { event.preventDefault(); finish(false); }
  });
  input.addEventListener('click', function (event) { event.stopPropagation(); });
  input.addEventListener('blur', function () { finish(true); });
}

async function deleteFolder(path) {
  const target = normalizeFolderPath(path);
  if (!target) return;
  const parent = folderParent(target);
  const prefix = target + '/';
  Object.keys(state.docFolders).forEach(function (id) {
    const current = normalizeFolderPath(state.docFolders[id]);
    if (current === target) {
      if (parent) state.docFolders[id] = parent; else delete state.docFolders[id];
    } else if (current.indexOf(prefix) === 0) {
      state.docFolders[id] = parent ? parent + '/' + current.slice(prefix.length) : current.slice(prefix.length);
    }
  });
  state.customFolders = (state.customFolders || []).filter(function (item) {
    const p = normalizeFolderPath(item);
    return p !== target && p.indexOf(prefix) !== 0;
  });
  if (state.docFolderPath === target) state.docFolderPath = parent;
  await persistDocFolders();
  renderDocSwitcher();
}

function safeZipName(name) {
  return String(name || 'image').replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').trim() || 'image';
}

function extensionForMime(mime) {
  const map = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif', 'image/svg+xml': '.svg' };
  return map[mime] || '.img';
}

function downloadBytes(filename, bytes, mime) {
  const blob = new Blob([bytes], { type: mime || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
}

function downloadZipBytes(filename, bytes) {
  downloadBytes(filename, bytes, 'application/zip');
}

async function exportCurrentFolder() {
  await flushSave();
  const base = normalizeFolderPath(state.docFolderPath);
  const metas = folderDocs(base, true);
  if (!metas.length) {
    await infoDialog('Export du dossier', 'Aucun document dans ce dossier.');
    return;
  }
  await ensureImagesLoaded();
  const docs = [];
  const referenced = [];
  const seenImages = {};
  for (let i = 0; i < metas.length; i++) {
    const doc = await storage.loadDoc(metas[i].id);
    if (!doc) continue;
    docs.push(doc);
    const md = String(doc.markdown || '');
    const matches = md.match(/img:([A-Za-z0-9_-]+)/g) || [];
    matches.forEach(function (token) {
      const id = token.slice(4);
      if (!seenImages[id]) { seenImages[id] = true; referenced.push(id); }
    });
  }
  const imagePaths = {};
  const entries = [];
  const usedNames = {};
  for (let i = 0; i < referenced.length; i++) {
    const id = referenced[i];
    const meta = (state.images || []).find(function (item) { return item.id === id; });
    let name = meta ? safeZipName(meta.name) : id;
    if (!/\.[A-Za-z0-9]{2,5}$/.test(name)) name += extensionForMime(meta ? meta.mime : '');
    if (usedNames[name]) {
      const dot = name.lastIndexOf('.');
      name = (dot > 0 ? name.slice(0, dot) : name) + '-' + id.slice(-4) + (dot > 0 ? name.slice(dot) : '');
    }
    usedNames[name] = true;
    imagePaths[id] = 'images/' + name;
    const image = await storage.getImage(id);
    if (image && image.data) entries.push({ name: 'images/' + name, data: dataUrlToBytes(image.data) });
  }
  const mergedParts = docs.map(function (doc) {
    let md = String(doc.markdown || '').replace(/img:([A-Za-z0-9_-]+)/g, function (match, id) {
      return imagePaths[id] || match;
    }).trim();
    const title = doc.title || 'Sans titre';
    if (!/^#\s+/.test(md.split('\n')[0] || '')) md = '# ' + title + '\n\n' + md;
    return md;
  });
  const mainName = (base ? folderDisplayName(base) : 'bibliotheque') + '.md';
  entries.unshift({ name: safeZipName(mainName), data: mergedParts.join('\n\n---\n\n') + '\n' });
  const zip = buildZip(entries);
  const zipName = (base ? folderDisplayName(base) : 'bibliotheque') + '-export.zip';
  downloadZipBytes(safeZipName(zipName), zip);
}

function renderTrashList() {
  const host = $('side-trash-list');
  if (!host) return;
  const items = state.trash.slice();
  if (!items.length) {
    host.innerHTML = '<div class="side-empty">La corbeille est vide.</div>';
    return;
  }
  host.innerHTML = items.map(function (doc) {
    const armed = state.pendingDocAction && state.pendingDocAction.type === 'delete' && state.pendingDocAction.id === doc.id;
    const words = wordCountOfDoc(doc);
    return '<div class="lib-side-item trash-item" data-trash-id="' + escapeHtml(doc.id) + '">' +
      '<div class="lib-side-main"><span class="switch-title">' + escapeHtml(doc.title || 'Sans titre') + '</span>' +
      '<span class="switch-meta">' + escapeHtml(formatRelative(doc.deletedAt || doc.updatedAt)) + ' · ' + words + ' mot' + (words > 1 ? 's' : '') + '</span></div>' +
      '<div class="lib-side-actions">' +
        '<button type="button" class="lib-icon-btn wide" data-trash-action="restore" data-id="' + escapeHtml(doc.id) + '">Restaurer</button>' +
        '<button type="button" class="lib-icon-btn danger wide' + (armed ? ' is-armed' : '') + '" data-trash-action="delete" data-id="' + escapeHtml(doc.id) + '">' + (armed ? 'Confirmer ?' : 'Supprimer') + '</button>' +
      '</div>' +
    '</div>';
  }).join('');
}

function startInlineDocRename(row, doc) {
  const main = row && row.querySelector ? row.querySelector('.lib-side-main') : null;
  if (!main || row.querySelector('.lib-side-rename-input')) return;
  const title = main.querySelector('.switch-title');
  const input = document.createElement('input');
  input.className = 'lib-side-rename-input';
  input.type = 'text';
  input.value = doc.title || '';
  input.setAttribute('aria-label', 'Titre du document');
  if (title) title.replaceWith(input); else main.prepend(input);
  input.focus();
  input.select();
  let done = false;
  const finish = async function (save) {
    if (done) return;
    done = true;
    const name = String(input.value || '').trim();
    if (save && name && name !== doc.title) {
      const full = await storage.loadDoc(doc.id);
      if (full) {
        full.title = name || 'Sans titre';
        full.updatedAt = Date.now();
        await storage.saveDoc(full);
        if (state.current && state.current.id === doc.id) {
          state.current.title = full.title;
          const titleEl = $('doc-title');
          if (titleEl) titleEl.textContent = full.title;
          document.title = full.title + ' - ScribeMD 8';
          updateSubline();
        }
        await refreshDocs();
        refreshCurrentView();
        return;
      }
    }
    renderDocSwitcher();
  };
  input.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') { event.preventDefault(); finish(true); }
    else if (event.key === 'Escape') { event.preventDefault(); finish(false); }
  });
  input.addEventListener('click', function (event) { event.stopPropagation(); });
  input.addEventListener('blur', function () { finish(true); });
}

async function createDocRecord(title, markdown) {
  const now = Date.now();
  const doc = {
    id: newId('doc'),
    title: title || 'Brouillon sans titre',
    markdown: markdown || '',
    createdAt: now,
    updatedAt: now
  };
  const saved = await storage.saveDoc(doc);
  const targetFolder = normalizeFolderPath(state.docFolderPath || '');
  if (targetFolder) {
    state.docFolders[saved.id] = targetFolder;
    await persistDocFolders();
  }
  await refreshDocs();
  return saved;
}

// ------------------------------------------------------------
// Editeur : rendu, Markdown vivant, sauvegarde
// ------------------------------------------------------------

function setCaret(node, edge) {
  if (!node) return;
  const range = document.createRange();
  const sel = window.getSelection();
  if (edge === 'start') {
    range.setStart(node, 0);
    range.collapse(true);
  } else {
    range.selectNodeContents(node);
    range.collapse(false);
  }
  sel.removeAllRanges();
  sel.addRange(range);
}

function focusBlock(block, edge) {
  if (!block) return;
  block.focus();
  setCaret(block, edge || 'end');
}

function firstEditableBlock() {
  return $('editor-surface').querySelector('.blk[data-type]');
}

function currentBlock() {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return null;
  let node = sel.anchorNode;
  const surface = $('editor-surface');
  if (!node || !surface) return null;
  if (node === surface) {
    return surface.children[Math.max(0, sel.anchorOffset - 1)] || surface.lastElementChild || null;
  }
  if (node.nodeType === 3) node = node.parentNode;
  const block = node && node.closest ? node.closest('.blk') : null;
  if (block && surface.contains(block)) return block;
  return null;
}

function caretAtEnd(block) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !sel.isCollapsed) return false;
  const range = sel.getRangeAt(0).cloneRange();
  range.selectNodeContents(block);
  range.setEnd(sel.focusNode, sel.focusOffset);
  return range.toString().length >= block.textContent.length;
}

function nodeInlineToMarkdown(node) {
  let out = '';
  node.childNodes.forEach(function (child) {
    if (child.nodeType === 3) {
      out += child.nodeValue.replace(/\u00a0/g, ' ').replace(/\u200b/g, '');
      return;
    }
    if (child.nodeType !== 1) return;
    const tag = child.tagName.toLowerCase();
    if (tag === 'br') { out += '\n'; return; }
    if (tag === 'strong' || tag === 'b') { out += '**' + nodeInlineToMarkdown(child) + '**'; return; }
    if (tag === 'em' || tag === 'i') { out += '*' + nodeInlineToMarkdown(child) + '*'; return; }
    if (tag === 's' || tag === 'strike' || tag === 'del') { out += '~~' + nodeInlineToMarkdown(child) + '~~'; return; }
    if (tag === 'code') { out += '`' + child.textContent + '`'; return; }
    if (tag === 'a') { out += '[' + nodeInlineToMarkdown(child) + '](' + (child.getAttribute('href') || '') + ')'; return; }
    if (tag === 'img') {
      const imgId = child.getAttribute('data-image-id');
      const imgSrc = child.getAttribute('data-image-src') || (imgId ? 'img:' + imgId : '') || child.getAttribute('src') || '';
      out += '![' + (child.getAttribute('alt') || '') + '](' + imgSrc + ')';
      return;
    }
    out += nodeInlineToMarkdown(child);
  });
  return out;
}

function tableElementToMarkdown(block) {
  const table = block && block.querySelector ? block.querySelector('table') : null;
  if (!table) return formatTableMarkdown([['Colonne 1', 'Colonne 2'], ['', '']], ['left', 'left']);
  const rows = Array.from(table.querySelectorAll('tr')).map(function (tr) {
    return Array.from(tr.children)
      .filter(function (cell) { return cell.tagName === 'TH' || cell.tagName === 'TD'; })
      .map(function (cell) { return String(cell.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(); });
  }).filter(function (row) { return row.length > 0; });
  const aligns = String(block.getAttribute('data-aligns') || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  return formatTableMarkdown(rows, aligns);
}

function readBlocksFromDom() {
  const surface = $('editor-surface');
  const blocks = [];
  if (!surface) return [{ type: 'p', text: '' }];
  Array.from(surface.children).forEach(function (el) {
    const type = el.getAttribute('data-type') || 'p';
    if (type === 'hr') {
      blocks.push({ type: 'hr', text: '' });
      return;
    }
    if (type === 'image') {
      blocks.push({
        type: 'image',
        text: formatImageMarkdown(
          el.getAttribute('data-alt') || '',
          el.getAttribute('data-src') || '',
          el.getAttribute('data-size') || 'md',
          el.getAttribute('data-align') || 'center',
          el.getAttribute('data-color') || 'color'
        )
      });
      return;
    }
    if (type === 'table') {
      blocks.push({ type: 'table', text: tableElementToMarkdown(el) });
      return;
    }
    let text = nodeInlineToMarkdown(el).replace(/\r/g, '').replace(/\n+$/g, '').replace(/^\n+/g, '');
    if (type === 'p' || type === 'h1' || type === 'h2' || type === 'h3' || type === 'h4' || type === 'quote' || type === 'li' || type === 'oli') {
      text = text.replace(/[ \t]+$/g, '');
    }
    blocks.push({ type: type, text: text });
  });
  if (blocks.length === 0) blocks.push({ type: 'p', text: '' });
  return blocks;
}

function currentBlocks() {
  if (state.sourceMode) return parseMarkdown($('source-editor').value);
  return readBlocksFromDom();
}

function currentMarkdown() {
  if (state.sourceMode) return $('source-editor').value;
  return blocksToMarkdown(readBlocksFromDom());
}

// ------------------------------------------------------------
// Mode source : affichage / edition du code Markdown brut
// ------------------------------------------------------------

function resizeSourceEditor() {
  const src = $('source-editor');
  if (!src || src.classList.contains('hidden')) return;
  src.style.height = 'auto';
  src.style.height = Math.max(320, src.scrollHeight) + 'px';
}

function updateSourceUi() {
  const btn = $('source-toggle-btn');
  if (btn) {
    btn.classList.toggle('is-active', state.sourceMode);
    btn.textContent = state.sourceMode ? 'Aperçu' : 'MD';
    btn.title = state.sourceMode ? 'Revenir à l’aperçu (Ctrl+Maj+M)' : 'Code Markdown brut (Ctrl+Maj+M)';
  }
  const foot = $('foot-status');
  if (foot) foot.textContent = state.sourceMode ? 'Local · code Markdown brut' : 'Local · sauvegarde automatique';
  const shell = $('editor-shell');
  if (shell) shell.classList.toggle('source-cheatsheet-open', Boolean(state.sourceMode));
  const cheat = $('md-cheatsheet');
  if (cheat) cheat.classList.toggle('hidden', !state.sourceMode);
  if (state.sourceMode) {
    if (!state.panelToc) {
      state.panelToc = true;
      persistPanelVisibility();
    }
    if (isCompactPanelLayout()) state.mobilePanel = 'toc';
    applyPanels();
  }
}

function setSourceMode(enabled) {
  if (!state.current) return;
  hidePredictionBar();
  const want = Boolean(enabled);
  if (want === state.sourceMode) { updateSourceUi(); return; }
  const surface = $('editor-surface');
  const src = $('source-editor');
  clearRepeatHighlight(false);
  invalidateProof();
  if (want) {
    closeSlashMenu();
    src.value = blocksToMarkdown(readBlocksFromDom());
    surface.classList.add('hidden');
    src.classList.remove('hidden');
    state.sourceMode = true;
    updateSourceUi();
    resizeSourceEditor();
    updateToc();
    updateSubline();
    src.focus();
    const pos = src.value.length;
    src.setSelectionRange(pos, pos);
    src.scrollTop = src.scrollHeight;
  } else {
    const blocks = parseMarkdown(src.value);
    state.sourceMode = false;
    surface.innerHTML = blocksToHtml(blocks.length ? blocks : [{ type: 'p', text: '' }]);
    hydrateImages(surface);
    src.classList.add('hidden');
    surface.classList.remove('hidden');
    updateSourceUi();
    updateToc();
    updateSubline();
    markDirty();
    const target = surface.querySelector('.blk');
    if (target) focusBlock(target, 'end');
  }
  if (state.rightPanelTab === 'stats') renderStatsPanel();
}

function renderBlocksIntoEditor(blocks) {
  const surface = $('editor-surface');
  const list = Array.isArray(blocks) && blocks.length ? blocks : [{ type: 'p', text: '' }];
  surface.innerHTML = blocksToHtml(list);
  hydrateImages(surface);
  updateToc();
}

function renderDoc(current) {
  state.current = current;
  const doc = state.current;
  state.sourceMode = false;
  hidePredictionBar();
  clearRepeatHighlight();
  clearCommentHighlights();
  $('source-editor').classList.add('hidden');
  $('source-editor').value = '';
  $('editor-surface').classList.remove('hidden');
  $('doc-title').textContent = doc.title || 'Sans titre';
  document.title = (doc.title || 'Sans titre') + ' — ScribeMD 8';
  resetProofState();
  state.selectedImageFigure = null;
  renderBlocksIntoEditor(parseMarkdown(doc.markdown || ''));
  renderImagePanel();
  renderDocumentDictionaryTile();
  updateSubline();
  updateToc();
  renderDocSwitcher();
  renderTrashList();
  updateEditorProgress();
  updateSourceUi();
  if (state.rightPanelTab === 'stats') renderStatsPanel();
  if (state.rightPanelTab === 'proof') setProofTab(state.proofTab);
  if (state.leftTab === 'history') {
    state.panelHistorySelected = state.docHistory && state.docHistory.length ? state.docHistory[0].id : '';
    renderHistoryPanel();
  }
  setSaveLabel('Prêt', 'idle');
  scheduleProofread(350);
}

function updateSubline() {
  const el = $('header-stats');
  if (!el || !state.current) return;
  const blocks = currentBlocks();
  const words = countWords(blocks);
  const reading = Math.max(1, Math.round(words / 200));
  const when = state.current.updatedAt ? formatRelative(state.current.updatedAt) : 'à l’instant';
  const linked = state.linkedFiles[state.current.id];
  el.innerHTML = '<span>' + words + ' mot' + (words > 1 ? 's' : '') + '</span>' +
    '<span class="sep"></span><span>' + reading + ' min de lecture</span>' +
    '<span class="sep"></span><span>' + (state.sourceMode ? 'Code Markdown brut' : 'Markdown natif') + '</span>' +
    '<span class="sep"></span><span>Modifié ' + escapeHtml(when) + '</span>' +
    (linked ? '<span class="sep"></span><span class="linked-file" title="Document lié à un fichier sur le disque">Fichier : ' + escapeHtml(linked.name) + '</span>' : '');
}

function updateToc() {
  const host = $('toc-list');
  if (!host) return;
  const blocks = currentBlocks();
  const toc = tocFromBlocks(blocks);
  if (!toc.length) {
    host.innerHTML = '<div class="toc-empty">Aucun titre pour l’instant.<br>Tapez <code># </code> puis espace pour créer un titre.</div>';
  } else {
    host.innerHTML = toc.map(function (item, i) {
      return '<button type="button" class="toc-item lvl-' + item.level + (i === 0 ? ' is-active' : '') + '" data-goto="' + item.index + '">' + escapeHtml(item.text) + '</button>';
    }).join('');
  }
  const words = countWords(blocks);
  const wordsEl = $('toc-progress-text');
  if (wordsEl) wordsEl.textContent = words + ' mot' + (words > 1 ? 's' : '') + ' · ' + currentScrollPercent() + ' %';
}

// ------------------------------------------------------------
// Panneau de droite : Sommaire / Statistiques + surlignage des répétitions
// ------------------------------------------------------------

function setRightPanelTab(tab) {
  const valid = ['toc', 'stats', 'proof'];
  state.rightPanelTab = valid.indexOf(tab) !== -1 ? tab : 'toc';
  state.statsSearchOnly = false;
  const statsBody = $('stats-panel');
  if (statsBody) statsBody.classList.remove('search-only-mode');
  state.contextPanel = null;
  state.previousRightTab = state.rightPanelTab;
  const tabs = document.querySelectorAll('#right-panel-tabs .side-tab');
  tabs.forEach(function (btn) {
    const active = btn.getAttribute('data-right-tab') === state.rightPanelTab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  ['toc', 'stats', 'proof'].forEach(function (name) {
    const panel = $(name + '-panel');
    if (panel) panel.classList.toggle('hidden', state.rightPanelTab !== name);
  });
  ['insert-panel', 'image-panel', 'help-panel'].forEach(function (id) {
    const el = $(id);
    if (el) el.classList.add('hidden');
  });
  const dictTile = $('proof-dictionary-tile');
  const docTile = $('proof-doc-dict-tile');
  if (dictTile) dictTile.classList.add('hidden');
  if (docTile) docTile.classList.add('hidden');
  const shell = $('editor-shell');
  if (shell) {
    shell.classList.toggle('proof-open', state.rightPanelTab === 'proof');
    shell.classList.remove('tool-open');
  }
  applyPanelWidths();
  const proofBtn = $('proofread-btn');
  if (proofBtn) proofBtn.classList.toggle('is-active', state.rightPanelTab === 'proof');
  if (state.rightPanelTab === 'stats') renderStatsPanel();
  if (state.rightPanelTab === 'proof') {
    clearStatsHighlightOnly();
    setProofTab(state.proofTab);
  } else {
    clearCommentHighlights();
  }
  if (state.rightPanelTab === 'image') renderImagePanel();
}

function showRightPanel(tab) {
  if (!state.panelToc) {
    state.panelToc = true;
    persistPanelVisibility();
  }
  if (isCompactPanelLayout()) state.mobilePanel = 'toc';
  applyPanels();
  setRightPanelTab(tab || 'toc');
}

function openContextPanel(name) {
  if (!state.panelToc) {
    state.panelToc = true;
    persistPanelVisibility();
  }
  if (isCompactPanelLayout()) state.mobilePanel = 'toc';
  applyPanels();
  if (!state.contextPanel) state.previousRightTab = state.rightPanelTab || 'toc';
  state.contextPanel = name;
  ['toc', 'stats', 'proof'].forEach(function (t) {
    const p = $(t + '-panel');
    if (p) p.classList.add('hidden');
  });
  document.querySelectorAll('#right-panel-tabs .side-tab').forEach(function (btn) {
    btn.classList.remove('is-active');
    btn.setAttribute('aria-selected', 'false');
  });
  ['insert', 'image', 'help'].forEach(function (n) {
    const p = $(n + '-panel');
    if (p) p.classList.toggle('hidden', n !== name);
  });
  const shell = $('editor-shell');
  if (shell) {
    shell.classList.remove('proof-open');
    shell.classList.add('tool-open');
  }
  const proofBtn = $('proofread-btn');
  if (proofBtn) proofBtn.classList.remove('is-active');
  applyPanelWidths();
}

function closeContextPanel() {
  const prev = (state.previousRightTab === 'stats' || state.previousRightTab === 'proof') ? state.previousRightTab : 'toc';
  state.contextPanel = null;
  setRightPanelTab(prev);
}

function openInsertPanel(kind) {
  openContextPanel('insert');
  const cards = { link: 'link-tool-card', table: 'table-tool-card', image: 'image-tool-card' };
  Object.keys(cards).forEach(function (key) {
    const card = $(cards[key]);
    if (card) card.classList.toggle('hidden', key !== kind);
  });
  const title = $('insert-panel-title');
  if (title) title.textContent = kind === 'link' ? 'Insérer un lien' : (kind === 'table' ? 'Insérer un tableau' : 'Insérer une image');
  if (kind === 'link') {
    prepareInsertPanel();
    const input = $('link-text-input');
    if (input) setTimeout(function () { input.focus(); }, 30);
  } else if (kind === 'table') {
    setTimeout(function () { const input = $('table-cols-input'); if (input) { input.focus(); input.select(); } }, 30);
  } else {
    setTimeout(function () { const el = $('image-insert-size'); if (el) el.focus(); }, 30);
  }
}

function clearStatsHighlightOnly() {
  if (state.currentHighlightTerm) clearRepeatHighlight(false);
}

function scheduleStatsUpdate() {
  clearTimeout(state.statsTimer);
  state.statsTimer = setTimeout(function () {
    if (state.rightPanelTab === 'stats') renderStatsPanel();
  }, 180);
}

function setStatsStatus(message, isError) {
  const el = $('stats-highlight-status');
  if (!el) return;
  el.textContent = message || '';
  el.classList.toggle('is-error', Boolean(isError));
}

function renderStatsPanel() {
  const host = $('stats-content');
  if (!host) return;
  const stats = computeStatistics(currentMarkdown(), { excludeStopwords: state.excludeStopwords });
  state.lastStats = stats;
  const maxCount = stats.topRepeatedWords.length ? stats.topRepeatedWords[0][1] : 1;

  const repeats = stats.topRepeatedWords.length
    ? stats.topRepeatedWords.map(function (entry) {
        const word = entry[0];
        const count = entry[1];
        const width = Math.max(6, Math.round((count / maxCount) * 100));
        return '<button type="button" class="repeat-item' + (state.currentHighlightTerm === word ? ' is-active' : '') + '" data-repeat-word="' + escapeHtml(word) + '" title="Surligner les occurrences de « ' + escapeHtml(word) + ' »">' +
          '<span class="repeat-word">' + escapeHtml(word) + '</span>' +
          '<span class="repeat-bar"><i style="width:' + width + '%"></i></span>' +
          '<span class="repeat-count">' + count + '</span></button>';
      }).join('')
    : '<p class="stats-empty">Aucune répétition détectée.</p>';

  const phrases = stats.longestSentences.length
    ? stats.longestSentences.slice(0, 5).map(function (entry, index) {
        const short = entry.text.length > 74 ? entry.text.slice(0, 74) + '…' : entry.text;
        return '<button type="button" class="stats-phrase' + (state.currentHighlightTerm === entry.text ? ' is-active' : '') + '" data-phrase="' + escapeHtml(entry.text) + '">' +
          '<span class="phrase-len">' + entry.length + ' mots</span>' +
          '<span class="phrase-text">' + (index + 1) + '. ' + escapeHtml(short) + '</span></button>';
      }).join('')
    : '<p class="stats-empty">Aucune phrase détectée.</p>';

  host.innerHTML =
    '<div class="stats-summary">' +
      '<div class="stat-tile"><span>Mots</span><strong>' + formatDecimal(stats.totalWords) + '</strong></div>' +
      '<div class="stat-tile"><span>Phrases</span><strong>' + formatDecimal(stats.totalSentences) + '</strong></div>' +
      '<div class="stat-tile"><span>Mots différents</span><strong>' + formatDecimal(stats.uniqueWords) + '</strong></div>' +
      '<div class="stat-tile"><span>Diversité lexicale</span><strong>' + formatDecimal(stats.lexicalDiversity) + ' %</strong></div>' +
    '</div>' +
    '<div class="stats-card">' +
      '<h3>Texte</h3>' +
      '<div class="stats-row"><span>Caractères (avec espaces)</span><strong>' + formatDecimal(stats.totalCharactersWithSpaces) + '</strong></div>' +
      '<div class="stats-row"><span>Caractères (sans espaces)</span><strong>' + formatDecimal(stats.totalCharactersNoSpaces) + '</strong></div>' +
      '<div class="stats-row"><span>Longueur moyenne des phrases</span><strong>' + formatDecimal(stats.averageSentenceLength) + ' mots</strong></div>' +
      '<div class="stats-row"><span>Mots répétés (hors mots-outils)</span><strong>' + formatDecimal(stats.repetitionCount) + '</strong></div>' +
      '<div class="stats-row"><span>Lecture estimée</span><strong>' + stats.readingMinutes + ' min</strong></div>' +
    '</div>' +
    '<div class="stats-card">' +
      '<div class="stats-card-head">' +
        '<h3>Répétitions</h3>' +
        '<label class="stats-check"><input type="checkbox" id="stats-stopwords"' + (state.excludeStopwords ? ' checked' : '') + '> sans mots-outils</label>' +
      '</div>' +
      '<p class="stats-hint">Cliquez un mot pour surligner toutes ses occurrences dans le document.</p>' +
      '<div class="stats-repeats" id="stats-repeats">' + repeats + '</div>' +
      '<p class="stats-highlight-status" id="stats-highlight-status">' + (state.currentHighlightTerm ? 'Occurrences surlignées pour « ' + escapeHtml(state.currentHighlightTerm) + ' ».' : '') + '</p>' +
    '</div>' +
    '<div class="stats-card">' +
      '<h3>Phrases les plus longues</h3>' +
      '<p class="stats-hint">Cliquez une phrase pour la surligner dans le document.</p>' +
      '<div class="stats-phrases">' + phrases + '</div>' +
    '</div>';
}

function rangeFromOffsets(nodes, start, end) {
  function locate(offset) {
    for (let i = 0; i < nodes.length; i++) {
      const info = nodes[i];
      const len = info.node.nodeValue.length;
      if (offset >= info.start && offset <= info.start + len) {
        return { node: info.node, offset: offset - info.start };
      }
    }
    return null;
  }
  const a = locate(start);
  const b = locate(end);
  if (!a || !b) return null;
  try {
    const range = document.createRange();
    range.setStart(a.node, a.offset);
    range.setEnd(b.node, b.offset);
    return range;
  } catch (e) {
    return null;
  }
}

function rangesForTerm(root, term, wholeWord) {
  const ranges = [];
  const needle = String(term || '');
  if (!root || !needle) return ranges;
  const blocks = root.querySelectorAll('.blk');
  blocks.forEach(function (block) {
    if (block.getAttribute('data-type') === 'hr') return;
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let full = '';
    let n = walker.nextNode();
    while (n) {
      if (n.nodeValue && n.nodeValue.length) {
        nodes.push({ node: n, start: full.length });
        full += n.nodeValue;
      }
      n = walker.nextNode();
    }
    if (!full) return;
    let pattern;
    try {
      pattern = wholeWord
        ? new RegExp('(?<![\\p{L}\\p{N}])' + escapeRegExp(needle) + '(?![\\p{L}\\p{N}])', 'giu')
        : new RegExp(escapeRegExp(needle), 'gi');
    } catch (e) {
      pattern = new RegExp(escapeRegExp(needle), 'gi');
    }
    let match;
    while ((match = pattern.exec(full))) {
      const range = rangeFromOffsets(nodes, match.index, match.index + match[0].length);
      if (range) ranges.push(range);
      if (match.index === pattern.lastIndex) pattern.lastIndex += 1;
    }
  });
  return ranges;
}

function applyHighlightRanges(ranges) {
  if (window.CSS && CSS.highlights && typeof Highlight !== 'undefined') {
    try {
      const highlight = new Highlight();
      ranges.forEach(function (range) { highlight.add(range); });
      CSS.highlights.set('md-repeat', highlight);
      return true;
    } catch (e) { /* repli */ }
  }
  try {
    const sel = window.getSelection();
    sel.removeAllRanges();
    if (ranges[0]) sel.addRange(ranges[0]);
    return true;
  } catch (e) {
    return false;
  }
}

function clearRepeatHighlight(updateStatus) {
  state.currentHighlightTerm = '';
  state.statsHighlightRanges = [];
  state.statsHighlightTerm = '';
  if (window.CSS && CSS.highlights && typeof CSS.highlights.delete === 'function') {
    try { CSS.highlights.delete('md-repeat'); } catch (e) { /* ignore */ }
  }
  if (updateStatus) {
    setStatsStatus('Surlignage effacé.');
    document.querySelectorAll('#stats-content .is-active').forEach(function (el) { el.classList.remove('is-active'); });
  }
}

function highlightInDocument(term, wholeWord, kind) {
  const value = String(term || '');
  if (!value) return;
  if (state.sourceMode) {
    setStatsStatus('Surlignage disponible en aperçu (pas en code Markdown brut).', true);
    return;
  }
  if (state.currentHighlightTerm === value) {
    clearRepeatHighlight(true);
    return;
  }
  clearRepeatHighlight(false);
  const surface = $('editor-surface');
  const ranges = rangesForTerm(surface, value, wholeWord);
  if (!ranges.length) {
    setStatsStatus('Aucune occurrence de « ' + value + ' » dans le document.', true);
    return;
  }
  const applied = applyHighlightRanges(ranges);
  if (applied) {
    state.currentHighlightTerm = value;
    state.statsHighlightRanges = ranges;
    state.statsHighlightTerm = value;
  }
  document.querySelectorAll('#stats-content .repeat-item, #stats-content .stats-phrase').forEach(function (el) { el.classList.remove('is-active'); });
  if (kind === 'word') {
    const btn = document.querySelector('#stats-content .repeat-item[data-repeat-word="' + (window.CSS && CSS.escape ? CSS.escape(value) : value) + '"]');
    if (btn) btn.classList.add('is-active');
  } else {
    const btn = document.querySelector('#stats-content .stats-phrase[data-phrase="' + (window.CSS && CSS.escape ? CSS.escape(value) : value) + '"]');
    if (btn) btn.classList.add('is-active');
  }
  setStatsStatus(ranges.length + ' occurrence' + (ranges.length > 1 ? 's' : '') + ' surlignée' + (ranges.length > 1 ? 's' : '') + ' pour « ' + value + ' ». Cliquez à nouveau pour effacer.');
  try {
    const rect = ranges[0].getBoundingClientRect();
    const scroller = $('editor-scroll');
    if (scroller && (rect.top < 80 || rect.bottom > window.innerHeight - 130)) {
      scroller.scrollTop += rect.top - 180;
    }
  } catch (e) { /* position ignoree */ }
}

// ------------------------------------------------------------
// Relecteur : correcteur local Grammalecte (hors ligne)
// ------------------------------------------------------------

const HISTORY_LIMIT = 30;
const HISTORY_AUTO_INTERVAL_MS = 60000;

function formatDateTime(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    return '';
  }
}

async function loadDocComments(id) {
  try {
    const raw = await storage.getSetting('doc_comments_' + id, '[]');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(function (c) {
      return c && typeof c.id === 'string' && typeof c.quote === 'string' && typeof c.message === 'string';
    });
  } catch (e) {
    return [];
  }
}

async function persistDocComments() {
  if (!state.current) return;
  await storage.setSetting('doc_comments_' + state.current.id, JSON.stringify(state.docComments));
}

async function loadDocHistory(id) {
  try {
    const raw = await storage.getSetting('doc_history_' + id, '[]');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(function (v) { return v && typeof v.markdown === 'string' && typeof v.ts === 'number'; })
      .sort(function (a, b) { return b.ts - a.ts; })
      .slice(0, HISTORY_LIMIT);
  } catch (e) {
    return [];
  }
}

async function persistDocHistory() {
  if (!state.current) return;
  state.docHistory = state.docHistory
    .filter(function (v) { return v && typeof v.markdown === 'string'; })
    .sort(function (a, b) { return b.ts - a.ts; })
    .slice(0, HISTORY_LIMIT);
  await storage.setSetting('doc_history_' + state.current.id, JSON.stringify(state.docHistory));
}

function createHistoryEntry(label, markdown, title) {
  return {
    id: 'v_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
    ts: Date.now(),
    label: label || '',
    title: title || 'Sans titre',
    markdown: markdown || ''
  };
}

async function maybeAutoSnapshot(doc) {
  if (!doc || !state.current || doc.id !== state.current.id) return;
  const markdown = doc.markdown || '';
  const last = state.docHistory[0];
  if (last && last.markdown === markdown) return;
  const now = Date.now();
  if (!last || (now - last.ts) >= HISTORY_AUTO_INTERVAL_MS) {
    state.docHistory.unshift(createHistoryEntry('Sauvegarde automatique', markdown, doc.title));
    await persistDocHistory();
  }
}

function normalizeDictWord(value) {
  const raw = String(value == null ? '' : value).normalize('NFC').trim().toLocaleLowerCase('fr-FR');
  const cleaned = raw.replace(/^[^\p{L}\p{M}'-]+|[^\p{L}\p{M}'-]+$/gu, '');
  return cleaned;
}

async function loadDocDictionary(id) {
  try {
    const raw = await storage.getSetting('doc_dict_' + id, '[]');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    const out = [];
    parsed.forEach(function (word) {
      const clean = normalizeDictWord(word);
      if (clean && !seen.has(clean)) { seen.add(clean); out.push(clean); }
    });
    return out;
  } catch (e) {
    return [];
  }
}

async function persistDocDictionary() {
  if (!state.current) return;
  const seen = new Set();
  const out = [];
  state.docDictionary.forEach(function (word) {
    const clean = normalizeDictWord(word);
    if (clean && !seen.has(clean)) { seen.add(clean); out.push(clean); }
  });
  out.sort(function (a, b) { return a.localeCompare(b, 'fr'); });
  state.docDictionary = out;
  await storage.setSetting('doc_dict_' + state.current.id, JSON.stringify(out));
}

async function addWordToDocumentDictionary(word) {
  const clean = normalizeDictWord(word);
  if (!clean) return false;
  if (!state.docDictionary.includes(clean)) {
    state.docDictionary.push(clean);
    await persistDocDictionary();
  }
  renderDocumentDictionaryTile();
  if (state.rightPanelTab === 'proof' && state.proofAnalyzed) runProofread();
  return true;
}

async function removeWordFromDocumentDictionary(word) {
  const clean = normalizeDictWord(word);
  state.docDictionary = state.docDictionary.filter(function (w) { return w !== clean; });
  await persistDocDictionary();
  renderDocumentDictionaryTile();
  if (state.rightPanelTab === 'proof' && state.proofAnalyzed) runProofread();
}

function isSpellMatch(match) {
  return Boolean(match) && (match.rule === 'SPELL' || /mot inconnu/i.test(match.message || ''));
}

function resetProofState() {
  clearTimeout(state.proofTimer);
  clearProofHighlights();
  state.proofGeneration += 1;
  state.proofBusy = false;
  state.proofAnalyzed = false;
  state.proofStale = false;
  state.proofMatches = [];
  state.proofIgnored = new Set();
  state.proofMap = null;
  state.proofText = '';
  state.proofSource = 'dom';
  state.proofError = '';
  state.proofCurrentIndex = -1;
}

function collectProofTextDom() {
  const surface = $('editor-surface');
  const chars = [];
  const map = [];
  if (!surface) return { text: '', map: map };
  Array.from(surface.children).forEach(function (block) {
    const blockType = block.getAttribute('data-type');
    if (blockType === 'hr' || blockType === 'image' || blockType === 'table') return;
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      const parent = node.parentElement;
      if (!parent || !parent.closest || !parent.closest('code, a')) {
        const value = node.nodeValue || '';
        for (let i = 0; i < value.length; i++) {
          if (value[i] === '\u200b') continue;
          chars.push(value[i]);
          map.push({ node: node, offset: i });
        }
      }
      node = walker.nextNode();
    }
    chars.push('\n');
    map.push(null);
  });
  return { text: chars.join(''), map: map };
}

function rangeForMatch(match) {
  const map = state.proofMap;
  if (!map || !match) return null;
  let start = null;
  let end = null;
  const from = Math.max(0, match.offset);
  const to = Math.min(map.length, match.offset + match.length);
  for (let i = from; i < to; i++) {
    const info = map[i];
    if (!info) continue;
    if (!start) start = info;
    end = info;
  }
  if (!start || !end) return null;
  try {
    const range = document.createRange();
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset + 1);
    return range;
  } catch (e) {
    return null;
  }
}

function clearProofHighlights() {
  if (window.CSS && CSS.highlights && typeof CSS.highlights.delete === 'function') {
    try {
      ['md-proof', 'md-proof-spell', 'md-proof-gram', 'md-proof-current'].forEach(function (name) {
        CSS.highlights.delete(name);
      });
    } catch (e) { /* ignore */ }
  }
}

function applyProofHighlights() {
  if (!window.CSS || !CSS.highlights || typeof Highlight === 'undefined') return;
  clearProofHighlights();
  if (!state.proofAnalyzed || state.proofSource !== 'dom' || !state.proofMap) return;
  const spell = new Highlight();
  const gram = new Highlight();
  const current = new Highlight();
  let spellCount = 0;
  let gramCount = 0;
  let currentCount = 0;
  state.proofMatches.forEach(function (match, index) {
    if (state.proofIgnored.has(index)) return;
    const range = rangeForMatch(match);
    if (!range) return;
    if (isSpellMatch(match)) {
      spell.add(range);
      spellCount += 1;
    } else {
      gram.add(range);
      gramCount += 1;
    }
    if (index === state.proofCurrentIndex) {
      current.add(range);
      currentCount += 1;
    }
  });
  try {
    if (spellCount > 0) CSS.highlights.set('md-proof-spell', spell);
    if (gramCount > 0) CSS.highlights.set('md-proof-gram', gram);
    if (currentCount > 0) CSS.highlights.set('md-proof-current', current);
  } catch (e) { /* ignore */ }
}

// ------------------------------------------------------------
// Commentaires de relecture (ancrés sur un passage)
// ------------------------------------------------------------

function clearCommentHighlights() {
  if (window.CSS && CSS.highlights && typeof CSS.highlights.delete === 'function') {
    try {
      CSS.highlights.delete('md-comment');
      CSS.highlights.delete('md-comment-current');
    } catch (e) { /* ignore */ }
  }
}

function applyCommentHighlights() {
  if (!window.CSS || !CSS.highlights || typeof Highlight === 'undefined') return;
  clearCommentHighlights();
  if (state.rightPanelTab !== 'proof' || state.proofTab !== 'comments' || state.sourceMode) return;
  const surface = $('editor-surface');
  if (!surface) return;
  const all = new Highlight();
  const current = new Highlight();
  let allCount = 0;
  let currentCount = 0;
  state.docComments.forEach(function (comment) {
    if (comment.resolved) return;
    const ranges = rangesForTerm(surface, comment.quote, false);
    ranges.forEach(function (range) {
      all.add(range);
      allCount += 1;
      if (comment.id === state.currentCommentId) {
        current.add(range);
        currentCount += 1;
      }
    });
  });
  try {
    if (allCount > 0) CSS.highlights.set('md-comment', all);
    if (currentCount > 0) CSS.highlights.set('md-comment-current', current);
  } catch (e) { /* ignore */ }
}

function updateProofTabCounts() {
  const correctionsBtn = document.querySelector('#proof-subtabs [data-proof-tab="corrections"]');
  if (correctionsBtn) {
    const n = proofVisibleMatches().length;
    correctionsBtn.textContent = 'Corrections' + (n > 0 ? ' ' + n : '');
  }
  const commentsCount = $('proof-comments-count');
  if (commentsCount) {
    commentsCount.textContent = state.docComments.length ? String(state.docComments.length) : '';
  }
}

async function collectReviewPayload(reviewerName) {
  const title = currentDocTitle();
  const markdown = currentMarkdown();
  await ensureImagesLoaded();
  const images = {};
  const ids = documentImageIds(markdown);
  for (let i = 0; i < ids.length; i++) {
    try {
      const full = await storage.getImage(ids[i]);
      if (full && full.data) images[ids[i]] = full.data;
    } catch (e) { /* image ignoree */ }
  }
  return {
    app: 'ScribeMD 8',
    type: 'review',
    version: 3,
    docId: state.current ? state.current.id : '',
    title: title,
    reviewer: String(reviewerName || '').trim() || 'Lecteur',
    createdAt: Date.now(),
    markdown: markdown,
    images: images,
    comments: (state.docComments || []).map(function (comment) {
      return {
        quote: comment.quote || '',
        message: comment.message || '',
        proposal: comment.proposal || '',
        resolved: Boolean(comment.resolved),
        createdAt: comment.createdAt || 0,
        author: 'Auteur du document'
      };
    })
  };
}

function encodeStaticReviewLink(payload) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let binary = '';
  bytes.forEach(function (b) { binary += String.fromCharCode(b); });
  const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return new URL('review.html', window.location.href).href + '#data=' + encoded;
}

async function buildReviewLinkForComments(reviewerName) {
  return encodeStaticReviewLink(await collectReviewPayload(reviewerName));
}

async function createHostedReviewLink(payload) {
  const cfg = state.cloudConfig || {};
  if (!cfg.url || !cfg.token) return null;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(function () { if (controller) controller.abort(); }, 8000);
  try {
    const response = await fetch(normalizeServerUrl(cfg.url) + '/md8_review_api.php?action=create', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: 'Bearer ' + cfg.token
      },
      body: JSON.stringify(payload)
    });
    const data = await response.json().catch(function () { return null; });
    if (!response.ok || !data || !data.ok || !data.url) {
      throw new Error((data && (data.error || data.message)) || ('HTTP ' + response.status));
    }
    return data.url;
  } finally {
    clearTimeout(timer);
  }
}

async function openReviewLinkDialog() {
  if (!state.current) return;
  const reviewerInput = await promptDialog('Nom du commentateur', 'Indiquez le nom de la personne qui va relire et commenter le document.', '', 'Créer le lien');
  if (reviewerInput === null) return;
  const reviewer = String(reviewerInput || '').trim();
  if (!reviewer) {
    await infoDialog('Nom requis', 'Indiquez le nom du commentateur pour créer le lien de relecture.');
    return;
  }
  const payload = await collectReviewPayload(reviewer);
  let link = null;
  let hosted = false;
  let serverError = '';
  try {
    link = await createHostedReviewLink(payload);
    if (link) hosted = true;
  } catch (error) {
    serverError = String(error && error.message ? error.message : error);
  }
  if (!link) link = encodeStaticReviewLink(payload);
  const count = (state.docComments || []).length;
  const note = hosted
    ? 'Lien de relecture hébergé sur le serveur cloud : contenu complet en lecture seule, commentaires enregistrés côté serveur. Relecture demandée à <strong>' + escapeHtml(reviewer) + '</strong> (' + count + ' commentaire' + (count > 1 ? 's' : '') + ' existant' + (count > 1 ? 's' : '') + ').'
    : 'Serveur cloud non connecté ou indisponible' + (serverError ? ' (' + escapeHtml(serverError) + ')' : '') + ' : lien de relecture autonome. Relecture demandée à <strong>' + escapeHtml(reviewer) + '</strong> (' + count + ' commentaire' + (count > 1 ? 's' : '') + ' existant' + (count > 1 ? 's' : '') + ').';
  const card = showModal(
    '<h2>Lien de relecture web</h2>' +
    '<p>' + note + '</p>' +
    '<input class="modal-input" id="review-link-input" type="text" readonly value="' + escapeHtml(link) + '">' +
    '<p class="tool-status" id="review-link-status"></p>' +
    '<div class="modal-actions">' +
      '<button class="btn btn-ghost" id="review-link-copy-btn" type="button">Copier le lien</button>' +
      '<button class="btn btn-ghost" id="review-link-open-btn" type="button">Ouvrir l’aperçu</button>' +
      '<button class="btn btn-primary" id="review-link-close-btn" type="button">Fermer</button>' +
    '</div>'
  );
  const input = card.querySelector('#review-link-input');
  const status = card.querySelector('#review-link-status');
  const copy = async function () {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(link);
      else { input.select(); document.execCommand('copy'); }
      if (status) status.textContent = 'Lien copié dans le presse-papiers.';
    } catch (e) {
      input.select();
      if (status) status.textContent = 'Sélectionnez le lien puis copiez-le (Ctrl+C).';
    }
  };
  card.querySelector('#review-link-copy-btn').addEventListener('click', copy);
  card.querySelector('#review-link-open-btn').addEventListener('click', function () {
    window.open(link, '_blank', 'noopener');
  });
  card.querySelector('#review-link-close-btn').addEventListener('click', hideModal);
  $('modal-overlay').onclick = function (event) { if (event.target === $('modal-overlay')) hideModal(); };
  setTimeout(function () { input.focus(); input.select(); }, 30);
}

function renderCommentsPanel() {
  const host = $('comments-content');
  if (!host) return;
  updateProofTabCounts();
  const comments = state.docComments.slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  if (!comments.length) {
    host.innerHTML = '<div class="proof-summary"><span>Aucun commentaire</span>' +
      '<span class="comment-summary-actions">' +
        '<button type="button" class="proof-btn" data-comment-action="review-link" title="Créer un lien web hébergé avec le contenu en lecture seule">Lien de relecture</button>' +
        '<button type="button" class="proof-btn" data-comment-action="new">Nouveau</button>' +
      '</span></div>' +
      '<div class="stats-card"><div class="proof-empty">Aucun commentaire.</div>' +
      '<p class="stats-hint">Sélectionnez un passage dans le document, puis clic droit · « Commenter la sélection ».</p></div>';
    return;
  }
  const cards = comments.map(function (comment) {
    const resolved = Boolean(comment.resolved);
    return '<div class="comment-card' + (resolved ? ' is-resolved' : '') + (comment.id === state.currentCommentId ? ' is-current' : '') + '" data-comment-card="' + escapeHtml(comment.id) + '">' +
      '<div class="comment-head">' +
        '<span class="comment-badge' + (resolved ? ' resolved' : '') + '">' + (resolved ? 'Résolu' : 'Commentaire') + '</span>' +
        '<span class="comment-date">' + escapeHtml(formatDateTime(comment.createdAt)) + '</span>' +
      '</div>' +
      '<p class="comment-quote">« ' + escapeHtml(comment.quote) + ' »</p>' +
      '<p class="comment-message">' + escapeHtml(comment.message) + '</p>' +
      (comment.proposal && comment.proposal !== comment.quote
        ? '<div class="comment-proposal"><div class="comment-proposal-label">Proposition de modification</div>' +
          '<div class="comment-proposal-text">' + escapeHtml(comment.proposal) + '</div></div>' : '') +
      '<div class="comment-actions">' +
        ((comment.proposal && comment.proposal !== comment.quote && !resolved) ? '<button type="button" class="proof-btn primary" data-comment-action="apply" data-comment-id="' + escapeHtml(comment.id) + '">Accepter la modification</button>' : '') +
        '<button type="button" class="proof-btn" data-comment-action="locate" data-comment-id="' + escapeHtml(comment.id) + '">Voir le passage</button>' +
        '<button type="button" class="proof-btn" data-comment-action="toggle" data-comment-id="' + escapeHtml(comment.id) + '">' + (resolved ? 'Rouvrir' : 'Résoudre') + '</button>' +
        '<button type="button" class="proof-btn" data-comment-action="delete" data-comment-id="' + escapeHtml(comment.id) + '">Supprimer</button>' +
      '</div>' +
    '</div>';
  }).join('');
  host.innerHTML = '<div class="proof-summary"><span>' + comments.length + ' commentaire' + (comments.length > 1 ? 's' : '') + ' · local</span>' +
    '<span class="comment-summary-actions">' +
      '<button type="button" class="proof-btn" data-comment-action="review-link" title="Créer un lien web hébergé (contenu en lecture seule et commentaires serveur)">Lien de relecture</button>' +
      '<button type="button" class="proof-btn" data-comment-action="new">Nouveau</button>' +
    '</span></div>' +
    '<div class="comment-list">' + cards + '</div>';
}

function setProofTab(tab) {
  state.proofTab = tab === 'comments' ? 'comments' : 'corrections';
  document.querySelectorAll('#proof-subtabs [data-proof-tab]').forEach(function (btn) {
    const active = btn.getAttribute('data-proof-tab') === state.proofTab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  const proofContent = $('proof-content');
  const commentsContent = $('comments-content');
  if (proofContent) proofContent.classList.toggle('hidden', state.proofTab !== 'corrections');
  if (commentsContent) commentsContent.classList.toggle('hidden', state.proofTab !== 'comments');
  if (state.proofTab === 'comments') {
    state.proofCurrentIndex = -1;
    applyProofHighlights();
    renderCommentsPanel();
    applyCommentHighlights();
  } else {
    clearCommentHighlights();
    renderProofPanel();
    applyProofHighlights();
  }
}

function selectComment(id) {
  const comment = state.docComments.find(function (c) { return c.id === id; });
  if (!comment) return;
  state.currentCommentId = id;
  renderCommentsPanel();
  applyCommentHighlights();
  if (state.sourceMode) return;
  const ranges = rangesForTerm($('editor-surface'), comment.quote, false);
  if (!ranges.length) return;
  try {
    const rect = ranges[0].getBoundingClientRect();
    const scroller = $('editor-scroll');
    if (scroller) {
      const sr = scroller.getBoundingClientRect();
      if (rect.top < sr.top + 70 || rect.bottom > sr.bottom - 90) {
        scroller.scrollTop += rect.top - sr.top - sr.height / 2;
      }
    }
  } catch (e) { /* ignore */ }
}

async function applyCommentProposal(id) {
  const comment = state.docComments.find(function (c) { return c.id === id; });
  if (!comment || !comment.proposal) return;
  let applied = false;
  if (state.sourceMode) {
    const src = $('source-editor');
    const text = src.value;
    const idx = text.indexOf(comment.quote);
    if (idx >= 0) {
      src.value = text.slice(0, idx) + comment.proposal + text.slice(idx + comment.quote.length);
      resizeSourceEditor();
      applied = true;
    }
  } else {
    const surface = $('editor-surface');
    const ranges = surface ? rangesForTerm(surface, comment.quote, false) : [];
    if (ranges.length) {
      try {
        const range = ranges[0];
        range.deleteContents();
        range.insertNode(document.createTextNode(comment.proposal));
        const parent = range.startContainer.nodeType === 3 ? range.startContainer.parentNode : range.startContainer;
        if (parent && parent.normalize) parent.normalize();
        applied = true;
      } catch (e) {
        applied = false;
      }
    }
  }
  if (!applied) {
    await infoDialog('Passage introuvable', 'Le texte cité n’a pas été retrouvé dans le document. Il a peut-être déjà été modifié.');
    return;
  }
  comment.resolved = true;
  await persistDocComments();
  updateToc();
  updateSubline();
  scheduleStatsUpdate();
  markDirty();
  invalidateProof();
  renderCommentsPanel();
  applyCommentHighlights();
}

async function toggleCommentResolved(id) {
  const comment = state.docComments.find(function (c) { return c.id === id; });
  if (!comment) return;
  comment.resolved = !comment.resolved;
  await persistDocComments();
  renderCommentsPanel();
  applyCommentHighlights();
}

async function deleteCommentById(id) {
  state.docComments = state.docComments.filter(function (c) { return c.id !== id; });
  if (state.currentCommentId === id) state.currentCommentId = '';
  await persistDocComments();
  renderCommentsPanel();
  applyCommentHighlights();
}

function openNewCommentDialog(quoteText) {
  let quote = String(quoteText || '').trim();
  if (!quote) {
    try {
      const sel = window.getSelection();
      if (sel) quote = String(sel.toString() || '').trim();
    } catch (e) { /* ignore */ }
  }
  if (!quote) {
    infoDialog('Aucun passage sélectionné', 'Sélectionnez d’abord un passage dans le document, puis clic droit → « Commenter la sélection ».');
    return;
  }
  if (quote.length > 300) quote = quote.slice(0, 300);
  const card = showModal(
    '<h2>Nouveau commentaire</h2>' +
    '<p>Passage commenté :</p>' +
    '<blockquote class="comment-modal-quote">« ' + escapeHtml(quote) + ' »</blockquote>' +
    '<textarea class="modal-input comment-textarea" id="comment-message-input" rows="3" placeholder="Votre commentaire…"></textarea>' +
    '<p class="comment-field-label">Proposition de modification (facultatif)</p>' +
    '<textarea class="modal-input comment-textarea" id="comment-proposal-input" rows="3" placeholder="Texte proposé en remplacement du passage">' + escapeHtml(quote) + '</textarea>' +
    '<div class="modal-actions">' +
      '<button class="btn btn-ghost" id="comment-cancel-btn" type="button">Annuler</button>' +
      '<button class="btn btn-accent" id="comment-add-btn" type="button">Ajouter le commentaire</button>' +
    '</div>'
  );
  const input = card.querySelector('#comment-message-input');
  const proposalInput = card.querySelector('#comment-proposal-input');
  async function addComment() {
    const proposalRaw = proposalInput ? proposalInput.value.trim() : '';
    const proposal = proposalRaw && proposalRaw !== quote ? proposalRaw : '';
    let message = input.value.trim();
    if (!message) {
      if (proposal) message = 'Modification proposée';
      else { input.focus(); return; }
    }
    const comment = {
      id: 'c_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      quote: quote,
      message: message,
      proposal: proposal,
      createdAt: Date.now(),
      resolved: false
    };
    state.docComments.unshift(comment);
    await persistDocComments();
    state.currentCommentId = comment.id;
    hideModal();
    openProofreadPanel('comments');
  }
  card.querySelector('#comment-add-btn').addEventListener('click', addComment);
  card.querySelector('#comment-cancel-btn').addEventListener('click', hideModal);
  input.addEventListener('keydown', function (event) {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); addComment(); }
    if (event.key === 'Escape') hideModal();
  });
  $('modal-overlay').onclick = function (event) { if (event.target === $('modal-overlay')) hideModal(); };
  setTimeout(function () { input.focus(); }, 20);
}

function proofVisibleMatches() {
  return state.proofMatches
    .map(function (match, index) { return { match: match, index: index }; })
    .filter(function (entry) { return !state.proofIgnored.has(entry.index); });
}

function proofDictButtonHtml() {
  const count = $('proof-doc-dict-count');
  if (count) count.textContent = String(state.docDictionary.length);
  return '';
}

function renderProofPanel() {
  const host = $('proof-content');
  if (!host) return;
  updateProofTabCounts();
  const dictBtn = proofDictButtonHtml();
  if (state.proofBusy) {
    host.innerHTML = dictBtn + '<div class="stats-card"><div class="proof-status">Analyse en cours…</div>' +
      '<p class="stats-hint">Correcteur local Grammalecte — premier chargement environ 9 Mo, une seule fois, puis hors ligne.</p></div>';
    return;
  }
  if (state.proofError) {
    host.innerHTML = dictBtn + '<div class="stats-card"><h3>Relecteur</h3>' +
      '<p class="stats-empty">' + escapeHtml(state.proofError) + '</p>' +
      '<div class="card-actions"><button class="btn btn-ghost" data-proof-action="run" type="button">Réessayer</button></div></div>';
    return;
  }
  if (!state.proofAnalyzed) {
    host.innerHTML = dictBtn + '<div class="stats-card"><h3>Relecteur</h3>' +
      '<p class="stats-hint">' + (state.proofStale ? 'Le document a été modifié.' : 'Correcteur orthographe et grammaire local (Grammalecte). Fonctionne hors ligne, rien n’est envoyé.') + '</p>' +
      '<div class="card-actions"><button class="btn btn-accent" data-proof-action="run" type="button">' + (state.proofStale ? 'Relancer l’analyse' : 'Analyser le document') + '</button></div></div>';
    return;
  }
  const visible = proofVisibleMatches();
  if (!visible.length) {
    host.innerHTML = dictBtn + '<div class="stats-card"><div class="proof-empty">Aucune faute détectée.</div>' +
      '<p class="stats-hint">Correcteur local Grammalecte · hors ligne · rien n’est envoyé.</p>' +
      '<div class="card-actions"><button class="btn btn-ghost" data-proof-action="run" type="button">Relancer l’analyse</button></div></div>';
    return;
  }
  const cards = visible.map(function (entry) {
    const match = entry.match;
    const index = entry.index;
    const from = Math.max(0, match.offset - 26);
    const to = Math.min(state.proofText.length, match.offset + match.length + 26);
    const before = state.proofText.slice(from, match.offset).replace(/\n/g, ' ');
    const hit = state.proofText.slice(match.offset, match.offset + match.length).replace(/\n/g, ' ');
    const after = state.proofText.slice(match.offset + match.length, to).replace(/\n/g, ' ');
    const isSpell = isSpellMatch(match);
    const suggestions = (match.replacements || []).slice(0, 4).map(function (rep, ri) {
      return '<button type="button" class="proof-suggestion' + (ri > 0 ? ' soft' : '') + '" data-proof-action="replace" data-proof-index="' + index + '" data-suggestion-index="' + ri + '">' + escapeHtml(rep) + '</button>';
    }).join('');
    return '<div class="proof-card' + (state.proofCurrentIndex === index ? ' is-current' : '') + '" data-proof-card="' + index + '">' +
      '<div class="proof-card-top">' +
        '<span class="proof-badge' + (isSpell ? ' spell' : '') + '">' + (isSpell ? 'Orthographe' : 'Grammaire') + '</span>' +
        '<span class="proof-rule">' + escapeHtml(match.rule || '') + '</span>' +
      '</div>' +
      '<p class="proof-quote">…' + escapeHtml(before) + '<mark>' + escapeHtml(hit) + '</mark>' + escapeHtml(after) + '…</p>' +
      '<p class="proof-msg">' + escapeHtml(match.message || '') + '</p>' +
      (suggestions ? '<div class="proof-suggestions">' + suggestions + '</div>' : '') +
      '<div class="proof-actions">' +
        ((match.replacements && match.replacements.length) ? '<button type="button" class="proof-btn primary" data-proof-action="replace" data-proof-index="' + index + '" data-suggestion-index="0">Remplacer</button>' : '') +
        (isSpell ? '<button type="button" class="proof-btn" data-proof-action="add-dict" data-proof-index="' + index + '">Ajouter au dictionnaire</button>' : '') +
        '<button type="button" class="proof-btn" data-proof-action="ignore" data-proof-index="' + index + '">Ignorer</button>' +
      '</div>' +
    '</div>';
  }).join('');
  const fixable = visible.filter(function (entry) { return entry.match.replacements && entry.match.replacements.length; }).length;
  host.innerHTML = dictBtn +
    '<div class="proof-summary"><span>' + visible.length + ' proposition' + (visible.length > 1 ? 's' : '') + ' · local · hors ligne</span>' +
      '<button type="button" class="proof-btn" data-proof-action="run">Relancer</button></div>' +
    '<div class="proof-legend"><span><i class="spell"></i>Orthographe</span><span><i class="gram"></i>Grammaire</span><span><i class="repeat"></i>Répétitions</span></div>' +
    '<div class="proof-list">' + cards + '</div>' +
    '<div class="proof-foot">' +
      (fixable ? '<button type="button" class="btn btn-accent" data-proof-action="fix-all">Tout corriger (' + fixable + ')</button>' : '') +
      '<button type="button" class="btn btn-ghost" data-proof-action="ignore-all">Ignorer tout</button>' +
    '</div>';
}

async function runProofread() {
  if (state.proofBusy) return;
  clearTimeout(state.proofTimer);
  let text, map, source;
  if (state.sourceMode) {
    text = $('source-editor').value;
    map = null;
    source = 'raw';
  } else {
    const collected = collectProofTextDom();
    text = collected.text;
    map = collected.map;
    source = 'dom';
  }
  const gen = ++state.proofGeneration;
  state.proofMap = map;
  state.proofText = text;
  state.proofSource = source;
  state.proofIgnored = new Set();
  state.proofCurrentIndex = -1;
  state.proofError = '';
  state.proofStale = false;
  if (!text.trim()) {
    state.proofMatches = [];
    state.proofAnalyzed = true;
    state.proofBusy = false;
    renderProofPanel();
    applyProofHighlights();
    return;
  }
  state.proofBusy = true;
  state.proofAnalyzed = false;
  state.proofMatches = [];
  renderProofPanel();
  try {
    let grammar = null;
    try {
      grammar = await import('./grammar.js?v=8.0.3i');
    } catch (importError) {
      // Deuxieme tentative sans cache (module absent au moment du premier chargement,
      // ou serveur d'apercu redemarre entre-temps).
      grammar = await import('./grammar.js?v=' + Date.now());
    }
    const matches = await grammar.checkLocally(text);
    if (gen !== state.proofGeneration) return;
    const dictSet = new Set(state.docDictionary);
    state.proofMatches = (matches || []).filter(function (match) {
      if (!isSpellMatch(match)) return true;
      const flagged = text.slice(match.offset, match.offset + match.length).toLocaleLowerCase('fr-FR');
      return !dictSet.has(flagged);
    });
    state.proofAnalyzed = true;
  } catch (error) {
    if (gen !== state.proofGeneration) return;
    const raw = error && error.message ? error.message : String(error);
    const isLoadError = /dynamically imported module|Failed to fetch|Importing a module script failed|error loading/i.test(raw);
    state.proofError = isLoadError
      ? 'Correcteur local indisponible : le module du correcteur n’a pas pu être chargé. Vérifiez que l’aperçu est lancé depuis MD8\\v1 (node tools\\serve.mjs), puis rechargez la page avec Ctrl+F5.'
      : 'Correcteur local indisponible : ' + raw;
    state.proofAnalyzed = false;
  }
  state.proofBusy = false;
  renderProofPanel();
  applyProofHighlights();
}

function scheduleProofread(delay) {
  clearTimeout(state.proofTimer);
  state.proofTimer = setTimeout(function () {
    if (state.view !== 'editor' || !state.current || state.proofBusy) return;
    runProofread();
  }, typeof delay === 'number' ? delay : 900);
}

function invalidateProof() {
  const wasActive = state.proofAnalyzed || state.proofMatches.length > 0;
  clearTimeout(state.proofTimer);
  clearProofHighlights();
  state.proofGeneration += 1;
  state.proofBusy = false;
  state.proofAnalyzed = false;
  state.proofStale = true;
  state.proofMatches = [];
  state.proofIgnored = new Set();
  state.proofMap = null;
  state.proofText = '';
  state.proofCurrentIndex = -1;
  if (state.rightPanelTab === 'proof' && (wasActive || state.proofStale)) renderProofPanel();
  scheduleProofread(900);
}

function openDocumentDictionary() {
  showRightPanel('proof');
  const tile = $('proof-doc-dict-tile');
  const dictTile = $('proof-dictionary-tile');
  if (dictTile) dictTile.classList.add('hidden');
  if (tile) tile.classList.remove('hidden');
  renderDocumentDictionaryTile();
  setTimeout(function () { const input = $('doc-dict-input'); if (input) input.focus(); }, 30);
}

function closeDocumentDictionaryTile() {
  const tile = $('proof-doc-dict-tile');
  if (tile) tile.classList.add('hidden');
}

function renderDocumentDictionaryTile() {
  const count = $('proof-doc-dict-count');
  if (count) count.textContent = String(state.docDictionary.length);
  const list = $('doc-dict-list');
  if (!list) return;
  if (!state.docDictionary.length) {
    list.innerHTML = '<p class="stats-empty">Aucun mot personnalisé pour ce document.</p>';
    return;
  }
  list.innerHTML = state.docDictionary.map(function (word) {
    return '<span class="doc-dict-chip" data-doc-dict-chip="' + escapeHtml(word) + '">' + escapeHtml(word) +
      '<button type="button" data-doc-dict-action="edit" data-word="' + escapeHtml(word) + '" aria-label="Modifier ' + escapeHtml(word) + '">✎</button>' +
      '<button type="button" data-doc-dict-action="delete" data-word="' + escapeHtml(word) + '" aria-label="Retirer ' + escapeHtml(word) + '">✕</button></span>';
  }).join('');
}

function startDocumentDictionaryEdit(chip, word) {
  if (!chip) return;
  const input = document.createElement('input');
  input.className = 'doc-dict-edit-input';
  input.type = 'text';
  input.value = word;
  input.setAttribute('aria-label', 'Modifier le mot');
  chip.textContent = '';
  chip.appendChild(input);
  input.focus();
  input.select();
  let done = false;
  const finish = async function (save) {
    if (done) return;
    done = true;
    const next = normalizeDictWord(input.value);
    if (save && next && next !== word) {
      await removeWordFromDocumentDictionary(word);
      await addWordToDocumentDictionary(next);
    }
    renderDocumentDictionaryTile();
  };
  input.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') { event.preventDefault(); finish(true); }
    else if (event.key === 'Escape') { event.preventDefault(); finish(false); }
  });
  input.addEventListener('blur', function () { finish(true); });
}

async function addDocumentDictionaryFromTile() {
  const input = $('doc-dict-input');
  if (!input) return;
  const value = input.value;
  if (!normalizeDictWord(value)) return;
  await addWordToDocumentDictionary(value);
  input.value = '';
  renderDocumentDictionaryTile();
  input.focus();
}

function openProofreadPanel(tab) {
  closeMenu();
  closeSlashMenu();
  closeSettingsDrawer();
  if (state.view !== 'editor') showView('editor');
  state.panelToc = true;
  persistPanelVisibility();
  applyPanels();
  if (tab === 'comments' || tab === 'corrections') state.proofTab = tab;
  setRightPanelTab('proof');
  if (state.proofTab === 'comments') {
    setProofTab('comments');
    return;
  }
  if (!state.proofAnalyzed || state.proofStale) runProofread();
  else setProofTab('corrections');
}

function closeProofContextMenu() {
  const menu = $('proof-context-menu');
  if (menu) {
    menu.classList.add('hidden');
    menu.innerHTML = '';
  }
}

function findProofMatchAtPoint(clientX, clientY) {
  if (state.rightPanelTab !== 'proof' || !state.proofAnalyzed || state.proofSource !== 'dom') return null;
  const visible = proofVisibleMatches();
  for (let i = visible.length - 1; i >= 0; i--) {
    const entry = visible[i];
    const range = rangeForMatch(entry.match);
    if (!range) continue;
    const rects = range.getClientRects();
    for (let j = 0; j < rects.length; j++) {
      const r = rects[j];
      if (clientX >= r.left - 2 && clientX <= r.right + 2 && clientY >= r.top - 2 && clientY <= r.bottom + 2) {
        return entry;
      }
    }
  }
  return null;
}

function openProofContextMenu(x, y, entry) {
  const menu = $('proof-context-menu');
  if (!menu || !entry) return;
  const match = entry.match;
  const index = entry.index;
  const isSpell = isSpellMatch(match);
  const word = state.proofText.slice(match.offset, match.offset + match.length).replace(/\n/g, ' ');
  state.contextWord = { match: match, word: word };
  const suggestions = (match.replacements || []).slice(0, 5).map(function (rep, ri) {
    return '<button type="button" class="pcm-suggestion' + (ri > 0 ? ' soft' : '') + '" data-pcm-action="replace" data-pcm-index="' + index + '" data-pcm-suggestion="' + ri + '">' + escapeHtml(rep) + '</button>';
  }).join('');
  menu.innerHTML =
    '<div class="pcm-head">' +
      '<span class="proof-badge' + (isSpell ? ' spell' : '') + '">' + (isSpell ? 'Orthographe' : 'Grammaire') + '</span>' +
      '<span class="proof-rule">' + escapeHtml(match.rule || '') + '</span>' +
    '</div>' +
    '<p class="pcm-word">' + escapeHtml(word) + '</p>' +
    wordStatsHtml(word) +
    '<p class="pcm-msg">' + escapeHtml(match.message || '') + '</p>' +
    (suggestions ? '<div class="pcm-suggestions">' + suggestions + '</div>' : '') +
    synonymsBlockFor(word) +
    '<div class="pcm-dict-row"><button type="button" class="pcm-suggestion soft" data-pcm-action="dictionary" data-pcm-dict-word="' + escapeHtml(word) + '">Dictionnaire : définitions, étymologie</button></div>' +
    '<div class="pcm-actions">' +
      (isSpell ? '<button type="button" data-pcm-action="add-dict" data-pcm-index="' + index + '">Ajouter au dictionnaire</button>' : '') +
      '<button type="button" data-pcm-action="ignore" data-pcm-index="' + index + '">Ignorer</button>' +
      '<span class="pcm-key">Clic droit</span>' +
    '</div>';
  menu.classList.remove('hidden');
  const margin = 8;
  const w = menu.offsetWidth || 268;
  const h = menu.offsetHeight || 180;
  const left = Math.min(window.innerWidth - w - margin, Math.max(margin, x));
  const top = Math.min(window.innerHeight - h - margin, Math.max(margin, y));
  menu.style.left = Math.round(left) + 'px';
  menu.style.top = Math.round(top) + 'px';
  hydrateSynonymBlock();
}

function findStatsHighlightAtPoint(clientX, clientY) {
  if (state.sourceMode || !state.statsHighlightRanges.length) return null;
  for (let i = 0; i < state.statsHighlightRanges.length; i++) {
    const range = state.statsHighlightRanges[i];
    if (!range) continue;
    const rects = range.getClientRects();
    for (let j = 0; j < rects.length; j++) {
      const r = rects[j];
      if (clientX >= r.left - 2 && clientX <= r.right + 2 && clientY >= r.top - 2 && clientY <= r.bottom + 2) {
        return { term: state.statsHighlightTerm, range: range };
      }
    }
  }
  return null;
}

function openStatsContextMenu(x, y, entry) {
  const menu = $('proof-context-menu');
  if (!menu || !entry) return;
  state.contextWord = null;
  menu.innerHTML =
    '<div class="pcm-head"><span class="proof-badge">Statistiques</span><span class="proof-rule">surlignage</span></div>' +
    '<p class="pcm-word">' + escapeHtml(entry.term) + '</p>' +
    '<p class="pcm-msg">Passage surligné depuis le panneau Statistiques.</p>' +
    '<div class="pcm-actions">' +
      '<button type="button" data-pcm-action="copy-stats">Copier le texte</button>' +
      '<button type="button" data-pcm-action="clear-stats">Effacer le surlignage</button>' +
      '<span class="pcm-key">Clic droit</span>' +
    '</div>';
  menu.classList.remove('hidden');
  const margin = 8;
  const w = menu.offsetWidth || 268;
  const h = menu.offsetHeight || 140;
  const left = Math.min(window.innerWidth - w - margin, Math.max(margin, x));
  const top = Math.min(window.innerHeight - h - margin, Math.max(margin, y));
  menu.style.left = Math.round(left) + 'px';
  menu.style.top = Math.round(top) + 'px';
}

function openHighlightContextMenuAt(x, y) {
  let entry = null;
  if (state.proofAnalyzed && state.proofSource === 'dom') {
    entry = findProofMatchAtPoint(x, y);
  }
  if (entry) {
    state.proofCurrentIndex = entry.index;
    renderProofPanel();
    applyProofHighlights();
    openProofContextMenu(x, y, entry);
    return true;
  }
  const statsEntry = findStatsHighlightAtPoint(x, y);
  if (statsEntry) {
    openStatsContextMenu(x, y, statsEntry);
    return true;
  }
  return false;
}

function handleProofContextMenu(event) {
  if (state.sourceMode) return;
  const opened = openHighlightContextMenuAt(event.clientX, event.clientY);
  if (opened) event.preventDefault();
  else closeProofContextMenu();
}

function openGenericContextMenu(x, y, target) {
  const menu = $('proof-context-menu');
  if (!menu) return;
  let wordInfo = null;
  if (state.view === 'editor' && !state.sourceMode && target && target.closest && target.closest('#editor-surface')) {
    wordInfo = wordAtPoint(x, y);
  }
  state.contextWord = wordInfo;
  let linkInfo = null;
  if (state.view === 'editor' && !state.sourceMode && target && target.closest) {
    const surface = $('editor-surface');
    const anchor = target.closest('a[href]');
    if (anchor && surface && surface.contains(anchor)) linkInfo = anchor;
  }
  state.contextLink = linkInfo;
  let selectedText = '';
  state.contextRange = null;
  if (state.view === 'editor' && !state.sourceMode && target && target.closest && target.closest('#editor-surface')) {
    try {
      const sel = window.getSelection();
      if (sel) {
        selectedText = String(sel.toString() || '').trim();
        if (selectedText && sel.rangeCount && !sel.isCollapsed) {
          const r = sel.getRangeAt(0).cloneRange();
          const surface = $('editor-surface');
          if (surface && surface.contains(r.commonAncestorContainer)) state.contextRange = r;
        }
      }
    } catch (e) { /* ignore */ }
  }
  state.currentCommentTarget = selectedText || null;
  const commentMode = state.rightPanelTab === 'proof' && state.proofTab === 'comments';
  const commentRow = selectedText ? '<div class="pcm-comment-row"><button type="button" class="pcm-suggestion soft" data-pcm-action="add-comment">Commenter la sélection</button></div>' : '';
  let menuHtml = '<div class="pcm-head"><span class="proof-badge">Menu</span></div>';
  if (commentMode && commentRow) menuHtml += commentRow;
  if (wordInfo) menuHtml += '<p class="pcm-word">' + escapeHtml(wordInfo.word) + '</p>' + wordStatsHtml(wordInfo.word);
  if (!commentMode && selectedText) {
    menuHtml += '<div class="pcm-format-row">' +
      '<button type="button" data-pcm-action="fmt-bold"><strong>G</strong> Gras</button>' +
      '<button type="button" data-pcm-action="fmt-italic"><em>I</em> Italique</button>' +
      '<button type="button" data-pcm-action="fmt-link">? Lien</button>' +
    '</div>';
  }
  if (!commentMode && linkInfo) {
    menuHtml += '<div class="pcm-format-row">' +
      '<button type="button" data-pcm-action="open-link">Ouvrir le lien</button>' +
      '<button type="button" data-pcm-action="edit-link">Modifier le lien.</button>' +
    '</div>';
  }
  if (!commentMode && target && target.closest && target.closest('#editor-surface')) {
    menuHtml += '<div class="pcm-format-row">' +
      '<button type="button" data-pcm-action="insert-link">Insérer lien</button>' +
      '<button type="button" data-pcm-action="insert-image">Image</button>' +
      '<button type="button" data-pcm-action="insert-table">Tableau</button>' +
    '</div>';
  }
  if (!commentMode && commentRow) menuHtml += commentRow;
  if (wordInfo) menuHtml += synonymsBlockFor(wordInfo.word);
  if (wordInfo) menuHtml += '<div class="pcm-dict-row"><button type="button" class="pcm-suggestion soft" data-pcm-action="dictionary" data-pcm-dict-word="' + escapeHtml(wordInfo.word) + '">Dictionnaire : définitions, étymologie</button></div>';
  menuHtml += '<div class="pcm-generic-actions">' +
      '<button type="button" data-pcm-action="cut">Couper <span>Ctrl X</span></button>' +
      '<button type="button" data-pcm-action="copy">Copier <span>Ctrl C</span></button>' +
      '<button type="button" data-pcm-action="paste">Coller <span>Ctrl V</span></button>' +
      '<button type="button" data-pcm-action="select-all">Tout sélectionner <span>Ctrl A</span></button>' +
    '</div>';
  menu.innerHTML = menuHtml;
  menu.classList.remove('hidden');
  const margin = 8;
  const w = menu.offsetWidth || 220;
  const h = menu.offsetHeight || 160;
  const left = Math.min(window.innerWidth - w - margin, Math.max(margin, x));
  const top = Math.min(window.innerHeight - h - margin, Math.max(margin, y));
  menu.style.left = Math.round(left) + 'px';
  menu.style.top = Math.round(top) + 'px';
  if (wordInfo) hydrateSynonymBlock();
}

function applySelectionFormat(command) {
  const surface = $('editor-surface');
  if (!surface) return;
  let range = null;
  try {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && !sel.isCollapsed
        && surface.contains(sel.anchorNode) && surface.contains(sel.focusNode)) {
      range = sel.getRangeAt(0).cloneRange();
    }
  } catch (e) { range = null; }
  if (!range && state.contextRange) {
    try { range = state.contextRange.cloneRange(); } catch (e) { range = null; }
  }
  if (!range || range.collapsed || !surface.contains(range.commonAncestorContainer)) return;
  const tag = command === 'italic' ? 'em' : 'strong';
  try {
    let ancestor = range.commonAncestorContainer;
    if (ancestor.nodeType === 3) ancestor = ancestor.parentNode;
    const existing = ancestor && ancestor.closest ? ancestor.closest(tag) : null;
    if (existing && surface.contains(existing)) {
      // Deja formate : retirer la balise.
      const parent = existing.parentNode;
      while (existing.firstChild) parent.insertBefore(existing.firstChild, existing);
      parent.removeChild(existing);
      if (parent.normalize) parent.normalize();
    } else {
      const fragment = range.extractContents();
      const el = document.createElement(tag);
      el.appendChild(fragment);
      range.insertNode(el);
      const nextRange = document.createRange();
      nextRange.selectNodeContents(el);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(nextRange);
      state.contextRange = nextRange.cloneRange();
    }
    updateToc();
    updateSubline();
    markDirty();
    invalidateProof();
  } catch (e) { /* selection non formatable */ }
}

function runContextEditAction(action) {
  const active = document.activeElement;
  try {
    if (action === 'cut') {
      document.execCommand('cut');
    } else if (action === 'copy') {
      document.execCommand('copy');
    } else if (action === 'paste') {
      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        navigator.clipboard.readText().then(function (text) {
          if (!text) return;
          const el = document.activeElement;
          if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) {
            const start = typeof el.selectionStart === 'number' ? el.selectionStart : 0;
            const end = typeof el.selectionEnd === 'number' ? el.selectionEnd : start;
            el.setRangeText(text, start, end, 'end');
            el.dispatchEvent(new Event('input', { bubbles: true }));
          } else if (el && el.isContentEditable) {
            el.focus();
            document.execCommand('insertText', false, text);
          }
        }).catch(function () { /* presse-papiers refuse */ });
      }
    } else if (action === 'select-all') {
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
        active.select();
      } else {
        document.execCommand('selectAll');
      }
    }
  } catch (e) { /* ignore */ }
}

function scrollToProofMatch(index) {
  state.proofCurrentIndex = index;
  renderProofPanel();
  applyProofHighlights();
  const match = state.proofMatches[index];
  if (!match || state.proofSource !== 'dom') return;
  const range = rangeForMatch(match);
  if (!range) return;
  try {
    const rect = range.getBoundingClientRect();
    const scroller = $('editor-scroll');
    if (!scroller) return;
    const sr = scroller.getBoundingClientRect();
    if (rect.top < sr.top + 70 || rect.bottom > sr.bottom - 90) {
      scroller.scrollTop += rect.top - sr.top - sr.height / 2;
    }
  } catch (e) { /* position ignoree */ }
}

function ignoreProofMatch(index) {
  state.proofIgnored.add(index);
  if (state.proofCurrentIndex === index) state.proofCurrentIndex = -1;
  renderProofPanel();
  applyProofHighlights();
}

function ignoreAllProofMatches() {
  state.proofMatches.forEach(function (match, index) { state.proofIgnored.add(index); });
  state.proofCurrentIndex = -1;
  renderProofPanel();
  applyProofHighlights();
}

function replaceProofMatchInDom(match, replacement) {
  if (state.proofSource === 'raw') {
    const src = $('source-editor');
    src.value = src.value.slice(0, match.offset) + replacement + src.value.slice(match.offset + match.length);
    resizeSourceEditor();
    return true;
  }
  const range = rangeForMatch(match);
  if (!range) return false;
  try {
    range.deleteContents();
    range.insertNode(document.createTextNode(replacement));
    if (range.startContainer && range.startContainer.normalize) {
      const parent = range.startContainer.nodeType === 3 ? range.startContainer.parentNode : range.startContainer;
      if (parent && parent.normalize) parent.normalize();
    }
    return true;
  } catch (e) {
    return false;
  }
}

function applyProofReplacement(index, suggestionIndex) {
  const match = state.proofMatches[index];
  if (!match || !match.replacements || match.replacements[suggestionIndex] == null) return;
  const replacement = String(match.replacements[suggestionIndex]);
  const ok = replaceProofMatchInDom(match, replacement);
  if (!ok) return;
  updateToc();
  updateSubline();
  markDirty();
  state.proofAnalyzed = false;
  state.proofMatches = [];
  state.proofIgnored = new Set();
  state.proofCurrentIndex = -1;
  state.proofStale = false;
  runProofread();
}

function applyAllProofFixes() {
  const entries = proofVisibleMatches().filter(function (entry) {
    return entry.match.replacements && entry.match.replacements.length;
  });
  if (!entries.length) return;
  // Une seule correction par passage : ignore les propositions qui se chevauchent.
  const sorted = entries.slice().sort(function (a, b) {
    if (a.match.offset !== b.match.offset) return a.match.offset - b.match.offset;
    return a.index - b.index;
  });
  const chosen = [];
  sorted.forEach(function (entry) {
    if (!chosen.length) { chosen.push(entry); return; }
    const prev = chosen[chosen.length - 1];
    const prevEnd = prev.match.offset + prev.match.length;
    const gap = entry.match.offset - prevEnd;
    if (gap <= 3) {
      // Propositions voisines ou chevauchantes (ex. « au » + « milieux ») :
      // on garde la plus précise (la plus longue) pour ne pas produire un mélange faux.
      if (entry.match.length > prev.match.length) chosen[chosen.length - 1] = entry;
      return;
    }
    chosen.push(entry);
  });
  chosen.sort(function (a, b) { return b.match.offset - a.match.offset; });
  entries.length = 0;
  chosen.forEach(function (entry) { entries.push(entry); });
  let applied = 0;
  entries.forEach(function (entry) {
    const replacement = String(entry.match.replacements[0]);
    if (state.proofSource === 'raw') {
      const src = $('source-editor');
      src.value = src.value.slice(0, entry.match.offset) + replacement + src.value.slice(entry.match.offset + entry.match.length);
    } else {
      if (replaceProofMatchInDom(entry.match, replacement)) applied += 1;
    }
  });
  if (state.proofSource === 'raw') resizeSourceEditor();
  updateToc();
  updateSubline();
  markDirty();
  state.proofAnalyzed = false;
  state.proofMatches = [];
  state.proofIgnored = new Set();
  state.proofCurrentIndex = -1;
  state.proofStale = false;
  runProofread();
}

// ------------------------------------------------------------
// Prédiction de mots pendant la frappe (complétion + mot suivant)
// ------------------------------------------------------------

let dictionaryPromise = null;
let synonymsData = null;
let synonymsPromise = null;

function ensureSynonyms() {
  if (synonymsData) return Promise.resolve(synonymsData);
  if (!synonymsPromise) {
    synonymsPromise = import('./synonyms.js?v=8.0.3i').then(function (mod) {
      try {
        synonymsData = JSON.parse(mod.SYNONYMS_TEXT || '{}');
      } catch (e) {
        synonymsData = {};
      }
      return synonymsData;
    }).catch(function () {
      synonymsPromise = null;
      synonymsData = {};
      return synonymsData;
    });
  }
  return synonymsPromise;
}

function getSynonymsFor(word) {
  if (!synonymsData) return [];
  const key = normalizeDictWord(word);
  if (!key) return [];
  const raw = synonymsData[key];
  if (!raw || typeof raw !== 'string') return [];
  return raw.split('|').filter(Boolean).slice(0, 12);
}

// ------------------------------------------------------------
// Dictionnaire hors ligne : definitions et etymologie (Littre),
// synonymes, famille de mots et mots proches (paronymes).
// ------------------------------------------------------------

let lexiqueData = null;
let lexiquePromise = null;
let lexiqueIndexCache = null;

function ensureLexique() {
  if (lexiqueData) return Promise.resolve(lexiqueData);
  if (!lexiquePromise) {
    lexiquePromise = import('./lexique.js?v=8.0.3i').then(function (mod) {
      try {
        lexiqueData = JSON.parse(mod.LEXIQUE_TEXT || '{}');
      } catch (e) {
        lexiqueData = {};
      }
      lexiqueIndexCache = null;
      return lexiqueData;
    }).catch(function () {
      lexiquePromise = null;
      lexiqueData = {};
      return lexiqueData;
    });
  }
  return lexiquePromise;
}

function lexiqueIndex() {
  if (!lexiqueData) return { keys: [], norm: {} };
  if (!lexiqueIndexCache) {
    const keys = Object.keys(lexiqueData).sort(function (a, b) { return a.localeCompare(b, 'fr'); });
    const norm = {};
    keys.forEach(function (word) {
      const n = normalizeText(word);
      if (n && !norm[n]) norm[n] = word;
    });
    lexiqueIndexCache = { keys: keys, norm: norm };
  }
  return lexiqueIndexCache;
}

function dictionarySearchWord(value) {
  return normalizeDictWord(value);
}

function resolveLexiqueKey(word) {
  if (!lexiqueData || !word) return '';
  if (lexiqueData[word]) return word;
  const idx = lexiqueIndex();
  return idx.norm[normalizeText(word)] || '';
}

function dictionarySuggestionWords(key, limit) {
  if (!lexiqueData || !key) return [];
  const idx = lexiqueIndex();
  const q = normalizeText(key);
  const starts = [];
  const contains = [];
  for (let i = 0; i < idx.keys.length; i++) {
    const w = idx.keys[i];
    const n = normalizeText(w);
    if (n.indexOf(q) === 0) starts.push(w);
    else if (q.length >= 3 && n.indexOf(q) !== -1) contains.push(w);
    if (starts.length >= (limit || 12)) break;
  }
  return starts.concat(contains).slice(0, limit || 12);
}

function dictionaryChipsHtml(list) {
  return list.map(function (word) {
    return '<button type="button" class="dict-chip" data-dict-word="' + escapeHtml(word) + '">' + escapeHtml(word) + '</button>';
  }).join('');
}

function dictionarySectionHtml(title, body) {
  return '<div class="dict-section">' +
    '<div class="dict-section-title">' + title + '</div>' +
    body +
  '</div>';
}

function renderDictionaryEntry(word) {
  const host = document.getElementById('dict-content');
  if (!host) return;
  const key = dictionarySearchWord(word);
  if (!key) {
    host.innerHTML = '<p class="stats-empty">Saisissez un mot pour afficher sa définition, son étymologie, ses synonymes, sa famille et des mots proches.</p>';
    return;
  }
  if (!lexiqueData || !synonymsData) {
    const pending = [];
    if (!lexiqueData) pending.push(ensureLexique());
    if (!synonymsData) pending.push(ensureSynonyms());
    host.innerHTML = '<p class="stats-empty">Chargement du dictionnaire…</p>';
    Promise.all(pending).then(function () {
      const input = document.getElementById('dict-input');
      if (input && dictionarySearchWord(input.value) === key) renderDictionaryEntry(key);
    });
    return;
  }
  const resolved = resolveLexiqueKey(key);
  const entry = resolved ? lexiqueData[resolved] : null;
  const displayWord = resolved || key;
  const syns = getSynonymsFor(displayWord);
  const family = entry && Array.isArray(entry.f) ? entry.f : [];
  const paronyms = entry && Array.isArray(entry.p) ? entry.p : [];
  let html = '<div class="dict-word">' + escapeHtml(displayWord) + '</div>';
  if (entry) {
    html += dictionarySectionHtml(
      'Définition <span>(Littré)</span>',
      entry.d ? '<p class="dict-def">' + escapeHtml(entry.d) + '</p>' : '<p class="stats-empty">Aucune définition disponible.</p>'
    );
    if (entry.e) {
      html += dictionarySectionHtml(
        'Étymologie <span>(Littré)</span>',
        '<p class="dict-etymology">' + escapeHtml(entry.e) + '</p>'
      );
    }
    html += dictionarySectionHtml(
      'Synonymes',
      syns.length ? '<div class="dict-chips">' + dictionaryChipsHtml(syns) + '</div>' : '<p class="stats-empty">Aucun synonyme connu.</p>'
    );
    if (family.length) {
      html += dictionarySectionHtml(
        'Famille / dérivés',
        '<div class="dict-chips">' + dictionaryChipsHtml(family) + '</div>'
      );
    }
    if (paronyms.length) {
      html += dictionarySectionHtml(
        'Mots proches / paronymes',
        '<div class="dict-chips">' + dictionaryChipsHtml(paronyms) + '</div>'
      );
    }
  } else {
    const hasLexique = lexiqueIndex().keys.length > 0;
    html += hasLexique
      ? '<p class="stats-empty">Aucune entrée pour « ' + escapeHtml(key) + ' » dans le lexique local (12 000 mots courants).</p>'
      : '<p class="stats-empty">Le lexique local n\'a pas pu être chargé.</p>';
    if (syns.length) {
      html += dictionarySectionHtml(
        'Synonymes',
        '<div class="dict-chips">' + dictionaryChipsHtml(syns) + '</div>'
      );
    }
    const suggestions = dictionarySuggestionWords(key, 12);
    if (suggestions.length) {
      html += dictionarySectionHtml(
        'Mots proches dans le lexique',
        '<div class="dict-chips">' + dictionaryChipsHtml(suggestions) + '</div>'
      );
    }
  }
  host.innerHTML = html;
}

function openDictionaryModal(initialWord) {
  openProofDictionaryTile(initialWord);
}

function openProofDictionaryTile(initialWord) {
  showRightPanel('proof');
  const tile = $('proof-dictionary-tile');
  const docTile = $('proof-doc-dict-tile');
  if (docTile) docTile.classList.add('hidden');
  if (tile) tile.classList.remove('hidden');
  ensureLexique();
  ensureSynonyms();
  const input = $('dict-input');
  if (input) {
    if (initialWord != null && String(initialWord).trim()) {
      input.value = initialWord;
      renderDictionaryEntry(initialWord);
    } else {
      renderDictionaryEntry(input.value || '');
    }
  }
  setTimeout(function () {
    if (!input) return;
    input.focus();
    if (input.value) input.select();
  }, 30);
}

function closeProofDictionaryTile() {
  const tile = $('proof-dictionary-tile');
  if (tile) tile.classList.add('hidden');
}

function renderSynonymChips(key) {
  const syns = getSynonymsFor(key);
  return syns.map(function (syn) {
    return '<button type="button" class="pcm-synonym" data-pcm-action="synonym" data-pcm-word="' + escapeHtml(syn) + '">' + escapeHtml(syn) + '</button>';
  }).join('');
}

function synonymsBlockFor(word) {
  const key = normalizeDictWord(word);
  if (!key) return '';
  if (synonymsData && !getSynonymsFor(key).length) return '';
  return '<div class="pcm-syn-block" id="pcm-syn-block" data-syn-word="' + escapeHtml(key) + '">' +
    '<div class="pcm-syn-title">Synonymes</div>' +
    '<div class="pcm-synonyms" id="pcm-synonyms">' +
    (synonymsData ? renderSynonymChips(key) : '<span class="pcm-syn-loading">Chargement…</span>') +
    '</div></div>';
}

function wordStatsHtml(word) {
  const clean = String(word || '').trim();
  if (!clean) return '';
  const surface = $('editor-surface');
  const plain = surface ? Array.from(surface.children).map(function (b) { return b.textContent || ''; }).join(' ') : '';
  const count = countWordOccurrences(clean, plain);
  const letters = clean.replace(/[^\p{L}]/gu, '').length;
  const occurrences = count + ' occurrence' + (count > 1 ? 's' : '');
  const repetitions = count > 1 ? ' · ' + (count - 1) + ' répétition' + ((count - 1) > 1 ? 's' : '') : '';
  return '<div class="pcm-stat"><span><strong>' + occurrences + '</strong>' + repetitions + ' dans le document</span>' +
    '<span class="pcm-stat-len">' + letters + ' lettre' + (letters > 1 ? 's' : '') + '</span></div>';
}

function hydrateSynonymBlock() {
  const menu = $('proof-context-menu');
  if (!menu || menu.classList.contains('hidden')) return;
  const block = menu.querySelector('#pcm-syn-block');
  if (!block) return;
  const key = block.getAttribute('data-syn-word');
  if (synonymsData) {
    const html = renderSynonymChips(key);
    if (!html) block.remove();
    else {
      const host = block.querySelector('.pcm-synonyms');
      if (host) host.innerHTML = html;
    }
    return;
  }
  ensureSynonyms().then(function () {
    const current = $('proof-context-menu');
    if (!current || current.classList.contains('hidden')) return;
    const b = current.querySelector('#pcm-syn-block');
    if (!b || b.getAttribute('data-syn-word') !== key) return;
    const html = renderSynonymChips(key);
    if (!html) { b.remove(); return; }
    const host = b.querySelector('.pcm-synonyms');
    if (host) host.innerHTML = html;
  });
}

function wordAtPoint(clientX, clientY) {
  let range = null;
  if (document.caretRangeFromPoint) {
    range = document.caretRangeFromPoint(clientX, clientY);
  } else if (document.caretPositionFromPoint) {
    const pos = document.caretPositionFromPoint(clientX, clientY);
    if (pos && pos.offsetNode) {
      range = document.createRange();
      range.setStart(pos.offsetNode, pos.offset);
    }
  }
  if (!range) return null;
  const node = range.startContainer;
  if (!node || node.nodeType !== 3) return null;
  const surface = $('editor-surface');
  if (!surface || !surface.contains(node)) return null;
  const text = node.nodeValue || '';
  const isWordChar = function (ch) { return /[A-Za-zÀ-ÖØ-öø-ÿŒœ0-9'’-]/.test(ch || ''); };
  let idx = Math.max(0, Math.min(text.length, range.startOffset));
  if (idx >= text.length) idx = text.length - 1;
  if (idx < 0 || !isWordChar(text[idx])) {
    if (idx > 0 && isWordChar(text[idx - 1])) idx -= 1;
    else return null;
  }
  let start = idx;
  let end = idx + 1;
  while (start > 0 && isWordChar(text[start - 1])) start -= 1;
  while (end < text.length && isWordChar(text[end])) end += 1;
  let word = text.slice(start, end);
  const trimmed = word.replace(/^[’'-]+|[’'-]+$/g, '');
  if (!trimmed) return null;
  if (trimmed !== word) {
    start += word.indexOf(trimmed);
    end = start + trimmed.length;
    word = trimmed;
  }
  return { word: word, node: node, start: start, end: end, match: null };
}

function replaceContextWord(replacement) {
  const ctx = state.contextWord;
  if (!ctx || !replacement) return false;
  if (ctx.match) {
    const ok = replaceProofMatchInDom(ctx.match, replacement);
    if (!ok) return false;
  } else if (ctx.node && ctx.node.isConnected && ctx.node.nodeType === 3) {
    const text = ctx.node.nodeValue || '';
    if (ctx.start < 0 || ctx.end > text.length) return false;
    ctx.node.nodeValue = text.slice(0, ctx.start) + replacement + text.slice(ctx.end);
  } else {
    return false;
  }
  updateToc();
  updateSubline();
  scheduleStatsUpdate();
  markDirty();
  invalidateProof();
  return true;
}

function ensureDictionary() {
  if (isDictionaryLoaded()) return Promise.resolve();
  if (!dictionaryPromise) {
    dictionaryPromise = import('./dictionary.js?v=8.0.3i').then(function (mod) {
      const words = String(mod.DICTIONARY_TEXT || '').split('\n');
      const frequent = String(mod.FREQUENT_TEXT || '').split('\n');
      setDictionary(words, frequent);
    }).catch(function () {
      dictionaryPromise = null;
    });
  }
  return dictionaryPromise;
}

function renderPredictionBar() {
  const bar = $('prediction-bar');
  if (!bar) return;
  if (!state.prediction.items.length) {
    bar.classList.add('hidden');
    return;
  }
  const label = state.prediction.context && state.prediction.context.kind === 'next' ? 'Mot suivant' : 'Prédiction';
  bar.innerHTML = '<span class="prediction-label">' + escapeHtml(label) + '</span>' +
    state.prediction.items.map(function (word, index) {
      return '<button type="button" class="prediction-item' + (index === state.prediction.index ? ' is-selected' : '') + '" data-prediction-index="' + index + '" role="option" aria-selected="' + (index === state.prediction.index ? 'true' : 'false') + '">' + escapeHtml(word) + '</button>';
    }).join('') +
    '<span class="prediction-key">Espace valider · Tab ignorer</span>';
  bar.classList.remove('hidden');
}

function positionPredictionBar(range) {
  const bar = $('prediction-bar');
  if (!bar || bar.classList.contains('hidden')) return;
  let rect = null;
  try {
    const r = range.getBoundingClientRect();
    if (r && (r.width || r.height || r.top || r.left)) rect = r;
  } catch (e) { /* ignore */ }
  if (!rect) {
    try {
      const sel = window.getSelection();
      if (sel && sel.rangeCount) {
        const r2 = sel.getRangeAt(0).getBoundingClientRect();
        if (r2 && (r2.width || r2.height || r2.top || r2.left)) rect = r2;
      }
    } catch (e) { /* ignore */ }
  }
  if (!rect) return;
  const margin = 8;
  const w = bar.offsetWidth || 240;
  const h = bar.offsetHeight || 34;
  let left = Math.min(window.innerWidth - w - margin, Math.max(margin, rect.left));
  let top = rect.bottom + 8;
  if (top + h > window.innerHeight - margin) top = Math.max(margin, rect.top - h - 8);
  bar.style.left = Math.round(left) + 'px';
  bar.style.top = Math.round(top) + 'px';
}

function hidePredictionBar() {
  state.prediction.items = [];
  state.prediction.index = 0;
  state.prediction.context = null;
  const bar = $('prediction-bar');
  if (bar) {
    bar.classList.add('hidden');
    bar.innerHTML = '';
  }
}

function updatePredictionBar() {
  if (!state.settings.prediction || state.sourceMode || state.prediction.suppress || state.slashOpen) {
    hidePredictionBar();
    return;
  }
  if (!$('modal-overlay').classList.contains('hidden') || !$('palette-overlay').classList.contains('hidden') || !$('main-menu').classList.contains('hidden')) {
    hidePredictionBar();
    return;
  }
  const surface = $('editor-surface');
  const sel = window.getSelection();
  if (!surface || !sel || !sel.rangeCount || !sel.isCollapsed) { hidePredictionBar(); return; }
  const node = sel.anchorNode;
  if (!node || !surface.contains(node)) { hidePredictionBar(); return; }
  const el = node.nodeType === 3 ? node.parentNode : node;
  const block = el && el.closest ? el.closest('.blk') : null;
  if (!block || !surface.contains(block) || block.getAttribute('data-type') === 'hr' || block.getAttribute('data-type') === 'image' || block.getAttribute('data-type') === 'table') { hidePredictionBar(); return; }
  const range = document.createRange();
  range.selectNodeContents(block);
  try { range.setEnd(sel.focusNode, sel.focusOffset); } catch (e) { hidePredictionBar(); return; }
  const before = range.toString();
  const ctx = currentWordContext(before);
  if (ctx.kind === 'none') { hidePredictionBar(); return; }
  if (!isDictionaryLoaded()) {
    hidePredictionBar();
    ensureDictionary().then(function () {
      if (state.settings.prediction && state.view === 'editor' && !state.sourceMode) updatePredictionBar();
    });
    return;
  }
  if (ctx.kind === 'completion' && isDictionaryWord(ctx.prefix)) {
    // Mot deja complet : pas de proposition de completion, l'espace reste normal.
    hidePredictionBar();
    return;
  }
  const items = ctx.kind === 'completion'
    ? predictCompletions(ctx.prefix, 3, state.docDictionary)
    : predictNextWords(ctx.previous, 3);
  if (!items.length) { hidePredictionBar(); return; }
  state.prediction.items = items;
  state.prediction.context = ctx;
  state.prediction.index = 0;
  renderPredictionBar();
  positionPredictionBar(range);
}

function acceptPrediction(index, addSpace) {
  const items = state.prediction.items;
  const ctx = state.prediction.context;
  const chosen = items[typeof index === 'number' ? index : state.prediction.index];
  if (!chosen || !ctx) return;
  let toInsert = '';
  if (ctx.kind === 'completion') {
    if (chosen.toLocaleLowerCase('fr-FR').indexOf(ctx.prefix.toLocaleLowerCase('fr-FR')) !== 0) return;
    toInsert = chosen.slice(ctx.prefix.length) + (addSpace ? ' ' : '');
    if (!toInsert || toInsert === ' ') { hidePredictionBar(); return; }
  } else if (ctx.kind === 'next') {
    toInsert = chosen + ' ';
  } else {
    return;
  }
  state.prediction.suppress = true;
  hidePredictionBar();
  try {
    document.execCommand('insertText', false, toInsert);
  } catch (e) {
    const sel = window.getSelection();
    if (sel && sel.rangeCount) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(document.createTextNode(toInsert));
      range.collapse(false);
    }
  }
  setTimeout(function () { state.prediction.suppress = false; }, 0);
}

async function togglePrediction() {
  await saveSetting('prediction', !state.settings.prediction);
  applySettings();
  if (!state.settings.prediction) hidePredictionBar();
  else {
    ensureDictionary().then(function () { updatePredictionBar(); });
  }
}

function currentScrollPercent() {
  const scroller = state.view === 'reading' ? $('reading-scroll') : $('editor-scroll');
  if (!scroller) return 0;
  const max = scroller.scrollHeight - scroller.clientHeight;
  if (max <= 0) return 100;
  return Math.max(0, Math.min(100, Math.round(scroller.scrollTop / max * 100)));
}

function updateEditorProgress() {
  const bar = $('toc-progress-bar');
  const wordsEl = $('toc-progress-text');
  if (!bar) return;
  const pct = currentScrollPercent();
  bar.style.width = pct + '%';
  if (wordsEl) {
    const words = state.current ? wordCountOfDoc(state.current) : 0;
    wordsEl.textContent = words + ' mot' + (words > 1 ? 's' : '') + ' · ' + pct + ' %';
  }
}

function setSaveLabel(text, mode) {
  const el = $('save-state');
  if (!el) return;
  el.classList.remove('is-dirty', 'is-saving');
  if (mode === 'dirty') el.classList.add('is-dirty');
  if (mode === 'saving') el.classList.add('is-saving');
  const label = el.querySelector('.label');
  if (label) label.textContent = text;
}

function markDirty() {
  if (state.readOnlyDoc) return;
  state.dirty = true;
  setSaveLabel('Modifié.', 'dirty');
  if (state.settings.autosave) scheduleSave();
}

function scheduleSave() {
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(function () { saveCurrent(); }, 420);
}

async function saveCurrent() {
  if (!state.current || state.saving || state.readOnlyDoc) return;
  clearTimeout(state.saveTimer);
  state.saveTimer = null;
  const titleEl = $('doc-title');
  const title = (titleEl.textContent || '').replace(/\s+/g, ' ').trim() || 'Sans titre';
  const markdown = currentMarkdown();
  const doc = state.current;
  if (!state.dirty && doc.title === title && doc.markdown === markdown) {
    setSaveLabel('Enregistré · ' + formatTime(doc.updatedAt), 'idle');
    return;
  }
  state.saving = true;
  setSaveLabel('Enregistrement…', 'saving');
  try {
    doc.title = title;
    doc.markdown = markdown;
    doc.updatedAt = Date.now();
    const saved = await storage.saveDoc(doc);
    if (state.current && state.current.id === doc.id) {
      state.current.updatedAt = saved.updatedAt;
      state.current.createdAt = saved.createdAt;
    }
    state.dirty = false;
    document.title = title + ' — ScribeMD 8';
    await storage.setSetting('last_doc_id', doc.id);
    await maybeAutoSnapshot(state.current);
    await refreshDocs();
    updateSubline();
    updateToc();
    setSaveLabel('Enregistré · ' + formatTime(saved.updatedAt), 'idle');
  } catch (error) {
    console.error('Sauvegarde impossible', error);
    setSaveLabel('Erreur de sauvegarde', 'dirty');
  } finally {
    state.saving = false;
  }
}

async function flushSave() {
  if (state.saveTimer) {
    clearTimeout(state.saveTimer);
    state.saveTimer = null;
  }
  if (state.dirty) await saveCurrent();
}

async function openDoc(id, options) {
  const opts = options || {};
  if (!opts.skipSave) await flushSave();
  const doc = await storage.loadDoc(id);
  if (!doc) return;
  state.current = doc;
  state.docDictionary = await loadDocDictionary(doc.id);
  state.docHistory = await loadDocHistory(doc.id);
  state.docComments = await loadDocComments(doc.id);
  state.currentCommentId = '';
  state.dirty = false;
  state.trashView = false;
  const readOnly = Boolean(opts.readOnly);
  state.readOnlyDoc = readOnly;
  showView('editor');
  renderDoc(doc);
  const surfaceEl = $('editor-surface');
  const titleEl = $('doc-title');
  const bannerEl = $('readonly-banner');
  if (surfaceEl) surfaceEl.setAttribute('contenteditable', readOnly ? 'false' : 'true');
  if (titleEl) titleEl.setAttribute('contenteditable', readOnly ? 'false' : 'true');
  if (bannerEl) bannerEl.classList.toggle('hidden', !readOnly);
  const footEl = $('foot-status');
  if (readOnly) {
    setSaveLabel('Lecture seule (corbeille)', 'idle');
    if (footEl) footEl.textContent = 'Lecture seule · corbeille';
  } else {
    if (footEl) footEl.textContent = 'Local · sauvegarde automatique';
    await storage.setSetting('last_doc_id', doc.id);
  }
  if (opts.focus && !readOnly) {
    const target = firstEditableBlock();
    if (target) focusBlock(target, 'start');
  }
}

async function newDocument() {
  await flushSave();
  const doc = await createDocRecord('Brouillon sans titre', '');
  await openDoc(doc.id, { skipSave: true });
  const titleEl = $('doc-title');
  if (titleEl) {
    titleEl.focus();
    try {
      const range = document.createRange();
      range.selectNodeContents(titleEl);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    } catch (e) { /* ignore */ }
  }
  closeMenu();
}

// ------------------------------------------------------------
// Markdown vivant dans l'editeur
// ------------------------------------------------------------

const INLINE_MD_RE = /\*\*[^*]+\*\*|__[^_]+__|\*[^*\s][^*]*\*|_[^_\s][^_]*_|~~[^~]+~~|`[^`]+`|!?\[[^\]]*\]\((?:https?:\/\/|mailto:|doc:|img:)[^\s)]+\)/;

function autoFormatInline(block) {
  if (!block || block.dataset.type === 'hr' || block.dataset.type === 'image' || block.dataset.type === 'table') return;
  if (!caretAtEnd(block)) return;
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let lastText = null;
  let node = walker.nextNode();
  while (node) {
    if (node.nodeValue && node.nodeValue.length) lastText = node;
    node = walker.nextNode();
  }
  if (!lastText) return;
  const text = lastText.nodeValue;
  if (!INLINE_MD_RE.test(text)) return;
  const html = renderInline(text);
  if (html === escapeHtml(text)) return;
  const template = document.createElement('template');
  template.innerHTML = html;
  const parent = lastText.parentNode;
  if (!parent) return;
  const nextSibling = lastText.nextSibling;
  parent.replaceChild(template.content, lastText);
  const trailing = document.createTextNode('\u200b');
  parent.insertBefore(trailing, nextSibling);
  const range = document.createRange();
  range.setStart(trailing, 1);
  range.collapse(true);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  hydrateImages(block);
}

function createBlockAfter(block, type) {
  const el = document.createElement('div');
  el.className = 'blk' + (type === 'li' ? ' md-li' : (type === 'oli' ? ' md-oli' : ''));
  el.setAttribute('data-type', type || 'p');
  el.setAttribute('contenteditable', 'true');
  el.innerHTML = '';
  block.insertAdjacentElement('afterend', el);
  focusBlock(el, 'start');
  updateToc();
  markDirty();
  return el;
}

function insertSoftLineBreak(block) {
  if (!block) return;
  const surface = $('editor-surface');
  let range = null;
  try {
    const sel = window.getSelection();
    if (sel && sel.rangeCount) {
      const candidate = sel.getRangeAt(0).cloneRange();
      if (surface && surface.contains(candidate.commonAncestorContainer) && block.contains(candidate.commonAncestorContainer)) {
        range = candidate;
      }
    }
  } catch (e) { range = null; }
  if (!range) {
    range = document.createRange();
    range.selectNodeContents(block);
    range.collapse(false);
  }
  range.deleteContents();
  const br = document.createElement('br');
  range.insertNode(br);
  const tail = document.createTextNode('\u200b');
  if (br.parentNode) br.parentNode.insertBefore(tail, br.nextSibling);
  const after = document.createRange();
  after.setStart(tail, 1);
  after.collapse(true);
  const sel = window.getSelection();
  if (sel) { sel.removeAllRanges(); sel.addRange(after); }
  clearRepeatHighlight(false);
  invalidateProof();
  scheduleStatsUpdate();
  updateToc();
  markDirty();
  updateSubline();
}

function caretRangeInBlock(block) {
  if (!block) return null;
  try {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return null;
    const range = sel.getRangeAt(0).cloneRange();
    if (block.contains(range.commonAncestorContainer)) return range;
  } catch (e) { /* ignore */ }
  return null;
}

function stripTrailingSoftBreaks(block) {
  let node = block.lastChild;
  while (node) {
    if (node.nodeType === 3 && node.nodeValue.replace(/\u200b/g, '') === '') {
      const prev = node.previousSibling;
      node.remove();
      node = prev;
      continue;
    }
    if (node.nodeType === 1 && node.tagName === 'BR') {
      const prev = node.previousSibling;
      node.remove();
      node = prev;
      continue;
    }
    break;
  }
}

function enterInPlainParagraph(block) {
  const range = caretRangeInBlock(block);
  if (!range) {
    insertSoftLineBreak(block);
    return;
  }
  const before = document.createRange();
  before.selectNodeContents(block);
  before.setEnd(range.startContainer, range.startOffset);
  const beforeMd = nodeInlineToMarkdown(before.cloneContents()).replace(/\u200b/g, '');
  const after = document.createRange();
  after.selectNodeContents(block);
  after.setStart(range.endContainer, range.endOffset);
  const afterMd = nodeInlineToMarkdown(after.cloneContents()).replace(/\u200b/g, '');
  const currentLine = beforeMd.slice(beforeMd.lastIndexOf('\n') + 1);
  if (currentLine.trim() === '' && afterMd === '') {
    stripTrailingSoftBreaks(block);
    createBlockAfter(block, 'p');
    return;
  }
  insertSoftLineBreak(block);
}

function splitBlockAtCaret(block, nextType) {
  const range = caretRangeInBlock(block);
  if (!range) {
    createBlockAfter(block, nextType);
    return;
  }
  if (!range.collapsed) {
    range.deleteContents();
  }
  const after = document.createRange();
  after.selectNodeContents(block);
  try {
    after.setStart(range.endContainer, range.endOffset);
  } catch (e) {
    createBlockAfter(block, nextType);
    return;
  }
  const fragment = after.extractContents();
  const newBlock = createBlockAfter(block, nextType);
  if (fragment.childNodes.length) newBlock.appendChild(fragment);
  const trailing = document.createTextNode('\u200b');
  if (!newBlock.firstChild) newBlock.appendChild(trailing);
  focusBlock(newBlock, 'start');
}

function handleEditorKeydown(event) {
  const surface = $('editor-surface');
  if (!surface) return;
  const tableCell = event.target && event.target.closest ? event.target.closest('.md-table th, .md-table td') : null;
  if (tableCell) {
    if (event.key === 'Tab') {
      event.preventDefault();
      moveTableFocus(tableCell, event.shiftKey ? -1 : 1);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      moveTableFocusVertical(tableCell, event.shiftKey ? -1 : 1);
      return;
    }
    return;
  }
  const captionCell = event.target && event.target.closest ? event.target.closest('figcaption[data-img-caption]') : null;
  if (captionCell) {
    if (event.key === 'Enter') {
      event.preventDefault();
      captionCell.blur();
    }
    return;
  }
  if (state.slashOpen) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      state.slashIndex = Math.min(state.slashItems.length - 1, state.slashIndex + 1);
      renderSlashMenu();
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      state.slashIndex = Math.max(0, state.slashIndex - 1);
      renderSlashMenu();
      return;
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      executeSlashItem(state.slashIndex);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      closeSlashMenu();
      return;
    }
    if (event.key === ' ') {
      closeSlashMenu();
    }
  }
  if (state.prediction.items.length && !state.slashOpen) {
    if (event.key === 'Tab') {
      // Tab ignore la proposition : le texte tape reste tel quel.
      event.preventDefault();
      hidePredictionBar();
      return;
    }
    if (event.key === ' ' && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
      // Espace valide la proposition selectionnee (fleches pour choisir).
      event.preventDefault();
      acceptPrediction(state.prediction.index, true);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      state.prediction.index = (state.prediction.index + 1) % state.prediction.items.length;
      renderPredictionBar();
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      state.prediction.index = (state.prediction.index - 1 + state.prediction.items.length) % state.prediction.items.length;
      renderPredictionBar();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      hidePredictionBar();
      return;
    }
  }
  const block = currentBlock();
  if (!block) return;

  if (event.key === ' ' && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
    const match = block.textContent.match(/^(#{1,4}|>|[-*+]|\d+\.)$/);
    if (match && caretAtEnd(block) && state.settings.liveMd !== false) {
      event.preventDefault();
      const transformed = detectPrefixTransform(match[1] + ' ');
      if (transformed) {
        block.dataset.type = transformed.type;
        block.classList.toggle('md-li', transformed.type === 'li');
        block.textContent = transformed.rest || '';
        focusBlock(block, 'start');
        updateToc();
        markDirty();
        return;
      }
    }
    if (state.settings.liveMd !== false) setTimeout(function () { autoFormatInline(block); }, 0);
    return;
  }

  if (event.key === 'Enter' && event.shiftKey) {
    event.preventDefault();
    insertSoftLineBreak(block);
    return;
  }

  if (event.key === 'Enter' && !event.shiftKey) {
    const type = block.dataset.type || 'p';
    const text = block.textContent.trim();
    if (type === 'p' && (text === '---' || text === '***' || text === '___')) {
      event.preventDefault();
      block.dataset.type = 'hr';
      block.classList.add('md-hr');
      block.setAttribute('contenteditable', 'false');
      block.innerHTML = '<hr>';
      const next = document.createElement('div');
      next.className = 'blk';
      next.setAttribute('data-type', 'p');
      next.setAttribute('contenteditable', 'true');
      block.insertAdjacentElement('afterend', next);
      focusBlock(next, 'start');
      updateToc();
      markDirty();
      return;
    }
    if (type === 'hr') { event.preventDefault(); return; }
    if (type !== 'p' && text === '') {
      event.preventDefault();
      block.dataset.type = 'p';
      block.classList.remove('md-li', 'md-oli');
      markDirty();
      updateToc();
      return;
    }
    event.preventDefault();
    if (type === 'p') {
      enterInPlainParagraph(block);
      return;
    }
    if (state.settings.liveMd !== false) autoFormatInline(block);
    const nextType = (type === 'li' || type === 'oli') ? type : 'p';
    splitBlockAtCaret(block, nextType);
    return;
  }

  if (event.key === 'Backspace' && block.textContent === '' && surface.children.length > 1) {
    event.preventDefault();
    const prev = block.previousElementSibling;
    const next = block.nextElementSibling;
    block.remove();
    const target = prev && prev.getAttribute('data-type') !== 'hr' ? prev : next;
    if (target && target.getAttribute('data-type') !== 'hr') focusBlock(target, 'end');
    updateToc();
    markDirty();
  }
}

function ensureSurfaceBlocks() {
  const surface = $('editor-surface');
  const blocks = Array.from(surface.children).filter(function (el) { return el.classList.contains('blk'); });
  if (blocks.length > 0) return null;
  const text = surface.textContent || '';
  surface.innerHTML = '';
  const p = document.createElement('div');
  p.className = 'blk';
  p.setAttribute('data-type', 'p');
  p.setAttribute('contenteditable', 'true');
  p.textContent = text;
  surface.appendChild(p);
  return p;
}

function centerCaretInEditor() {
  if (!state.settings.recenterCursor || state.view !== 'editor' || state.sourceMode) return;
  const scroller = $('editor-scroll');
  const surface = $('editor-surface');
  if (!scroller || !surface) return;
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !sel.isCollapsed) return;
  const node = sel.focusNode;
  if (!node || !surface.contains(node)) return;
  let rect = null;
  try {
    const range = document.createRange();
    range.setStart(node, sel.focusOffset);
    range.collapse(true);
    rect = range.getBoundingClientRect();
  } catch (e) { rect = null; }
  if ((!rect || (rect.top === 0 && rect.bottom === 0)) && node.nodeType === 1) rect = node.getBoundingClientRect();
  if (!rect || (rect.top === 0 && rect.bottom === 0)) return;
  const sr = scroller.getBoundingClientRect();
  const target = scroller.scrollTop + (rect.top - sr.top) - (scroller.clientHeight / 2);
  if (Math.abs(target - scroller.scrollTop) > 6) scroller.scrollTop = target;
}

function handleSurfaceInput() {
  const created = ensureSurfaceBlocks();
  if (created) focusBlock(created, 'end');
  const block = currentBlock();
  if (block && state.settings.liveMd !== false) autoFormatInline(block);
  updateSlashFromCaret();
  closeProofContextMenu();
  if (state.slashOpen) hidePredictionBar(); else updatePredictionBar();
  clearRepeatHighlight(false);
  invalidateProof();
  scheduleStatsUpdate();
  updateToc();
  const doc = state.current;
  if (doc) {
    doc.title = ($('doc-title').textContent || '').trim() || 'Sans titre';
  }
  markDirty();
  updateSubline();
  centerCaretInEditor();
}

function handleSurfaceClick(event) {
  const surface = $('editor-surface');
  if (event.target !== surface) return;
  event.preventDefault();
  const created = ensureSurfaceBlocks();
  const blocks = Array.from(surface.querySelectorAll('.blk')).filter(function (el) { return el.getAttribute('data-type') !== 'hr' && el.getAttribute('data-type') !== 'image' && el.getAttribute('data-type') !== 'table'; });
  const target = created || blocks[blocks.length - 1];
  if (target) focusBlock(target, 'end');
}

function renderImagePanel() {
  const empty = $('image-panel-empty');
  const content = $('image-panel-content');
  if (!empty || !content) return;
  const figure = state.selectedImageFigure && state.selectedImageFigure.isConnected && state.selectedImageFigure.closest('#editor-surface')
    ? state.selectedImageFigure
    : null;
  state.selectedImageFigure = figure;
  if (!figure) {
    empty.classList.remove('hidden');
    content.classList.add('hidden');
    return;
  }
  empty.classList.add('hidden');
  content.classList.remove('hidden');
  const size = figure.getAttribute('data-size') || 'md';
  const align = figure.getAttribute('data-align') || 'center';
  const color = figure.getAttribute('data-color') || 'color';
  const hasCaption = figure.classList.contains('has-caption');
  document.querySelectorAll('#image-panel-sizes [data-img-panel-size]').forEach(function (btn) {
    btn.classList.toggle('is-active', btn.getAttribute('data-img-panel-size') === size);
  });
  document.querySelectorAll('#image-panel-aligns [data-img-panel-align]').forEach(function (btn) {
    btn.classList.toggle('is-active', btn.getAttribute('data-img-panel-align') === align);
  });
  const colorSelect = $('image-panel-color');
  if (colorSelect) colorSelect.value = color;
  const captionToggle = $('image-panel-caption-toggle');
  if (captionToggle) captionToggle.checked = hasCaption;
  const captionInput = $('image-panel-caption-input');
  if (captionInput) {
    captionInput.disabled = !hasCaption;
    const value = figure.getAttribute('data-alt') || '';
    if (document.activeElement !== captionInput || captionInput.value !== value) captionInput.value = value;
  }
  const thumb = $('image-panel-preview-img');
  const img = figure.querySelector('img');
  if (thumb && img) thumb.src = img.getAttribute('src') || '';
}

function selectImageFigure(figure) {
  const previous = document.querySelectorAll('#editor-surface .md-image-block.is-selected');
  previous.forEach(function (item) {
    if (item !== figure) item.classList.remove('is-selected');
  });
  state.selectedImageFigure = figure || null;
  if (figure) {
    figure.classList.add('is-selected');
    renderImagePanel();
    openContextPanel('image');
  } else {
    renderImagePanel();
  }
}

function clearImageSelection() {
  document.querySelectorAll('#editor-surface .md-image-block.is-selected').forEach(function (item) {
    item.classList.remove('is-selected');
  });
  state.selectedImageFigure = null;
  if (state.contextPanel === 'image') closeContextPanel();
  renderImagePanel();
}

function setImageSize(figure, size) {
  if (!figure || !/^(sm|md|lg)$/.test(size || '')) return;
  figure.setAttribute('data-size', size);
  figure.classList.remove('size-sm', 'size-md', 'size-lg');
  figure.classList.add('size-' + size);
  finishBlockEdit();
  renderImagePanel();
}

function setImageAlign(figure, align) {
  if (!figure || !/^(left|center|right)$/.test(align || '')) return;
  figure.setAttribute('data-align', align);
  figure.classList.remove('align-left', 'align-center', 'align-right');
  figure.classList.add('align-' + align);
  finishBlockEdit();
  renderImagePanel();
}

function deleteImageFigure(figure) {
  if (!figure) return;
  const surface = $('editor-surface');
  const next = figure.nextElementSibling;
  const wasSelected = state.selectedImageFigure === figure;
  figure.remove();
  if (next && next.classList.contains('blk')) focusBlock(next, 'start');
  else if (surface) {
    let p = surface.querySelector('.blk');
    if (!p) {
      p = document.createElement('div');
      p.className = 'blk';
      p.setAttribute('data-type', 'p');
      p.setAttribute('contenteditable', 'true');
      surface.appendChild(p);
    }
    focusBlock(p, 'start');
  }
  if (wasSelected) {
    state.selectedImageFigure = null;
    renderImagePanel();
  }
  finishBlockEdit();
}

function setImageCaptionEnabled(figure, enabled, focusCaption) {
  if (!figure) return;
  const caption = figure.querySelector('figcaption[data-img-caption], figcaption');
  if (!caption) return;
  const toggle = figure.querySelector('[data-img-caption-toggle]');
  const img = figure.querySelector('img');
  if (enabled) {
    figure.classList.add('has-caption');
    if (toggle) toggle.checked = true;
    if (img) img.setAttribute('alt', figure.getAttribute('data-alt') || '');
    if (focusCaption) {
      caption.focus();
      const range = document.createRange();
      range.selectNodeContents(caption);
      range.collapse(false);
      const sel = window.getSelection();
      if (sel) { sel.removeAllRanges(); sel.addRange(range); }
    }
  } else {
    figure.classList.remove('has-caption');
    figure.setAttribute('data-alt', '');
    caption.textContent = '';
    if (img) img.setAttribute('alt', '');
    if (toggle) toggle.checked = false;
  }
  finishBlockEdit();
}

function handleSurfaceDelegatedClick(event) {
  const surface = $('editor-surface');
  if (!surface) return;
  const imgBtn = event.target && event.target.closest ? event.target.closest('[data-img-action]') : null;
  if (imgBtn && surface.contains(imgBtn)) {
    event.preventDefault();
    event.stopPropagation();
    const owner = imgBtn.closest('.md-image-block');
    if (owner) selectImageFigure(owner);
    handleImageAction(imgBtn);
    return;
  }
  const tableBtn = event.target && event.target.closest ? event.target.closest('[data-table-action]') : null;
  if (tableBtn && surface.contains(tableBtn)) {
    event.preventDefault();
    event.stopPropagation();
    handleTableAction(tableBtn);
    return;
  }
  const anchor = event.target && event.target.closest ? event.target.closest('a[href]') : null;
  if (anchor && surface.contains(anchor)) {
    event.preventDefault();
    openLinkFromElement(anchor);
    return;
  }
  const imageFigure = event.target && event.target.closest ? event.target.closest('.md-image-block') : null;
  if (imageFigure && surface.contains(imageFigure)) {
    if (event.target.closest('figcaption[data-img-caption]')) {
      selectImageFigure(imageFigure);
      return;
    }
    if (event.target.closest('.image-toolbar')) {
      selectImageFigure(imageFigure);
      return;
    }
    event.preventDefault();
    if (imageFigure.classList.contains('is-selected')) clearImageSelection();
    else selectImageFigure(imageFigure);
    return;
  }
  clearImageSelection();
}

function handleEditorDrop(event) {
  const data = event.dataTransfer;
  if (!data) return;
  const files = Array.from(data.files || []).filter(function (file) { return /^image\//i.test(file.type || '') || /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(file.name || ''); });
  if (!files.length) return;
  event.preventDefault();
  const targetBlock = event.target && event.target.closest ? event.target.closest('.blk') : null;
  importAndInsertImages(files, { afterBlock: targetBlock || currentBlock() });
}

// ------------------------------------------------------------
// Menu slash : taper "/" ouvre un menu flottant au curseur
// ------------------------------------------------------------

const SLASH_ITEMS = [
  { id: 'p', label: 'Texte normal', icon: '¶', hint: 'bloc', group: 'Bloc', blockType: 'p' },
  { id: 'h1', label: 'Titre 1', icon: 'H1', hint: '#', group: 'Bloc', blockType: 'h1' },
  { id: 'h2', label: 'Titre 2', icon: 'H2', hint: '##', group: 'Bloc', blockType: 'h2' },
  { id: 'h3', label: 'Titre 3', icon: 'H3', hint: '###', group: 'Bloc', blockType: 'h3' },
  { id: 'h4', label: 'Titre 4', icon: 'H4', hint: '####', group: 'Bloc', blockType: 'h4' },
  { id: 'quote', label: 'Citation', icon: '»', hint: '>', group: 'Bloc', blockType: 'quote' },
  { id: 'li', label: 'Liste à puces', icon: '•', hint: '- * +', group: 'Bloc', blockType: 'li' },
  { id: 'oli', label: 'Liste numérotée', icon: '1.', hint: '1. ', group: 'Bloc', blockType: 'oli' },
  { id: 'hr', label: 'Séparateur', icon: '—', hint: '---', group: 'Bloc', blockType: 'hr' },
  { id: 'bold', label: 'Gras', icon: 'G', hint: '**', group: 'Mise en forme', inlineType: 'bold' },
  { id: 'italic', label: 'Italique', icon: 'I', hint: '*', group: 'Mise en forme', inlineType: 'italic' },
  { id: 'link', label: 'Lien', icon: '↗', hint: 'document ou web', group: 'Insertion', command: 'insert-link' },
  { id: 'image', label: 'Image', icon: '▣', hint: 'importer', group: 'Insertion', command: 'insert-image' },
  { id: 'table', label: 'Tableau', icon: '⊞', hint: 'lignes / colonnes', group: 'Insertion', command: 'insert-table' },
  { id: 'image-library', label: 'Gérer les images', icon: '▤', hint: 'bibliothèque locale', group: 'Insertion', command: 'image-library' },
  { id: 'new-doc', label: 'Nouveau document', icon: '+', hint: 'Ctrl N', group: 'Action', command: 'new-doc' },
  { id: 'open-library', label: 'Bibliothèque', icon: '▤', hint: 'Ctrl P', group: 'Action', command: 'open-library' },
  { id: 'find-replace', label: 'Rechercher et remplacer', icon: '⌕', hint: 'Ctrl H', group: 'Action', command: 'find-replace' },
  { id: 'stats', label: 'Statistiques', icon: '∑', hint: '', group: 'Action', command: 'stats' },
  { id: 'dictionary', label: 'Dictionnaire', icon: 'D', hint: 'définitions, synonymes', group: 'Action', command: 'dictionary' },
  { id: 'reading', label: 'Mode lecture', icon: 'Aa', hint: 'Ctrl L', group: 'Action', command: 'reading' },
  { id: 'settings', label: 'Écriture et apparence', icon: '⚙', hint: '', group: 'Action', command: 'settings' }
];

function slashItemsFor(query) {
  const q = normalizeText(query || '');
  if (!q) return SLASH_ITEMS.slice();
  const matches = SLASH_ITEMS.filter(function (item) {
    return normalizeText(item.label + ' ' + item.group + ' ' + item.id).indexOf(q) !== -1;
  });
  // Priorite aux commandes dont le libelle commence par la saisie
  // (ex. "/ita" -> Italique avant Citation).
  return matches.slice().sort(function (a, b) {
    const aLabel = normalizeText(a.label);
    const bLabel = normalizeText(b.label);
    const aStarts = aLabel.indexOf(q) === 0 ? 0 : 1;
    const bStarts = bLabel.indexOf(q) === 0 ? 0 : 1;
    if (aStarts !== bStarts) return aStarts - bStarts;
    return 0;
  });
}

function detectSlashTrigger() {
  const surface = $('editor-surface');
  const sel = window.getSelection();
  if (!surface || !sel || !sel.rangeCount || !sel.isCollapsed) return null;
  const node = sel.anchorNode;
  if (!node || !surface.contains(node)) return null;
  const el = node.nodeType === 3 ? node.parentNode : node;
  const block = el && el.closest ? el.closest('.blk') : null;
  if (!block || !surface.contains(block) || block.getAttribute('data-type') === 'hr' || block.getAttribute('data-type') === 'image' || block.getAttribute('data-type') === 'table') return null;
  const range = document.createRange();
  range.selectNodeContents(block);
  try { range.setEnd(sel.focusNode, sel.focusOffset); } catch (e) { return null; }
  const before = range.toString();
  const match = before.match(/(^|\s)\/([a-zA-ZÀ-ÿ0-9]*)$/);
  if (!match) return null;
  return { block: block, query: match[2] };
}

function positionSlashMenu(block) {
  const menu = $('slash-menu');
  if (!menu || !state.slashOpen) return;
  const sel = window.getSelection();
  let rect = null;
  if (sel && sel.rangeCount) {
    const r = sel.getRangeAt(0).getBoundingClientRect();
    if (r && (r.width || r.height || r.top || r.left)) rect = r;
  }
  if (!rect && block) rect = block.getBoundingClientRect();
  if (!rect) return;
  const margin = 10;
  const menuW = menu.offsetWidth || 256;
  const menuH = menu.offsetHeight || 300;
  let left = Math.min(window.innerWidth - menuW - margin, Math.max(margin, rect.left));
  let top = rect.bottom + 6;
  if (top + menuH > window.innerHeight - margin) top = Math.max(margin, rect.top - menuH - 6);
  menu.style.left = Math.round(left) + 'px';
  menu.style.top = Math.round(top) + 'px';
}

function ensureSlashSelectionVisible() {
  const menu = $('slash-menu');
  if (!menu || menu.classList.contains('hidden')) return;
  const selected = menu.querySelector('.slash-item.is-selected');
  if (!selected) return;
  const menuRect = menu.getBoundingClientRect();
  const itemRect = selected.getBoundingClientRect();
  if (itemRect.bottom > menuRect.bottom) {
    menu.scrollTop += itemRect.bottom - menuRect.bottom + 6;
  } else if (itemRect.top < menuRect.top) {
    menu.scrollTop -= menuRect.top - itemRect.top + 6;
  }
}

function renderSlashMenu() {
  const menu = $('slash-menu');
  if (!menu) return;
  if (!state.slashOpen) { menu.classList.add('hidden'); return; }
  state.slashItems = slashItemsFor(state.slashQuery);
  if (state.slashIndex >= state.slashItems.length) state.slashIndex = Math.max(0, state.slashItems.length - 1);
  if (!state.slashItems.length) {
    menu.innerHTML = '<div class="slash-empty">Aucune commande pour « ' + escapeHtml(state.slashQuery) + ' ».</div>';
  } else {
    let html = '';
    let lastGroup = '';
    state.slashItems.forEach(function (item, index) {
      if (item.group !== lastGroup) {
        if (lastGroup) html += '</div>';
        html += '<div class="slash-group"><div class="slash-group-title">' + escapeHtml(item.group) + '</div>';
        lastGroup = item.group;
      }
      html += '<button type="button" class="slash-item' + (index === state.slashIndex ? ' is-selected' : '') + '" data-slash-index="' + index + '" role="option" aria-selected="' + (index === state.slashIndex ? 'true' : 'false') + '">' +
        '<span class="slash-icon">' + escapeHtml(item.icon) + '</span>' +
        '<span>' + escapeHtml(item.label) + '</span>' +
        (item.hint ? '<span class="hint">' + escapeHtml(item.hint) + '</span>' : '') + '</button>';
    });
    html += '</div>';
    html += '<div class="slash-foot"><span>↑↓ choisir</span><span>Entrée valider · Échap fermer</span></div>';
    menu.innerHTML = html;
  }
  menu.classList.remove('hidden');
  positionSlashMenu(state.slashBlock || currentBlock());
  ensureSlashSelectionVisible();
}

function updateSlashFromCaret() {
  const trigger = detectSlashTrigger();
  if (!trigger) {
    if (state.slashOpen) closeSlashMenu();
    return;
  }
  state.slashOpen = true;
  state.slashBlock = trigger.block;
  state.slashQuery = trigger.query;
  if (!state.slashItems.length || state.slashIndex >= slashItemsFor(state.slashQuery).length) state.slashIndex = 0;
  renderSlashMenu();
}

function closeSlashMenu() {
  state.slashOpen = false;
  state.slashQuery = '';
  state.slashBlock = null;
  state.slashItems = [];
  state.slashIndex = 0;
  const menu = $('slash-menu');
  if (menu) {
    menu.classList.add('hidden');
    menu.innerHTML = '';
  }
}

function stripSlashQuery(block, query) {
  if (!block) return;
  const text = block.textContent || '';
  const token = '/' + (query || '');
  const index = text.lastIndexOf(token);
  if (index >= 0) {
    block.textContent = text.slice(0, index) + text.slice(index + token.length);
    setCaret(block, 'end');
  }
}

function applySlashBlockType(block, type) {
  if (!block) return;
  if (type === 'hr') {
    if ((block.textContent || '').trim() === '') {
      block.dataset.type = 'hr';
      block.classList.add('md-hr');
      block.setAttribute('contenteditable', 'false');
      block.innerHTML = '<hr>';
      createBlockAfter(block, 'p');
    } else {
      const sep = document.createElement('div');
      sep.className = 'blk md-hr';
      sep.setAttribute('data-type', 'hr');
      sep.setAttribute('contenteditable', 'false');
      sep.innerHTML = '<hr>';
      block.insertAdjacentElement('afterend', sep);
      createBlockAfter(sep, 'p');
    }
    updateToc();
    markDirty();
    return;
  }
  block.dataset.type = type;
  block.classList.toggle('md-li', type === 'li');
  block.classList.toggle('md-oli', type === 'oli');
  block.setAttribute('contenteditable', 'true');
  if (!(block.textContent || '').trim()) setCaret(block, 'start');
  else setCaret(block, 'end');
  updateToc();
  markDirty();
  updateSubline();
}

function applySlashInlineFormat(block, kind) {
  if (!block) return;
  const tag = kind === 'italic' ? 'em' : 'strong';
  const hasText = (block.textContent || '').trim().length > 0;
  if (hasText) {
    if (block.children.length === 1 && block.firstElementChild && block.firstElementChild.tagName.toLowerCase() === tag) {
      // Deja formate : retirer la mise en forme.
      block.innerHTML = block.firstElementChild.innerHTML;
    } else {
      block.innerHTML = '<' + tag + '>' + block.innerHTML + '</' + tag + '>';
    }
    setCaret(block, 'end');
  } else {
    const placeholder = kind === 'italic' ? 'texte en italique' : 'texte en gras';
    block.innerHTML = '<' + tag + '>' + placeholder + '</' + tag + '>';
    block.focus();
    const el = block.firstChild;
    if (el) {
      const range = document.createRange();
      range.selectNodeContents(el);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }
  updateToc();
  markDirty();
  updateSubline();
  invalidateProof();
}

function executeSlashItem(index) {
  const item = state.slashItems[index];
  if (!item) return;
  const block = state.slashBlock;
  const query = state.slashQuery;
  closeSlashMenu();
  if (block && block.isConnected) {
    stripSlashQuery(block, query);
    if (item.blockType) {
      applySlashBlockType(block, item.blockType);
      return;
    }
    if (item.inlineType) {
      applySlashInlineFormat(block, item.inlineType);
      return;
    }
    markDirty();
    updateToc();
    updateSubline();
  }
  if (item.command) runCommand(item.command);
}

function insertPlainText(text) {
  const value = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
  try {
    document.execCommand('insertText', false, value);
  } catch (e) {
    const sel = window.getSelection();
    if (sel && sel.rangeCount) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(document.createTextNode(value));
      range.collapse(false);
    }
  }
}

function handlePaste(event) {
  const data = event.clipboardData || window.clipboardData;
  if (!data) return;
  const files = [];
  if (data.files && data.files.length) {
    Array.from(data.files).forEach(function (file) { files.push(file); });
  } else if (data.items && data.items.length) {
    Array.from(data.items).forEach(function (item) {
      if (item.kind === 'file' && /^image\//i.test(item.type)) {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    });
  }
  const imageFile = files.find(function (file) { return /^image\//i.test(file.type || ''); });
  const isTitle = event.currentTarget && event.currentTarget.id === 'doc-title';
  if (imageFile && !isTitle) {
    event.preventDefault();
    importAndInsertImages([imageFile], { afterBlock: currentBlock() });
    return;
  }
  event.preventDefault();
  const text = data.getData('text/plain');
  insertPlainText(text);
}

// ------------------------------------------------------------
// Images locales : import, affichage, gestion et blocs image
// ------------------------------------------------------------

function imageAltFromName(name) {
  return String(name || 'Image').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Image';
}

function formatBytes(size) {
  const n = Number(size) || 0;
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1).replace('.', ',') + ' Mo';
  if (n >= 1024) return Math.round(n / 1024) + ' Ko';
  return n + ' o';
}

function readFileAsDataUrl(file) {
  return new Promise(function (resolve, reject) {
    const reader = new FileReader();
    reader.onload = function () { resolve(String(reader.result || '')); };
    reader.onerror = function () { reject(new Error('Lecture du fichier impossible.')); };
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src) {
  return new Promise(function (resolve, reject) {
    const img = new Image();
    img.onload = function () { resolve(img); };
    img.onerror = function () { reject(new Error('Image illisible ou format non pris en charge.')); };
    img.src = src;
  });
}

async function prepareImageFile(file) {
  if (!file || !/^image\//i.test(file.type || '')) throw new Error('Le fichier choisi n’est pas une image.');
  if (file.size > 20 * 1024 * 1024) throw new Error('Image trop volumineuse (maximum 20 Mo).');
  const raw = await readFileAsDataUrl(file);
  let data = raw;
  let mime = file.type || 'image/png';
  let width = 0;
  let height = 0;
  if (/^image\/(gif|svg\+xml)$/i.test(mime)) {
    mime = /svg/i.test(mime) ? 'image/svg+xml' : 'image/gif';
  } else {
    const img = await loadImageElement(raw);
    width = img.naturalWidth || img.width || 0;
    height = img.naturalHeight || img.height || 0;
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(width || 1, height || 1));
    if (scale < 1) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const outMime = mime === 'image/png' ? 'image/png' : (mime === 'image/webp' ? 'image/webp' : 'image/jpeg');
      data = canvas.toDataURL(outMime, 0.86);
      mime = outMime;
      width = canvas.width;
      height = canvas.height;
    }
  }
  const comma = data.indexOf(',');
  const size = comma >= 0 ? Math.round((data.length - comma - 1) * 3 / 4) : 0;
  return { data: data, mime: mime, width: width, height: height, size: size };
}

async function ensureImagesLoaded() {
  state.images = await storage.listImages();
  return state.images;
}

async function loadImageData(id) {
  if (!id) return '';
  if (state.imageCache[id]) return state.imageCache[id];
  const image = await storage.getImage(id);
  if (image && image.data) {
    state.imageCache[id] = image.data;
    return image.data;
  }
  return '';
}

async function hydrateImages(root) {
  const scope = root || document;
  const images = Array.from(scope.querySelectorAll('img[data-image-id]'));
  await Promise.all(images.map(async function (img) {
    const id = img.getAttribute('data-image-id');
    const data = await loadImageData(id);
    const figure = img.closest ? img.closest('.md-image-block') : null;
    if (data) {
      img.src = data;
      img.classList.remove('md-image-pending', 'md-image-missing');
      if (figure) figure.classList.remove('is-missing');
    } else {
      img.removeAttribute('src');
      img.classList.add('md-image-missing');
      if (figure) figure.classList.add('is-missing');
    }
  }));
  return images.length;
}

async function importImageFile(file) {
  const prepared = await prepareImageFile(file);
  const id = newId('img');
  const meta = await storage.saveImage({
    id: id,
    name: file.name || 'image',
    mime: prepared.mime,
    size: prepared.size,
    width: prepared.width,
    height: prepared.height,
    createdAt: Date.now(),
    folder: normalizeFolderPath(state.mediaFolderPath || ''),
    data: prepared.data
  });
  state.imageCache[id] = prepared.data;
  await ensureImagesLoaded();
  markCloudDirty();
  return meta;
}

function finishBlockEdit() {
  markDirty();
  updateSubline();
  updateToc();
  invalidateProof();
  scheduleStatsUpdate();
}

function insertBlockHtmlList(htmlList, options) {
  const surface = $('editor-surface');
  if (!surface) return null;
  ensureSurfaceBlocks();
  const opts = options || {};
  let anchor = opts.afterBlock || currentBlock();
  if (!anchor || !surface.contains(anchor) || !anchor.classList.contains('blk')) {
    const blocks = Array.from(surface.querySelectorAll('.blk'));
    anchor = blocks[blocks.length - 1] || firstEditableBlock() || ensureSurfaceBlocks();
  }
  const nodes = (htmlList || []).map(function (html) {
    const template = document.createElement('template');
    template.innerHTML = String(html || '').trim();
    return template.content.firstElementChild;
  }).filter(Boolean);
  if (!nodes.length) return null;
  const inserted = [];
  if (anchor && anchor.getAttribute('data-type') === 'p' && !anchor.textContent.trim() && !anchor.querySelector('img, table, a') && anchor === surface.lastElementChild) {
    const first = nodes.shift();
    anchor.replaceWith(first);
    anchor = first;
    inserted.push(first);
  }
  nodes.forEach(function (node) {
    anchor.insertAdjacentElement('afterend', node);
    anchor = node;
    inserted.push(node);
  });
  const next = document.createElement('div');
  next.className = 'blk';
  next.setAttribute('data-type', 'p');
  next.setAttribute('contenteditable', 'true');
  anchor.insertAdjacentElement('afterend', next);
  hydrateImages(surface);
  finishBlockEdit();
  return { nodes: inserted, next: next };
}

function openImagePicker(mode, options) {
  const opts = options || {};
  state.pendingImageMode = mode || 'insert';
  state.pendingImageInsert = { afterBlock: opts.afterBlock || currentBlock() };
  state.pendingImageOptions = {
    size: opts.size || 'md',
    align: opts.align || 'center',
    color: opts.color || 'color'
  };
  state.pendingImageReplace = opts.replaceFigure || null;
  const input = $('image-file-input');
  if (!input) return;
  input.value = '';
  input.click();
}

async function applyImageMetaToFigure(figure, meta) {
  if (!figure || !meta) return;
  figure.setAttribute('data-src', 'img:' + meta.id);
  figure.classList.remove('is-missing');
  let img = figure.querySelector('img.md-block-image');
  const host = figure.querySelector('.book-image');
  if (!img && host) {
    img = document.createElement('img');
    img.className = 'md-block-image';
    host.innerHTML = '';
    host.appendChild(img);
  }
  if (img) {
    img.setAttribute('data-image-id', meta.id);
    img.setAttribute('data-image-src', 'img:' + meta.id);
    img.setAttribute('alt', figure.getAttribute('data-alt') || '');
    img.removeAttribute('src');
    img.classList.add('md-image-pending');
    img.classList.remove('md-image-missing');
  }
  hydrateImages(figure.closest('#editor-surface') || figure);
  finishBlockEdit();
  if (state.selectedImageFigure === figure) renderImagePanel();
}

async function importAndInsertImages(files, options) {
  const opts = options || {};
  const imported = [];
  for (let i = 0; i < files.length; i++) {
    try {
      const meta = await importImageFile(files[i]);
      imported.push(meta);
    } catch (error) {
      await infoDialog('Import d’image impossible', String(error && error.message ? error.message : error));
    }
  }
  if (!imported.length) return [];
  if (opts.replaceFigure && opts.replaceFigure.isConnected) {
    await applyImageMetaToFigure(opts.replaceFigure, imported[0]);
    return imported;
  }
  if (opts.library) return imported;
  const size = /^(sm|md|lg)$/.test(opts.size || '') ? opts.size : 'md';
  const align = /^(left|center|right)$/.test(opts.align || '') ? opts.align : 'center';
  const color = /^(color|bw|sepia)$/.test(opts.color || '') ? opts.color : 'color';
  const htmlList = imported.map(function (meta) {
    const md = formatImageMarkdown('', 'img:' + meta.id, size, align, color);
    return blocksToHtml([{ type: 'image', text: md }]);
  });
  const placed = insertBlockHtmlList(htmlList, { afterBlock: opts.afterBlock || (state.pendingImageInsert && state.pendingImageInsert.afterBlock) });
  if (placed && placed.next) focusBlock(placed.next, 'start');
  return imported;
}

async function handleImageInputChange(event) {
  const input = event.target;
  const files = Array.from(input.files || []);
  input.value = '';
  const mode = state.pendingImageMode || 'insert';
  const pending = state.pendingImageInsert || {};
  const imageOptions = state.pendingImageOptions || {};
  const replaceFigure = state.pendingImageReplace;
  state.pendingImageMode = null;
  state.pendingImageInsert = null;
  state.pendingImageReplace = null;
  state.pendingImageOptions = null;
  if (!files.length) return;
  if (mode === 'replace' && replaceFigure) {
    await importAndInsertImages([files[0]], { replaceFigure: replaceFigure, afterBlock: pending.afterBlock });
  } else if (mode === 'library') {
    const imported = await importAndInsertImages(files, { library: true });
    if (imported.length) openImageLibraryModal();
  } else {
    const imported = await importAndInsertImages(files, {
      afterBlock: pending.afterBlock,
      size: imageOptions.size,
      align: imageOptions.align,
      color: imageOptions.color
    });
    const statusEl = $('image-tool-status');
    if (imported.length && statusEl) {
      statusEl.textContent = 'Image importée et insérée.';
      statusEl.classList.remove('hidden');
    }
  }
}

function refreshImageToolbar(figure) {
  if (!figure) return;
  const size = figure.getAttribute('data-size') || 'md';
  const align = figure.getAttribute('data-align') || 'center';
  const color = figure.getAttribute('data-color') || 'color';
  figure.querySelectorAll('[data-img-action^="size-"]').forEach(function (btn) {
    btn.classList.toggle('is-active', btn.getAttribute('data-img-action') === 'size-' + size);
  });
  figure.querySelectorAll('[data-img-action^="align-"]').forEach(function (btn) {
    btn.classList.toggle('is-active', btn.getAttribute('data-img-action') === 'align-' + align);
  });
  const colorSelect = figure.querySelector('[data-img-color]');
  if (colorSelect) colorSelect.value = color;
}

function setImageColor(figure, color) {
  if (!figure) return;
  const next = /^(color|bw|sepia)$/.test(color || '') ? color : 'color';
  figure.setAttribute('data-color', next);
  figure.classList.remove('color-color', 'color-bw', 'color-sepia');
  figure.classList.add('color-' + next);
  refreshImageToolbar(figure);
  finishBlockEdit();
  renderImagePanel();
}

function handleImageAction(button) {
  const action = button.getAttribute('data-img-action');
  const figure = button.closest('.md-image-block');
  if (!figure) return;
  if (action === 'size-sm' || action === 'size-md' || action === 'size-lg') {
    const size = action.slice(5);
    figure.setAttribute('data-size', size);
    figure.classList.remove('size-sm', 'size-md', 'size-lg');
    figure.classList.add('size-' + size);
    refreshImageToolbar(figure);
    finishBlockEdit();
    return;
  }
  if (action === 'align-left' || action === 'align-center' || action === 'align-right') {
    const align = action.slice(6);
    figure.setAttribute('data-align', align);
    figure.classList.remove('align-left', 'align-center', 'align-right');
    figure.classList.add('align-' + align);
    refreshImageToolbar(figure);
    finishBlockEdit();
    return;
  }
  if (action === 'caption') {
    promptDialog('Légende de l’image', 'Texte affiché sous l’image', figure.getAttribute('data-alt') || '', 'Enregistrer').then(function (value) {
      if (value == null) return;
      const alt = String(value).trim();
      figure.setAttribute('data-alt', alt);
      const caption = figure.querySelector('figcaption');
      if (caption) caption.textContent = alt;
      const img = figure.querySelector('img');
      if (img) img.setAttribute('alt', alt);
      finishBlockEdit();
    });
    return;
  }
  if (action === 'replace') {
    openImagePicker('replace', { replaceFigure: figure });
    return;
  }
  if (action === 'delete') {
    deleteImageFigure(figure);
  }
}

async function countImageUsage(imageId) {
  if (!imageId) return 0;
  const needle = 'img:' + imageId;
  let count = 0;
  const all = await storage.listDocs(true);
  for (let i = 0; i < all.length; i++) {
    const doc = await storage.loadDoc(all[i].id);
    if (doc && String(doc.markdown || '').indexOf(needle) !== -1) count += 1;
  }
  return count;
}

async function loadMediaReferences() {
  const all = await storage.listDocs(false);
  const docs = [];
  for (let i = 0; i < all.length; i++) {
    const doc = await storage.loadDoc(all[i].id);
    if (doc) docs.push(doc);
  }
  if (state.current && state.current.id && state.current.deletedAt == null) {
    const current = { id: state.current.id, title: state.current.title || 'Sans titre', markdown: state.current.markdown || '', deletedAt: null };
    const idx = docs.findIndex(function (doc) { return doc.id === current.id; });
    if (idx >= 0) docs[idx] = current; else docs.push(current);
  }
  return collectMediaReferences(docs);
}

async function ensureAttachmentsLoaded() {
  state.attachments = await storage.listAttachments();
  return state.attachments;
}

async function persistMediaFolders() {
  if (!state.cloudApplying) state.cloudLocalVersion = (state.cloudLocalVersion || 0) + 1;
  const seen = {};
  state.mediaFolders = (state.mediaFolders || []).map(normalizeFolderPath).filter(function (path) {
    if (!path || seen[path]) return false;
    seen[path] = true;
    return true;
  });
  await storage.setSetting('media_folders_v1', JSON.stringify(state.mediaFolders));
  markCloudDirty();
}

function mediaFolderPaths() {
  const set = {};
  function addPath(raw) {
    const path = normalizeFolderPath(raw);
    if (!path) return;
    let cur = '';
    path.split('/').forEach(function (part) {
      cur = cur ? cur + '/' + part : part;
      set[cur] = true;
    });
  }
  (state.mediaFolders || []).forEach(addPath);
  (state.images || []).forEach(function (item) { addPath(item.folder); });
  (state.attachments || []).forEach(function (item) { addPath(item.folder); });
  return Object.keys(set).sort(function (a, b) { return a.localeCompare(b, 'fr'); });
}

function mediaChildFolders(path) {
  const base = normalizeFolderPath(path);
  const prefix = base ? base + '/' : '';
  return mediaFolderPaths().filter(function (folder) {
    if (!base) return folder.indexOf('/') === -1;
    return folder.indexOf(prefix) === 0 && folder.slice(prefix.length).indexOf('/') === -1;
  });
}

function mediaFolderCount(folder) {
  const base = normalizeFolderPath(folder);
  const recursive = function (value) {
    const cur = normalizeFolderPath(value);
    return cur === base || cur.indexOf(base + '/') === 0;
  };
  const imageCount = (state.images || []).filter(function (item) { return recursive(item.folder); }).length;
  const fileCount = (state.attachments || []).filter(function (item) { return recursive(item.folder); }).length;
  return imageCount + fileCount;
}

function mediaFolderSelectHtml(kind, item, current) {
  const root = '<option value="">Racine</option>';
  const options = mediaFolderPaths().map(function (folder) {
    return '<option value="' + escapeHtml(folder) + '"' + (folder === current ? ' selected' : '') + '>' + escapeHtml(folder) + '</option>';
  }).join('');
  return '<select class="doc-folder-select media-folder-select" data-media-folder-kind="' + kind + '" data-media-id="' + escapeHtml(item.id) + '" aria-label="Dossier">' + root + options + '</select>';
}

function attachmentExtension(name) {
  const match = String(name || '').match(/\.([A-Za-z0-9]{1,5})$/);
  return match ? match[1].toUpperCase() : 'FIC';
}

function mediaItemMatches(meta, query) {
  if (!query) return true;
  return normalizeText((meta.name || '') + ' ' + (meta.folder || '') + ' ' + (meta.mime || '')).indexOf(query) !== -1;
}

async function renderImagesPanel() {
  const grid = $('img-lib-grid');
  if (!grid) return;
  await ensureImagesLoaded();
  await ensureAttachmentsLoaded();
  const imageDataMap = {};
  for (let i = 0; i < state.images.length; i++) {
    imageDataMap[state.images[i].id] = await loadImageData(state.images[i].id);
  }
  const mediaRefs = await loadMediaReferences();
  const knownFolders = mediaFolderPaths();
  if (state.mediaFolderPath && knownFolders.indexOf(normalizeFolderPath(state.mediaFolderPath)) === -1) state.mediaFolderPath = '';
  const base = normalizeFolderPath(state.mediaFolderPath);
  const searchEl = $('media-library-search');
  const query = searchEl ? normalizeText(searchEl.value || '') : '';

  function imageCardHtml(meta, showFolder) {
    const data = imageDataMap[meta.id] || '';
    const lockedBy = mediaLockedBy('image', meta.id, mediaRefs);
    const locked = lockedBy.length > 0;
    const armed = !locked && state.pendingImageDeleteId === meta.id;
    const folder = normalizeFolderPath(meta.folder || '');
    const folderMeta = showFolder && folder ? ' · ' + escapeHtml(folder) : '';
    const lockMeta = locked ? '<span class="media-lock-note" title="' + escapeHtml(lockedBy.join(', ')) + '">🔒 Utilisé dans ' + lockedBy.length + ' document' + (lockedBy.length > 1 ? 's' : '') + '</span>' : '';
    const lockAttrs = locked ? ' disabled title="' + escapeHtml('Verrouillé : utilisé dans ' + lockedBy.join(', ')) + '"' : '';
    return '<div class="img-lib-card' + (locked ? ' is-locked' : '') + '" data-image-id="' + escapeHtml(meta.id) + '" draggable="true" data-media-kind="image">' +
      '<div class="img-lib-thumb">' + (data ? '<img src="' + escapeHtml(data) + '" alt="">' : '<span class="stats-empty">Aperçu indisponible</span>') + '</div>' +
      '<div class="img-lib-meta"><strong title="' + escapeHtml(meta.name) + '">' + escapeHtml(meta.name) + '</strong>' +
        '<span>' + (meta.width || '?') + ' × ' + (meta.height || '?') + ' · ' + formatBytes(meta.size) + folderMeta + '</span>' + lockMeta + '</div>' +
      mediaFolderSelectHtml('img', meta, folder) +
      '<div class="img-lib-actions">' +
        '<button class="btn btn-accent" type="button" data-img-lib-action="insert" data-image-id="' + escapeHtml(meta.id) + '">Insérer</button>' +
        '<button class="btn btn-ghost" type="button" data-img-lib-action="rename" data-image-id="' + escapeHtml(meta.id) + '">Renommer</button>' +
        '<button class="btn btn-quiet' + (locked ? ' is-locked' : (armed ? ' is-armed' : '')) + '" type="button" data-img-lib-action="delete" data-image-id="' + escapeHtml(meta.id) + '"' + lockAttrs + '>' + (locked ? 'Verrouillé' : (armed ? 'Confirmer ?' : 'Supprimer')) + '</button>' +
      '</div>' +
    '</div>';
  }

  function fileCardHtml(meta, showFolder) {
    const lockedBy = mediaLockedBy('file', meta.id, mediaRefs);
    const locked = lockedBy.length > 0;
    const armed = !locked && state.pendingAttachmentDeleteId === meta.id;
    const folder = normalizeFolderPath(meta.folder || '');
    const folderMeta = showFolder && folder ? ' · ' + escapeHtml(folder) : '';
    const lockMeta = locked ? '<span class="media-lock-note" title="' + escapeHtml(lockedBy.join(', ')) + '">🔒 Utilisé dans ' + lockedBy.length + ' document' + (lockedBy.length > 1 ? 's' : '') + '</span>' : '';
    const lockAttrs = locked ? ' disabled title="' + escapeHtml('Verrouillé : utilisé dans ' + lockedBy.join(', ')) + '"' : '';
    return '<div class="file-lib-card' + (locked ? ' is-locked' : '') + '" data-file-id="' + escapeHtml(meta.id) + '" draggable="true" data-media-kind="file">' +
      '<span class="file-lib-badge" aria-hidden="true">' + escapeHtml(attachmentExtension(meta.name)) + '</span>' +
      '<div class="file-lib-main">' +
        '<div class="img-lib-meta"><strong title="' + escapeHtml(meta.name) + '">' + escapeHtml(meta.name) + '</strong>' +
          '<span>' + formatBytes(meta.size) + ' · ' + escapeHtml(formatRelative(meta.createdAt)) + folderMeta + '</span>' + lockMeta + '</div>' +
        mediaFolderSelectHtml('file', meta, folder) +
        '<div class="img-lib-actions file-lib-actions">' +
          '<button class="btn btn-accent" type="button" data-file-lib-action="insert" data-file-id="' + escapeHtml(meta.id) + '" title="Insérer un lien téléchargeable dans le document">Lien</button>' +
          '<button class="btn btn-ghost" type="button" data-file-lib-action="download" data-file-id="' + escapeHtml(meta.id) + '">Télécharger</button>' +
          '<button class="btn btn-ghost" type="button" data-file-lib-action="rename" data-file-id="' + escapeHtml(meta.id) + '">Renommer</button>' +
          '<button class="btn btn-quiet' + (locked ? ' is-locked' : (armed ? ' is-armed' : '')) + '" type="button" data-file-lib-action="delete" data-file-id="' + escapeHtml(meta.id) + '"' + lockAttrs + '>' + (locked ? 'Verrouillé' : (armed ? 'Confirmer ?' : 'Supprimer')) + '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function renderMediaFolderRows(parentPath, depth) {
    let html = '';
    mediaChildFolders(parentPath).forEach(function (folder) {
      const name = folderDisplayName(folder);
      const count = mediaFolderCount(folder);
      const children = mediaChildFolders(folder);
      const insideImages = state.images.filter(function (meta) { return normalizeFolderPath(meta.folder || '') === folder; });
      const insideFiles = state.attachments.filter(function (meta) { return normalizeFolderPath(meta.folder || '') === folder; });
      const hasChildren = children.length > 0 || insideImages.length > 0 || insideFiles.length > 0;
      const expanded = Boolean(state.expandedMediaFolders[folder]);
      const armed = state.pendingDocAction && state.pendingDocAction.type === 'media-folder-delete' && state.pendingDocAction.id === folder;
      const toggle = '<button type="button" class="folder-toggle" data-media-folder-toggle="' + escapeHtml(folder) + '" title="Développer ou réduire le dossier" aria-label="Développer ou réduire le dossier"' + (hasChildren ? '' : ' disabled') + '>' + (hasChildren ? (expanded ? '▾' : '▸') : '▸') + '</button>';
      html += '<div class="folder-row lib-side-item' + (expanded ? ' is-expanded' : '') + '" data-media-folder="' + escapeHtml(folder) + '" draggable="true" style="margin-left:' + (Math.min(depth, 2) * 8) + 'px">' +
        toggle +
        '<button type="button" class="folder-open-btn" draggable="true" data-media-folder-open-btn="' + escapeHtml(folder) + '">' +
          '<svg class="folder-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 6h5l1.5 1.5h6.5v7.5h-13V6Z"/></svg>' +
          '<span class="folder-name">' + escapeHtml(name) + '</span>' +
          '<span class="folder-count">' + count + '</span>' +
        '</button>' +
        '<div class="lib-side-actions">' +
          '<button type="button" class="lib-icon-btn" data-media-folder-action="rename" data-folder="' + escapeHtml(folder) + '" title="Renommer le dossier">✎</button>' +
          '<button type="button" class="lib-icon-btn danger' + (armed ? ' is-armed' : '') + '" data-media-folder-action="delete" data-folder="' + escapeHtml(folder) + '" title="Supprimer le dossier">' + (armed ? 'Confirmer ?' : '✕') + '</button>' +
        '</div>' +
      '</div>';
      if (expanded) {
        html += renderMediaFolderRows(folder, depth + 1);
        if (insideImages.length || insideFiles.length) {
          html += '<div class="media-tree-items" style="margin-left:' + (Math.min(depth + 1, 2) * 8) + 'px">' +
            insideImages.map(function (meta) { return imageCardHtml(meta, false); }).join('') +
            insideFiles.map(function (meta) { return fileCardHtml(meta, false); }).join('') +
          '</div>';
        }
      }
    });
    return html;
  }

  const images = state.images.filter(function (meta) {
    if (query) return mediaItemMatches(meta, query);
    return normalizeFolderPath(meta.folder || '') === base;
  });
  const files = state.attachments.filter(function (meta) {
    if (query) return mediaItemMatches(meta, query);
    return normalizeFolderPath(meta.folder || '') === base;
  });

  const pathEl = $('media-folder-path');
  if (pathEl) pathEl.innerHTML = query ? '<span class="crumb-current">Recherche dans tous les dossiers</span>' : renderBreadcrumbHtml(base, 'data-media-crumb');

  const folderList = $('media-folder-list');
  if (folderList) {
    const folderHtml = query ? '' : renderMediaFolderRows(base, 0);
    folderList.innerHTML = folderHtml;
    folderList.classList.toggle('hidden', !folderHtml);
  }

  const countEl = $('img-lib-count');
  if (countEl) countEl.textContent = images.length + (images.length > 1 ? ' images' : ' image') + ' · ' + files.length + (files.length > 1 ? ' documents' : ' document');
  const tabCount = $('side-image-count');
  if (tabCount) tabCount.textContent = String(state.images.length + state.attachments.length);
  const imagesTitle = $('media-images-title');
  if (imagesTitle) imagesTitle.textContent = 'Images (' + images.length + ')';
  const filesTitle = $('media-files-title');
  if (filesTitle) filesTitle.textContent = 'Documents téléchargeables (' + files.length + ')';

  if (!images.length) {
    const emptyText = query ? 'Aucune image ne correspond à cette recherche.' : (base ? 'Aucune image dans ce dossier.' : 'Aucune image importée. Utilisez « Importer » ou déposez une image dans le document.');
    grid.innerHTML = '<p class="stats-empty">' + emptyText + '</p>';
  } else {
    grid.innerHTML = images.map(function (meta) { return imageCardHtml(meta, Boolean(query)); }).join('');
  }

  const fileList = $('file-lib-list');
  if (fileList) {
    if (!files.length) {
      const emptyText = query ? 'Aucun document ne correspond à cette recherche.' : (base ? 'Aucun document téléchargeable dans ce dossier.' : 'Aucun document téléchargeable. Utilisez « Importer » pour en ajouter un (PDF, DOCX, ODT, ZIP…).');
      fileList.innerHTML = '<p class="stats-empty">' + emptyText + '</p>';
    } else {
      fileList.innerHTML = files.map(function (meta) { return fileCardHtml(meta, Boolean(query)); }).join('');
    }
  }
}

function openImageLibraryModal() {
  openLeftTab('files');
  renderImagesPanel();
}

function startInlineImageRename(card, meta) {
  const metaHost = card.querySelector('.img-lib-meta');
  if (!metaHost || card.querySelector('.img-lib-rename-input')) return;
  const strong = metaHost.querySelector('strong');
  const input = document.createElement('input');
  input.className = 'img-lib-rename-input';
  input.type = 'text';
  input.value = meta.name || '';
  input.setAttribute('aria-label', 'Nom de l’image');
  if (strong) strong.replaceWith(input); else metaHost.prepend(input);
  input.focus();
  input.select();
  let done = false;
  const finish = async function (save) {
    if (done) return;
    done = true;
    const name = String(input.value || '').trim();
    if (save && name && name !== meta.name) {
      try {
        await storage.updateImageMeta(meta.id, { name: name });
        markCloudDirty();
        meta.name = name;
        await ensureImagesLoaded();
      } catch (e) { /* ignore */ }
    }
    await renderImagesPanel();
  };
  input.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') { event.preventDefault(); finish(true); }
    else if (event.key === 'Escape') { event.preventDefault(); finish(false); }
  });
  input.addEventListener('blur', function () { finish(true); });
}

function startInlineAttachmentRename(card, meta) {
  const metaHost = card.querySelector('.img-lib-meta');
  if (!metaHost || card.querySelector('.img-lib-rename-input')) return;
  const strong = metaHost.querySelector('strong');
  const input = document.createElement('input');
  input.className = 'img-lib-rename-input';
  input.type = 'text';
  input.value = meta.name || '';
  input.setAttribute('aria-label', 'Nom du document');
  if (strong) strong.replaceWith(input); else metaHost.prepend(input);
  input.focus();
  input.select();
  let done = false;
  const finish = async function (save) {
    if (done) return;
    done = true;
    const name = String(input.value || '').trim();
    if (save && name && name !== meta.name) {
      try {
        await storage.updateAttachmentMeta(meta.id, { name: name });
        markCloudDirty();
        meta.name = name;
        await ensureAttachmentsLoaded();
      } catch (e) { /* ignore */ }
    }
    await renderImagesPanel();
  };
  input.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') { event.preventDefault(); finish(true); }
    else if (event.key === 'Escape') { event.preventDefault(); finish(false); }
  });
  input.addEventListener('blur', function () { finish(true); });
}

async function handleImageLibraryClick(event) {
  const btn = event.target.closest('[data-img-lib-action]');
  if (!btn) return;
  const action = btn.getAttribute('data-img-lib-action');
  const id = btn.getAttribute('data-image-id');
  const meta = state.images.find(function (item) { return item.id === id; });
  if (!meta) return;
  if (action === 'insert') {
    const md = formatImageMarkdown('', 'img:' + meta.id, 'md', 'center');
    insertBlockHtmlList([blocksToHtml([{ type: 'image', text: md }])], {});
    return;
  }
  if (action === 'rename') {
    const card = btn.closest('.img-lib-card');
    if (card) startInlineImageRename(card, meta);
    return;
  }
  if (action === 'delete') {
    const lockedBy = mediaLockedBy('image', id, await loadMediaReferences());
    if (lockedBy.length) {
      await infoDialog('Suppression impossible', 'L’image « ' + (meta.name || id) + ' » est verrouillée car elle est référencée dans : ' + lockedBy.join(', ') + '. Retirez la référence avant de la supprimer.');
      return;
    }
    if (state.pendingImageDeleteId !== id) {
      state.pendingImageDeleteId = id;
      await renderImagesPanel();
      return;
    }
    state.pendingImageDeleteId = '';
    await storage.deleteImage(id);
    markCloudDirty();
    delete state.imageCache[id];
    await ensureImagesLoaded();
    hydrateImages($('editor-surface'));
    await renderImagesPanel();
  }
}

async function downloadAttachment(meta) {
  if (!meta || !meta.id) return;
  const full = await storage.getAttachment(meta.id);
  if (!full || !full.data) {
    await infoDialog('Document introuvable', 'Ce document téléchargeable est introuvable dans le stockage local.');
    return;
  }
  downloadBytes(full.name || meta.name || 'document', dataUrlToBytes(full.data), full.mime || meta.mime || 'application/octet-stream');
}

async function downloadAttachmentById(id) {
  if (!id) return;
  let meta = (state.attachments || []).find(function (item) { return item.id === id; });
  if (!meta) {
    const full = await storage.getAttachment(id);
    if (full) meta = full;
  }
  if (!meta) {
    await infoDialog('Document introuvable', 'Ce document téléchargeable est introuvable dans le stockage local.');
    return;
  }
  await downloadAttachment(meta);
}

async function handleFileLibraryClick(event) {
  const btn = event.target.closest('[data-file-lib-action]');
  if (!btn) return;
  const action = btn.getAttribute('data-file-lib-action');
  const id = btn.getAttribute('data-file-id');
  const meta = state.attachments.find(function (item) { return item.id === id; });
  if (!meta) return;
  if (action === 'insert') {
    const label = String(meta.name || 'Document').replace(/[\[\]]/g, '');
    const inserted = insertLinkAtCursor(label, 'file:' + meta.id);
    if (!inserted) await infoDialog('Insertion impossible', 'Placez le curseur dans le document avant d’insérer le lien.');
    return;
  }
  if (action === 'download') {
    await downloadAttachment(meta);
    return;
  }
  if (action === 'rename') {
    const card = btn.closest('.file-lib-card');
    if (card) startInlineAttachmentRename(card, meta);
    return;
  }
  if (action === 'delete') {
    const lockedBy = mediaLockedBy('file', id, await loadMediaReferences());
    if (lockedBy.length) {
      await infoDialog('Suppression impossible', 'Le fichier « ' + (meta.name || id) + ' » est verrouillé car il est référencé dans : ' + lockedBy.join(', ') + '. Retirez la référence avant de le supprimer.');
      return;
    }
    if (state.pendingAttachmentDeleteId !== id) {
      state.pendingAttachmentDeleteId = id;
      await renderImagesPanel();
      return;
    }
    state.pendingAttachmentDeleteId = '';
    await storage.deleteAttachment(id);
    markCloudDirty();
    await ensureAttachmentsLoaded();
    await renderImagesPanel();
  }
}

async function handleMediaFolderChange(event) {
  const select = event.target.closest('select[data-media-folder-kind]');
  if (!select) return;
  const kind = select.getAttribute('data-media-folder-kind');
  const id = select.getAttribute('data-media-id');
  const folder = normalizeFolderPath(select.value);
  if (kind === 'img') {
    const meta = state.images.find(function (item) { return item.id === id; });
    if (!meta) return;
    const saved = await storage.updateImageMeta(id, { folder: folder });
    if (saved) meta.folder = saved.folder || '';
  } else {
    const meta = state.attachments.find(function (item) { return item.id === id; });
    if (!meta) return;
    const saved = await storage.updateAttachmentMeta(id, { folder: folder });
    if (saved) meta.folder = saved.folder || '';
  }
  markCloudDirty();
  await renderImagesPanel();
}

async function renameMediaFolder(oldPath, nextPath) {
  const oldPrefix = oldPath + '/';
  const remap = function (value) {
    const cur = normalizeFolderPath(value);
    if (cur === oldPath) return nextPath;
    if (cur.indexOf(oldPrefix) === 0) return nextPath + '/' + cur.slice(oldPrefix.length);
    return cur;
  };
  state.mediaFolders = (state.mediaFolders || []).map(remap);
  const updates = [];
  state.images.forEach(function (meta) {
    const cur = normalizeFolderPath(meta.folder || '');
    const target = remap(cur);
    if (target !== cur) { meta.folder = target; updates.push(storage.updateImageMeta(meta.id, { folder: target })); }
  });
  state.attachments.forEach(function (meta) {
    const cur = normalizeFolderPath(meta.folder || '');
    const target = remap(cur);
    if (target !== cur) { meta.folder = target; updates.push(storage.updateAttachmentMeta(meta.id, { folder: target })); }
  });
  if (state.mediaFolderPath) state.mediaFolderPath = remap(state.mediaFolderPath);
  await Promise.all(updates);
  await persistMediaFolders();
  await renderImagesPanel();
}

async function deleteMediaFolder(path) {
  const target = normalizeFolderPath(path);
  if (!target) return;
  const parent = folderParent(target);
  const prefix = target + '/';
  const remap = function (value) {
    const cur = normalizeFolderPath(value);
    if (cur === target) return parent;
    if (cur.indexOf(prefix) === 0) return parent ? parent + '/' + cur.slice(prefix.length) : cur.slice(prefix.length);
    return cur;
  };
  state.mediaFolders = (state.mediaFolders || []).map(remap).filter(function (folder) { return normalizeFolderPath(folder) !== target; });
  const updates = [];
  state.images.forEach(function (meta) {
    const cur = normalizeFolderPath(meta.folder || '');
    const next = remap(cur);
    if (next !== cur) { meta.folder = next; updates.push(storage.updateImageMeta(meta.id, { folder: next })); }
  });
  state.attachments.forEach(function (meta) {
    const cur = normalizeFolderPath(meta.folder || '');
    const next = remap(cur);
    if (next !== cur) { meta.folder = next; updates.push(storage.updateAttachmentMeta(meta.id, { folder: next })); }
  });
  if (state.mediaFolderPath) state.mediaFolderPath = remap(state.mediaFolderPath);
  await Promise.all(updates);
  await persistMediaFolders();
  await renderImagesPanel();
}

function startInlineMediaFolderRename(folderRow, folder) {
  const btn = folderRow && folderRow.querySelector ? folderRow.querySelector('.folder-open-btn') : null;
  if (!btn) return;
  const oldName = folderDisplayName(folder);
  const parent = folderParent(folder);
  const input = document.createElement('input');
  input.className = 'lib-side-rename-input folder-rename-input';
  input.type = 'text';
  input.value = oldName;
  input.setAttribute('aria-label', 'Nom du dossier');
  const nameEl = btn.querySelector('.folder-name');
  if (nameEl) nameEl.replaceWith(input);
  input.focus();
  input.select();
  let done = false;
  const finish = async function (save) {
    if (done) return;
    done = true;
    const name = normalizeFolderPath(input.value).replace(/\//g, ' ');
    if (save && name && name !== oldName) {
      const nextPath = parent ? parent + '/' + name : name;
      await renameMediaFolder(folder, nextPath);
      return;
    }
    await renderImagesPanel();
  };
  input.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') { event.preventDefault(); finish(true); }
    else if (event.key === 'Escape') { event.preventDefault(); finish(false); }
  });
  input.addEventListener('click', function (event) { event.stopPropagation(); });
  input.addEventListener('blur', function () { finish(true); });
}

async function moveMediaFolderTo(oldPath, newParent) {
  const oldFolder = normalizeFolderPath(oldPath);
  const parent = normalizeFolderPath(newParent);
  if (!oldFolder) return;
  if (parent === oldFolder || parent.indexOf(oldFolder + '/') === 0) return;
  const nextPath = parent ? parent + '/' + folderDisplayName(oldFolder) : folderDisplayName(oldFolder);
  if (nextPath === oldFolder) return;
  await renameMediaFolder(oldFolder, nextPath);
}

async function moveMediaItemToFolder(kind, id, targetFolder) {
  const target = normalizeFolderPath(targetFolder);
  if (kind === 'image') {
    const meta = state.images.find(function (item) { return item.id === id; });
    if (!meta) return;
    const saved = await storage.updateImageMeta(id, { folder: target });
    if (saved) meta.folder = saved.folder || '';
  } else if (kind === 'file') {
    const meta = state.attachments.find(function (item) { return item.id === id; });
    if (!meta) return;
    const saved = await storage.updateAttachmentMeta(id, { folder: target });
    if (saved) meta.folder = saved.folder || '';
  }
  markCloudDirty();
  await renderImagesPanel();
}

async function handleMediaImportInputChange(event) {
  const input = event.target;
  const files = Array.from(input.files || []);
  input.value = '';
  if (!files.length) return;
  const errors = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    try {
      if (/^image\//i.test(file.type || '') || /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(file.name || '')) {
        await importImageFile(file);
      } else {
        await importAttachmentFile(file);
      }
    } catch (error) {
      errors.push(String(error && error.message ? error.message : error));
    }
  }
  await ensureImagesLoaded();
  await ensureAttachmentsLoaded();
  await renderImagesPanel();
  if (errors.length) await infoDialog('Import incomplet', errors.join('\n'));
}

async function handleMediaFolderClick(event) {
  if (event.target.closest('.lib-side-rename-input')) return;
  const toggleBtn = event.target.closest('[data-media-folder-toggle]');
  if (toggleBtn) {
    event.stopPropagation();
    const folderPath = toggleBtn.getAttribute('data-media-folder-toggle');
    if (state.expandedMediaFolders[folderPath]) delete state.expandedMediaFolders[folderPath];
    else state.expandedMediaFolders[folderPath] = true;
    await renderImagesPanel();
    return;
  }
  const actionBtn = event.target.closest('[data-media-folder-action]');
  if (actionBtn) {
    event.stopPropagation();
    const folder = actionBtn.getAttribute('data-folder');
    const action = actionBtn.getAttribute('data-media-folder-action');
    if (action === 'rename') {
      startInlineMediaFolderRename(actionBtn.closest('.folder-row'), folder);
    } else if (action === 'delete') {
      if (state.pendingDocAction && state.pendingDocAction.type === 'media-folder-delete' && state.pendingDocAction.id === folder) {
        state.pendingDocAction = null;
        await deleteMediaFolder(folder);
      } else {
        state.pendingDocAction = { type: 'media-folder-delete', id: folder };
        await renderImagesPanel();
      }
    }
    return;
  }
  const openBtn = event.target.closest('[data-media-folder-open-btn]');
  if (openBtn) {
    state.pendingDocAction = null;
    const folderPath = normalizeFolderPath(openBtn.getAttribute('data-media-folder-open-btn'));
    if (state.expandedMediaFolders[folderPath]) delete state.expandedMediaFolders[folderPath];
    else state.expandedMediaFolders[folderPath] = true;
    await renderImagesPanel();
  }
}

const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;

async function importAttachmentFile(file) {
  if (!file) return null;
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error('« ' + (file.name || 'fichier') + ' » dépasse la taille maximale de 8 Mo.');
  }
  const data = await readFileAsDataUrl(file);
  const id = newId('file');
  const meta = await storage.saveAttachment({
    id: id,
    name: file.name || 'document',
    mime: file.type || 'application/octet-stream',
    size: file.size || 0,
    createdAt: Date.now(),
    folder: normalizeFolderPath(state.mediaFolderPath),
    data: data
  });
  await ensureAttachmentsLoaded();
  markCloudDirty();
  return meta;
}

async function handleFileLibraryInputChange(event) {
  const input = event.target;
  const files = Array.from(input.files || []);
  input.value = '';
  if (!files.length) return;
  const errors = [];
  for (let i = 0; i < files.length; i++) {
    try { await importAttachmentFile(files[i]); }
    catch (error) { errors.push(String(error && error.message ? error.message : error)); }
  }
  await renderImagesPanel();
  if (errors.length) await infoDialog('Import incomplet', errors.join('\n'));
}

// ------------------------------------------------------------
// Tableaux : insertion, cellules éditables et gestion
// ------------------------------------------------------------

function tableCellsInVisualOrder(table) {
  return Array.from(table.querySelectorAll('th[contenteditable="true"], td[contenteditable="true"]'));
}

function finishTableMutation(block, focusCell) {
  if (block) {
    const table = block.querySelector('table');
    if (table) {
      const aligns = String(block.getAttribute('data-aligns') || '').split(',').map(function (s) { return s.trim(); });
      const cols = table.rows[0] ? table.rows[0].cells.length : 0;
      while (aligns.length < cols) aligns.push('left');
      if (aligns.length > cols) aligns.length = cols;
      block.setAttribute('data-aligns', aligns.join(','));
      Array.from(table.rows).forEach(function (tr) {
        Array.from(tr.cells).forEach(function (cell, index) { cell.setAttribute('data-col', String(index)); });
      });
    }
  }
  if (focusCell && focusCell.isConnected) {
    state.activeTableCell = focusCell;
    focusCell.focus();
    const sel = window.getSelection();
    if (sel) {
      const range = document.createRange();
      range.selectNodeContents(focusCell);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }
  finishBlockEdit();
}

function focusTableCell(cell, collapseAtEnd) {
  if (!cell) return;
  state.activeTableCell = cell;
  cell.focus();
  const sel = window.getSelection();
  if (sel) {
    const range = document.createRange();
    range.selectNodeContents(cell);
    range.collapse(!collapseAtEnd);
    sel.removeAllRanges();
    sel.addRange(range);
  }
}

function addTableRowElement(table, afterRow) {
  const tbody = table.tBodies[0] || table.createTBody();
  const cols = table.rows[0] ? table.rows[0].cells.length : 1;
  const tr = document.createElement('tr');
  for (let i = 0; i < cols; i++) {
    const td = document.createElement('td');
    td.setAttribute('contenteditable', 'true');
    td.setAttribute('data-col', String(i));
    tr.appendChild(td);
  }
  if (afterRow && afterRow.parentElement && afterRow.parentElement.tagName === 'TBODY') {
    if (afterRow.nextElementSibling) tbody.insertBefore(tr, afterRow.nextElementSibling);
    else tbody.appendChild(tr);
  } else {
    tbody.appendChild(tr);
  }
  return tr;
}

function moveTableFocus(cell, direction) {
  const table = cell.closest('table');
  if (!table) return;
  const list = tableCellsInVisualOrder(table);
  const index = list.indexOf(cell);
  const targetIndex = index + direction;
  if (targetIndex >= 0 && targetIndex < list.length) {
    focusTableCell(list[targetIndex], true);
    return;
  }
  if (direction > 0) {
    const tr = addTableRowElement(table, null);
    const first = tr.cells[0];
    finishTableMutation(table.closest('.md-table-block'), first);
  }
}

function moveTableFocusVertical(cell, direction) {
  const table = cell.closest('table');
  if (!table) return;
  const row = cell.parentElement;
  const col = cell.cellIndex;
  let targetRow = direction > 0 ? row.nextElementSibling : row.previousElementSibling;
  if (!targetRow && direction > 0) {
    targetRow = addTableRowElement(table, null);
    finishTableMutation(table.closest('.md-table-block'), null);
  }
  if (!targetRow || !table.contains(targetRow)) return;
  const targetCell = targetRow.cells[Math.min(col, targetRow.cells.length - 1)];
  if (targetCell && targetCell.getAttribute('contenteditable') === 'true') focusTableCell(targetCell, true);
}

function handleTableAction(button) {
  const action = button.getAttribute('data-table-action');
  const block = button.closest('.md-table-block');
  const table = block && block.querySelector('table');
  if (!block || !table) return;
  let cell = state.activeTableCell;
  if (!cell || !cell.isConnected || !table.contains(cell)) cell = table.querySelector('th[contenteditable="true"], td[contenteditable="true"]');
  if (!cell) return;
  const row = cell.parentElement;
  const col = cell.cellIndex;
  if (action === 'add-row') {
    const tr = addTableRowElement(table, row);
    finishTableMutation(block, tr.cells[Math.min(col, tr.cells.length - 1)]);
    return;
  }
  if (action === 'remove-row') {
    if (!row || !row.parentElement || row.parentElement.tagName !== 'TBODY') {
      infoDialog('Ligne d’en-tête', 'La ligne d’en-tête ne peut pas être supprimée. Ajoutez ou supprimez des lignes de contenu.');
      return;
    }
    const next = row.nextElementSibling || row.previousElementSibling;
    const focusCell = next ? next.cells[Math.min(col, next.cells.length - 1)] : null;
    row.remove();
    finishTableMutation(block, focusCell);
    return;
  }
  if (action === 'add-col') {
    const insertAt = Math.min(col + 1, table.rows[0] ? table.rows[0].cells.length : 0);
    Array.from(table.rows).forEach(function (tr) {
      const isHeader = tr.parentElement && tr.parentElement.tagName === 'THEAD';
      const newCell = document.createElement(isHeader ? 'th' : 'td');
      newCell.setAttribute('contenteditable', 'true');
      newCell.setAttribute('data-col', String(insertAt));
      tr.insertBefore(newCell, tr.cells[insertAt] || null);
    });
    const aligns = String(block.getAttribute('data-aligns') || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    while (aligns.length < insertAt) aligns.push('left');
    aligns.splice(insertAt, 0, 'left');
    block.setAttribute('data-aligns', aligns.join(','));
    const focusCell = row && row.isConnected ? row.cells[Math.min(insertAt, row.cells.length - 1)] : null;
    finishTableMutation(block, focusCell);
    return;
  }
  if (action === 'remove-col') {
    const colCount = table.rows[0] ? table.rows[0].cells.length : 0;
    if (colCount <= 1) {
      infoDialog('Colonne unique', 'Un tableau doit conserver au moins une colonne.');
      return;
    }
    const aligns = String(block.getAttribute('data-aligns') || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    aligns.splice(col, 1);
    block.setAttribute('data-aligns', aligns.join(','));
    Array.from(table.rows).forEach(function (tr) {
      if (tr.cells[col]) tr.removeChild(tr.cells[col]);
    });
    const target = row && row.isConnected ? row.cells[Math.min(col, row.cells.length - 1)] : null;
    finishTableMutation(block, target);
    return;
  }
  if (action === 'delete') {
    const surface = $('editor-surface');
    const next = block.nextElementSibling;
    block.remove();
    if (next && next.classList.contains('blk')) focusBlock(next, 'start');
    else if (surface) {
      let p = surface.querySelector('.blk');
      if (!p) { p = document.createElement('div'); p.className = 'blk'; p.setAttribute('data-type', 'p'); p.setAttribute('contenteditable', 'true'); surface.appendChild(p); }
      focusBlock(p, 'start');
    }
    state.activeTableCell = null;
    finishBlockEdit();
  }
}

// ------------------------------------------------------------
// Liens : documents internes et adresses externes
// ------------------------------------------------------------

function normalizeExternalHref(raw) {
  const value = String(raw == null ? '' : raw).trim();
  if (!value) return '';
  if (/^(https?:\/\/|mailto:)/i.test(value)) return value;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return 'mailto:' + value;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return '';
  return 'https://' + value;
}

function applyLinkToAnchor(anchor, text, target) {
  anchor.textContent = text;
  if (/^doc:/i.test(target)) {
    const rest = target.slice(4);
    const hashIndex = rest.indexOf('#');
    const docId = hashIndex >= 0 ? rest.slice(0, hashIndex) : rest;
    const docAnchor = hashIndex >= 0 ? rest.slice(hashIndex + 1) : '';
    anchor.setAttribute('href', target);
    anchor.setAttribute('data-doc-id', docId);
    if (docAnchor) anchor.setAttribute('data-doc-anchor', docAnchor);
    else anchor.removeAttribute('data-doc-anchor');
    anchor.removeAttribute('data-file-id');
    anchor.classList.add('md-doc-link');
    anchor.classList.remove('md-file-link');
    anchor.removeAttribute('target');
    anchor.removeAttribute('rel');
  } else if (/^file:/i.test(target)) {
    const fileId = target.slice(5);
    anchor.setAttribute('href', target);
    anchor.setAttribute('data-file-id', fileId);
    anchor.removeAttribute('data-doc-id');
    anchor.removeAttribute('data-doc-anchor');
    anchor.classList.add('md-file-link');
    anchor.classList.remove('md-doc-link');
    anchor.removeAttribute('target');
    anchor.removeAttribute('rel');
  } else {
    anchor.setAttribute('href', target);
    anchor.removeAttribute('data-doc-id');
    anchor.removeAttribute('data-doc-anchor');
    anchor.removeAttribute('data-file-id');
    anchor.classList.remove('md-doc-link');
    anchor.classList.remove('md-file-link');
    if (/^https?:/i.test(target)) {
      anchor.setAttribute('target', '_blank');
      anchor.setAttribute('rel', 'noopener');
    } else {
      anchor.removeAttribute('target');
      anchor.removeAttribute('rel');
    }
  }
}

function insertLinkAtCursor(text, target) {
  const surface = $('editor-surface');
  if (!surface) return false;
  let range = null;
  try {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && surface.contains(sel.anchorNode) && surface.contains(sel.focusNode)) {
      range = sel.getRangeAt(0).cloneRange();
    }
  } catch (e) { range = null; }
  if (!range && state.contextRange) {
    try {
      const r = state.contextRange.cloneRange();
      if (surface.contains(r.commonAncestorContainer)) range = r;
    } catch (e) { range = null; }
  }
  if (!range || !surface.contains(range.commonAncestorContainer)) {
    const block = currentBlock() || firstEditableBlock();
    if (!block) return false;
    range = document.createRange();
    range.selectNodeContents(block);
    range.collapse(false);
  }
  try {
    const link = document.createElement('a');
    applyLinkToAnchor(link, text, target);
    if (!range.collapsed) {
      const fragment = range.extractContents();
      link.appendChild(fragment);
      range.insertNode(link);
    } else {
      range.insertNode(link);
    }
    const after = document.createRange();
    after.setStartAfter(link);
    after.collapse(true);
    const sel = window.getSelection();
    if (sel) { sel.removeAllRanges(); sel.addRange(after); }
    state.contextRange = null;
    finishBlockEdit();
    return true;
  } catch (e) {
    return false;
  }
}

function scrollToHeadingAnchor(anchor) {
  if (!anchor) return;
  const surface = $('editor-surface');
  if (!surface) return;
  const safe = String(anchor).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const target = surface.querySelector('.blk[data-anchor="' + safe + '"]');
  if (!target) return;
  target.scrollIntoView({ block: 'center', behavior: 'smooth' });
  target.classList.add('is-anchor-target');
  setTimeout(function () { target.classList.remove('is-anchor-target'); }, 2400);
  if (target.getAttribute('contenteditable') !== 'false') focusBlock(target, 'start');
}

async function openInternalDocLink(id, anchor) {
  if (!id) return;
  if (state.current && state.current.id === id) {
    if (anchor) scrollToHeadingAnchor(anchor);
    return;
  }
  const doc = await storage.loadDoc(id);
  if (!doc || doc.deletedAt != null) {
    await infoDialog('Document introuvable', 'Le document lié est introuvable ou a été supprimé de la bibliothèque.');
    return;
  }
  await openDoc(id, { focus: !anchor });
  if (anchor) scrollToHeadingAnchor(anchor);
}

function openLinkFromElement(anchor) {
  if (!anchor) return;
  const href = anchor.getAttribute('href') || '';
  let rawDoc = /^doc:/i.test(href) ? href.slice(4) : '';
  let docAnchor = anchor.getAttribute('data-doc-anchor') || '';
  if (!rawDoc) rawDoc = anchor.getAttribute('data-doc-id') || '';
  if (rawDoc.indexOf('#') >= 0) {
    if (!docAnchor) docAnchor = rawDoc.slice(rawDoc.indexOf('#') + 1);
    rawDoc = rawDoc.slice(0, rawDoc.indexOf('#'));
  }
  const docId = anchor.getAttribute('data-doc-id') || rawDoc;
  if (docId) { openInternalDocLink(docId, docAnchor); return; }
  if (/^file:/i.test(href) || anchor.getAttribute('data-file-id')) {
    const fileId = anchor.getAttribute('data-file-id') || href.slice(5);
    downloadAttachmentById(fileId);
    return;
  }
  if (/^https?:\/\//i.test(href)) {
    window.open(href, '_blank', 'noopener');
    return;
  }
  if (/^mailto:/i.test(href)) window.location.href = href;
}

function refreshLinkDocOptions(selectedId) {
  const select = $('link-doc-select');
  if (!select) return;
  const docs = state.docs.filter(function (doc) { return doc.deletedAt == null && (!state.current || doc.id !== state.current.id); });
  if (!docs.length) {
    select.innerHTML = '<option value="">Aucun autre document actif</option>';
    select.disabled = true;
  } else {
    select.disabled = false;
    select.innerHTML = docs.map(function (doc) {
      return '<option value="' + escapeHtml(doc.id) + '"' + (doc.id === selectedId ? ' selected' : '') + '>' + escapeHtml(doc.title || 'Sans titre') + '</option>';
    }).join('');
  }
  const docKindBtn = document.querySelector('#insert-panel [data-link-kind="doc"]');
  if (docKindBtn) docKindBtn.disabled = !docs.length;
}

function refreshLinkFileOptions(selectedId) {
  const select = $('link-file-select');
  if (!select) return;
  const files = (state.attachments || []).slice();
  if (!files.length) {
    select.innerHTML = '<option value="">Aucun document téléchargeable</option>';
    select.disabled = true;
  } else {
    select.disabled = false;
    select.innerHTML = files.map(function (item) {
      return '<option value="' + escapeHtml(item.id) + '"' + (item.id === selectedId ? ' selected' : '') + '>' +
        escapeHtml(item.name || 'Document') + '</option>';
    }).join('');
  }
  const fileKindBtn = document.querySelector('#insert-panel [data-link-kind="file"]');
  if (fileKindBtn) fileKindBtn.disabled = !files.length;
}

async function refreshLinkAnchorOptions(docId, selectedAnchor) {
  const select = $('link-doc-anchor');
  if (!select) return;
  select.disabled = false;
  select.innerHTML = '<option value="">Début du document</option>';
  if (!docId) return;
  const doc = await storage.loadDoc(docId);
  const currentDocSelect = $('link-doc-select');
  if (!currentDocSelect || currentDocSelect.value !== docId) return;
  if (!doc) return;
  const anchors = headingAnchors(parseMarkdown(doc.markdown || ''));
  if (!anchors.length) {
    select.innerHTML = '<option value="">Aucun titre dans ce document</option>';
    select.disabled = true;
    return;
  }
  select.disabled = false;
  select.innerHTML = '<option value="">Début du document</option>' + anchors.map(function (item) {
    const indent = item.level > 1 ? '— '.repeat(item.level - 1) : '';
    return '<option value="' + escapeHtml(item.anchor) + '"' + (item.anchor === selectedAnchor ? ' selected' : '') + '>' +
      escapeHtml(indent + (item.text || item.anchor)) + '</option>';
  }).join('');
}

function currentLinkPanelKind() {
  const active = document.querySelector('#insert-panel [data-link-kind].is-active');
  return active ? active.getAttribute('data-link-kind') : 'external';
}

function setLinkPanelKind(kind) {
  if (kind === 'doc') {
    const select = $('link-doc-select');
    if (!select || select.disabled) return;
  }
  if (kind === 'file') {
    const fileSelect = $('link-file-select');
    if (!fileSelect || fileSelect.disabled) return;
  }
  document.querySelectorAll('#insert-panel [data-link-kind]').forEach(function (btn) {
    btn.classList.toggle('is-active', btn.getAttribute('data-link-kind') === kind);
  });
  const ext = $('link-external-fields');
  const doc = $('link-doc-fields');
  const file = $('link-file-fields');
  if (ext) ext.classList.toggle('hidden', kind !== 'external');
  if (doc) doc.classList.toggle('hidden', kind !== 'doc');
  if (file) file.classList.toggle('hidden', kind !== 'file');
  const err = $('link-error');
  if (err) err.classList.add('hidden');
}

function prepareInsertPanel() {
  const select = $('link-doc-select');
  refreshLinkDocOptions(select ? select.value : '');
  refreshLinkAnchorOptions(select ? select.value : '', '');
  refreshLinkFileOptions('');
  const currentKind = currentLinkPanelKind();
  if (currentKind === 'doc' && (!select || select.disabled)) setLinkPanelKind('external');
  if (currentKind === 'file') {
    const fileSelect = $('link-file-select');
    if (!fileSelect || fileSelect.disabled) setLinkPanelKind('external');
  }
  const err = $('link-error');
  if (err) err.classList.add('hidden');
  const tableErr = $('table-error');
  if (tableErr) tableErr.classList.add('hidden');
}

function resetLinkPanel() {
  state.panelLinkAnchor = null;
  state.panelLinkRange = null;
  const title = $('link-tool-title');
  if (title) title.textContent = 'Insérer un lien';
  const ok = $('link-ok-btn');
  if (ok) ok.textContent = 'Insérer le lien';
  const textInput = $('link-text-input');
  if (textInput) textInput.value = '';
  const urlInput = $('link-url-input');
  if (urlInput) urlInput.value = '';
  const err = $('link-error');
  if (err) err.classList.add('hidden');
  const status = $('link-status');
  if (status) { status.textContent = ''; status.classList.add('hidden'); }
  refreshLinkDocOptions('');
  refreshLinkAnchorOptions('', '');
  refreshLinkFileOptions('');
  setLinkPanelKind('external');
}

function openLinkDialog(options) {
  const opts = options || {};
  const surface = $('editor-surface');
  let anchor = opts.anchor || null;
  if (!anchor) {
    try {
      const sel = window.getSelection();
      if (sel && sel.rangeCount && surface && surface.contains(sel.anchorNode)) {
        let node = sel.anchorNode;
        if (node.nodeType === 3) node = node.parentNode;
        const found = node && node.closest ? node.closest('a[href]') : null;
        if (found && surface.contains(found)) anchor = found;
      }
    } catch (e) { /* ignore */ }
  }
  let range = null;
  try {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && !sel.isCollapsed && surface && surface.contains(sel.anchorNode) && surface.contains(sel.focusNode)) {
      range = sel.getRangeAt(0).cloneRange();
    }
  } catch (e) { range = null; }
  if (!range && state.contextRange) {
    try {
      const r = state.contextRange.cloneRange();
      if (surface && surface.contains(r.commonAncestorContainer)) range = r;
    } catch (e) { range = null; }
  }
  const initialHref = anchor ? (anchor.getAttribute('href') || '') : '';
  const initialLabel = anchor ? (anchor.textContent || '') : (range ? range.toString() : '');
  let kind = /^doc:/i.test(initialHref) ? 'doc' : (/^file:/i.test(initialHref) ? 'file' : 'external');
  const initialRest = /^doc:/i.test(initialHref) ? initialHref.slice(4) : '';
  const initialHash = initialRest.indexOf('#');
  const initialDocId = initialHash >= 0 ? initialRest.slice(0, initialHash) : initialRest;
  const initialAnchor = initialHash >= 0 ? initialRest.slice(initialHash + 1) : (anchor ? (anchor.getAttribute('data-doc-anchor') || '') : '');
  const initialFileId = /^file:/i.test(initialHref) ? initialHref.slice(5) : (anchor ? (anchor.getAttribute('data-file-id') || '') : '');
  state.panelLinkAnchor = anchor;
  state.panelLinkRange = range ? range.cloneRange() : null;
  openInsertPanel('link');
  refreshLinkDocOptions(initialDocId);
  refreshLinkAnchorOptions(initialDocId, initialAnchor);
  refreshLinkFileOptions(initialFileId);
  if (kind === 'doc') {
    const select = $('link-doc-select');
    if (!select || select.disabled) kind = 'external';
  }
  if (kind === 'file') {
    const fileSelect = $('link-file-select');
    if (!fileSelect || fileSelect.disabled) kind = 'external';
  }
  const title = $('link-tool-title');
  if (title) title.textContent = anchor ? 'Modifier le lien' : 'Insérer un lien';
  const ok = $('link-ok-btn');
  if (ok) ok.textContent = anchor ? 'Enregistrer le lien' : 'Insérer le lien';
  const textInput = $('link-text-input');
  if (textInput) textInput.value = initialLabel;
  const urlInput = $('link-url-input');
  if (urlInput) urlInput.value = /^(doc|file):/i.test(initialHref) ? '' : initialHref;
  const status = $('link-status');
  if (status) { status.textContent = ''; status.classList.add('hidden'); }
  const err = $('link-error');
  if (err) err.classList.add('hidden');
  setLinkPanelKind(kind);
  const card = $('link-tool-card');
  if (card && card.scrollIntoView) card.scrollIntoView({ block: 'nearest' });
  setTimeout(function () {
    if (kind === 'doc') {
      const select = $('link-doc-select');
      if (select) select.focus();
    } else if (kind === 'file') {
      const fileSelect = $('link-file-select');
      if (fileSelect) fileSelect.focus();
    } else if (initialHref && !/^(doc|file):/i.test(initialHref)) {
      if (urlInput) { urlInput.focus(); urlInput.select(); }
    } else if (textInput) {
      textInput.focus();
    }
  }, 40);
}

function submitLinkPanel() {
  const kind = currentLinkPanelKind();
  const textInput = $('link-text-input');
  const urlInput = $('link-url-input');
  const docSelect = $('link-doc-select');
  const errorEl = $('link-error');
  const statusEl = $('link-status');
  const showError = function (message) {
    if (!errorEl) return;
    errorEl.textContent = message;
    errorEl.classList.remove('hidden');
  };
  let text = textInput ? textInput.value.trim() : '';
  let target = '';
  if (kind === 'file') {
    const fileSelect = $('link-file-select');
    if (!fileSelect || !fileSelect.value) {
      showError('Choisissez un document téléchargeable dans la liste.');
      return;
    }
    target = 'file:' + fileSelect.value;
    if (!text) {
      const opt = fileSelect.options[fileSelect.selectedIndex];
      text = opt ? opt.textContent : 'Document';
    }
  } else if (kind === 'doc') {
    if (!docSelect || !docSelect.value) {
      showError('Choisissez un document dans la liste.');
      return;
    }
    const anchorSelect = $('link-doc-anchor');
    const anchorValue = anchorSelect && !anchorSelect.disabled ? anchorSelect.value : '';
    target = 'doc:' + docSelect.value + (anchorValue ? '#' + anchorValue : '');
    if (!text) {
      const opt = docSelect.options[docSelect.selectedIndex];
      text = opt ? opt.textContent : 'Document';
    }
  } else {
    const rawUrl = urlInput ? urlInput.value.trim() : '';
    target = normalizeExternalHref(rawUrl);
    if (!target) {
      showError('Adresse invalide. Utilisez https://…, mailto:… ou une adresse e-mail.');
      return;
    }
    if (!text) text = rawUrl;
  }
  if (errorEl) errorEl.classList.add('hidden');
  const anchor = state.panelLinkAnchor;
  const wasEditing = Boolean(anchor && anchor.isConnected);
  let ok = false;
  if (wasEditing) {
    applyLinkToAnchor(anchor, text, target);
    finishBlockEdit();
    ok = true;
  } else {
    const surface = $('editor-surface');
    if (surface) {
      let range = state.panelLinkRange;
      if (range) { try { range = range.cloneRange(); } catch (e) { range = null; } }
      if (!range || !surface.contains(range.commonAncestorContainer)) {
        const block = currentBlock() || firstEditableBlock();
        if (!block) {
          showError('Placez le curseur dans le document avant d’insérer un lien.');
          return;
        }
        range = document.createRange();
        range.selectNodeContents(block);
        range.collapse(false);
      }
      const link = document.createElement('a');
      applyLinkToAnchor(link, text, target);
      try {
        if (!range.collapsed) {
          const fragment = range.extractContents();
          link.appendChild(fragment);
          range.insertNode(link);
        } else {
          range.insertNode(link);
        }
        const after = document.createRange();
        after.setStartAfter(link);
        after.collapse(true);
        const sel = window.getSelection();
        if (sel) { sel.removeAllRanges(); sel.addRange(after); }
        state.contextRange = null;
        finishBlockEdit();
        ok = true;
      } catch (e) {
        showError('Impossible d’insérer le lien à cet endroit.');
      }
    }
  }
  if (ok) {
    state.panelLinkAnchor = null;
    state.panelLinkRange = null;
    const title = $('link-tool-title');
    if (title) title.textContent = 'Insérer un lien';
    const okBtn = $('link-ok-btn');
    if (okBtn) okBtn.textContent = 'Insérer le lien';
    if (textInput) textInput.value = '';
    if (urlInput) urlInput.value = '';
    if (statusEl) {
      statusEl.textContent = wasEditing ? 'Lien mis à jour.' : 'Lien inséré.';
      statusEl.classList.remove('hidden');
    }
    refreshLinkDocOptions('');
    refreshLinkAnchorOptions('', '');
    refreshLinkFileOptions('');
    setLinkPanelKind('external');
  }
}

function openTableDialog() {
  openInsertPanel('table');
  const card = $('table-tool-card');
  if (card && card.scrollIntoView) card.scrollIntoView({ block: 'nearest' });
  setTimeout(function () {
    const input = $('table-cols-input');
    if (input) { input.focus(); input.select(); }
  }, 40);
}

function submitTablePanel() {
  const rowsInput = $('table-rows-input');
  const colsInput = $('table-cols-input');
  const errorEl = $('table-error');
  const statusEl = $('table-status');
  if (errorEl) errorEl.classList.add('hidden');
  const rowCount = Math.max(2, Math.min(20, parseInt(rowsInput ? rowsInput.value : '3', 10) || 3));
  const colCount = Math.max(1, Math.min(8, parseInt(colsInput ? colsInput.value : '3', 10) || 3));
  const header = [];
  for (let c = 0; c < colCount; c++) header.push('Colonne ' + (c + 1));
  const rows = [header];
  for (let r = 1; r < rowCount; r++) {
    const row = [];
    for (let c = 0; c < colCount; c++) row.push('');
    rows.push(row);
  }
  const aligns = [];
  for (let c = 0; c < colCount; c++) aligns.push('left');
  const text = formatTableMarkdown(rows, aligns);
  const placed = insertBlockHtmlList([blocksToHtml([{ type: 'table', text: text }])], { afterBlock: currentBlock() });
  if (placed && placed.nodes && placed.nodes[0]) {
    const firstCell = placed.nodes[0].querySelector('th[contenteditable="true"], td[contenteditable="true"]');
    if (firstCell) {
      state.activeTableCell = firstCell;
      firstCell.focus();
      const sel = window.getSelection();
      if (sel) {
        const range = document.createRange();
        range.selectNodeContents(firstCell);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }
  }
  if (statusEl) {
    statusEl.textContent = 'Tableau ' + rowCount + ' × ' + colCount + ' inséré.';
    statusEl.classList.remove('hidden');
  }
}

// ------------------------------------------------------------
// Bibliotheque
// ------------------------------------------------------------

function libraryDocs() {
  const source = state.trashView ? state.trash : state.docs;
  const query = normalizeText($('library-search').value || '');
  if (!query) return source.slice();
  return source.filter(function (doc) {
    return normalizeText(doc.title + ' ' + (doc.preview || '')).indexOf(query) !== -1;
  });
}

function renderLibrary() {
  const host = $('library-list');
  if (!host) return;
  updateLibraryCounts();
  const docs = libraryDocs();
  if (!docs.length) {
    host.innerHTML = '<div class="library-empty">' +
      (state.trashView ? 'La corbeille est vide.' : ($('library-search').value ? 'Aucun document ne correspond à cette recherche.' : 'Aucun document. Créez-en un pour commencer à écrire.')) +
      '</div>';
    return;
  }
  host.innerHTML = docs.map(function (doc) {
    const words = wordCountOfDoc(doc);
    const actions = state.trashView
      ? '<button class="lib-btn" data-action="restore" data-id="' + escapeHtml(doc.id) + '">Restaurer</button>' +
        '<button class="lib-btn danger" data-action="delete" data-id="' + escapeHtml(doc.id) + '">Supprimer définitivement</button>'
      : '<button class="lib-btn" data-action="rename" data-id="' + escapeHtml(doc.id) + '">Renommer</button>' +
        '<button class="lib-btn" data-action="duplicate" data-id="' + escapeHtml(doc.id) + '">Dupliquer</button>' +
        '<button class="lib-btn" data-action="pin" data-id="' + escapeHtml(doc.id) + '">' + (doc.pinned ? 'Désépingler' : 'Épingler') + '</button>' +
        '<button class="lib-btn" data-action="export" data-id="' + escapeHtml(doc.id) + '">Exporter .md</button>' +
        '<button class="lib-btn danger" data-action="trash" data-id="' + escapeHtml(doc.id) + '">Corbeille</button>';
    return '<div class="doc-row" data-doc-row="' + escapeHtml(doc.id) + '">' +
      '<span class="doc-glyph" aria-hidden="true"><i></i><i></i><i></i><i></i></span>' +
      '<div style="min-width:0">' +
      '<p class="doc-title">' + escapeHtml(doc.title || 'Sans titre') + '</p>' +
      '<p class="doc-excerpt">' + escapeHtml(doc.preview || 'Document vide') + '</p>' +
      '</div>' +
      '<div class="doc-meta"><div class="doc-meta-text">' + escapeHtml(formatRelative(doc.updatedAt)) + '<br>' +
      words + ' mot' + (words > 1 ? 's' : '') + (doc.pinned ? ' <span class="folder-pill">Épinglé</span>' : '') +
      '</div><div class="lib-actions">' + actions + '</div></div>' +
      '</div>';
  }).join('');
}

async function handleLibraryClick(event) {
  const actionBtn = event.target.closest('[data-action]');
  if (actionBtn) {
    event.stopPropagation();
    const id = actionBtn.getAttribute('data-id');
    const action = actionBtn.getAttribute('data-action');
    if (action === 'rename') await renameDoc(id);
    if (action === 'duplicate') await duplicateDoc(id);
    if (action === 'pin') await togglePin(id);
    if (action === 'export') await exportDocById(id);
    if (action === 'trash') await trashDoc(id);
    if (action === 'restore') await restoreDoc(id);
    if (action === 'delete') await deleteDocPermanently(id);
    return;
  }
  const row = event.target.closest('[data-doc-row]');
  if (row) {
    await openDoc(row.getAttribute('data-doc-row'), { focus: true });
  }
}

async function renameDoc(id) {
  const doc = await storage.loadDoc(id);
  if (!doc) return;
  const title = await promptDialog('Renommer le document', 'Nouveau titre', doc.title || 'Sans titre', 'Renommer');
  if (title === null) return;
  doc.title = title.trim() || 'Sans titre';
  doc.updatedAt = Date.now();
  await storage.saveDoc(doc);
  if (state.current && state.current.id === id) {
    state.current.title = doc.title;
    $('doc-title').textContent = doc.title;
    document.title = doc.title + ' — ScribeMD 8';
    updateSubline();
  }
  await refreshDocs();
  refreshCurrentView();
}

async function duplicateDoc(id) {
  const doc = await storage.loadDoc(id);
  if (!doc) return;
  await createDocRecord((doc.title || 'Sans titre') + ' (copie)', doc.markdown || '');
  refreshCurrentView();
}

async function togglePin(id) {
  const doc = state.docs.find(function (d) { return d.id === id; }) || state.trash.find(function (d) { return d.id === id; });
  if (!doc) return;
  await storage.setPinned(id, !doc.pinned);
  await refreshDocs();
  refreshCurrentView();
}

async function trashDoc(id, skipConfirm) {
  const doc = state.docs.find(function (d) { return d.id === id; });
  if (!doc) return;
  if (!skipConfirm) {
    const ok = await confirmDialog('Mettre à la corbeille', '« ' + doc.title + ' » sera conservé dans la corbeille. Vous pourrez le restaurer.', 'Mettre à la corbeille', true);
    if (!ok) return;
  }
  await storage.trashDoc(id);
  await refreshDocs();
  if (state.current && state.current.id === id) {
    if (state.docs.length) await openDoc(state.docs[0].id, { skipSave: true });
    else { const fresh = await createDocRecord('Brouillon sans titre', ''); await openDoc(fresh.id, { skipSave: true, focus: true }); }
  }
  refreshCurrentView();
}

async function restoreDoc(id) {
  await storage.restoreDoc(id);
  await refreshDocs();
  refreshCurrentView();
}

async function deleteDocPermanently(id, skipConfirm) {
  const doc = state.trash.find(function (d) { return d.id === id; });
  if (!doc) return;
  if (!skipConfirm) {
    const ok = await confirmDialog('Supprimer définitivement', '« ' + doc.title + ' » sera supprimé sans possibilité de restauration.', 'Supprimer définitivement', true);
    if (!ok) return;
  }
  await storage.deleteDoc(id);
  await refreshDocs();
  if (state.current && state.current.id === id) {
    state.current = null;
    state.readOnlyDoc = false;
    const next = state.docs.find(function (d) { return d.deletedAt == null; });
    if (next) {
      await openDoc(next.id, { skipSave: true });
    } else {
      const created = await createDocRecord('Brouillon sans titre', '');
      await openDoc(created.id, { skipSave: true });
    }
  }
  refreshCurrentView();
}

function refreshCurrentView() {
  if (state.view === 'library') renderLibrary();
  if (state.view === 'editor') {
    renderDocSwitcher();
    renderTrashList();
    updateSubline();
    updateToc();
  }
  updateLibraryCounts();
}

function showLibrary(trash) {
  if (state.view !== 'editor') showView('editor');
  openLeftTab(trash ? 'trash' : 'documents');
  if (!trash) {
    const search = $('side-library-search');
    if (search) setTimeout(function () { search.focus(); }, 30);
  }
}

// ------------------------------------------------------------
// Vues
// ------------------------------------------------------------

function showView(view) {
  closeSlashMenu();
  hidePredictionBar();
  closeSettingsDrawer();
  if (view === 'settings') { openSettingsDrawer(); return; }
  state.view = view;
  const views = {
    editor: $('editor-shell'),
    library: $('library-view'),
    reading: $('reading-view')
  };
  Object.keys(views).forEach(function (key) {
    const el = views[key];
    if (el) el.classList.toggle('hidden', key !== view);
  });
  closeMenu();
  if (view === 'library') renderLibrary();
  if (view === 'editor') {
    setHistoryDiffVisible(state.leftTab === 'history');
    const scroller = $('editor-scroll');
    if (scroller) scroller.scrollTop = scroller.scrollTop;
  }
}

function openSettingsDrawer() {
  closeMenu();
  closeSlashMenu();
  if (state.view !== 'editor') showView('editor');
  openLeftTab('params');
  const btn = $('settings-open-btn');
  if (btn) btn.classList.add('is-active');
  applySettings();
  const panel = $('left-params-panel');
  if (panel) panel.scrollTop = 0;
}

function closeSettingsDrawer() {
  const btn = $('settings-open-btn');
  if (btn) btn.classList.remove('is-active');
}

function toggleSettingsDrawer() {
  if (state.leftTab === 'params' && state.panelSide) {
    openLeftTab('documents');
  } else {
    openSettingsDrawer();
  }
}

// ------------------------------------------------------------
// Lecture
// ------------------------------------------------------------

function syncReadingControls() {
  const s = state.settings;
  const set = function (id, value) { const el = $(id); if (el) el.value = value; };
  set('reading-font', s.font);
  set('reading-size', s.size);
  set('reading-lh', s.lh);
  const sizeVal = $('reading-size-val'); if (sizeVal) sizeVal.textContent = s.size + ' px';
  const lhVal = $('reading-lh-val'); if (lhVal) lhVal.textContent = (s.lh / 100).toFixed(1).replace('.', ',');
  const pagesOpt = $('reading-pages-option'); if (pagesOpt) pagesOpt.checked = Boolean(state.readingPagesEnabled);
  const pagesBtn = $('reading-pages-btn'); if (pagesBtn) pagesBtn.classList.toggle('is-active', Boolean(state.readingPagesEnabled));
}

async function setReadingPagesEnabled(enabled) {
  state.readingPagesEnabled = Boolean(enabled);
  state.settings.readingPages = state.readingPagesEnabled;
  await storage.setSetting('ui_readingPages', String(state.readingPagesEnabled));
  syncReadingControls();
  if (state.view === 'reading') applyReadingPagesMode();
}

function scheduleReadingPagesRebuild() {
  clearTimeout(state.readingRebuildTimer);
  state.readingRebuildTimer = setTimeout(function () {
    if (state.view === 'reading' && state.readingPagesEnabled) buildReadingPages();
  }, 140);
}

function buildReadingPages() {
  const wrap = $('reading-pages');
  const scroller = $('reading-scroll');
  if (!wrap || !scroller) return;
  const sheetHeight = Math.max(320, scroller.clientHeight - 70);
  const sheetWidth = Math.min(576, Math.max(260, scroller.clientWidth - 48));
  wrap.innerHTML = '';
  const sheets = [];
  let currentSheet = null;
  let currentProse = null;

  function newSheet(withTitle) {
    currentSheet = document.createElement('article');
    currentSheet.className = 'reading-page-sheet';
    currentSheet.style.height = sheetHeight + 'px';
    currentSheet.style.width = sheetWidth + 'px';
    currentProse = document.createElement('div');
    currentProse.className = 'reading-prose';
    if (withTitle) {
      const chapter = document.querySelector('#reading-view .reading-page .reading-chapter');
      const title = $('reading-title');
      if (chapter && chapter.textContent.trim()) currentSheet.appendChild(chapter.cloneNode(true));
      if (title && title.textContent.trim()) currentSheet.appendChild(title.cloneNode(true));
    }
    currentSheet.appendChild(currentProse);
    wrap.appendChild(currentSheet);
    sheets.push(currentSheet);
  }

  newSheet(true);
  const content = $('reading-content');
  const blocks = content ? Array.from(content.children) : [];
  blocks.forEach(function (block) {
    const clone = block.cloneNode(true);
    currentProse.appendChild(clone);
    if (currentSheet.scrollHeight > sheetHeight + 2) {
      if (currentProse.children.length > 1) {
        currentProse.removeChild(clone);
        newSheet(false);
        currentProse.appendChild(clone);
      } else {
        // Bloc plus haut qu'une page : il reste seul sur sa page, sans etre coupe.
        currentSheet.style.height = 'auto';
        newSheet(false);
      }
    }
  });
  if (!blocks.length) {
    const empty = document.createElement('p');
    empty.className = 'blk';
    empty.textContent = 'Document vide.';
    currentProse.appendChild(empty);
  }
  state.readingPages = sheets;
  if (state.readingPageIndex >= sheets.length) state.readingPageIndex = sheets.length - 1;
  if (state.readingPageIndex < 0) state.readingPageIndex = 0;
  showReadingPage(state.readingPageIndex);
}

function showReadingPage(index) {
  if (!state.readingPages.length) { updateReadingProgress(); return; }
  const total = state.readingPages.length;
  state.readingPageIndex = Math.max(0, Math.min(total - 1, index));
  state.readingPages.forEach(function (sheet, i) {
    sheet.classList.toggle('hidden', i !== state.readingPageIndex);
  });
  const label = $('reading-page-label');
  if (label) label.textContent = 'Page ' + (state.readingPageIndex + 1) + ' / ' + total;
  const prev = $('reading-prev-page');
  if (prev) prev.disabled = state.readingPageIndex <= 0;
  const next = $('reading-next-page');
  if (next) next.disabled = state.readingPageIndex >= total - 1;
  const scroller = $('reading-scroll');
  if (scroller) scroller.scrollTop = 0;
  updateReadingProgress();
}

function applyReadingPagesMode() {
  const shell = $('reading-view');
  const page = document.querySelector('#reading-view .reading-page');
  const wrap = $('reading-pages');
  const controls = $('reading-pages-controls');
  const enabled = Boolean(state.readingPagesEnabled);
  if (shell) shell.classList.toggle('paged', enabled);
  if (wrap) wrap.classList.toggle('hidden', !enabled);
  if (page) page.classList.toggle('hidden', enabled);
  if (controls) controls.classList.toggle('hidden', !enabled);
  syncReadingControls();
  if (enabled) {
    state.readingPageIndex = 0;
    buildReadingPages();
  } else {
    state.readingPages = [];
    state.readingPageIndex = 0;
    const scroller = $('reading-scroll');
    if (scroller) scroller.scrollTop = 0;
    updateReadingProgress();
  }
}

function openReading() {
  if (!state.current) return;
  saveCurrent();
  const doc = state.current;
  const title = ($('doc-title').textContent || '').trim() || doc.title || 'Sans titre';
  const blocks = currentBlocks();
  $('reading-title').textContent = title;
  $('reading-top-title').textContent = title;
  $('reading-content').innerHTML = blocksToHtml(blocks, { reading: true });
  hydrateImages($('reading-content')).then(function () {
    if (state.readingPagesEnabled && state.view === 'reading') buildReadingPages();
  });
  $('reading-words').textContent = countWords(blocks) + ' mots';
  const options = $('reading-options');
  if (options) options.classList.add('hidden');
  const aaBtn = $('reading-aa-btn');
  if (aaBtn) aaBtn.setAttribute('aria-expanded', 'false');
  state.readingReturn = state.view === 'library' ? 'library' : 'editor';
  state.readingPageIndex = 0;
  showView('reading');
  syncReadingControls();
  applyReadingPagesMode();
}

function exitReading() {
  const options = $('reading-options');
  if (options) options.classList.add('hidden');
  showView(state.readingReturn || 'editor');
}

function updateReadingProgress() {
  const scroller = $('reading-scroll');
  if (!scroller) return;
  const bar = $('reading-progress-bar');
  const percent = $('reading-percent');
  const label = $('reading-progress-label');
  if (state.readingPagesEnabled) {
    const total = Math.max(1, state.readingPages.length || 1);
    const index = Math.min(total - 1, Math.max(0, state.readingPageIndex));
    const pct = Math.round(((index + 1) / total) * 100);
    if (bar) bar.style.width = pct + '%';
    if (percent) percent.textContent = pct + ' %';
    if (label) label.textContent = 'page ' + (index + 1) + ' / ' + total;
    return;
  }
  const max = scroller.scrollHeight - scroller.clientHeight;
  const pct = max > 0 ? Math.max(0, Math.min(100, Math.round(scroller.scrollTop / max * 100))) : 100;
  if (bar) bar.style.width = pct + '%';
  if (percent) percent.textContent = pct + ' %';
  if (label) {
    const total = Math.max(1, Math.ceil(scroller.scrollHeight / Math.max(1, scroller.clientHeight)));
    const page = Math.min(total, 1 + Math.floor(scroller.scrollTop / Math.max(1, scroller.clientHeight)));
    label.textContent = 'page ' + page + ' / ' + total;
  }
}

// ------------------------------------------------------------
// Export / import
// ------------------------------------------------------------

function downloadText(filename, text, mime) {
  const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
}

function safeFileName(value) {
  return String(value || 'document').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'document';
}

function isTauriApp() {
  try {
    return Boolean(window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === 'function');
  } catch (e) {
    return false;
  }
}

function tauriInvoke(command, args) {
  return window.__TAURI__.core.invoke(command, args || {});
}

function basenamePath(path) {
  const clean = String(path || '').replace(/\\/g, '/');
  const idx = clean.lastIndexOf('/');
  return idx >= 0 ? clean.slice(idx + 1) : clean;
}

function splitTitleFromFile(text, fallbackTitle) {
  const normalized = String(text || '').normalize('NFC').replace(/\r\n?/g, '\n');
  const match = normalized.match(/^#\s+(.+)\n?/);
  if (match && normalized.indexOf('# ') === 0) {
    return {
      title: match[1].trim() || fallbackTitle,
      markdown: normalized.slice(match[0].length).replace(/^\n+/, '').replace(/\s+$/, '')
    };
  }
  return { title: fallbackTitle, markdown: normalized.replace(/\s+$/, '') };
}

function composeFileContent(title, markdown) {
  return '# ' + (title || 'Sans titre') + '\n\n' + String(markdown || '').replace(/\s+$/, '') + '\n';
}

function currentDocTitle() {
  return ($('doc-title').textContent || '').replace(/\s+/g, ' ').trim() || (state.current && state.current.title) || 'Sans titre';
}

async function createDocFromOpenedFile(text, fileName, linked) {
  const fallbackTitle = String(fileName || 'Document').replace(/\.(md|markdown|txt)$/i, '') || 'Document';
  const parsed = splitTitleFromFile(text, fallbackTitle);
  await flushSave();
  const doc = await createDocRecord(parsed.title, parsed.markdown);
  if (linked) state.linkedFiles[doc.id] = linked;
  await openDoc(doc.id, { skipSave: true, focus: true });
  updateSubline();
}

async function openLinkedFile() {
  if (!state.current) return;
  await flushSave();
  try {
    if (isTauriApp()) {
      const path = await tauriInvoke('md_file_open_dialog');
      if (!path) return;
      const text = await tauriInvoke('md_file_read', { path: path });
      if (String(text || '').length > 5 * 1024 * 1024) {
        await infoDialog('Fichier trop volumineux', 'La taille maximale est de 5 Mo.');
        return;
      }
      const name = basenamePath(path);
      await createDocFromOpenedFile(text, name, { kind: 'native', path: path, name: name });
      return;
    }
    if (typeof window.showOpenFilePicker === 'function') {
      const handles = await window.showOpenFilePicker({
        multiple: false,
        types: [{ description: 'Markdown', accept: { 'text/markdown': ['.md', '.markdown'], 'text/plain': ['.txt'] } }]
      });
      if (!handles || !handles.length) return;
      const handle = handles[0];
      const file = await handle.getFile();
      if (file.size > 5 * 1024 * 1024) {
        await infoDialog('Fichier trop volumineux', 'La taille maximale est de 5 Mo.');
        return;
      }
      const text = await file.text();
      const name = handle.name || file.name || 'document.md';
      await createDocFromOpenedFile(text, name, { kind: 'web', handle: handle, name: name });
      return;
    }
    state.pendingOpenLinked = true;
    $('import-md-input').click();
  } catch (error) {
    if (error && error.name === 'AbortError') return;
    await infoDialog('Ouverture impossible', String(error && error.message ? error.message : error));
  }
}

async function saveFileAs() {
  if (!state.current) return;
  await flushSave();
  const title = currentDocTitle();
  const content = composeFileContent(title, currentMarkdown());
  const suggested = safeFileName(title) + '.md';
  try {
    if (isTauriApp()) {
      const path = await tauriInvoke('md_file_save_dialog', { suggested: suggested });
      if (!path) return;
      await tauriInvoke('md_file_write', { path: path, content: content });
      state.linkedFiles[state.current.id] = { kind: 'native', path: path, name: basenamePath(path) };
      updateSubline();
      setSaveLabel('Fichier enregistré · ' + formatTime(Date.now()), 'idle');
      return;
    }
    if (typeof window.showSaveFilePicker === 'function') {
      const handle = await window.showSaveFilePicker({
        suggestedName: suggested,
        types: [{ description: 'Markdown', accept: { 'text/markdown': ['.md'] } }]
      });
      const writable = await handle.createWritable();
      await writable.write(content);
      await writable.close();
      state.linkedFiles[state.current.id] = { kind: 'web', handle: handle, name: handle.name || suggested };
      updateSubline();
      setSaveLabel('Fichier enregistré · ' + formatTime(Date.now()), 'idle');
      return;
    }
    downloadText(suggested, content, 'text/markdown;charset=utf-8');
    state.linkedFiles[state.current.id] = { kind: 'web', handle: null, name: suggested };
    updateSubline();
  } catch (error) {
    if (error && error.name === 'AbortError') return;
    await infoDialog('Enregistrement impossible', String(error && error.message ? error.message : error));
  }
}

async function saveLinkedFile() {
  if (!state.current) return;
  await flushSave();
  const linked = state.linkedFiles[state.current.id];
  if (!linked) { await saveFileAs(); return; }
  const title = currentDocTitle();
  const content = composeFileContent(title, currentMarkdown());
  try {
    if (linked.kind === 'native' && linked.path) {
      await tauriInvoke('md_file_write', { path: linked.path, content: content });
    } else if (linked.kind === 'web' && linked.handle) {
      const writable = await linked.handle.createWritable();
      await writable.write(content);
      await writable.close();
    } else {
      downloadText(linked.name || (safeFileName(title) + '.md'), content, 'text/markdown;charset=utf-8');
    }
    setSaveLabel('Fichier enregistré · ' + formatTime(Date.now()), 'idle');
    updateSubline();
  } catch (error) {
    await infoDialog('Enregistrement impossible', String(error && error.message ? error.message : error));
  }
}

function saveManual() {
  state.dirty = true;
  saveCurrent().then(function () {
    const id = state.current && state.current.id;
    if (id && state.linkedFiles[id]) saveLinkedFile();
  });
}

function exportFormatDef(format) {
  return EXPORT_FORMATS.find(function (item) { return item.id === format; }) || EXPORT_FORMATS[0];
}

function documentImageIds(markdown) {
  const ids = [];
  const seen = {};
  const matches = String(markdown || '').match(/img:([A-Za-z0-9_-]+)/g) || [];
  matches.forEach(function (token) {
    const id = token.slice(4);
    if (!seen[id]) { seen[id] = true; ids.push(id); }
  });
  return ids;
}

async function buildImageMapForDocs(docs) {
  await ensureImagesLoaded();
  const ids = [];
  const seen = {};
  docs.forEach(function (doc) {
    documentImageIds(doc.markdown).forEach(function (id) {
      if (!seen[id]) { seen[id] = true; ids.push(id); }
    });
  });
  const map = {};
  const images = [];
  const missing = [];
  const usedNames = {};
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const meta = (state.images || []).find(function (item) { return item.id === id; });
    let full = null;
    try { full = await storage.getImage(id); } catch (e) { full = null; }
    if (full && full.data) {
      let name = safeZipName(full.name || ('image-' + id));
      if (!/\.[A-Za-z0-9]{2,5}$/.test(name)) name += extensionForMime(full.mime || '');
      if (usedNames[name]) {
        const dot = name.lastIndexOf('.');
        name = (dot > 0 ? name.slice(0, dot) : name) + '-' + id.slice(-4) + (dot > 0 ? name.slice(dot) : '');
      }
      usedNames[name] = true;
      map[id] = 'images/' + name;
      images.push({ name: 'images/' + name, data: dataUrlToBytes(full.data) });
    } else {
      missing.push((meta && meta.name ? meta.name : id) + ' — img:' + id);
    }
  }
  return { ids: ids, map: map, images: images, missing: missing };
}

function markdownWithImagePaths(markdown, imageMap) {
  let md = String(markdown || '');
  Object.keys(imageMap || {}).forEach(function (id) {
    md = md.replace(new RegExp('img:' + escapeRegExp(id), 'g'), imageMap[id]);
  });
  return md;
}

function htmlWithImagePaths(title, markdown, imageMap) {
  let html = markdownToHtml(title, markdown);
  Object.keys(imageMap || {}).forEach(function (id) {
    html = html.replace(new RegExp('src="img:' + escapeRegExp(id) + '"', 'g'), 'src="' + escapeHtml(imageMap[id]) + '"');
    html = html.replace(new RegExp('img:' + escapeRegExp(id), 'g'), imageMap[id]);
  });
  return html;
}

function formatDocumentExport(format, title, markdown, imageMap) {
  const def = exportFormatDef(format);
  const cleanTitle = title || 'Sans titre';
  if (def.id === 'html') {
    return { filename: safeFileName(cleanTitle) + '.html', mime: def.mime, bytes: new TextEncoder().encode(htmlWithImagePaths(cleanTitle, markdown, imageMap)) };
  }
  if (def.id === 'md') {
    const md = '# ' + cleanTitle + '\n\n' + markdownWithImagePaths(markdown, imageMap) + '\n';
    return { filename: safeFileName(cleanTitle) + '.md', mime: def.mime, bytes: new TextEncoder().encode(md) };
  }
  if (def.id === 'rtf') return { filename: safeFileName(cleanTitle) + '.rtf', mime: def.mime, bytes: new TextEncoder().encode(markdownToRtf(cleanTitle, markdown)) };
  if (def.id === 'tex') return { filename: safeFileName(cleanTitle) + '.tex', mime: def.mime, bytes: new TextEncoder().encode(markdownToLatex(cleanTitle, markdown)) };
  if (def.id === 'docx') return { filename: safeFileName(cleanTitle) + '.docx', mime: def.mime, bytes: markdownToDocx(cleanTitle, markdown) };
  if (def.id === 'odt') return { filename: safeFileName(cleanTitle) + '.odt', mime: def.mime, bytes: markdownToOdt(cleanTitle, markdown) };
  if (def.id === 'pdf') return { filename: safeFileName(cleanTitle) + '.pdf', mime: def.mime, bytes: markdownToPdf(cleanTitle, markdown) };
  return { filename: safeFileName(cleanTitle) + '.epub', mime: def.mime, bytes: markdownToEpub(cleanTitle, markdown) };
}

function downloadExportResult(result) {
  if (!result) return;
  if (result.bytes instanceof Uint8Array) downloadBytes(result.filename, result.bytes, result.mime);
  else downloadText(result.filename, String(result.bytes || ''), result.mime);
}

async function buildSingleDocumentExport(title, markdown, format, includeImages) {
  const cleanTitle = title || 'Sans titre';
  const def = exportFormatDef(format);
  const mapInfo = includeImages
    ? await buildImageMapForDocs([{ title: cleanTitle, markdown: markdown }])
    : { ids: [], map: {}, images: [], missing: [] };
  const main = formatDocumentExport(def.id, cleanTitle, markdown, mapInfo.map);
  if (includeImages && mapInfo.ids.length > 0) {
    const entries = [];
    if (mapInfo.missing.length) {
      entries.push({ name: 'liens-images.txt', data: 'Images non accessibles — liens conservés :\n' + mapInfo.missing.join('\n') + '\n' });
    }
    mapInfo.images.forEach(function (entry) { entries.push(entry); });
    entries.push({ name: main.filename, data: main.bytes });
    return { filename: safeFileName(cleanTitle) + '-export.zip', mime: 'application/zip', bytes: buildZip(entries) };
  }
  return main;
}

async function exportDocWithOptions(docId, format, includeImages) {
  await flushSave();
  const doc = await storage.loadDoc(docId);
  if (!doc) return;
  try {
    const result = await buildSingleDocumentExport(doc.title || 'Sans titre', doc.markdown || '', format || 'md', Boolean(includeImages));
    downloadExportResult(result);
  } catch (error) {
    await infoDialog('Export impossible', String(error && error.message ? error.message : error));
  }
}

async function exportFolderWithOptions(options) {
  await flushSave();
  const opts = options || {};
  const base = normalizeFolderPath(state.docFolderPath);
  const metas = folderDocs(base, true);
  if (!metas.length) {
    await infoDialog('Export du dossier', 'Aucun document dans ce dossier.');
    return;
  }
  const docs = [];
  for (let i = 0; i < metas.length; i++) {
    const doc = await storage.loadDoc(metas[i].id);
    if (doc) docs.push(doc);
  }
  if (!docs.length) return;
  const format = exportFormatDef(opts.format || 'md').id;
  const includeImages = Boolean(opts.includeImages);
  const folderName = base ? folderDisplayName(base) : 'bibliotheque';
  try {
    if (opts.merge) {
      const merged = docs.map(function (doc) {
        let md = String(doc.markdown || '').trim();
        const title = doc.title || 'Sans titre';
        if (!/^#\s+/.test(md.split('\n')[0] || '')) md = '# ' + title + '\n\n' + md;
        return md;
      }).join('\n\n---\n\n');
      const result = await buildSingleDocumentExport(folderName, merged, format, includeImages);
      result.filename = safeFileName(folderName) + (result.filename.endsWith('-export.zip') ? '-dossier-export.zip' : result.filename.slice(safeFileName(folderName).length));
      downloadExportResult(result);
      return;
    }
    const mapInfo = includeImages
      ? await buildImageMapForDocs(docs)
      : { ids: [], map: {}, images: [], missing: [] };
    const entries = [];
    const usedNames = {};
    docs.forEach(function (doc) {
      const main = formatDocumentExport(format, doc.title || 'Sans titre', doc.markdown || '', mapInfo.map);
      let name = safeZipName(main.filename);
      if (usedNames[name]) {
        const dot = name.lastIndexOf('.');
        name = (dot > 0 ? name.slice(0, dot) : name) + '-' + String(doc.id).slice(-4) + (dot > 0 ? name.slice(dot) : '');
      }
      usedNames[name] = true;
      entries.push({ name: name, data: main.bytes });
    });
    if (includeImages) {
      if (mapInfo.missing.length) entries.unshift({ name: 'liens-images.txt', data: 'Images non accessibles — liens conservés :\n' + mapInfo.missing.join('\n') + '\n' });
      mapInfo.images.forEach(function (entry) { entries.push(entry); });
    }
    downloadZipBytes(safeFileName(folderName) + '-export.zip', buildZip(entries));
  } catch (error) {
    await infoDialog('Export impossible', String(error && error.message ? error.message : error));
  }
}

async function exportMarkdown() {
  await flushSave();
  if (!state.current) return;
  const title = ($('doc-title').textContent || '').trim() || state.current.title || 'Sans titre';
  const md = currentMarkdown();
  const content = '# ' + title + '\n\n' + md + '\n';
  downloadText(safeFileName(title) + '.md', content, 'text/markdown;charset=utf-8');
}

async function exportDocById(id) {
  const doc = await storage.loadDoc(id);
  if (!doc) return;
  const content = '# ' + (doc.title || 'Sans titre') + '\n\n' + (doc.markdown || '') + '\n';
  downloadText(safeFileName(doc.title) + '.md', content, 'text/markdown;charset=utf-8');
}

const EXPORT_FORMATS = [
  { id: 'md', label: 'Markdown', desc: '.md — texte brut universel', mime: 'text/markdown;charset=utf-8', ext: '.md' },
  { id: 'html', label: 'HTML', desc: '.html — page autonome', mime: 'text/html;charset=utf-8', ext: '.html' },
  { id: 'docx', label: 'Word', desc: '.docx — Microsoft Word / LibreOffice', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: '.docx' },
  { id: 'odt', label: 'OpenDocument', desc: '.odt — LibreOffice Writer', mime: 'application/vnd.oasis.opendocument.text', ext: '.odt' },
  { id: 'rtf', label: 'RTF', desc: '.rtf — texte enrichi', mime: 'application/rtf', ext: '.rtf' },
  { id: 'pdf', label: 'PDF', desc: '.pdf — mise en page sobre', mime: 'application/pdf', ext: '.pdf' },
  { id: 'tex', label: 'LaTeX', desc: '.tex — source LaTeX', mime: 'text/x-tex;charset=utf-8', ext: '.tex' },
  { id: 'epub', label: 'EPUB', desc: '.epub — livre numérique', mime: 'application/epub+zip', ext: '.epub' }
];

async function exportCurrentAs(format) {
  await flushSave();
  if (!state.current) return;
  const title = ($('doc-title').textContent || '').trim() || state.current.title || 'Sans titre';
  const md = currentMarkdown();
  const name = safeFileName(title);
  try {
    if (format === 'md') {
      downloadText(name + '.md', '# ' + title + '\n\n' + md + '\n', 'text/markdown;charset=utf-8');
    } else if (format === 'html') {
      downloadText(name + '.html', markdownToHtml(title, md), 'text/html;charset=utf-8');
    } else if (format === 'rtf') {
      downloadText(name + '.rtf', markdownToRtf(title, md), 'application/rtf;charset=utf-8');
    } else if (format === 'tex') {
      downloadText(name + '.tex', markdownToLatex(title, md), 'text/x-tex;charset=utf-8');
    } else if (format === 'docx') {
      downloadBytes(name + '.docx', markdownToDocx(title, md), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    } else if (format === 'odt') {
      downloadBytes(name + '.odt', markdownToOdt(title, md), 'application/vnd.oasis.opendocument.text');
    } else if (format === 'pdf') {
      downloadBytes(name + '.pdf', markdownToPdf(title, md), 'application/pdf');
    } else if (format === 'epub') {
      downloadBytes(name + '.epub', markdownToEpub(title, md), 'application/epub+zip');
    }
  } catch (error) {
    await infoDialog('Export impossible', String(error && error.message ? error.message : error));
  }
}

function openExportDialog() {
  if (!state.current) return;
  const card = showModal(
    '<h2>Exporter le document</h2>' +
    '<p>Choisissez le format d’export. Le Markdown reste le format natif ; les autres formats sont générés localement, sans service externe.</p>' +
    '<div class="export-format-list">' +
    EXPORT_FORMATS.map(function (item) {
      return '<button type="button" class="export-format-btn" data-export-format="' + item.id + '">' +
        '<span class="export-format-name">' + escapeHtml(item.label) + '</span>' +
        '<span class="export-format-desc">' + escapeHtml(item.desc) + '</span>' +
      '</button>';
    }).join('') +
    '</div>' +
    '<div class="modal-actions"><button class="btn btn-ghost" id="modal-cancel-btn" type="button">Annuler</button></div>'
  );
  card.querySelectorAll('[data-export-format]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const format = btn.getAttribute('data-export-format');
      hideModal();
      exportCurrentAs(format);
    });
  });
  const cancel = card.querySelector('#modal-cancel-btn');
  if (cancel) cancel.addEventListener('click', hideModal);
  $('modal-overlay').onclick = function (event) { if (event.target === $('modal-overlay')) hideModal(); };
}

async function exportAllData() {
  await flushSave();
  const all = await storage.listDocs(true);
  const docs = [];
  for (const meta of all) {
    const doc = await storage.loadDoc(meta.id);
    if (doc) docs.push(doc);
  }
  const imageMetas = await storage.listImages();
  const images = [];
  for (let i = 0; i < imageMetas.length; i++) {
    const full = await storage.getImage(imageMetas[i].id);
    if (full) images.push(full);
  }
  const attachmentMetas = await storage.listAttachments();
  const files = [];
  for (let i = 0; i < attachmentMetas.length; i++) {
    const full = await storage.getAttachment(attachmentMetas[i].id);
    if (full) files.push(full);
  }
  const fontMetas = await storage.listFonts();
  const fonts = [];
  for (let i = 0; i < fontMetas.length; i++) {
    const full = await storage.getFont(fontMetas[i].id);
    if (full) fonts.push(full);
  }
  const payload = {
    app: 'ScribeMD 8',
    version: 4,
    exportedAt: new Date().toISOString(),
    settings: state.settings,
    shortcuts: state.shortcuts,
    mediaFolders: state.mediaFolders || [],
    documents: docs,
    images: images,
    files: files,
    fonts: fonts
  };
  downloadText('scribemd8-export-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(payload, null, 2), 'application/json');
}

async function importAllData(file) {
  const text = await file.text();
  let payload;
  try { payload = JSON.parse(text); } catch (e) { await infoDialog('Import impossible', 'Le fichier ne contient pas un JSON valide.'); return; }
  const docs = Array.isArray(payload.documents) ? payload.documents : [];
  const images = Array.isArray(payload.images) ? payload.images : [];
  const files = Array.isArray(payload.files) ? payload.files : [];
  const fonts = Array.isArray(payload.fonts) ? payload.fonts : [];
  if (!docs.length && !images.length && !files.length && !fonts.length) { await infoDialog('Import terminé', 'Aucun document dans ce fichier.'); return; }
  const ok = await confirmDialog('Restaurer un export', 'Importer ' + docs.length + ' document(s), ' + images.length + ' image(s), ' + files.length + ' fichier(s) et ' + fonts.length + ' police(s) depuis ce fichier ? Les éléments de même identifiant seront remplacés.', 'Importer', false);
  if (!ok) return;
  await flushSave();
  if (payload.shortcuts && typeof payload.shortcuts === 'object') {
    state.shortcuts = mergeShortcuts(payload.shortcuts);
    await persistShortcuts();
  }
  if (Array.isArray(payload.mediaFolders)) {
    const merged = new Set((state.mediaFolders || []).concat(payload.mediaFolders).map(normalizeFolderPath).filter(Boolean));
    state.mediaFolders = Array.from(merged);
    await persistMediaFolders();
  }
  for (const image of images) {
    if (!image || !image.id || !image.data) continue;
    try { await storage.saveImage(image); state.imageCache[image.id] = image.data; } catch (e) { /* continue */ }
  }
  if (images.length) await ensureImagesLoaded();
  for (const attachment of files) {
    if (!attachment || !attachment.id || !attachment.data) continue;
    try { await storage.saveAttachment(attachment); } catch (e) { /* continue */ }
  }
  if (files.length) await ensureAttachmentsLoaded();
  for (const font of fonts) {
    if (!font || !font.id || !font.data) continue;
    try { await storage.saveFont(font); } catch (e) { /* continue */ }
  }
  if (fonts.length) {
    state.customFonts = await storage.listFonts();
    await registerCustomFonts();
  }
  for (const doc of docs) {
    if (!doc || !doc.id) continue;
    const saved = await storage.saveDoc({
      id: doc.id,
      title: doc.title || 'Sans titre',
      markdown: doc.markdown || '',
      createdAt: doc.createdAt || doc.created_at || Date.now(),
      updatedAt: doc.updatedAt || doc.updated_at || Date.now()
    });
    if (doc.pinned) await storage.setPinned(saved.id, true);
    if (doc.deletedAt != null) await storage.trashDoc(saved.id);
  }
  await refreshDocs();
  if (state.current && state.docs.some(function (d) { return d.id === state.current.id; })) {
    await openDoc(state.current.id, { skipSave: true });
  } else if (state.docs.length) {
    await openDoc(state.docs[0].id, { skipSave: true });
  }
  updateLibraryCounts();
  applySettings();
  await infoDialog('Import terminé', docs.length + ' document(s), ' + images.length + ' image(s), ' + files.length + ' fichier(s) et ' + fonts.length + ' police(s) importé(s).');
}

async function importMarkdownFile(file) {
  try {
    const plain = /\.(md|markdown|txt|rtf|html|htm|xhtml|tex|latex)$/i.test(file.name || '');
    const input = plain ? await file.text() : new Uint8Array(await file.arrayBuffer());
    const parsed = await importDocument(file.name || 'document', input);
    await flushSave();
    const doc = await createDocRecord(parsed.title, parsed.markdown);
    await openDoc(doc.id, { skipSave: true, focus: true });
  } catch (error) {
    await infoDialog('Import impossible', String(error && error.message ? error.message : error));
  }
}

// ------------------------------------------------------------
// Menu, palette, modales
// ------------------------------------------------------------

function closeMenu() {
  const menu = $('main-menu');
  if (menu) menu.classList.add('hidden');
}

function toggleMenu() {
  closeSlashMenu();
  hidePredictionBar();
  closeMenu();
  if (state.leftTab === 'params' && state.panelSide) openLeftTab('documents');
  else openSettingsDrawer();
}

function bindMenuAccordions() {
  const menu = $('main-menu');
  if (!menu) return;
  menu.addEventListener('click', function (event) {
    const head = event.target.closest('.mm-acc-head');
    if (head) {
      const acc = head.closest('.mm-acc');
      const panel = acc ? acc.querySelector('.mm-acc-panel') : null;
      if (!panel) return;
      const willOpen = panel.classList.contains('hidden');
      menu.querySelectorAll('.mm-acc').forEach(function (item) {
        const h = item.querySelector('.mm-acc-head');
        const p = item.querySelector('.mm-acc-panel');
        if (!h || !p) return;
        if (item === acc) {
          h.classList.toggle('is-open', willOpen);
          p.classList.toggle('hidden', !willOpen);
        } else {
          h.classList.remove('is-open');
          p.classList.add('hidden');
        }
      });
      return;
    }
    const item = event.target.closest('[data-cmd]');
    if (item) {
      const cmd = item.getAttribute('data-cmd');
      closeMenu();
      runCommand(cmd);
    }
  });
}

const COMMANDS = [
  { id: 'new-doc', label: 'Nouveau document', group: 'Fichier', hint: 'Ctrl N' },
  { id: 'open-library', label: 'Bibliothèque — mes documents', group: 'Fichier', hint: 'Ctrl P' },
  { id: 'open-file', label: 'Ouvrir un fichier .md…', group: 'Fichier', hint: '' },
  { id: 'save-file', label: 'Enregistrer dans un fichier disque', group: 'Fichier', hint: '' },
  { id: 'save-file-as', label: 'Enregistrer sous…', group: 'Fichier', hint: '' },
  { id: 'import-md', label: 'Importer un fichier (.md, .docx, .odt, .rtf, HTML, EPUB)', group: 'Fichier', hint: '' },
  { id: 'save', label: 'Enregistrer', group: 'Fichier', hint: 'Ctrl S' },
  { id: 'export-doc', label: 'Exporter le document (choisir le format)', group: 'Fichier', hint: 'Ctrl E' },
  { id: 'export-md', label: 'Exporter en Markdown (.md)', group: 'Fichier', hint: '' },
  { id: 'export-all', label: 'Exporter toutes les données', group: 'Fichier', hint: '' },
  { id: 'undo', label: 'Annuler', group: 'Édition', hint: 'Ctrl Z' },
  { id: 'redo', label: 'Rétablir', group: 'Édition', hint: 'Ctrl Y' },
  { id: 'find-replace', label: 'Rechercher et remplacer…', group: 'Édition', hint: 'Ctrl H' },
  { id: 'stats', label: 'Statistiques du document', group: 'Édition', hint: '' },
  { id: 'relecteur', label: 'Relecteur - correcteur local', group: 'Édition', hint: 'Ctrl R' },
  { id: 'dictionary', label: 'Dictionnaire - définitions, étymologie, synonymes', group: 'Édition', hint: 'hors ligne' },
  { id: 'insert-link', label: 'Insérer un lien (document ou adresse web)', group: 'Édition', hint: '' },
  { id: 'insert-image', label: 'Insérer une image depuis le disque', group: 'Édition', hint: '' },
  { id: 'insert-table', label: 'Insérer un tableau', group: 'Édition', hint: '' },
  { id: 'image-library', label: 'Images - bibliothèque locale', group: 'Édition', hint: '' },
  { id: 'toggle-source', label: 'Code Markdown brut', group: 'Affichage', hint: 'Ctrl Maj M' },
  { id: 'reading', label: 'Mode lecture', group: 'Affichage', hint: 'Ctrl L' },
  { id: 'fullscreen', label: 'Plein écran', group: 'Affichage', hint: 'F11' },
  { id: 'toggle-panels', label: 'Afficher / masquer les panneaux', group: 'Affichage', hint: '' },
  { id: 'toggle-side-panel', label: 'Panneau Documents (afficher / masquer)', group: 'Affichage', hint: 'redimensionnable' },
  { id: 'toggle-toc-panel', label: 'Panneau Sommaire / Statistiques (afficher / masquer)', group: 'Affichage', hint: 'redimensionnable' },
  { id: 'theme', label: 'Basculer clair / sombre', group: 'Affichage', hint: '' },
  { id: 'open-trash', label: 'Corbeille', group: 'Documents', hint: '' },
  { id: 'history', label: 'Historique des versions', group: 'Documents', hint: 'local' },
  { id: 'book', label: 'Projet livre', group: 'Documents', hint: 'à venir' },
  { id: 'settings', label: 'Configuration : affichage, police, taille…', group: 'Réglages', hint: 'Ctrl ,' },
  { id: 'backup', label: 'Sauvegarde & export…', group: 'Écriture', hint: '' },
  { id: 'citations', label: 'Citations & sources', group: 'Écriture', hint: 'à venir' },
  { id: 'toggle-prediction', label: 'Prédiction des mots (activer / désactiver)', group: 'Écriture', hint: '' },
  { id: 'palette', label: 'Palette de commandes', group: 'Écriture', hint: 'Ctrl K' },
  { id: 'help', label: 'Aide et raccourcis', group: 'Aide', hint: 'F1' },
  { id: 'about', label: 'À propos', group: 'Aide', hint: '' }
];

function paletteItemsFor(mode, query) {
  const q = normalizeText(query || '');
  if (mode === 'docs') {
    return state.docs
      .filter(function (doc) { return !q || normalizeText(doc.title + ' ' + (doc.preview || '')).indexOf(q) !== -1; })
      .map(function (doc) {
        return { label: doc.title || 'Sans titre', group: 'Documents', hint: wordCountOfDoc(doc) + ' mots', run: function () { openDoc(doc.id, { focus: true }); } };
      });
  }
  return COMMANDS
    .filter(function (cmd) { return !q || normalizeText(cmd.label + ' ' + cmd.group).indexOf(q) !== -1; })
    .map(function (cmd) {
      const dynamicHint = shortcutHintForCommand(cmd.id);
      return { label: cmd.label, group: cmd.group, hint: dynamicHint || cmd.hint, run: function () { runCommand(cmd.id); } };
    });
}

function renderPalette(query) {
  state.paletteItems = paletteItemsFor(state.paletteMode, query);
  if (state.paletteIndex >= state.paletteItems.length) state.paletteIndex = Math.max(0, state.paletteItems.length - 1);
  const host = $('palette-results');
  if (!host) return;
  if (!state.paletteItems.length) {
    host.innerHTML = '<div class="palette-empty">Aucun résultat.</div>';
    return;
  }
  let html = '';
  let lastGroup = '';
  state.paletteItems.forEach(function (item, index) {
    if (item.group !== lastGroup) {
      if (lastGroup) html += '</div>';
      html += '<div class="palette-group"><p class="palette-group-title">' + escapeHtml(item.group) + '</p>';
      lastGroup = item.group;
    }
    html += '<button type="button" class="palette-item' + (index === state.paletteIndex ? ' is-selected' : '') + '" data-palette-index="' + index + '">' +
      '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 3.5h8l4 4v9H4v-13Z"/><path d="M12 3.5v4h4"/></svg>' +
      '<span>' + escapeHtml(item.label) + '</span>' +
      (item.hint ? '<span class="hint">' + escapeHtml(item.hint) + '</span>' : '') + '</button>';
  });
  html += '</div>';
  host.innerHTML = html;
}

function openPalette(mode) {
  closeSlashMenu();
  hidePredictionBar();
  state.paletteMode = mode || 'commands';
  state.paletteIndex = 0;
  const overlay = $('palette-overlay');
  const input = $('palette-input');
  if (!overlay || !input) return;
  overlay.classList.remove('hidden');
  input.value = '';
  input.placeholder = state.paletteMode === 'docs' ? 'Basculer vers un document…' : 'Que voulez-vous faire ?';
  renderPalette('');
  input.focus();
}

function closePalette() {
  const overlay = $('palette-overlay');
  if (overlay) overlay.classList.add('hidden');
}

function executePaletteIndex(index) {
  const item = state.paletteItems[index];
  if (!item) return;
  closePalette();
  item.run();
}

function runCommand(id) {
  switch (id) {
    case 'new-doc': newDocument(); break;
    case 'open-library': showLibrary(false); break;
    case 'open-trash': showLibrary(true); break;
    case 'open-file': openLinkedFile(); break;
    case 'save-file': saveLinkedFile(); break;
    case 'save-file-as': saveFileAs(); break;
    case 'import-md': $('import-md-input').click(); break;
    case 'save': saveManual(); break;
    case 'export-doc': openExportDialog(); break;
    case 'export-md': exportMarkdown(); break;
    case 'export-all': exportAllData(); break;
    case 'undo': execEditorCommand('undo'); break;
    case 'redo': execEditorCommand('redo'); break;
    case 'find-replace': openFindReplace(); break;
    case 'stats': openStats(); break;
    case 'relecteur': openProofreadPanel('corrections'); break;
    case 'dictionary': openDictionaryModal(); break;
    case 'insert-link': openLinkDialog(); break;
    case 'insert-image': openInsertPanel('image'); break;
    case 'insert-table': openTableDialog(); break;
    case 'image-library': openImageLibraryModal(); break;
    case 'citations': notYet('Les citations et sources'); break;
    case 'history': openHistoryModal(); break;
    case 'book': notYet('Le projet livre et les chapitres'); break;
    case 'toggle-source': setSourceMode(!state.sourceMode); break;
    case 'reading': openReading(); break;
    case 'fullscreen': toggleFullscreen(); break;
    case 'toggle-panels': togglePanels(); break;
    case 'toggle-side-panel': toggleSidePanel(); break;
    case 'toggle-toc-panel': toggleTocPanel(); break;
    case 'theme': toggleTheme(); break;
    case 'settings': openSettingsDrawer(); break;
    case 'backup': showBackupSettings(); break;
    case 'toggle-prediction': togglePrediction(); break;
    case 'help': showHelp(); break;
    case 'about': showAbout(); break;
    case 'palette': openPalette('commands'); break;
    case 'quit': window.close(); break;
  }
}

function execEditorCommand(command) {
  const surface = $('editor-surface');
  if (surface && document.activeElement !== surface && document.activeElement !== $('doc-title')) {
    surface.focus();
  }
  try { document.execCommand(command, false, null); } catch (e) { /* non supporte */ }
  markDirty();
}

function toggleFullscreen() {
  try {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen();
  } catch (e) { /* plein ecran indisponible */ }
}

function showBackupSettings() {
  openSettingsDrawer();
  setTimeout(function () {
    const card = $('storage-card');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, 40);
}

function notYet(feature) {
  infoDialog('Bientôt disponible', feature + ' fait partie de la maquette validée et sera branché dans une prochaine étape du prototype.');
}

function jumpToHeadingInSource(index) {
  const src = $('source-editor');
  if (!src) return;
  const lines = src.value.split('\n');
  let blockIndex = -1;
  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim()) {
      blockIndex += 1;
      if (blockIndex === index) {
        src.focus();
        src.setSelectionRange(offset, offset + line.length);
        src.scrollTop = Math.max(0, src.scrollTop + (i * 22) - 120);
        return;
      }
    }
    offset += line.length + 1;
  }
}

function findCountInDocument(needle) {
  if (!needle) return 0;
  if (state.sourceMode) return $('source-editor').value.split(needle).length - 1;
  const blocks = readBlocksFromDom();
  let total = 0;
  blocks.forEach(function (b) {
    if (!b || !b.text) return;
    total += b.text.split(needle).length - 1;
  });
  return total;
}

function findReplaceAllInDocument(needle, replacement) {
  if (state.sourceMode) {
    const src = $('source-editor');
    const text = src.value;
    const count = text.split(needle).length - 1;
    if (count > 0) {
      src.value = text.split(needle).join(replacement);
      resizeSourceEditor();
      updateToc();
      updateSubline();
      markDirty();
      return count;
    }
    return 0;
  }
  const blocks = readBlocksFromDom();
  let edited = 0;
  blocks.forEach(function (b) {
    if (!b || !b.text) return;
    const pieces = b.text.split(needle);
    if (pieces.length > 1) {
      edited += pieces.length - 1;
      b.text = pieces.join(replacement);
    }
  });
  if (edited > 0) {
    renderBlocksIntoEditor(blocks);
    markDirty();
    updateSubline();
  }
  return edited;
}

function openFindReplace() {
  if (state.view !== 'editor') showView('editor');
  showRightPanel('stats');
  state.statsSearchOnly = true;
  const statsBody = $('stats-panel');
  if (statsBody) statsBody.classList.add('search-only-mode');
  const input = $('fr-find');
  if (input) setTimeout(function () { input.focus(); input.select(); }, 40);
}

let tocSearchTimer = null;
function runTocSearch(highlight) {
  const input = $('toc-find');
  const result = $('toc-find-result');
  if (!input || !result) return;
  const value = input.value.trim();
  if (!value) {
    clearRepeatHighlight(false);
    result.textContent = 'Indiquez un texte à rechercher.';
    return;
  }
  const count = findCountInDocument(value);
  result.textContent = count > 0 ? count + ' occurrence(s) trouvée(s).' : 'Aucune occurrence.';
  if (highlight) {
    if (count > 0) {
      if (state.currentHighlightTerm !== value) highlightInDocument(value, false, 'search');
    } else {
      clearRepeatHighlight(false);
    }
  }
}

function openStats() {
  showRightPanel('stats');
}

async function toggleTheme() {
  const next = state.settings.theme === 'dark' ? 'light' : 'dark';
  await saveSetting('theme', next);
  applySettings();
}

function togglePanels() {
  const show = !(state.panelSide || state.panelToc);
  state.settings.panels = show;
  state.panelSide = show;
  state.panelToc = show;
  saveSetting('panels', show);
  persistPanelVisibility();
  applySettings();
}

function toggleSidePanel() {
  state.panelSide = !state.panelSide;
  state.settings.panels = state.panelSide || state.panelToc;
  persistPanelVisibility();
  applyPanels();
}

function toggleTocPanel() {
  state.panelToc = !state.panelToc;
  state.settings.panels = state.panelSide || state.panelToc;
  persistPanelVisibility();
  applyPanels();
}

function showModal(html) {
  const overlay = $('modal-overlay');
  const card = $('modal-card');
  card.className = 'modal-card';
  card.innerHTML = html;
  overlay.classList.remove('hidden');
  return card;
}

function hideModal() {
  $('modal-overlay').classList.add('hidden');
  $('modal-card').innerHTML = '';
}

function promptDialog(title, label, defaultValue, confirmLabel) {
  return new Promise(function (resolve) {
    const card = showModal(
      '<h2>' + escapeHtml(title) + '</h2>' +
      '<p>' + escapeHtml(label) + '</p>' +
      '<input class="modal-input" id="modal-text-input" type="text" value="' + escapeHtml(defaultValue || '') + '">' +
      '<div class="modal-actions">' +
      '<button class="btn btn-ghost" id="modal-cancel-btn" type="button">Annuler</button>' +
      '<button class="btn btn-accent" id="modal-ok-btn" type="button">' + escapeHtml(confirmLabel || 'Valider') + '</button></div>'
    );
    const input = card.querySelector('#modal-text-input');
    let done = false;
    function finish(value) {
      if (done) return;
      done = true;
      hideModal();
      resolve(value);
    }
    card.querySelector('#modal-ok-btn').addEventListener('click', function () { finish(input.value); });
    card.querySelector('#modal-cancel-btn').addEventListener('click', function () { finish(null); });
    input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') { event.preventDefault(); finish(input.value); }
      if (event.key === 'Escape') { event.preventDefault(); finish(null); }
    });
    $('modal-overlay').onclick = function (event) { if (event.target === $('modal-overlay')) finish(null); };
    setTimeout(function () { input.focus(); input.select(); }, 20);
  });
}

function confirmDialog(title, message, confirmLabel, danger) {
  return new Promise(function (resolve) {
    const card = showModal(
      '<h2>' + escapeHtml(title) + '</h2>' +
      '<p>' + escapeHtml(message) + '</p>' +
      '<div class="modal-actions">' +
      '<button class="btn btn-ghost" id="modal-cancel-btn" type="button">Annuler</button>' +
      '<button class="btn ' + (danger ? 'btn-accent' : 'btn-primary') + '" id="modal-ok-btn" type="button">' + escapeHtml(confirmLabel || 'Valider') + '</button></div>'
    );
    let done = false;
    function finish(value) {
      if (done) return;
      done = true;
      hideModal();
      resolve(value);
    }
    card.querySelector('#modal-ok-btn').addEventListener('click', function () { finish(true); });
    card.querySelector('#modal-cancel-btn').addEventListener('click', function () { finish(false); });
    $('modal-overlay').onclick = function (event) { if (event.target === $('modal-overlay')) finish(false); };
  });
}

function infoDialog(title, message) {
  return new Promise(function (resolve) {
    const card = showModal(
      '<h2>' + escapeHtml(title) + '</h2>' +
      '<p>' + escapeHtml(message) + '</p>' +
      '<div class="modal-actions"><button class="btn btn-primary" id="modal-ok-btn" type="button">OK</button></div>'
    );
    card.querySelector('#modal-ok-btn').addEventListener('click', function () { hideModal(); resolve(true); });
    $('modal-overlay').onclick = function (event) { if (event.target === $('modal-overlay')) { hideModal(); resolve(true); } };
  });
}

async function openHistoryModal() {
  if (!state.current) return;
  if (!state.panelSide) {
    state.panelSide = true;
    persistPanelVisibility();
    applyPanels();
  }
  state.leftTab = 'history';
  applyLeftTab();
  await flushSave();
  state.docHistory = await loadDocHistory(state.current.id);
  state.panelHistorySelected = state.docHistory.length ? state.docHistory[0].id : '';
  renderHistoryPanel();
  setHistoryDiffVisible(true);
}

function setHistoryDiffVisible(visible) {
  const scroller = $('editor-scroll');
  const diffView = $('history-diff-view');
  if (!scroller || !diffView) return;
  const show = Boolean(visible) && state.view === 'editor';
  scroller.classList.toggle('hidden', show);
  diffView.classList.toggle('hidden', !show);
  const foot = $('foot-status');
  if (foot) foot.textContent = show ? 'Historique · comparaison avec le texte actuel' : (state.sourceMode ? 'Local · code Markdown brut' : 'Local · sauvegarde automatique');
}

function renderHistoryDiff() {
  const view = $('history-diff-view');
  if (!view) return;
  if (!state.current) {
    view.innerHTML = '<div class="history-diff-inner"><div class="history-diff-empty">Aucun document ouvert.</div></div>';
    return;
  }
  const history = state.docHistory || [];
  let selectedId = state.panelHistorySelected;
  if (!history.some(function (v) { return v.id === selectedId; })) selectedId = history.length ? history[0].id : '';
  state.panelHistorySelected = selectedId;
  const selected = history.find(function (v) { return v.id === selectedId; }) || null;
  const titleEl = $('doc-title');
  const title = (titleEl ? (titleEl.textContent || '').trim() : '') || state.current.title || 'Sans titre';
  let bodyHtml = '';
  if (!selected) {
    bodyHtml = '<div class="history-diff-empty">Aucune version enregistrée pour ce document. Créez une version dans la colonne de gauche pour la comparer au texte actuel.</div>';
  } else {
    const currentMd = currentMarkdown();
    const ops = diffTexts(selected.markdown || '', currentMd);
    let hasDiff = false;
    let html = '';
    ops.forEach(function (op) {
      if (op.type === 'equal') html += escapeHtml(op.text);
      else if (op.type === 'add') { hasDiff = true; html += '<ins class="diff-add">' + escapeHtml(op.text) + '</ins>'; }
      else { hasDiff = true; html += '<del class="diff-del">' + escapeHtml(op.text) + '</del>'; }
    });
    bodyHtml = (hasDiff ? '' : '<p class="history-diff-meta">Aucune différence : le texte actuel est identique à cette version.</p>') +
      '<pre class="history-diff-text">' + html + '</pre>';
  }
  view.innerHTML =
    '<div class="history-diff-inner">' +
      '<div class="history-diff-head">' +
        '<div><p class="history-diff-kicker">Historique des versions</p><h2 class="history-diff-title">' + escapeHtml(title) + '</h2></div>' +
        '<button class="btn btn-ghost" type="button" id="history-diff-exit-btn">Quitter l’historique</button>' +
      '</div>' +
      '<p class="history-diff-meta">' +
        (selected ? 'Version « ' + escapeHtml(selected.label || 'Version') + ' » du ' + escapeHtml(formatDateTime(selected.ts)) + ' comparée au texte actuel. ' : '') +
        '<span class="diff-key add">ajouté / différent dans le texte actuel</span> · <span class="diff-key del">texte supprimé (barré)</span>' +
      '</p>' +
      bodyHtml +
    '</div>';
  const exitBtn = view.querySelector('#history-diff-exit-btn');
  if (exitBtn) exitBtn.addEventListener('click', function () { openLeftTab('documents'); });
}

function renderHistoryPanel() {
  const host = $('history-panel-content');
  if (!host) return;
  if (!state.current) {
    host.innerHTML = '<p class="stats-empty">Aucun document ouvert.</p>';
    return;
  }
  const history = state.docHistory || [];
  let selectedId = state.panelHistorySelected;
  if (!history.some(function (v) { return v.id === selectedId; })) selectedId = history.length ? history[0].id : '';
  state.panelHistorySelected = selectedId;
  const selected = history.find(function (v) { return v.id === selectedId; }) || null;
  const titleEl = $('doc-title');
  const title = (titleEl ? (titleEl.textContent || '').trim() : '') || state.current.title || 'Sans titre';
  const listHtml = history.length
    ? history.map(function (v) {
        const words = countWords(parseMarkdown(v.markdown || ''));
        return '<button type="button" class="history-item' + (v.id === selectedId ? ' is-active' : '') + '" data-history-id="' + escapeHtml(v.id) + '">' +
          '<span class="hi-date">' + escapeHtml(formatDateTime(v.ts)) + '</span>' +
          '<span class="hi-label">' + escapeHtml(v.label || 'Version') + '</span>' +
          '<span class="hi-meta">' + words + ' mot' + (words > 1 ? 's' : '') + '</span></button>';
      }).join('')
    : '<p class="stats-empty">Aucune version enregistrée pour l’instant.</p>';
  host.innerHTML =
    '<p class="history-side-head">« ' + escapeHtml(title) + ' » — ' + history.length + ' version' + (history.length > 1 ? 's' : '') + ' locale' + (history.length > 1 ? 's' : '') + ' (30 max).</p>' +
    '<div class="history-side-wrap">' +
      '<div class="history-side-list history-list" id="history-list">' + listHtml + '</div>' +
      '<div class="history-side-create">' +
        '<input class="modal-input" id="history-label-input" type="text" placeholder="Nom de la version (facultatif)" autocomplete="off">' +
        '<button class="btn btn-ghost" id="history-create-btn" type="button">Créer une version</button>' +
      '</div>' +
      (selected ? '<div class="history-side-actions"><button class="btn btn-accent" id="history-restore-btn" type="button">Restaurer cette version</button></div>' : '') +
    '</div>';

  const list = host.querySelector('#history-list');
  if (list) {
    list.addEventListener('click', function (event) {
      const item = event.target.closest('[data-history-id]');
      if (!item) return;
      state.panelHistorySelected = item.getAttribute('data-history-id');
      renderHistoryPanel();
    });
  }
  const createBtn = host.querySelector('#history-create-btn');
  if (createBtn) {
    createBtn.addEventListener('click', async function () {
      const labelInput = host.querySelector('#history-label-input');
      const customLabel = labelInput ? labelInput.value.trim() : '';
      const markdown = currentMarkdown();
      const docTitleEl = $('doc-title');
      const docTitle = (docTitleEl ? (docTitleEl.textContent || '').trim() : '') || state.current.title || 'Sans titre';
      const last = state.docHistory[0];
      if (last && last.markdown === markdown && !customLabel) {
        state.panelHistorySelected = last.id;
        renderHistoryPanel();
        return;
      }
      const entry = createHistoryEntry(customLabel || 'Version manuelle', markdown, docTitle);
      state.docHistory.unshift(entry);
      await persistDocHistory();
      state.panelHistorySelected = entry.id;
      renderHistoryPanel();
    });
  }
  const labelInput = host.querySelector('#history-label-input');
  if (labelInput) {
    labelInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        if (createBtn) createBtn.click();
      }
    });
  }
  const restoreBtn = host.querySelector('#history-restore-btn');
  if (restoreBtn) {
    restoreBtn.addEventListener('click', async function () {
      const snap = state.docHistory.find(function (v) { return v.id === state.panelHistorySelected; });
      if (!snap) return;
      const currentMd = currentMarkdown();
      const docTitleEl = $('doc-title');
      const currentTitle = (docTitleEl ? (docTitleEl.textContent || '').trim() : '') || state.current.title || 'Sans titre';
      if (currentMd !== snap.markdown) {
        const last = state.docHistory[0];
        if (!last || last.markdown !== currentMd) {
          state.docHistory.unshift(createHistoryEntry('Avant restauration', currentMd, currentTitle));
          await persistDocHistory();
        }
      }
      const doc = state.current;
      doc.markdown = snap.markdown;
      doc.title = snap.title || doc.title;
      doc.updatedAt = Date.now();
      state.docHistory.unshift(createHistoryEntry('Restauration de « ' + (snap.label || formatDateTime(snap.ts)) + ' »', snap.markdown, doc.title));
      await persistDocHistory();
      const saved = await storage.saveDoc(doc);
      await refreshDocs();
      await openDoc(saved.id, { skipSave: true });
      await openHistoryModal();
    });
  }
  renderHistoryDiff();
}

function helpShortcutListHtml() {
  return '<div class="help-shortcuts-grid">' + SHORTCUT_DEFS.map(function (def) {
    return '<div class="help-shortcut-row"><span>' + escapeHtml(def.label) + '</span><span class="help-kbd">' + shortcutKbdHtml(def.id) + '</span></div>';
  }).join('') + '</div>' +
    '<p class="stats-hint">Tous ces raccourcis sont modifiables dans Paramètres › Raccourcis clavier (cliquez sur une touche puis appuyez sur la nouvelle combinaison).</p>';
}

function closeHelpView() {
  state.helpOpen = false;
  const view = $('help-view');
  if (view) view.classList.add('hidden');
  const shell = $('editor-shell');
  if (shell) shell.classList.remove('help-open');
  if (state.view === 'editor') {
    if (state.leftTab === 'history') {
      setHistoryDiffVisible(true);
    } else {
      const scroller = $('editor-scroll');
      if (scroller) scroller.classList.remove('hidden');
      const diff = $('history-diff-view');
      if (diff) diff.classList.add('hidden');
    }
  }
}

function renderHelpTool() {
  const content = $('help-view-content');
  const toc = $('help-view-toc');
  if (!content) return;
  const kPalette = shortcutKbdHtml('palette');
  const kFind = shortcutKbdHtml('find');
  const kExport = shortcutKbdHtml('export');
  const kHelp = shortcutKbdHtml('help');
  const kSave = shortcutKbdHtml('save');
  const sections = [
    { id: 'help-md', title: 'Markdown vivant', html:
      '<p>Tapez <code># </code>, <code>## </code>, <code>&gt; </code>, <code>- </code> puis espace pour transformer le bloc ; <code>Entrée</code> (ou <code>Maj+Entrée</code>) insère un retour à la ligne dans le même paragraphe, une seconde <code>Entrée</code> sur la ligne vide crée un nouveau paragraphe ; <code>---</code> puis Entrée pour un séparateur ; <code>**gras**</code>, <code>*italique*</code>, <code>`code`</code> se forment pendant la frappe. Le mode code brut s’ouvre avec ' + shortcutKbdHtml('source') + ' ou par le menu, et affiche le rappel des codes Markdown dans la colonne de droite.</p>' },
    { id: 'help-slash', title: 'Menu slash et insertion', html:
      '<p>Tapez <code>/</code> dans le texte pour ouvrir la liste des commandes au niveau du curseur (Titres, Citation, Listes, Séparateur, Gras, Italique, Lien, Image, Tableau, actions). Continuez à taper pour filtrer, flèches pour choisir, Entrée pour valider, Échap pour fermer.</p>' +
      '<p>L’insertion est aussi accessible par clic droit ou ' + kPalette + ' : seule la tuile correspondante (lien, tableau ou image) s’affiche dans la colonne de droite.</p>' },
    { id: 'help-context', title: 'Clic droit', html:
      '<p>Sur une sélection : Gras, Italique, Lien, Commenter, Insérer lien/image/tableau, Couper / Copier / Coller / Tout sélectionner. Sur un lien : Ouvrir le lien, Modifier le lien. En mode Commentaires du relecteur, « Commenter la sélection » apparaît en premier et les options de mise en forme sont masquées.</p>' },
    { id: 'help-left', title: 'Colonne de gauche', html:
      '<p>La bibliothèque regroupe Documents, Fichiers (images et documents téléchargeables), Corbeille, Historique et Paramètres. L’onglet Docs permet de revenir aux documents.</p>' +
      '<p><strong>Documents :</strong> dossiers et sous-dossiers, fil d’Ariane cliquable avec <code>Racine</code>, glisser-déposer d’un document ou d’un dossier sur un dossier ou sur la racine (fil d’Ariane ou zone vide de la liste), clic sur une tuile pour déplier ses actions (Ouvrir, Renommer, Exporter, Lien de partage, Dupliquer, Dossier). L’étoile garde un document toujours visible à la racine ; l’icône cloud crée un lien de partage unique ; la poubelle met à la corbeille.</p>' +
      '<p><strong>Fichiers :</strong> un seul bouton Importer pour les images et les documents téléchargeables ; mêmes dossiers, glisser-déposer et fil d’Ariane. Un lien <code>file:&lt;id&gt;</code> inséré dans le texte télécharge le document au clic.</p>' +
      '<p><strong>Corbeille :</strong> cliquer sur un document en corbeille l’affiche en lecture seule ; les modifications ne sont pas prises en compte. Restaurez-le pour l’éditer.</p>' +
      '<p><strong>Paramètres :</strong> cliquez sur le titre d’une tuile pour la réduire ou la développer.</p>' },
    { id: 'help-right', title: 'Colonne de droite', html:
      '<p>Onglets Sommaire, Stats et Relecteur. Le Sommaire contient un sommaire cliquable et une tuile de recherche seule. Stats affiche les statistiques et la tuile Rechercher / Remplacer ; ' + kFind + ' n’affiche que la tuile Rechercher / Remplacer. Le Relecteur contient les corrections et les commentaires, avec un bouton « Lien de relecture » qui crée une page web hébergée (contenu complet en lecture seule, commentaires enregistrés sur le serveur) si un serveur cloud est connecté, sinon un lien autonome.</p>' },
    { id: 'help-export', title: 'Import, export et sauvegarde', html:
      '<p>' + kExport + ' ouvre le choix du format d’export : Markdown (.md), HTML, Word (.docx), OpenDocument (.odt), RTF, PDF, LaTeX et EPUB. Le bouton Importer accepte .md, .txt, .docx, .odt, .rtf, HTML, EPUB et LaTeX ; le titre est repris du premier titre et le contenu est converti en Markdown.</p>' +
      '<p>Les dossiers Documents et Fichiers peuvent être exportés (ZIP pour un dossier de documents). L’export complet JSON dans Stockage local inclut documents, images, fichiers, polices et raccourcis.</p>' },
    { id: 'help-cloud', title: 'Serveur et synchronisation cloud', html:
      '<p>Dans Paramètres › Réglage serveur, indiquez l’adresse du serveur, l’e-mail et le mot de passe, puis « Se connecter ». « Synchroniser » envoie et récupère documents, images, fichiers et dossiers ; en cas de modification concurrente, la version locale est conservée dans une copie « version locale ». La synchronisation automatique (toutes les 60 s) est optionnelle.</p>' },
    { id: 'help-shortcuts', title: 'Raccourcis clavier', html: helpShortcutListHtml() },
    { id: 'help-storage', title: 'Stockage local', html:
      '<p>Vos documents, images, fichiers et polices restent sur cet appareil (SQLite dans l’application, repli localStorage dans le navigateur). Aucune connexion n’est requise en mode local.</p>' },
    { id: 'help-about', title: 'À propos', html:
      '<p><strong>ScribeMD 8</strong> — version 8.0.0, prototype bureau local-first, évolution de ScribeMD 7.</p>' +
      '<p>Écrire sans être perturbé, outils à un geste. Markdown natif, stockage local, aucune connexion requise.</p>' +
      '<p>Aide et à propos : bouton <kbd>?</kbd> en haut à droite ou ' + kHelp + '.</p>' }
  ];
  content.innerHTML = '<div class="help-view-head">' +
      '<div><p class="history-diff-kicker">Aide</p><h1>Guide ScribeMD 8</h1></div>' +
      '<button class="btn btn-ghost" id="help-view-close-btn" type="button">Quitter l’aide</button>' +
    '</div>' +
    sections.map(function (sec) {
      return '<section class="help-view-section" id="' + sec.id + '"><h2>' + escapeHtml(sec.title) + '</h2>' + sec.html + '</section>';
    }).join('');
  if (toc) {
    toc.innerHTML = '<button type="button" class="help-toc-item is-active" data-help-goto="help-top">Guide ScribeMD 8</button>' +
      sections.map(function (sec, idx) {
        return '<button type="button" class="help-toc-item" data-help-goto="' + sec.id + '">' + escapeHtml(sec.title) + '</button>';
      }).join('');
  }
}

function scrollToHelpSection(id) {
  const view = $('help-view-content');
  if (!view) return;
  if (id === 'help-top') { view.scrollTop = 0; }
  else {
    const target = document.getElementById(id);
    if (target && target.scrollIntoView) target.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  document.querySelectorAll('#help-view-toc .help-toc-item').forEach(function (btn) {
    btn.classList.toggle('is-active', btn.getAttribute('data-help-goto') === id);
  });
}

function openHelpPanel(focusAbout) {
  if (state.view !== 'editor') showView('editor');
  state.helpOpen = true;
  renderHelpTool();
  const scroller = $('editor-scroll');
  if (scroller) scroller.classList.add('hidden');
  const diff = $('history-diff-view');
  if (diff) diff.classList.add('hidden');
  const view = $('help-view');
  if (view) view.classList.remove('hidden');
  const shell = $('editor-shell');
  if (shell) shell.classList.add('help-open');
  if (focusAbout) {
    setTimeout(function () { scrollToHelpSection('help-about'); }, 40);
  } else {
    setTimeout(function () { scrollToHelpSection('help-top'); }, 20);
  }
}

function showHelp() {
  openHelpPanel(false);
}

function showAbout() {
  openHelpPanel(true);
}

// ------------------------------------------------------------
// Liaisons d'evenements
// ------------------------------------------------------------

function closeFolderContextMenu() {
  const menu = $('folder-context-menu');
  if (menu) menu.classList.add('hidden');
}

function showFolderContextMenu(x, y, folder, kind) {
  const menu = $('folder-context-menu');
  if (!menu) return;
  menu.setAttribute('data-folder', folder);
  menu.setAttribute('data-kind', kind);
  menu.innerHTML = '<button type="button" role="menuitem" data-folder-menu-action="new-subfolder">Nouveau dossier</button>';
  menu.classList.remove('hidden');
  const rect = menu.getBoundingClientRect();
  const left = Math.min(window.innerWidth - rect.width - 8, Math.max(8, x));
  const top = Math.min(window.innerHeight - rect.height - 8, Math.max(8, y));
  menu.style.left = Math.round(left) + 'px';
  menu.style.top = Math.round(top) + 'px';
}

function showDocContextMenu(x, y, docId) {
  const menu = $('folder-context-menu');
  if (!menu) return;
  const doc = state.docs.find(function (d) { return d.id === docId; });
  if (!doc) return;
  menu.setAttribute('data-doc-id', docId);
  menu.setAttribute('data-kind', 'doc');
  menu.innerHTML =
    '<button type="button" role="menuitem" data-doc-menu-action="open">Ouvrir</button>' +
    '<button type="button" role="menuitem" data-doc-menu-action="rename">Renommer</button>' +
    '<button type="button" role="menuitem" data-doc-menu-action="export">Exporter…</button>' +
    '<button type="button" role="menuitem" data-doc-menu-action="share">Lien de partage</button>' +
    '<button type="button" role="menuitem" data-doc-menu-action="duplicate">Dupliquer</button>' +
    '<button type="button" role="menuitem" data-doc-menu-action="pin">' + (doc.pinned ? 'Désépingler (étoile)' : 'Épingler à la racine (étoile)') + '</button>' +
    '<button type="button" role="menuitem" data-doc-menu-action="trash">Mettre à la corbeille</button>';
  menu.classList.remove('hidden');
  const rect = menu.getBoundingClientRect();
  const left = Math.min(window.innerWidth - rect.width - 8, Math.max(8, x));
  const top = Math.min(window.innerHeight - rect.height - 8, Math.max(8, y));
  menu.style.left = Math.round(left) + 'px';
  menu.style.top = Math.round(top) + 'px';
}

async function createSubfolderIn(folder, kind) {
  const parent = normalizeFolderPath(folder);
  if (!parent) return;
  const label = folderDisplayName(parent);
  const nameInput = await promptDialog('Nouveau dossier', 'Nom du sous-dossier dans « ' + label + ' »', '', 'Créer');
  if (nameInput === null) return;
  const name = normalizeFolderPath(nameInput).replace(/\//g, ' ');
  if (!name) return;
  const path = parent + '/' + name;
  if (kind === 'media') {
    if (!state.mediaFolders.includes(path)) state.mediaFolders.push(path);
    state.expandedMediaFolders[parent] = true;
    await persistMediaFolders();
    await renderImagesPanel();
  } else {
    if (!state.customFolders.includes(path)) state.customFolders.push(path);
    state.expandedFolders[parent] = true;
    await persistDocFolders();
    renderDocSwitcher();
  }
}

function bindEvents() {
  // Editeur
  const titleEl = $('doc-title');
  titleEl.addEventListener('input', function () {
    if (state.readOnlyDoc) return;
    const title = (titleEl.textContent || '').replace(/\s+/g, ' ') || 'Sans titre';
    document.title = title + ' — ScribeMD 8';
    markDirty();
    updateSubline();
  });
  titleEl.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      titleEl.blur();
      const target = firstEditableBlock();
      if (target) focusBlock(target, 'start');
    }
  });
  titleEl.addEventListener('paste', handlePaste);

  const surface = $('editor-surface');
  surface.addEventListener('keydown', handleEditorKeydown);
  surface.addEventListener('input', handleSurfaceInput);
  surface.addEventListener('keyup', centerCaretInEditor);
  surface.addEventListener('input', function (event) {
    const cap = event.target && event.target.closest ? event.target.closest('figcaption[data-img-caption]') : null;
    if (!cap) return;
    const figure = cap.closest('.md-image-block');
    if (!figure) return;
    const text = String(cap.textContent || '').replace(/\r?\n/g, ' ').trim();
    figure.classList.add('has-caption');
    figure.setAttribute('data-alt', text);
    const img = figure.querySelector('img');
    if (img) img.setAttribute('alt', text);
    if (state.selectedImageFigure === figure) renderImagePanel();
  });
  surface.addEventListener('mousedown', function (event) {
    const actionBtn = event.target && event.target.closest ? event.target.closest('[data-img-action], [data-table-action]') : null;
    if (actionBtn) event.preventDefault();
    const cell = event.target && event.target.closest ? event.target.closest('.md-table th, .md-table td') : null;
    if (cell) state.activeTableCell = cell;
  });
  surface.addEventListener('mousedown', handleSurfaceClick);
  surface.addEventListener('click', handleSurfaceDelegatedClick);
  surface.addEventListener('focusin', function (event) {
    const cell = event.target && event.target.closest ? event.target.closest('.md-table th, .md-table td') : null;
    if (cell) state.activeTableCell = cell;
  });
  surface.addEventListener('change', function (event) {
    const captionToggle = event.target && event.target.closest ? event.target.closest('[data-img-caption-toggle]') : null;
    if (captionToggle) {
      const figure = captionToggle.closest('.md-image-block');
      if (figure) {
        selectImageFigure(figure);
        setImageCaptionEnabled(figure, captionToggle.checked, captionToggle.checked);
      }
      return;
    }
    const colorSelect = event.target && event.target.closest ? event.target.closest('[data-img-color]') : null;
    if (!colorSelect) return;
    const figure = colorSelect.closest('.md-image-block');
    if (figure) setImageColor(figure, colorSelect.value);
  });
  surface.addEventListener('paste', handlePaste);
  surface.addEventListener('scroll', updateEditorProgress, true);
  $('editor-scroll').addEventListener('dragover', function (event) {
    if (event.dataTransfer && Array.from(event.dataTransfer.types || []).indexOf('Files') !== -1) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
  });
  $('editor-scroll').addEventListener('drop', handleEditorDrop);
  $('editor-scroll').addEventListener('scroll', updateEditorProgress, { passive: true });
  $('editor-scroll').addEventListener('scroll', function () {
    if (state.slashOpen) closeSlashMenu();
    hidePredictionBar();
    closeProofContextMenu();
  }, { passive: true });

  // Menu slash au curseur
  const slashMenu = $('slash-menu');
  if (slashMenu) {
    slashMenu.addEventListener('mousedown', function (event) { event.preventDefault(); });
    slashMenu.addEventListener('click', function (event) {
      const item = event.target.closest('[data-slash-index]');
      if (!item) return;
      event.preventDefault();
      executeSlashItem(parseInt(item.getAttribute('data-slash-index'), 10));
    });
  }
  document.addEventListener('mousedown', function (event) {
    if (state.slashOpen && slashMenu && !slashMenu.contains(event.target)) closeSlashMenu();
    const predBar = $('prediction-bar');
    if (state.prediction.items.length && predBar && !predBar.contains(event.target)) hidePredictionBar();
    if (!event.target || !event.target.closest || !event.target.closest('.md-image-block, #image-panel, #image-file-input')) clearImageSelection();
  });
  document.addEventListener('click', function (event) {
    if (!event.target || !event.target.closest || !event.target.closest('.md-image-block, #image-panel, #image-file-input')) clearImageSelection();
  });
  const predictionBar = $('prediction-bar');
  if (predictionBar) {
    predictionBar.addEventListener('mousedown', function (event) { event.preventDefault(); });
    predictionBar.addEventListener('click', function (event) {
      const item = event.target.closest('[data-prediction-index]');
      if (!item) return;
      event.preventDefault();
      acceptPrediction(parseInt(item.getAttribute('data-prediction-index'), 10));
    });
  }

  // Panneaux
  const openLibraryBtn = $('open-library-btn');
  if (openLibraryBtn) openLibraryBtn.addEventListener('click', function () { showLibrary(false); });
  const leftTitleEl = $('left-panel-title');
  if (leftTitleEl) {
    leftTitleEl.style.cursor = 'pointer';
    leftTitleEl.title = 'Afficher les documents';
    leftTitleEl.addEventListener('click', function () { openLeftTab('documents'); });
  }
  const leftTabsEl = $('left-panel-tabs');
  if (leftTabsEl) {
    leftTabsEl.addEventListener('click', function (event) {
      const btn = event.target.closest('[data-left-tab]');
      if (!btn) return;
      const tab = btn.getAttribute('data-left-tab');
      if (tab === 'history') { openHistoryModal(); return; }
      openLeftTab(tab);
    });
  }
  const sideNewBtn = $('side-new-doc-btn');
  if (sideNewBtn) sideNewBtn.addEventListener('click', function () { openLeftTab('documents'); newDocument(); });
  const sideImportBtn = $('side-import-md-btn');
  if (sideImportBtn) {
    sideImportBtn.addEventListener('click', function () {
      state.pendingOpenLinked = false;
      openLeftTab('documents');
      const input = $('import-md-input');
      if (input) { input.value = ''; input.click(); }
    });
  }
  const sideOpenFileBtn = $('side-open-file-btn');
  if (sideOpenFileBtn) sideOpenFileBtn.addEventListener('click', function () { openLeftTab('documents'); openLinkedFile(); });
  const sideSearch = $('side-library-search');
  if (sideSearch) sideSearch.addEventListener('input', renderDocSwitcher);
  const folderUpBtn = $('doc-folder-up-btn');
  if (folderUpBtn) {
    folderUpBtn.addEventListener('click', function () {
      if (!state.docFolderPath) return;
      state.docFolderPath = folderParent(state.docFolderPath);
      renderDocSwitcher();
    });
  }
  const folderNewBtn = $('doc-folder-new-btn');
  if (folderNewBtn) {
    folderNewBtn.addEventListener('click', function () {
      const row = $('folder-create-row');
      const input = $('folder-create-input');
      if (row) row.classList.remove('hidden');
      if (input) { input.value = ''; input.focus(); }
    });
  }
  const folderCreateCancel = $('folder-create-cancel');
  if (folderCreateCancel) {
    folderCreateCancel.addEventListener('click', function () {
      const row = $('folder-create-row');
      if (row) row.classList.add('hidden');
    });
  }
  const folderCreateOk = $('folder-create-ok');
  const folderCreateInput = $('folder-create-input');
  const createFolderFromInput = async function () {
    if (!folderCreateInput) return;
    const name = normalizeFolderPath(folderCreateInput.value).replace(/\//g, ' ');
    if (!name) return;
    const path = state.docFolderPath ? state.docFolderPath + '/' + name : name;
    if (!state.customFolders.includes(path)) state.customFolders.push(path);
    await persistDocFolders();
    if (folderCreateInput) folderCreateInput.value = '';
    const row = $('folder-create-row');
    if (row) row.classList.add('hidden');
    renderDocSwitcher();
  };
  if (folderCreateOk) folderCreateOk.addEventListener('click', createFolderFromInput);
  if (folderCreateInput) {
    folderCreateInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') { event.preventDefault(); createFolderFromInput(); }
      else if (event.key === 'Escape') { event.preventDefault(); const row = $('folder-create-row'); if (row) row.classList.add('hidden'); }
    });
  }
  const folderExportBtn = $('doc-folder-export-btn');
  if (folderExportBtn) {
    folderExportBtn.addEventListener('click', function () {
      state.folderExportOpen = !state.folderExportOpen;
      const panel = $('folder-export-panel');
      if (panel) panel.classList.toggle('hidden', !state.folderExportOpen);
      folderExportBtn.title = state.folderExportOpen ? 'Masquer les options d’export du dossier' : 'Exporter le dossier complet';
    });
  }
  const folderExportCancel = $('folder-export-cancel');
  if (folderExportCancel) {
    folderExportCancel.addEventListener('click', function () {
      state.folderExportOpen = false;
      const panel = $('folder-export-panel');
      if (panel) panel.classList.add('hidden');
    });
  }
  const folderExportRun = $('folder-export-run');
  if (folderExportRun) {
    folderExportRun.addEventListener('click', async function () {
      const mergeBox = $('folder-export-merge');
      const formatSel = $('folder-export-format');
      const imagesBox = $('folder-export-images');
      await exportFolderWithOptions({
        merge: mergeBox ? mergeBox.checked : true,
        format: formatSel ? formatSel.value : 'md',
        includeImages: imagesBox ? imagesBox.checked : true
      });
    });
  }
  const docPathEl = $('doc-folder-path');
  if (docPathEl) {
    docPathEl.addEventListener('click', function (event) {
      const crumb = event.target.closest('[data-crumb]');
      if (!crumb) return;
      state.pendingDocAction = null;
      state.docFolderPath = normalizeFolderPath(crumb.getAttribute('data-crumb'));
      renderDocSwitcher();
    });
  }
  $('doc-switch-list').addEventListener('click', async function (event) {
    if (event.target.closest('.lib-side-rename-input') || event.target.closest('.doc-folder-select')) return;
    const folderToggleBtn = event.target.closest('[data-folder-toggle]');
    if (folderToggleBtn) {
      event.stopPropagation();
      const folderPath = folderToggleBtn.getAttribute('data-folder-toggle');
      if (state.expandedFolders[folderPath]) delete state.expandedFolders[folderPath];
      else state.expandedFolders[folderPath] = true;
      renderDocSwitcher();
      return;
    }
    const folderActionBtn = event.target.closest('[data-folder-action]');
    if (folderActionBtn) {
      event.stopPropagation();
      const folder = folderActionBtn.getAttribute('data-folder');
      const action = folderActionBtn.getAttribute('data-folder-action');
      if (action === 'rename') {
        startInlineFolderRename(folderActionBtn.closest('.folder-row'), folder);
      } else if (action === 'delete') {
        if (state.pendingDocAction && state.pendingDocAction.type === 'folder-delete' && state.pendingDocAction.id === folder) {
          state.pendingDocAction = null;
          await deleteFolder(folder);
        } else {
          state.pendingDocAction = { type: 'folder-delete', id: folder };
          renderDocSwitcher();
        }
      }
      return;
    }
    const folderOpenBtn = event.target.closest('[data-folder-open-btn]');
    if (folderOpenBtn) {
      state.pendingDocAction = null;
      state.expandedDocId = '';
      const folderPath = normalizeFolderPath(folderOpenBtn.getAttribute('data-folder-open-btn'));
      if (state.expandedFolders[folderPath]) delete state.expandedFolders[folderPath];
      else state.expandedFolders[folderPath] = true;
      renderDocSwitcher();
      return;
    }
    const actionBtn = event.target.closest('[data-doc-action]');
    if (actionBtn) {
      event.stopPropagation();
      const id = actionBtn.getAttribute('data-id');
      const action = actionBtn.getAttribute('data-doc-action');
      if (action === 'pin') {
        state.pendingDocAction = null;
        await togglePin(id);
      } else if (action === 'share') {
        state.pendingDocAction = null;
        await openShareLinkDialog(id);
      } else if (action === 'toggle') {
        state.pendingDocAction = null;
        state.expandedDocId = state.expandedDocId === id ? '' : id;
        if (state.expandedDocId !== id) state.docExportOptionsId = '';
        renderDocSwitcher();
      } else if (action === 'open') {
        state.pendingDocAction = null;
        state.expandedDocId = '';
        state.docExportOptionsId = '';
        await openDoc(id, { focus: true });
        renderDocSwitcher();
      } else if (action === 'duplicate') {
        state.pendingDocAction = null;
        await duplicateDoc(id);
      } else if (action === 'rename') {
        const row = actionBtn.closest('.lib-side-item');
        const doc = state.docs.find(function (d) { return d.id === id; });
        if (row && doc) startInlineDocRename(row, doc);
      } else if (action === 'export') {
        state.pendingDocAction = null;
        state.docExportOptionsId = state.docExportOptionsId === id ? '' : id;
        renderDocSwitcher();
      } else if (action === 'export-cancel') {
        state.docExportOptionsId = '';
        renderDocSwitcher();
      } else if (action === 'export-run') {
        const panel = actionBtn.closest('[data-doc-export-panel]');
        const formatSel = panel ? panel.querySelector('[data-doc-export-format]') : null;
        const imagesBox = panel ? panel.querySelector('[data-doc-export-images]') : null;
        await exportDocWithOptions(id, formatSel ? formatSel.value : 'md', imagesBox ? imagesBox.checked : false);
      } else if (action === 'trash') {
        if (state.pendingDocAction && state.pendingDocAction.type === 'trash' && state.pendingDocAction.id === id) {
          state.pendingDocAction = null;
          await trashDoc(id, true);
        } else {
          state.pendingDocAction = { type: 'trash', id: id };
          renderDocSwitcher();
        }
      }
      return;
    }
    const row = event.target.closest('[data-doc-id]');
    if (row) {
      event.stopPropagation();
      state.pendingDocAction = null;
      const id = row.getAttribute('data-doc-id');
      const now = Date.now();
      if (state.lastDocClick && state.lastDocClick.id === id && (now - state.lastDocClick.time) < 420) {
        state.lastDocClick = null;
        state.expandedDocId = state.expandedDocId === id ? '' : id;
        state.docExportOptionsId = '';
        renderDocSwitcher();
        return;
      }
      state.lastDocClick = { id: id, time: now };
      state.expandedDocId = '';
      state.docExportOptionsId = '';
      await openDoc(id, { focus: true });
      renderDocSwitcher();
    }
  });
  const docSwitchList = $('doc-switch-list');
  if (docSwitchList) {
    docSwitchList.addEventListener('contextmenu', function (event) {
      const docRow = event.target.closest('[data-doc-id]');
      if (docRow) {
        event.preventDefault();
        event.stopPropagation();
        showDocContextMenu(event.clientX, event.clientY, docRow.getAttribute('data-doc-id'));
        return;
      }
      const row = event.target.closest('.folder-row[data-folder]');
      if (!row) return;
      event.preventDefault();
      event.stopPropagation();
      showFolderContextMenu(event.clientX, event.clientY, row.getAttribute('data-folder'), 'doc');
    });
    docSwitchList.addEventListener('dblclick', function (event) {
      const folderOpenBtn = event.target.closest('[data-folder-open-btn]');
      if (!folderOpenBtn) return;
      state.pendingDocAction = null;
      state.docFolderPath = normalizeFolderPath(folderOpenBtn.getAttribute('data-folder-open-btn'));
      renderDocSwitcher();
    });
    docSwitchList.addEventListener('change', async function (event) {
      const select = event.target.closest('[data-doc-folder-select]');
      if (!select) return;
      const id = select.getAttribute('data-doc-folder-select');
      await moveDocToFolder(id, select.value);
    });
    docSwitchList.addEventListener('dragstart', function (event) {
      if (event.target.closest('.lib-icon-btn, select, input, [data-doc-action], [data-folder-action]')) { event.preventDefault(); return; }
      const folderRow = event.target.closest('.folder-row[data-folder]');
      if (folderRow) {
        state.dragPayload = { kind: 'doc-folder', path: folderRow.getAttribute('data-folder') };
        if (event.dataTransfer) { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', JSON.stringify(state.dragPayload)); }
        folderRow.classList.add('is-dragging');
        return;
      }
      const docRow = event.target.closest('[data-doc-id]');
      if (docRow) {
        state.dragPayload = { kind: 'doc', id: docRow.getAttribute('data-doc-id') };
        if (event.dataTransfer) { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', JSON.stringify(state.dragPayload)); }
        docRow.classList.add('is-dragging');
      }
    });
    docSwitchList.addEventListener('dragend', function () {
      document.querySelectorAll('.is-dragging, .is-drop-target').forEach(function (el) { el.classList.remove('is-dragging', 'is-drop-target'); });
      docSwitchList.classList.remove('is-drop-root');
      state.dragPayload = null;
    });
    const handleDocDropTarget = async function (target, targetFolder) {
      const payload = state.dragPayload;
      if (!payload) return;
      if (payload.kind === 'doc') await moveDocToFolder(payload.id, targetFolder);
      else if (payload.kind === 'doc-folder') await moveDocFolderTo(payload.path, targetFolder);
      state.dragPayload = null;
      docSwitchList.classList.remove('is-drop-root');
      document.querySelectorAll('.is-dragging, .is-drop-target').forEach(function (el) { el.classList.remove('is-dragging', 'is-drop-target'); });
      renderDocSwitcher();
    };
    docSwitchList.addEventListener('dragenter', function (event) {
      if (!state.dragPayload) return;
      event.preventDefault();
      const target = event.target.closest('.folder-row[data-folder]');
      if (target) target.classList.add('is-drop-target');
      else docSwitchList.classList.add('is-drop-root');
    });
    docSwitchList.addEventListener('dragover', function (event) {
      if (!state.dragPayload) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      const target = event.target.closest('.folder-row[data-folder]');
      document.querySelectorAll('.is-drop-target').forEach(function (el) { if (el !== target) el.classList.remove('is-drop-target'); });
      if (target) {
        docSwitchList.classList.remove('is-drop-root');
        target.classList.add('is-drop-target');
      } else {
        docSwitchList.classList.add('is-drop-root');
      }
    });
    docSwitchList.addEventListener('dragleave', function (event) {
      const target = event.target.closest('.folder-row[data-folder]');
      if (target && !target.contains(event.relatedTarget)) target.classList.remove('is-drop-target');
      if (!docSwitchList.contains(event.relatedTarget)) docSwitchList.classList.remove('is-drop-root');
    });
    docSwitchList.addEventListener('drop', async function (event) {
      if (!state.dragPayload) return;
      event.preventDefault();
      const target = event.target.closest('.folder-row[data-folder]');
      await handleDocDropTarget(target, target ? target.getAttribute('data-folder') : '');
    });
  }
  if (docPathEl) {
    docPathEl.addEventListener('dragenter', function (event) {
      const crumb = event.target.closest('[data-crumb]');
      if (!crumb || !state.dragPayload) return;
      event.preventDefault();
      crumb.classList.add('is-drop-target');
    });
    docPathEl.addEventListener('dragover', function (event) {
      const crumb = event.target.closest('[data-crumb]');
      if (!crumb || !state.dragPayload) return;
      event.preventDefault();
      crumb.classList.add('is-drop-target');
    });
    docPathEl.addEventListener('dragleave', function (event) {
      const crumb = event.target.closest('[data-crumb]');
      if (crumb) crumb.classList.remove('is-drop-target');
    });
    docPathEl.addEventListener('drop', async function (event) {
      const crumb = event.target.closest('[data-crumb]');
      if (!crumb) return;
      event.preventDefault();
      const payload = state.dragPayload;
      if (!payload) return;
      const targetFolder = normalizeFolderPath(crumb.getAttribute('data-crumb'));
      if (payload.kind === 'doc') await moveDocToFolder(payload.id, targetFolder);
      else if (payload.kind === 'doc-folder') await moveDocFolderTo(payload.path, targetFolder);
      state.dragPayload = null;
      crumb.classList.remove('is-drop-target');
      renderDocSwitcher();
    });
  }
  const sideTrashList = $('side-trash-list');
  if (sideTrashList) {
    sideTrashList.addEventListener('click', async function (event) {
      const btn = event.target.closest('[data-trash-action]');
      if (!btn) {
        const row = event.target.closest('[data-trash-id]');
        if (row) await openDoc(row.getAttribute('data-trash-id'), { readOnly: true });
        return;
      }
      const id = btn.getAttribute('data-id');
      const action = btn.getAttribute('data-trash-action');
      if (action === 'restore') {
        state.pendingDocAction = null;
        await restoreDoc(id);
      } else if (action === 'delete') {
        if (state.pendingDocAction && state.pendingDocAction.type === 'delete' && state.pendingDocAction.id === id) {
          state.pendingDocAction = null;
          await deleteDocPermanently(id, true);
        } else {
          state.pendingDocAction = { type: 'delete', id: id };
          renderTrashList();
        }
      }
    });
  }
  const foldSideBtn = $('fold-side-btn');
  if (foldSideBtn) foldSideBtn.addEventListener('click', function () {
    if (isCompactPanelLayout()) { state.mobilePanel = ''; applyPanels(); return; }
    state.panelSide = false;
    persistPanelVisibility();
    applyPanels();
  });
  $('fold-toc-btn').addEventListener('click', function () {
    if (isCompactPanelLayout()) { state.mobilePanel = ''; applyPanels(); return; }
    state.panelToc = false;
    persistPanelVisibility();
    applyPanels();
  });
  $('show-side-btn').addEventListener('click', function () {
    state.panelSide = true;
    persistPanelVisibility();
    applyPanels();
  });
  $('show-toc-btn').addEventListener('click', function () {
    state.panelToc = true;
    persistPanelVisibility();
    applyPanels();
  });
  const mobilePanelDock = $('mobile-panel-dock');
  if (mobilePanelDock) {
    mobilePanelDock.addEventListener('click', function (event) {
      const btn = event.target.closest('[data-mobile-panel]');
      if (!btn) return;
      const name = btn.getAttribute('data-mobile-panel');
      state.mobilePanel = state.mobilePanel === name ? '' : name;
      if (name === 'side' && state.mobilePanel === 'side') openLeftTab(state.leftTab || 'documents');
      else applyPanels();
    });
  }
  window.addEventListener('resize', function () { applyPanels(); });
  bindPanelResize();
  // Panneau de droite : bascule Sommaire / Statistiques
  $('right-panel-tabs').addEventListener('click', function (event) {
    const btn = event.target.closest('[data-right-tab]');
    if (!btn) return;
    const tab = btn.getAttribute('data-right-tab');
    if (tab === 'tools') state.toolView = '';
    setRightPanelTab(tab);
  });
  $('stats-content').addEventListener('click', function (event) {
    const repeatBtn = event.target.closest('[data-repeat-word]');
    if (repeatBtn) {
      highlightInDocument(repeatBtn.getAttribute('data-repeat-word'), true, 'word');
      return;
    }
    const phraseBtn = event.target.closest('[data-phrase]');
    if (phraseBtn) {
      highlightInDocument(phraseBtn.getAttribute('data-phrase'), false, 'phrase');
    }
  });
  $('stats-content').addEventListener('change', function (event) {
    if (event.target && event.target.id === 'stats-stopwords') {
      state.excludeStopwords = event.target.checked;
      storage.setSetting('ui_stats_stopwords', String(state.excludeStopwords));
      renderStatsPanel();
    }
  });

  $('toc-list').addEventListener('click', function (event) {
    const item = event.target.closest('[data-goto]');
    if (!item) return;
    const index = parseInt(item.getAttribute('data-goto'), 10);
    $('toc-list').querySelectorAll('.toc-item').forEach(function (btn) { btn.classList.remove('is-active'); });
    item.classList.add('is-active');
    if (state.sourceMode) {
      jumpToHeadingInSource(index);
      return;
    }
    const blocks = $('editor-surface').children;
    const target = blocks[index];
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });

  // Mode source Markdown brut
  const sourceToggleBtn = $('source-toggle-btn');
  if (sourceToggleBtn) sourceToggleBtn.addEventListener('click', function () { setSourceMode(!state.sourceMode); });
  const sourceEditor = $('source-editor');
  sourceEditor.addEventListener('input', function () {
    hidePredictionBar();
    clearRepeatHighlight(false);
    invalidateProof();
    scheduleStatsUpdate();
    resizeSourceEditor();
    updateToc();
    updateSubline();
    markDirty();
  });
  sourceEditor.addEventListener('keydown', function (event) {
    if (event.key === 'Tab') {
      event.preventDefault();
      const start = sourceEditor.selectionStart;
      const end = sourceEditor.selectionEnd;
      sourceEditor.setRangeText('  ', start, end, 'end');
      resizeSourceEditor();
      updateToc();
      updateSubline();
      markDirty();
    }
    if (event.key === 'Escape' && !state.slashOpen) {
      setSourceMode(false);
    }
  });

  // Menu / palette (icone menu = palette de commandes)
  const menuBtnEl = $('menu-btn');
  if (menuBtnEl) menuBtnEl.addEventListener('click', function (event) { event.stopPropagation(); toggleMenu(); });
  const settingsOpenBtn = $('settings-open-btn');
  if (settingsOpenBtn) settingsOpenBtn.addEventListener('click', function () { toggleSettingsDrawer(); });
  const proofreadHeaderBtn = $('proofread-btn');
  if (proofreadHeaderBtn) proofreadHeaderBtn.addEventListener('click', function () { openProofreadPanel('corrections'); });
  const paletteOpenBtn = $('palette-open-btn');
  if (paletteOpenBtn) paletteOpenBtn.addEventListener('click', function () { openPalette('commands'); });
  document.addEventListener('contextmenu', function (event) {
    const menu = $('proof-context-menu');
    if (menu && menu.contains(event.target)) return;
    event.preventDefault();
    if (state.view === 'editor' && !state.sourceMode && openHighlightContextMenuAt(event.clientX, event.clientY)) return;
    openGenericContextMenu(event.clientX, event.clientY, event.target);
  });
  const folderContextMenu = $('folder-context-menu');
  if (folderContextMenu) {
    folderContextMenu.addEventListener('click', async function (event) {
      const docBtn = event.target.closest('[data-doc-menu-action]');
      if (docBtn) {
        event.stopPropagation();
        const id = folderContextMenu.getAttribute('data-doc-id') || '';
        const action = docBtn.getAttribute('data-doc-menu-action');
        closeFolderContextMenu();
        if (!id) return;
        if (action === 'open') {
          state.expandedDocId = '';
          await openDoc(id, { focus: true });
          renderDocSwitcher();
        } else if (action === 'rename') {
          state.expandedDocId = id;
          renderDocSwitcher();
          const row = document.querySelector('#doc-switch-list [data-doc-id="' + id + '"]');
          const doc = state.docs.find(function (d) { return d.id === id; });
          if (row && doc) startInlineDocRename(row, doc);
        } else if (action === 'export') {
          state.expandedDocId = id;
          state.docExportOptionsId = id;
          renderDocSwitcher();
        } else if (action === 'share') {
          await openShareLinkDialog(id);
        } else if (action === 'duplicate') {
          await duplicateDoc(id);
        } else if (action === 'pin') {
          await togglePin(id);
        } else if (action === 'trash') {
          await trashDoc(id, false);
        }
        return;
      }
      const btn = event.target.closest('[data-folder-menu-action]');
      if (!btn) return;
      event.stopPropagation();
      const folder = folderContextMenu.getAttribute('data-folder') || '';
      const kind = folderContextMenu.getAttribute('data-kind') || 'doc';
      closeFolderContextMenu();
      if (btn.getAttribute('data-folder-menu-action') === 'new-subfolder') {
        await createSubfolderIn(folder, kind);
      }
    });
  }
  document.addEventListener('click', function (event) {
    const menu = $('folder-context-menu');
    if (menu && !menu.classList.contains('hidden') && !menu.contains(event.target)) closeFolderContextMenu();
  });
  const proofContextMenu = $('proof-context-menu');
  if (proofContextMenu) {
    proofContextMenu.addEventListener('mousedown', function (event) { event.preventDefault(); });
    proofContextMenu.addEventListener('contextmenu', function (event) {
      // Clic droit sur un autre mot surligne, meme sous le menu ouvert :
      // on retrouve le mot aux coordonnees (independant de la superposition du menu).
      event.preventDefault();
      closeProofContextMenu();
      openHighlightContextMenuAt(event.clientX, event.clientY);
    });
    proofContextMenu.addEventListener('click', function (event) {
      const btn = event.target.closest('[data-pcm-action]');
      if (!btn) return;
      event.preventDefault();
      const action = btn.getAttribute('data-pcm-action');
      const index = parseInt(btn.getAttribute('data-pcm-index'), 10);
      const suggestion = parseInt(btn.getAttribute('data-pcm-suggestion'), 10) || 0;
      const match = state.proofMatches[index];
      closeProofContextMenu();
      if (action === 'replace') applyProofReplacement(index, suggestion);
      else if (action === 'ignore') ignoreProofMatch(index);
      else if (action === 'add-dict' && match) addWordToDocumentDictionary(state.proofText.slice(match.offset, match.offset + match.length));
      else if (action === 'copy-stats') {
        const text = state.statsHighlightTerm || '';
        try { navigator.clipboard.writeText(text); } catch (e) { /* ignore */ }
      } else if (action === 'clear-stats') {
        clearRepeatHighlight(true);
        if (state.rightPanelTab === 'stats') renderStatsPanel();
      } else if (action === 'cut' || action === 'copy' || action === 'paste' || action === 'select-all') {
        runContextEditAction(action);
      } else if (action === 'synonym') {
        replaceContextWord(btn.getAttribute('data-pcm-word'));
      } else if (action === 'dictionary') {
        const dictWord = btn.getAttribute('data-pcm-dict-word') || (state.contextWord && state.contextWord.word) || '';
        openDictionaryModal(dictWord);
      } else if (action === 'add-comment') {
        openNewCommentDialog(state.currentCommentTarget || '');
      } else if (action === 'fmt-bold' || action === 'fmt-italic') {
        applySelectionFormat(action === 'fmt-bold' ? 'bold' : 'italic');
      } else if (action === 'fmt-link') {
        openLinkDialog();
      } else if (action === 'open-link') {
        openLinkFromElement(state.contextLink);
      } else if (action === 'edit-link') {
        openLinkDialog({ anchor: state.contextLink });
      } else if (action === 'insert-link') {
        openLinkDialog();
      } else if (action === 'insert-image') {
        openInsertPanel('image');
      } else if (action === 'insert-table') {
        openTableDialog();
      }
    });
  }
  document.addEventListener('mousedown', function (event) {
    const menu = $('proof-context-menu');
    if (menu && !menu.classList.contains('hidden') && !menu.contains(event.target)) closeProofContextMenu();
  });
  $('proof-subtabs').addEventListener('click', function (event) {
    const btn = event.target.closest('[data-proof-tab]');
    if (btn) setProofTab(btn.getAttribute('data-proof-tab'));
  });
  $('comments-content').addEventListener('click', function (event) {
    const actionBtn = event.target.closest('[data-comment-action]');
    if (actionBtn) {
      const action = actionBtn.getAttribute('data-comment-action');
      const id = actionBtn.getAttribute('data-comment-id');
      if (action === 'new') {
        let quote = '';
        try { const sel = window.getSelection(); if (sel) quote = String(sel.toString() || '').trim(); } catch (e) { /* ignore */ }
        openNewCommentDialog(quote);
      } else if (action === 'review-link') {
        openReviewLinkDialog();
      } else if (action === 'toggle') toggleCommentResolved(id);
      else if (action === 'delete') deleteCommentById(id);
      else if (action === 'locate') selectComment(id);
      else if (action === 'apply') applyCommentProposal(id);
      return;
    }
    const card = event.target.closest('[data-comment-card]');
    if (card) selectComment(card.getAttribute('data-comment-card'));
  });
  $('proof-content').addEventListener('click', function (event) {
    const card = event.target.closest('[data-proof-card]');
    const actionBtn = event.target.closest('[data-proof-action]');
    if (actionBtn) {
      const action = actionBtn.getAttribute('data-proof-action');
      const index = parseInt(actionBtn.getAttribute('data-proof-index'), 10);
      const suggestionIndex = parseInt(actionBtn.getAttribute('data-suggestion-index'), 10) || 0;
      if (action === 'run') runProofread();
      else if (action === 'replace') applyProofReplacement(index, suggestionIndex);
      else if (action === 'ignore') ignoreProofMatch(index);
      else if (action === 'ignore-all') ignoreAllProofMatches();
      else if (action === 'fix-all') applyAllProofFixes();
      else if (action === 'open-dictionary') openDocumentDictionary();
      else if (action === 'add-dict') {
        const match = state.proofMatches[index];
        if (match) addWordToDocumentDictionary(state.proofText.slice(match.offset, match.offset + match.length));
      }
      return;
    }
    if (card) {
      const index = parseInt(card.getAttribute('data-proof-card'), 10);
      if (!isNaN(index)) scrollToProofMatch(index);
    }
  });
  bindMenuAccordions();
  document.addEventListener('click', function (event) {
    const menu = $('main-menu');
    if (!menu || menu.classList.contains('hidden')) return;
    const menuBtnCheck = $('menu-btn');
    if (!menu.contains(event.target) && (!menuBtnCheck || (event.target !== menuBtnCheck && !menuBtnCheck.contains(event.target)))) closeMenu();
  });

  const paletteInput = $('palette-input');
  paletteInput.addEventListener('input', function () { state.paletteIndex = 0; renderPalette(paletteInput.value); });
  paletteInput.addEventListener('keydown', function (event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      state.paletteIndex = Math.min(state.paletteItems.length - 1, state.paletteIndex + 1);
      renderPalette(paletteInput.value);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      state.paletteIndex = Math.max(0, state.paletteIndex - 1);
      renderPalette(paletteInput.value);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      executePaletteIndex(state.paletteIndex);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closePalette();
    }
  });
  $('palette-results').addEventListener('click', function (event) {
    const item = event.target.closest('[data-palette-index]');
    if (item) executePaletteIndex(parseInt(item.getAttribute('data-palette-index'), 10));
  });
  $('palette-overlay').addEventListener('click', function (event) {
    if (event.target === $('palette-overlay')) closePalette();
  });

  // Bibliotheque
  $('library-list').addEventListener('click', handleLibraryClick);
  $('library-search').addEventListener('input', renderLibrary);
  $('nav-all-docs').addEventListener('click', function (event) { event.preventDefault(); state.trashView = false; renderLibrary(); });
  $('nav-trash').addEventListener('click', function (event) { event.preventDefault(); state.trashView = true; renderLibrary(); });
  $('library-new-doc-btn').addEventListener('click', newDocument);
  $('import-md-btn').addEventListener('click', function () { openLinkedFile(); });
  $('library-back-editor').addEventListener('click', function (event) { event.preventDefault(); showView('editor'); });
  $('library-settings-link').addEventListener('click', function (event) { event.preventDefault(); openSettingsDrawer(); });
  $('library-help-link').addEventListener('click', function (event) { event.preventDefault(); showHelp(); });

  // Import / export fichiers
  $('import-md-input').addEventListener('change', async function (event) {
    const file = event.target.files && event.target.files[0];
    const openLinked = state.pendingOpenLinked;
    state.pendingOpenLinked = false;
    event.target.value = '';
    if (!file) return;
    if (openLinked) {
      const text = await file.text();
      await createDocFromOpenedFile(text, file.name, { kind: 'web', handle: null, name: file.name });
    } else {
      await importMarkdownFile(file);
    }
  });
  $('export-all-btn').addEventListener('click', exportAllData);
  $('import-data-btn').addEventListener('click', function () { $('import-data-input').click(); });
  $('import-data-input').addEventListener('change', async function (event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (file) await importAllData(file);
  });
  const imageInput = $('image-file-input');
  if (imageInput) imageInput.addEventListener('change', handleImageInputChange);
  const readingContent = $('reading-content');
  if (readingContent) {
    readingContent.addEventListener('click', function (event) {
      const anchor = event.target && event.target.closest ? event.target.closest('a[href]') : null;
      if (!anchor) return;
      const href = anchor.getAttribute('href') || '';
      let rawDoc = /^doc:/i.test(href) ? href.slice(4) : '';
      let docAnchor = anchor.getAttribute('data-doc-anchor') || '';
      if (!rawDoc) rawDoc = anchor.getAttribute('data-doc-id') || '';
      if (rawDoc.indexOf('#') >= 0) {
        if (!docAnchor) docAnchor = rawDoc.slice(rawDoc.indexOf('#') + 1);
        rawDoc = rawDoc.slice(0, rawDoc.indexOf('#'));
      }
      const docId = anchor.getAttribute('data-doc-id') || rawDoc;
      if (docId) {
        event.preventDefault();
        openInternalDocLink(docId, docAnchor);
      }
    });
  }
  const exportMdSettingsBtn = $('export-md-settings-btn');
  if (exportMdSettingsBtn) exportMdSettingsBtn.addEventListener('click', exportMarkdown);
  const openReadingBtn = $('open-reading-btn');
  if (openReadingBtn) openReadingBtn.addEventListener('click', function () { showView('editor'); openReading(); });
  const leftParamsPanel = $('left-params-panel');
  if (leftParamsPanel) {
    leftParamsPanel.querySelectorAll('.setting-card').forEach(function (card) {
      card.classList.add('is-collapsed');
      const head = card.querySelector(':scope > h2');
      if (head) {
        head.tabIndex = 0;
        head.title = 'Cliquer pour développer ou réduire';
      }
    });
    leftParamsPanel.addEventListener('click', function (event) {
      const cardHead = event.target.closest('.setting-card > h2');
      if (cardHead) {
        event.preventDefault();
        const card = cardHead.parentElement;
        const wasCollapsed = card.classList.contains('is-collapsed');
        leftParamsPanel.querySelectorAll('.setting-card').forEach(function (item) { item.classList.add('is-collapsed'); });
        if (wasCollapsed) card.classList.remove('is-collapsed');
        return;
      }
      const btn = event.target.closest('[data-menu-cmd]');
      if (!btn) return;
      event.preventDefault();
      runCommand(btn.getAttribute('data-menu-cmd'));
    });
    leftParamsPanel.addEventListener('keydown', function (event) {
      const cardHead = event.target.closest('.setting-card > h2');
      if (!cardHead) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        const card = cardHead.parentElement;
        const wasCollapsed = card.classList.contains('is-collapsed');
        leftParamsPanel.querySelectorAll('.setting-card').forEach(function (item) { item.classList.add('is-collapsed'); });
        if (wasCollapsed) card.classList.remove('is-collapsed');
      }
    });
  }
  const imagePanelContent = $('image-panel-content');
  if (imagePanelContent) {
    imagePanelContent.addEventListener('click', function (event) {
      const figure = state.selectedImageFigure;
      if (!figure) return;
      const sizeBtn = event.target.closest('[data-img-panel-size]');
      if (sizeBtn) { setImageSize(figure, sizeBtn.getAttribute('data-img-panel-size')); return; }
      const alignBtn = event.target.closest('[data-img-panel-align]');
      if (alignBtn) { setImageAlign(figure, alignBtn.getAttribute('data-img-panel-align')); return; }
      if (event.target.closest('#image-panel-replace-btn')) { openImagePicker('replace', { replaceFigure: figure }); return; }
      if (event.target.closest('#image-panel-delete-btn')) { deleteImageFigure(figure); return; }
      if (event.target.closest('#image-panel-library-btn')) { openLeftTab('files'); }
    });
  }
  const imagePanelColor = $('image-panel-color');
  if (imagePanelColor) {
    imagePanelColor.addEventListener('change', function () {
      if (state.selectedImageFigure) setImageColor(state.selectedImageFigure, imagePanelColor.value);
    });
  }
  const imagePanelCaptionToggle = $('image-panel-caption-toggle');
  if (imagePanelCaptionToggle) {
    imagePanelCaptionToggle.addEventListener('change', function () {
      const figure = state.selectedImageFigure;
      if (!figure) return;
      const checked = imagePanelCaptionToggle.checked;
      setImageCaptionEnabled(figure, checked, false);
      renderImagePanel();
      if (checked) {
        const input = $('image-panel-caption-input');
        if (input) setTimeout(function () { input.focus(); }, 20);
      }
    });
  }
  const imagePanelCaptionInput = $('image-panel-caption-input');
  if (imagePanelCaptionInput) {
    imagePanelCaptionInput.addEventListener('input', function () {
      const figure = state.selectedImageFigure;
      if (!figure) return;
      const text = String(imagePanelCaptionInput.value || '').replace(/\r?\n/g, ' ').trim();
      figure.classList.add('has-caption');
      figure.setAttribute('data-alt', text);
      const caption = figure.querySelector('figcaption');
      if (caption) caption.textContent = text;
      const img = figure.querySelector('img');
      if (img) img.setAttribute('alt', text);
      finishBlockEdit();
    });
  }

  // Reglages
  $('set-autosave').addEventListener('change', function (event) { saveSetting('autosave', event.target.checked); });
  const liveMdToggle = $('set-live-md');
  if (liveMdToggle) liveMdToggle.addEventListener('change', function (event) { saveSetting('liveMd', event.target.checked); });
  const recenterToggle = $('set-recenter');
  if (recenterToggle) {
    recenterToggle.addEventListener('change', function (event) {
      saveSetting('recenterCursor', event.target.checked).then(function () {
        if (event.target.checked) centerCaretInEditor();
      });
    });
  }
  $('set-prediction').addEventListener('change', function (event) {
    saveSetting('prediction', event.target.checked).then(function () {
      if (!state.settings.prediction) hidePredictionBar();
    });
  });
  $('set-panels').addEventListener('change', function (event) {
    state.panelSide = event.target.checked;
    state.panelToc = event.target.checked;
    saveSetting('panels', event.target.checked);
    persistPanelVisibility();
    applyPanels();
  });
  $('set-font').addEventListener('change', function (event) { saveSetting('font', event.target.value).then(applySettings); });
  $('set-size').addEventListener('input', function (event) { saveSetting('size', parseInt(event.target.value, 10)); applySettings(); });
  $('set-lh').addEventListener('input', function (event) { saveSetting('lh', parseInt(event.target.value, 10)); applySettings(); });
  $('set-width').addEventListener('input', function (event) { saveSetting('width', parseInt(event.target.value, 10)); applySettings(); });
  $('set-theme').addEventListener('change', function (event) { saveSetting('theme', event.target.value).then(applySettings); });
  const fontSystemApply = $('set-font-system-apply');
  if (fontSystemApply) {
    fontSystemApply.addEventListener('click', function () {
      const input = $('set-font-system-input');
      if (input) applySystemFont(input.value);
    });
  }
  const fontSystemInput = $('set-font-system-input');
  if (fontSystemInput) {
    fontSystemInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') { event.preventDefault(); applySystemFont(fontSystemInput.value); }
    });
  }
  const fontImportBtn = $('font-import-btn');
  if (fontImportBtn) {
    fontImportBtn.addEventListener('click', function () {
      const input = $('font-file-input');
      if (input) { input.value = ''; input.click(); }
    });
  }
  const fontFileInput = $('font-file-input');
  if (fontFileInput) {
    fontFileInput.addEventListener('change', async function (event) {
      const file = event.target.files && event.target.files[0];
      event.target.value = '';
      if (file) await handleFontImportFile(file);
    });
  }
  const fontCustomList = $('font-custom-list');
  if (fontCustomList) {
    fontCustomList.addEventListener('click', async function (event) {
      const btn = event.target.closest('[data-font-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-font-action');
      const id = btn.getAttribute('data-font-id');
      if (!id) return;
      if (action === 'use') {
        state.pendingFontDeleteId = '';
        await saveSetting('font', 'custom:' + id);
        applySettings();
      } else if (action === 'delete') {
        if (state.pendingFontDeleteId !== id) {
          state.pendingFontDeleteId = id;
          renderFontCustomList();
        } else {
          await deleteCustomFont(id);
        }
      }
    });
  }
  const shortcutEditorList = $('shortcut-editor-list');
  if (shortcutEditorList) {
    shortcutEditorList.addEventListener('click', function (event) {
      const keyBtn = event.target.closest('[data-shortcut-action]');
      if (keyBtn) {
        beginShortcutCapture(keyBtn.getAttribute('data-shortcut-action'));
        return;
      }
      const resetBtn = event.target.closest('[data-shortcut-reset]');
      if (resetBtn) {
        const id = resetBtn.getAttribute('data-shortcut-reset');
        const def = SHORTCUT_DEFS.find(function (item) { return item.id === id; });
        if (def) {
          state.shortcuts[id] = def.defaultCombo;
          persistShortcuts();
          renderShortcutsEditor();
        }
      }
    });
  }
  const shortcutsResetAll = $('shortcuts-reset-all-btn');
  if (shortcutsResetAll) {
    shortcutsResetAll.addEventListener('click', function () {
      endShortcutCapture();
      state.shortcuts = mergeShortcuts(null);
      persistShortcuts();
      renderShortcutsEditor();
    });
  }

  // Lecture
  $('reading-exit-btn').addEventListener('click', exitReading);
  $('reading-scroll').addEventListener('scroll', updateReadingProgress, { passive: true });
  $('reading-aa-btn').addEventListener('click', function (event) {
    event.stopPropagation();
    const options = $('reading-options');
    if (!options) return;
    const hidden = options.classList.toggle('hidden');
    $('reading-aa-btn').setAttribute('aria-expanded', hidden ? 'false' : 'true');
  });
  $('reading-options').addEventListener('click', function (event) { event.stopPropagation(); });
  document.addEventListener('click', function (event) {
    const options = $('reading-options');
    const aaBtn = $('reading-aa-btn');
    if (!options || options.classList.contains('hidden')) return;
    if (options.contains(event.target) || (aaBtn && aaBtn.contains(event.target))) return;
    options.classList.add('hidden');
    if (aaBtn) aaBtn.setAttribute('aria-expanded', 'false');
  });
  $('reading-font').addEventListener('change', function (event) {
    saveSetting('font', event.target.value);
    applySettings();
  });
  $('reading-size').addEventListener('input', function (event) {
    saveSetting('size', parseInt(event.target.value, 10) || 18);
    applySettings();
  });
  $('reading-lh').addEventListener('input', function (event) {
    saveSetting('lh', parseInt(event.target.value, 10) || 182);
    applySettings();
  });
  $('reading-pages-option').addEventListener('change', function (event) {
    setReadingPagesEnabled(event.target.checked);
  });
  $('reading-pages-btn').addEventListener('click', function () {
    setReadingPagesEnabled(!state.readingPagesEnabled);
  });
  $('reading-prev-page').addEventListener('click', function () { showReadingPage(state.readingPageIndex - 1); });
  $('reading-next-page').addEventListener('click', function () { showReadingPage(state.readingPageIndex + 1); });
  window.addEventListener('resize', function () {
    if (state.view === 'reading') scheduleReadingPagesRebuild();
  });

  // Relecteur : tuiles Dictionnaire et Dictionnaire du document
  const openProofDictBtn = $('open-proof-dictionary-btn');
  if (openProofDictBtn) openProofDictBtn.addEventListener('click', function () { openProofDictionaryTile(); });
  const closeProofDictBtn = $('dict-tile-close-btn');
  if (closeProofDictBtn) closeProofDictBtn.addEventListener('click', closeProofDictionaryTile);
  const openProofDocDictBtn = $('open-proof-doc-dict-btn');
  if (openProofDocDictBtn) openProofDocDictBtn.addEventListener('click', openDocumentDictionary);
  const closeDocDictBtn = $('doc-dict-close-btn');
  if (closeDocDictBtn) closeDocDictBtn.addEventListener('click', closeDocumentDictionaryTile);
  const docDictAddBtn = $('doc-dict-add-btn');
  if (docDictAddBtn) docDictAddBtn.addEventListener('click', addDocumentDictionaryFromTile);
  const docDictInput = $('doc-dict-input');
  if (docDictInput) {
    docDictInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') { event.preventDefault(); addDocumentDictionaryFromTile(); }
    });
  }
  const docDictList = $('doc-dict-list');
  if (docDictList) {
    docDictList.addEventListener('click', async function (event) {
      const btn = event.target.closest('[data-doc-dict-action]');
      if (!btn) return;
      const word = btn.getAttribute('data-word');
      const action = btn.getAttribute('data-doc-dict-action');
      if (action === 'edit') {
        startDocumentDictionaryEdit(btn.closest('.doc-dict-chip'), word);
      } else if (action === 'delete') {
        await removeWordFromDocumentDictionary(word);
        renderDocumentDictionaryTile();
      }
    });
  }
  const insertCloseBtn = $('insert-panel-close-btn');
  if (insertCloseBtn) insertCloseBtn.addEventListener('click', closeContextPanel);
  const helpPanelCloseBtn = $('help-panel-close-btn');
  if (helpPanelCloseBtn) helpPanelCloseBtn.addEventListener('click', closeContextPanel);
  const helpOpenBtn = $('help-open-btn');
  if (helpOpenBtn) helpOpenBtn.addEventListener('click', function () { if (state.helpOpen) closeHelpView(); else openHelpPanel(false); });
  document.addEventListener('click', function (event) {
    if (!state.helpOpen) return;
    const target = event.target;
    if (target && target.closest && (target.closest('#help-view') || target.closest('#help-open-btn'))) return;
    closeHelpView();
  }, true);
  const helpViewToc = $('help-view-toc');
  if (helpViewToc) {
    helpViewToc.addEventListener('click', function (event) {
      const btn = event.target.closest('[data-help-goto]');
      if (btn) scrollToHelpSection(btn.getAttribute('data-help-goto'));
    });
  }
  const helpViewContent = $('help-view-content');
  if (helpViewContent) {
    helpViewContent.addEventListener('click', function (event) {
      if (event.target.closest('#help-view-close-btn')) closeHelpView();
    });
  }
  const dictInput = $('dict-input');
  if (dictInput) {
    let dictTimer = null;
    const runDict = function () { renderDictionaryEntry(dictInput.value); };
    dictInput.addEventListener('input', function () {
      clearTimeout(dictTimer);
      dictTimer = setTimeout(runDict, 180);
    });
    dictInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        clearTimeout(dictTimer);
        runDict();
      }
    });
  }
  const dictSearchBtn = $('dict-search-btn');
  if (dictSearchBtn) {
    dictSearchBtn.addEventListener('click', function () {
      const input = $('dict-input');
      renderDictionaryEntry(input ? input.value : '');
    });
  }
  const dictContent = $('dict-content');
  if (dictContent) {
    dictContent.addEventListener('click', function (event) {
      const chip = event.target.closest('[data-dict-word]');
      if (!chip) return;
      const input = $('dict-input');
      const word = chip.getAttribute('data-dict-word');
      if (input) input.value = word;
      renderDictionaryEntry(word);
    });
  }
  const mediaImportBtn = $('media-import-btn');
  if (mediaImportBtn) {
    mediaImportBtn.addEventListener('click', function () {
      const input = $('media-import-input');
      if (input) { input.value = ''; input.click(); }
    });
  }
  const mediaImportInput = $('media-import-input');
  if (mediaImportInput) mediaImportInput.addEventListener('change', handleMediaImportInputChange);
  const imgLibGrid = $('img-lib-grid');
  if (imgLibGrid) imgLibGrid.addEventListener('click', handleImageLibraryClick);
  const fileLibList = $('file-lib-list');
  if (fileLibList) fileLibList.addEventListener('click', handleFileLibraryClick);
  const leftFilesPanel = $('left-files-panel');
  if (leftFilesPanel) {
    leftFilesPanel.addEventListener('change', handleMediaFolderChange);
    leftFilesPanel.addEventListener('dragstart', function (event) {
      if (event.target.closest('.lib-icon-btn, select, input, button:not(.folder-open-btn), [data-img-lib-action], [data-file-lib-action], [data-media-folder-action]')) {
        event.preventDefault();
        return;
      }
      const folderRow = event.target.closest('.folder-row[data-media-folder]');
      if (folderRow) {
        state.dragPayload = { kind: 'media-folder', path: folderRow.getAttribute('data-media-folder') };
        if (event.dataTransfer) { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', JSON.stringify(state.dragPayload)); }
        folderRow.classList.add('is-dragging');
        return;
      }
      const imageCard = event.target.closest('[data-media-kind="image"]');
      if (imageCard) {
        state.dragPayload = { kind: 'image', id: imageCard.getAttribute('data-image-id') };
        if (event.dataTransfer) { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', JSON.stringify(state.dragPayload)); }
        imageCard.classList.add('is-dragging');
        return;
      }
      const fileCard = event.target.closest('[data-media-kind="file"]');
      if (fileCard) {
        state.dragPayload = { kind: 'file', id: fileCard.getAttribute('data-file-id') };
        if (event.dataTransfer) { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', JSON.stringify(state.dragPayload)); }
        fileCard.classList.add('is-dragging');
      }
    });
    leftFilesPanel.addEventListener('dragend', function () {
      document.querySelectorAll('.is-dragging, .is-drop-target').forEach(function (el) { el.classList.remove('is-dragging', 'is-drop-target'); });
      leftFilesPanel.classList.remove('is-drop-root');
      state.dragPayload = null;
    });
    const mediaDroppable = function (event) {
      const crumb = event.target.closest('[data-media-crumb]');
      if (crumb) return { el: crumb, folder: crumb.getAttribute('data-media-crumb') };
      const folderRow = event.target.closest('.folder-row[data-media-folder]');
      if (folderRow) return { el: folderRow, folder: folderRow.getAttribute('data-media-folder') };
      return null;
    };
    leftFilesPanel.addEventListener('dragenter', function (event) {
      if (!state.dragPayload) return;
      event.preventDefault();
      const target = mediaDroppable(event);
      if (target) target.el.classList.add('is-drop-target');
      else leftFilesPanel.classList.add('is-drop-root');
    });
    leftFilesPanel.addEventListener('dragover', function (event) {
      if (!state.dragPayload) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      const target = mediaDroppable(event);
      document.querySelectorAll('.is-drop-target').forEach(function (el) { if (!target || el !== target.el) el.classList.remove('is-drop-target'); });
      if (target) {
        leftFilesPanel.classList.remove('is-drop-root');
        target.el.classList.add('is-drop-target');
      } else {
        leftFilesPanel.classList.add('is-drop-root');
      }
    });
    leftFilesPanel.addEventListener('dragleave', function (event) {
      const target = mediaDroppable(event);
      if (target && !target.el.contains(event.relatedTarget)) target.el.classList.remove('is-drop-target');
      if (!leftFilesPanel.contains(event.relatedTarget)) leftFilesPanel.classList.remove('is-drop-root');
    });
    leftFilesPanel.addEventListener('drop', async function (event) {
      const payload = state.dragPayload;
      if (!payload) return;
      event.preventDefault();
      const target = mediaDroppable(event);
      const dest = normalizeFolderPath(target ? target.folder : '');
      state.dragPayload = null;
      leftFilesPanel.classList.remove('is-drop-root');
      document.querySelectorAll('.is-dragging, .is-drop-target').forEach(function (el) { el.classList.remove('is-dragging', 'is-drop-target'); });
      if (payload.kind === 'media-folder') await moveMediaFolderTo(payload.path, dest);
      else if (payload.kind === 'image' || payload.kind === 'file') await moveMediaItemToFolder(payload.kind, payload.id, dest);
    });
  }
  const mediaFolderList = $('media-folder-list');
  if (mediaFolderList) mediaFolderList.addEventListener('click', handleMediaFolderClick);
  if (mediaFolderList) {
    mediaFolderList.addEventListener('contextmenu', function (event) {
      const row = event.target.closest('.folder-row[data-media-folder]');
      if (!row) return;
      event.preventDefault();
      event.stopPropagation();
      showFolderContextMenu(event.clientX, event.clientY, row.getAttribute('data-media-folder'), 'media');
    });
  }
  if (mediaFolderList) {
    mediaFolderList.addEventListener('dblclick', async function (event) {
      const openBtn = event.target.closest('[data-media-folder-open-btn]');
      if (!openBtn) return;
      state.pendingDocAction = null;
      state.mediaFolderPath = normalizeFolderPath(openBtn.getAttribute('data-media-folder-open-btn'));
      await renderImagesPanel();
    });
  }
  const mediaFolderPathEl = $('media-folder-path');
  if (mediaFolderPathEl) {
    mediaFolderPathEl.addEventListener('click', async function (event) {
      const crumb = event.target.closest('[data-media-crumb]');
      if (!crumb) return;
      state.pendingDocAction = null;
      state.mediaFolderPath = normalizeFolderPath(crumb.getAttribute('data-media-crumb'));
      await renderImagesPanel();
    });
  }
  const mediaSearch = $('media-library-search');
  if (mediaSearch) mediaSearch.addEventListener('input', renderImagesPanel);
  const mediaFolderNew = $('media-folder-new-btn');
  if (mediaFolderNew) {
    mediaFolderNew.addEventListener('click', function () {
      const row = $('media-folder-create-row');
      const input = $('media-folder-create-input');
      if (row) row.classList.remove('hidden');
      if (input) { input.value = ''; input.focus(); }
    });
  }
  const mediaFolderCreateCancel = $('media-folder-create-cancel');
  if (mediaFolderCreateCancel) {
    mediaFolderCreateCancel.addEventListener('click', function () {
      const row = $('media-folder-create-row');
      if (row) row.classList.add('hidden');
    });
  }
  const mediaFolderCreateOk = $('media-folder-create-ok');
  const mediaFolderCreateInput = $('media-folder-create-input');
  const createMediaFolderFromInput = async function () {
    if (!mediaFolderCreateInput) return;
    const name = normalizeFolderPath(mediaFolderCreateInput.value).replace(/\//g, ' ');
    if (!name) return;
    const path = state.mediaFolderPath ? state.mediaFolderPath + '/' + name : name;
    if (!state.mediaFolders.includes(path)) state.mediaFolders.push(path);
    await persistMediaFolders();
    if (mediaFolderCreateInput) mediaFolderCreateInput.value = '';
    const row = $('media-folder-create-row');
    if (row) row.classList.add('hidden');
    await renderImagesPanel();
  };
  if (mediaFolderCreateOk) mediaFolderCreateOk.addEventListener('click', createMediaFolderFromInput);
  if (mediaFolderCreateInput) {
    mediaFolderCreateInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') { event.preventDefault(); createMediaFolderFromInput(); }
      else if (event.key === 'Escape') { event.preventDefault(); const row = $('media-folder-create-row'); if (row) row.classList.add('hidden'); }
    });
  }

  document.querySelectorAll('#insert-panel [data-link-kind]').forEach(function (btn) {
    btn.addEventListener('click', function () { setLinkPanelKind(btn.getAttribute('data-link-kind')); });
  });
  const linkFileSelect = $('link-file-select');
  if (linkFileSelect) {
    linkFileSelect.addEventListener('change', function () {
      const textInput = $('link-text-input');
      if (textInput && !textInput.value.trim()) {
        const opt = linkFileSelect.options[linkFileSelect.selectedIndex];
        if (opt) textInput.value = opt.textContent;
      }
    });
  }
  const linkDocSelect = $('link-doc-select');
  if (linkDocSelect) {
    linkDocSelect.addEventListener('change', function () {
      const textInput = $('link-text-input');
      if (textInput && !textInput.value.trim()) {
        const opt = linkDocSelect.options[linkDocSelect.selectedIndex];
        if (opt) textInput.value = opt.textContent;
      }
      refreshLinkAnchorOptions(linkDocSelect.value, '');
    });
  }
  const linkOkBtn = $('link-ok-btn');
  if (linkOkBtn) linkOkBtn.addEventListener('click', submitLinkPanel);
  const linkResetBtn = $('link-reset-btn');
  if (linkResetBtn) linkResetBtn.addEventListener('click', resetLinkPanel);
  ['link-text-input', 'link-url-input'].forEach(function (id) {
    const input = $(id);
    if (input) input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') { event.preventDefault(); submitLinkPanel(); }
    });
  });
  const tableOkBtn = $('table-ok-btn');
  if (tableOkBtn) tableOkBtn.addEventListener('click', submitTablePanel);
  ['table-rows-input', 'table-cols-input'].forEach(function (id) {
    const input = $(id);
    if (input) input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') { event.preventDefault(); submitTablePanel(); }
    });
  });
  const imageInsertBtn = $('image-insert-btn');
  if (imageInsertBtn) {
    imageInsertBtn.addEventListener('click', function () {
      const sizeEl = $('image-insert-size');
      const colorEl = $('image-insert-color');
      const alignEl = $('image-insert-align');
      const statusEl = $('image-tool-status');
      if (statusEl) { statusEl.textContent = ''; statusEl.classList.add('hidden'); }
      openImagePicker('insert', {
        afterBlock: currentBlock(),
        size: sizeEl ? sizeEl.value : 'md',
        align: alignEl ? alignEl.value : 'center',
        color: colorEl ? colorEl.value : 'color'
      });
    });
  }
  const imageOpenLibraryBtn = $('image-open-library-btn');
  if (imageOpenLibraryBtn) imageOpenLibraryBtn.addEventListener('click', function () { openLeftTab('files'); });

  const frCountBtn = $('fr-count-btn');
  if (frCountBtn) {
    frCountBtn.addEventListener('click', function () {
      const findInput = $('fr-find');
      const result = $('fr-result');
      const needle = findInput ? findInput.value : '';
      if (!result) return;
      result.textContent = !needle ? 'Indiquez un texte à rechercher.' : (findCountInDocument(needle) + ' occurrence(s) trouvée(s).');
    });
  }
  const frAllBtn = $('fr-all-btn');
  if (frAllBtn) {
    frAllBtn.addEventListener('click', function () {
      const findInput = $('fr-find');
      const replaceInput = $('fr-replace');
      const result = $('fr-result');
      if (!findInput || !replaceInput || !result) return;
      const needle = findInput.value;
      if (!needle) { result.textContent = 'Indiquez un texte à rechercher.'; return; }
      const count = findReplaceAllInDocument(needle, replaceInput.value);
      result.textContent = count > 0 ? count + ' remplacement(s) effectué(s).' : 'Aucune occurrence à remplacer.';
    });
  }
  ['fr-find', 'fr-replace'].forEach(function (id) {
    const input = $(id);
    if (input) input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') { event.preventDefault(); if (frAllBtn) frAllBtn.click(); }
    });
  });
  const tocFindInput = $('toc-find');
  if (tocFindInput) {
    tocFindInput.addEventListener('input', function () {
      clearTimeout(tocSearchTimer);
      const val = tocFindInput.value.trim();
      tocSearchTimer = setTimeout(function () { runTocSearch(val.length >= 2); }, 200);
    });
    tocFindInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') { event.preventDefault(); clearTimeout(tocSearchTimer); runTocSearch(true); }
    });
  }
  const tocFindCountBtn = $('toc-find-count-btn');
  if (tocFindCountBtn) tocFindCountBtn.addEventListener('click', function () { runTocSearch(true); });
  const tocFindClearBtn = $('toc-find-clear-btn');
  if (tocFindClearBtn) {
    tocFindClearBtn.addEventListener('click', function () {
      const input = $('toc-find');
      if (input) input.value = '';
      clearRepeatHighlight(false);
      const result = $('toc-find-result');
      if (result) result.textContent = '';
    });
  }

  // Clavier global (raccourcis modifiables dans Paramètres > Raccourcis clavier)
  document.addEventListener('keydown', function (event) {
    if (state.shortcutCapture) return;
    const combo = comboFromKeyEvent(event);
    const actionId = combo ? actionForCombo(state.shortcuts, combo) : '';
    if (actionId) {
      if (runShortcutAction(actionId)) { event.preventDefault(); return; }
    }
    if (state.view === 'reading' && state.readingPagesEnabled && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
      event.preventDefault();
      showReadingPage(state.readingPageIndex + (event.key === 'ArrowRight' ? 1 : -1));
      return;
    }
    if (event.key === 'Escape') {
      const folderMenu = $('folder-context-menu');
      if (folderMenu && !folderMenu.classList.contains('hidden')) { event.preventDefault(); closeFolderContextMenu(); return; }
      if (state.helpOpen) { event.preventDefault(); closeHelpView(); return; }
      const readingOptions = $('reading-options');
      if (readingOptions && !readingOptions.classList.contains('hidden')) { readingOptions.classList.add('hidden'); $('reading-aa-btn').setAttribute('aria-expanded', 'false'); return; }
      if (document.querySelector('#editor-surface .md-image-block.is-selected')) { clearImageSelection(); return; }
      const dictTile = $('proof-dictionary-tile');
      if (dictTile && !dictTile.classList.contains('hidden')) { closeProofDictionaryTile(); return; }
      const docDictTile = $('proof-doc-dict-tile');
      if (docDictTile && !docDictTile.classList.contains('hidden')) { closeDocumentDictionaryTile(); return; }
      if (state.contextPanel) { closeContextPanel(); return; }
      const proofMenu = $('proof-context-menu');
      if (proofMenu && !proofMenu.classList.contains('hidden')) { closeProofContextMenu(); return; }
      if (state.slashOpen) { closeSlashMenu(); return; }
      if (!$('modal-overlay').classList.contains('hidden')) { hideModal(); return; }
      if (!$('palette-overlay').classList.contains('hidden')) { closePalette(); return; }
      if (!$('main-menu').classList.contains('hidden')) { closeMenu(); return; }
      if (state.view === 'reading') { exitReading(); return; }
      if (state.view === 'library') { showView('editor'); return; }
    }
  });

  // Persistance de securite
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && state.dirty) saveCurrent();
  });
  window.addEventListener('beforeunload', function () {
    if (state.dirty) {
      const doc = state.current;
      if (!doc) return;
      doc.title = ($('doc-title').textContent || '').trim() || 'Sans titre';
      doc.markdown = currentMarkdown();
      doc.updatedAt = Date.now();
      try { storage.saveDoc(doc); } catch (e) { /* tentative */ }
    }
  });
}

// ------------------------------------------------------------
// Demarrage
// ------------------------------------------------------------

async function init() {
  state.storageMode = await storage.init();
  await loadSettings();
  await registerCustomFonts();
  applySettings();
  bindEvents();
  bindCloudEvents();
  bindStorageEvents();
  setupCloudAutoSync();
  setupCloudDeepLink();
  if (isTauriApp()) {
    setTimeout(function () { checkForUpdates({ silent: true }); }, 2500);
  }
  if (state.settings.prediction) ensureDictionary();
  setTimeout(function () { ensureSynonyms(); }, 600);
  setTimeout(function () { ensureLexique(); }, 900);
  const chipTitle = $('storage-chip-title');
  const chipText = $('storage-chip-text');
  const hint = $('storage-mode-hint');
  const info = $('storage-info');
  if (state.storageMode === 'sqlite') {
    if (chipText) chipText.textContent = 'Base SQLite locale · aucune connexion requise.';
    if (hint) hint.textContent = 'Source de vérité : base SQLite dans le dossier de données de l’application.';
    if (info) info.textContent = 'scribemd8.sqlite · dossier de données de l’application';
  } else {
    if (chipText) chipText.textContent = 'Aperçu navigateur · stockage localStorage (repli).';
    if (hint) hint.textContent = 'Aperçu navigateur : repli localStorage. Dans l’application bureau, les données sont dans SQLite.';
    if (info) info.textContent = 'localStorage (repli aperçu navigateur)';
  }
  await refreshDocs();
  await ensureImagesLoaded();
  await ensureAttachmentsLoaded();
  updateLibraryCounts();
  let lastId = await storage.getSetting('last_doc_id', '');
  let doc = lastId ? await storage.loadDoc(lastId) : null;
  if (!doc || (doc.deletedAt != null)) {
    const first = state.docs.find(function (d) { return d.deletedAt == null; });
    if (first) doc = await storage.loadDoc(first.id);
  }
  if (!doc) {
    doc = await createDocRecord('Brouillon sans titre', '');
  }
  await openDoc(doc.id, { skipSave: true });
  if (!doc.markdown) {
    const target = firstEditableBlock();
    if (target) focusBlock(target, 'start');
  }
  const infoEl = $('storage-info');
  if (infoEl) infoEl.textContent = (state.storageMode === 'sqlite' ? 'scribemd8.sqlite' : 'localStorage') + ' · ' + state.docs.length + ' document(s) · ' + state.trash.length + ' dans la corbeille';
}

init().catch(function (error) {
  console.error('Erreur au demarrage ScribeMD 8', error);
  const label = document.querySelector('#save-state .label');
  if (label) label.textContent = 'Erreur au démarrage';
});
