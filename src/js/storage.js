// ScribeMD 8 - couche de stockage local.
// En Tauri : SQLite via les commandes Rust md_*.
// Dans un navigateur (apercu / developpement) : repli localStorage avec la meme forme.

const LS_DOCS = 'scribemd8_docs_v1';
const LS_SETTINGS = 'scribemd8_settings_v1';
const LS_IMAGES = 'scribemd8_images_v1';
const LS_FILES = 'scribemd8_files_v1';
const LS_FONTS = 'scribemd8_fonts_v1';

function hasTauri() {
  try {
    return Boolean(window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === 'function');
  } catch (e) {
    return false;
  }
}

function invoke(command, args) {
  return window.__TAURI__.core.invoke(command, args || {});
}

function readLocalDocs() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_DOCS) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch (e) {
    return {};
  }
}

function writeLocalDocs(docs) {
  try { localStorage.setItem(LS_DOCS, JSON.stringify(docs)); } catch (e) { /* plein */ }
}

function readLocalImages() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_IMAGES) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch (e) {
    return {};
  }
}

function writeLocalImages(images) {
  try {
    localStorage.setItem(LS_IMAGES, JSON.stringify(images));
  } catch (e) {
    throw new Error('Espace de stockage local insuffisant pour enregistrer cette image.');
  }
}

function readLocalFiles() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_FILES) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch (e) {
    return {};
  }
}

function writeLocalFiles(files) {
  try {
    localStorage.setItem(LS_FILES, JSON.stringify(files));
  } catch (e) {
    throw new Error('Espace de stockage local insuffisant pour enregistrer ce document.');
  }
}

function imageMetaOnly(image) {
  return {
    id: image.id,
    name: image.name || 'image',
    mime: image.mime || '',
    size: image.size || 0,
    width: image.width || 0,
    height: image.height || 0,
    createdAt: image.createdAt || 0,
    folder: image.folder || ''
  };
}

function attachmentMetaOnly(file) {
  return {
    id: file.id,
    name: file.name || 'fichier',
    mime: file.mime || '',
    size: file.size || 0,
    createdAt: file.createdAt || 0,
    folder: file.folder || ''
  };
}

function readLocalFonts() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_FONTS) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch (e) {
    return {};
  }
}

function writeLocalFonts(fonts) {
  try {
    localStorage.setItem(LS_FONTS, JSON.stringify(fonts));
  } catch (e) {
    throw new Error('Espace de stockage local insuffisant pour enregistrer cette police.');
  }
}

function fontMetaOnly(font) {
  return {
    id: font.id,
    name: font.name || 'Police',
    fileName: font.fileName || '',
    mime: font.mime || '',
    size: font.size || 0,
    createdAt: font.createdAt || 0,
    cssFamily: font.cssFamily || ('ScribeFont_' + String(font.id || '').replace(/[^A-Za-z0-9_]/g, '_'))
  };
}

function previewOf(markdown) {
  return String(markdown || '')
    .split(/\r?\n/)
    .map(function (line) { return line.replace(/^[#>\-*\s]+/, '').trim(); })
    .filter(function (line) { return line && !/^---+$/.test(line); })
    .join(' ')
    .slice(0, 150);
}

function localSummary(doc) {
  return {
    id: doc.id,
    title: doc.title || 'Sans titre',
    preview: previewOf(doc.markdown),
    createdAt: doc.createdAt || doc.created_at || 0,
    updatedAt: doc.updatedAt || doc.updated_at || 0,
    pinned: Boolean(doc.pinned),
    deletedAt: doc.deletedAt != null ? doc.deletedAt : (doc.deleted_at != null ? doc.deleted_at : null)
  };
}

function localDoc(doc) {
  return {
    id: doc.id,
    title: doc.title || 'Sans titre',
    markdown: doc.markdown || '',
    createdAt: doc.createdAt || doc.created_at || 0,
    updatedAt: doc.updatedAt || doc.updated_at || 0,
    pinned: Boolean(doc.pinned),
    deletedAt: doc.deletedAt != null ? doc.deletedAt : (doc.deleted_at != null ? doc.deleted_at : null)
  };
}

export const storage = {
  isNative: hasTauri,

  async init() {
    if (hasTauri()) {
      return 'sqlite';
    }
    return 'localStorage';
  },

  async listDocs(includeDeleted) {
    if (hasTauri()) {
      const rows = await invoke('md_docs_list', { includeDeleted: Boolean(includeDeleted) });
      return (rows || []).map(localSummary);
    }
    const all = Object.values(readLocalDocs()).map(localDoc);
    const list = all.filter(function (d) { return includeDeleted || d.deletedAt == null; });
    list.sort(function (a, b) {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
    return list.map(localSummary);
  },

  async loadDoc(id) {
    if (hasTauri()) {
      const doc = await invoke('md_doc_load', { id: id });
      return doc ? localDoc(doc) : null;
    }
    const docs = readLocalDocs();
    return docs[id] ? localDoc(docs[id]) : null;
  },

  async saveDoc(doc) {
    const now = Date.now();
    const payload = {
      id: doc.id,
      title: doc.title || 'Sans titre',
      markdown: doc.markdown || '',
      createdAt: doc.createdAt || now,
      updatedAt: doc.updatedAt || now
    };
    if (hasTauri()) {
      const saved = await invoke('md_doc_save', {
        id: payload.id,
        title: payload.title,
        markdown: payload.markdown,
        createdAt: payload.createdAt,
        updatedAt: payload.updatedAt
      });
      return localDoc(saved);
    }
    const docs = readLocalDocs();
    const previous = docs[payload.id] || {};
    const saved = localDoc(Object.assign({}, previous, payload, {
      pinned: previous.pinned || false,
      deletedAt: previous.deletedAt != null ? previous.deletedAt : null
    }));
    docs[saved.id] = saved;
    writeLocalDocs(docs);
    return saved;
  },

  async trashDoc(id) {
    const now = Date.now();
    if (hasTauri()) {
      await invoke('md_doc_trash', { id: id, deletedAt: now });
      return;
    }
    const docs = readLocalDocs();
    if (docs[id]) {
      docs[id].deletedAt = now;
      writeLocalDocs(docs);
    }
  },

  async restoreDoc(id) {
    if (hasTauri()) {
      await invoke('md_doc_restore', { id: id });
      return;
    }
    const docs = readLocalDocs();
    if (docs[id]) {
      docs[id].deletedAt = null;
      writeLocalDocs(docs);
    }
  },

  async deleteDoc(id) {
    if (hasTauri()) {
      await invoke('md_doc_delete', { id: id });
      return;
    }
    const docs = readLocalDocs();
    delete docs[id];
    writeLocalDocs(docs);
  },

  async setPinned(id, pinned) {
    if (hasTauri()) {
      await invoke('md_doc_pin', { id: id, pinned: Boolean(pinned) });
      return;
    }
    const docs = readLocalDocs();
    if (docs[id]) {
      docs[id].pinned = Boolean(pinned);
      writeLocalDocs(docs);
    }
  },

  async getSetting(key, fallback) {
    try {
      if (hasTauri()) {
        const value = await invoke('md_setting_get', { key: key });
        return value == null ? fallback : value;
      }
      const raw = JSON.parse(localStorage.getItem(LS_SETTINGS) || '{}');
      return Object.prototype.hasOwnProperty.call(raw, key) ? raw[key] : fallback;
    } catch (e) {
      return fallback;
    }
  },

  async setSetting(key, value) {
    try {
      if (hasTauri()) {
        await invoke('md_setting_set', { key: key, value: String(value) });
        return;
      }
      const raw = JSON.parse(localStorage.getItem(LS_SETTINGS) || '{}');
      raw[key] = String(value);
      localStorage.setItem(LS_SETTINGS, JSON.stringify(raw));
    } catch (e) { /* stockage indisponible */ }
  },

  async listImages() {
    if (hasTauri()) {
      const raw = await this.getSetting('images_index_v1', '[]');
      try {
        const list = JSON.parse(raw);
        return Array.isArray(list) ? list.map(imageMetaOnly).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); }) : [];
      } catch (e) {
        return [];
      }
    }
    return Object.values(readLocalImages())
      .map(imageMetaOnly)
      .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  },

  async getImage(id) {
    if (!id) return null;
    if (hasTauri()) {
      const list = await this.listImages();
      const meta = list.find(function (item) { return item.id === id; });
      if (!meta) return null;
      const data = await this.getSetting('image_data_' + id, '');
      return Object.assign({}, meta, { data: data || '' });
    }
    const image = readLocalImages()[id];
    return image ? Object.assign({}, image) : null;
  },

  async saveImage(image) {
    if (!image || !image.id) throw new Error('Image invalide.');
    const record = Object.assign({}, image, { data: image.data || '' });
    if (hasTauri()) {
      await this.setSetting('image_data_' + record.id, record.data);
      const list = await this.listImages();
      const meta = imageMetaOnly(record);
      const index = list.findIndex(function (item) { return item.id === meta.id; });
      if (index >= 0) list[index] = meta;
      else list.push(meta);
      await this.setSetting('images_index_v1', JSON.stringify(list));
      return meta;
    }
    const map = readLocalImages();
    map[record.id] = record;
    writeLocalImages(map);
    return imageMetaOnly(record);
  },

  async updateImageMeta(id, patch) {
    if (!id || !patch) return null;
    const allowed = ['name', 'mime', 'size', 'width', 'height', 'createdAt', 'folder'];
    if (hasTauri()) {
      const list = await this.listImages();
      const item = list.find(function (entry) { return entry.id === id; });
      if (!item) return null;
      allowed.forEach(function (key) { if (Object.prototype.hasOwnProperty.call(patch, key)) item[key] = patch[key]; });
      await this.setSetting('images_index_v1', JSON.stringify(list));
      return imageMetaOnly(item);
    }
    const map = readLocalImages();
    if (!map[id]) return null;
    allowed.forEach(function (key) { if (Object.prototype.hasOwnProperty.call(patch, key)) map[id][key] = patch[key]; });
    writeLocalImages(map);
    return imageMetaOnly(map[id]);
  },

  async deleteImage(id) {
    if (!id) return;
    if (hasTauri()) {
      const list = await this.listImages();
      const next = list.filter(function (item) { return item.id !== id; });
      await this.setSetting('images_index_v1', JSON.stringify(next));
      await this.setSetting('image_data_' + id, '');
      return;
    }
    const map = readLocalImages();
    delete map[id];
    writeLocalImages(map);
  },

  async listAttachments() {
    if (hasTauri()) {
      const raw = await this.getSetting('files_index_v1', '[]');
      try {
        const list = JSON.parse(raw);
        return Array.isArray(list) ? list.map(attachmentMetaOnly).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); }) : [];
      } catch (e) {
        return [];
      }
    }
    return Object.values(readLocalFiles())
      .map(attachmentMetaOnly)
      .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  },

  async getAttachment(id) {
    if (!id) return null;
    if (hasTauri()) {
      const list = await this.listAttachments();
      const meta = list.find(function (item) { return item.id === id; });
      if (!meta) return null;
      const data = await this.getSetting('file_data_' + id, '');
      return Object.assign({}, meta, { data: data || '' });
    }
    const file = readLocalFiles()[id];
    return file ? Object.assign({}, file) : null;
  },

  async saveAttachment(file) {
    if (!file || !file.id) throw new Error('Document invalide.');
    const record = Object.assign({}, file, { data: file.data || '' });
    if (hasTauri()) {
      await this.setSetting('file_data_' + record.id, record.data);
      const list = await this.listAttachments();
      const meta = attachmentMetaOnly(record);
      const index = list.findIndex(function (item) { return item.id === meta.id; });
      if (index >= 0) list[index] = meta;
      else list.push(meta);
      await this.setSetting('files_index_v1', JSON.stringify(list));
      return meta;
    }
    const map = readLocalFiles();
    map[record.id] = record;
    writeLocalFiles(map);
    return attachmentMetaOnly(record);
  },

  async updateAttachmentMeta(id, patch) {
    if (!id || !patch) return null;
    const allowed = ['name', 'mime', 'size', 'createdAt', 'folder'];
    if (hasTauri()) {
      const list = await this.listAttachments();
      const item = list.find(function (entry) { return entry.id === id; });
      if (!item) return null;
      allowed.forEach(function (key) { if (Object.prototype.hasOwnProperty.call(patch, key)) item[key] = patch[key]; });
      await this.setSetting('files_index_v1', JSON.stringify(list));
      return attachmentMetaOnly(item);
    }
    const map = readLocalFiles();
    if (!map[id]) return null;
    allowed.forEach(function (key) { if (Object.prototype.hasOwnProperty.call(patch, key)) map[id][key] = patch[key]; });
    writeLocalFiles(map);
    return attachmentMetaOnly(map[id]);
  },

  async deleteAttachment(id) {
    if (!id) return;
    if (hasTauri()) {
      const list = await this.listAttachments();
      const next = list.filter(function (item) { return item.id !== id; });
      await this.setSetting('files_index_v1', JSON.stringify(next));
      await this.setSetting('file_data_' + id, '');
      return;
    }
    const map = readLocalFiles();
    delete map[id];
    writeLocalFiles(map);
  },

  async listFonts() {
    if (hasTauri()) {
      const raw = await this.getSetting('custom_fonts_v1', '[]');
      try {
        const list = JSON.parse(raw);
        return Array.isArray(list) ? list.map(fontMetaOnly).sort(function (a, b) { return (a.name || '').localeCompare(b.name || '', 'fr'); }) : [];
      } catch (e) {
        return [];
      }
    }
    return Object.values(readLocalFonts())
      .map(fontMetaOnly)
      .sort(function (a, b) { return (a.name || '').localeCompare(b.name || '', 'fr'); });
  },

  async getFont(id) {
    if (!id) return null;
    if (hasTauri()) {
      const list = await this.listFonts();
      const meta = list.find(function (item) { return item.id === id; });
      if (!meta) return null;
      const data = await this.getSetting('font_data_' + id, '');
      return Object.assign({}, meta, { data: data || '' });
    }
    const font = readLocalFonts()[id];
    return font ? Object.assign({}, font) : null;
  },

  async saveFont(font) {
    if (!font || !font.id) throw new Error('Police invalide.');
    const record = Object.assign({}, font, { data: font.data || '' });
    if (hasTauri()) {
      await this.setSetting('font_data_' + record.id, record.data);
      const list = await this.listFonts();
      const meta = fontMetaOnly(record);
      const index = list.findIndex(function (item) { return item.id === meta.id; });
      if (index >= 0) list[index] = meta;
      else list.push(meta);
      await this.setSetting('custom_fonts_v1', JSON.stringify(list));
      return meta;
    }
    const map = readLocalFonts();
    map[record.id] = record;
    writeLocalFonts(map);
    return fontMetaOnly(record);
  },

  async deleteFont(id) {
    if (!id) return;
    if (hasTauri()) {
      const list = await this.listFonts();
      const next = list.filter(function (item) { return item.id !== id; });
      await this.setSetting('custom_fonts_v1', JSON.stringify(next));
      await this.setSetting('font_data_' + id, '');
      return;
    }
    const map = readLocalFonts();
    delete map[id];
    writeLocalFonts(map);
  },

  async clearAll() {
    if (hasTauri()) {
      await invoke('md_db_clear');
      return;
    }
    try { localStorage.clear(); sessionStorage.clear(); } catch (e) { /* stockage indisponible */ }
  }
};

export function newId(prefix) {
  return (prefix || 'doc') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}
