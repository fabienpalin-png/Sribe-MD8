// ScribeMD 8 - raccourcis clavier modifiables (logique pure, testable sous Node).

export const SHORTCUT_DEFS = [
  { id: 'source', label: 'Code Markdown brut', defaultCombo: 'Ctrl+Shift+M' },
  { id: 'settings', label: 'Paramètres', defaultCombo: 'Ctrl+,' },
  { id: 'palette', label: 'Palette de commandes', defaultCombo: 'Ctrl+K' },
  { id: 'docs', label: 'Basculer de document', defaultCombo: 'Ctrl+P' },
  { id: 'save', label: 'Enregistrer', defaultCombo: 'Ctrl+S' },
  { id: 'export', label: 'Exporter (choisir le format)', defaultCombo: 'Ctrl+E' },
  { id: 'new-doc', label: 'Nouveau document', defaultCombo: 'Ctrl+N' },
  { id: 'reading', label: 'Mode lecture', defaultCombo: 'Ctrl+L' },
  { id: 'dictionary', label: 'Dictionnaire', defaultCombo: 'Ctrl+Shift+D' },
  { id: 'find', label: 'Rechercher (Stats)', defaultCombo: 'Ctrl+F' },
  { id: 'history', label: 'Historique des versions', defaultCombo: 'Ctrl+H' },
  { id: 'proof', label: 'Relecteur', defaultCombo: 'Ctrl+R' },
  { id: 'help', label: 'Aide', defaultCombo: 'F1' },
  { id: 'fullscreen', label: 'Plein écran', defaultCombo: 'F11' }
];

export const DEFAULT_SHORTCUTS = (function () {
  const map = {};
  SHORTCUT_DEFS.forEach(function (def) { map[def.id] = def.defaultCombo; });
  return map;
})();

const MODIFIER_KEYS = { Control: true, Shift: true, Alt: true, Meta: true, AltGraph: true, OS: true, Dead: true, Unidentified: true };
const DISPLAY_KEYS = { Shift: 'Maj', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Échap', Delete: 'Suppr', Backspace: 'Retour arrière', Enter: 'Entrée', ' ': 'Espace' };

export function comboFromKeyEvent(event) {
  if (!event) return '';
  const rawKey = String(event.key == null ? '' : event.key);
  if (!rawKey || MODIFIER_KEYS[rawKey]) return '';
  const parts = [];
  if (event.ctrlKey || event.metaKey) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  let key = rawKey;
  if (rawKey === ' ') key = 'Espace';
  else if (rawKey.length === 1) key = rawKey.toUpperCase();
  parts.push(key);
  return parts.join('+');
}

export function normalizeShortcutCombo(combo) {
  const raw = String(combo == null ? '' : combo).trim();
  if (!raw) return '';
  const parts = raw.split('+').map(function (part) { return part.trim(); }).filter(Boolean);
  if (!parts.length) return '';
  let ctrl = false; let alt = false; let shift = false;
  let key = '';
  parts.forEach(function (part) {
    const lower = part.toLowerCase();
    if (lower === 'ctrl' || lower === 'control' || lower === 'cmd' || lower === 'meta' || lower === 'command') ctrl = true;
    else if (lower === 'alt' || lower === 'option') alt = true;
    else if (lower === 'shift' || lower === 'maj') shift = true;
    else if (lower === ',') key = ',';
    else if (part === ' ') key = 'Espace';
    else if (part.length === 1) key = part.toUpperCase();
    else key = part.charAt(0).toUpperCase() + part.slice(1);
  });
  if (!key) return '';
  const out = [];
  if (ctrl) out.push('Ctrl');
  if (alt) out.push('Alt');
  if (shift) out.push('Shift');
  out.push(key);
  return out.join('+');
}

export function formatShortcutCombo(combo) {
  const normalized = normalizeShortcutCombo(combo);
  if (!normalized) return '';
  return normalized.split('+').map(function (part) { return DISPLAY_KEYS[part] || part; }).join('+');
}

export function mergeShortcuts(stored) {
  const out = {};
  SHORTCUT_DEFS.forEach(function (def) { out[def.id] = def.defaultCombo; });
  if (stored && typeof stored === 'object') {
    SHORTCUT_DEFS.forEach(function (def) {
      if (typeof stored[def.id] === 'string') {
        const normalized = normalizeShortcutCombo(stored[def.id]);
        if (normalized) out[def.id] = normalized;
      }
    });
  }
  return out;
}

export function shortcutLabelFor(id) {
  const def = SHORTCUT_DEFS.find(function (item) { return item.id === id; });
  return def ? def.label : id;
}

export function findShortcutConflict(shortcuts, combo, exceptId) {
  const normalized = normalizeShortcutCombo(combo);
  if (!normalized) return null;
  const keys = Object.keys(shortcuts || {});
  for (let i = 0; i < keys.length; i++) {
    const id = keys[i];
    if (id === exceptId) continue;
    if (normalizeShortcutCombo(shortcuts[id]) === normalized) return { id: id, label: shortcutLabelFor(id) };
  }
  return null;
}

export function actionForCombo(shortcuts, combo) {
  const normalized = normalizeShortcutCombo(combo);
  if (!normalized) return '';
  const keys = Object.keys(shortcuts || {});
  for (let i = 0; i < keys.length; i++) {
    if (normalizeShortcutCombo(shortcuts[keys[i]]) === normalized) return keys[i];
  }
  return '';
}
