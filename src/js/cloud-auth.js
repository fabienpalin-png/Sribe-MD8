// ScribeMD 8 - helpers d'authentification cloud (lien unique, appareils).
export function isLoginCode(value) {
  return /^[0-9A-Fa-f]{8}$/.test(String(value == null ? '' : value).trim());
}

export function extractLoginToken(value) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return '';
  const match = raw.match(/[?&]token=([^&#]+)/i);
  if (!match) return raw;
  try {
    return decodeURIComponent(match[1]);
  } catch (e) {
    return match[1];
  }
}

export function loginField(value) {
  const raw = String(value == null ? '' : value).trim();
  if (isLoginCode(raw)) return { code: raw.toUpperCase() };
  return { token: raw };
}

export function deviceLabelFromUserAgent(ua, isTauri) {
  const s = String(ua || '');
  let os = 'Appareil';
  if (/Windows/i.test(s)) os = 'Windows';
  else if (/Android/i.test(s)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(s)) os = 'iOS';
  else if (/Mac OS X|Macintosh/i.test(s)) os = 'macOS';
  else if (/Linux/i.test(s)) os = 'Linux';
  let browser = 'Navigateur';
  if (/Edg\//i.test(s)) browser = 'Edge';
  else if (/OPR\//i.test(s)) browser = 'Opera';
  else if (/Chrome\//i.test(s)) browser = 'Chrome';
  else if (/Firefox\//i.test(s)) browser = 'Firefox';
  else if (/Safari\//i.test(s)) browser = 'Safari';
  if (isTauri) return 'Application de bureau · ' + os;
  return browser + ' · ' + os;
}

export function formatDeviceDate(value) {
  if (!value) return '';
  const date = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('fr-FR');
}
