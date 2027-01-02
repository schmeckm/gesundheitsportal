const STORE = 'portal-server';

export function isNativeApp() {
  return !!globalThis.Capacitor?.isNativePlatform?.();
}

export function isLocalShell() {
  const host = location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || location.protocol === 'capacitor:';
}

export function needsPortalAddress() {
  return isNativeApp() && isLocalShell();
}

export function savedPortal() {
  try { return localStorage.getItem(STORE) || ''; } catch { return ''; }
}

export function rememberPortal(url) {
  localStorage.setItem(STORE, url);
}

export function forgetPortal() {
  localStorage.removeItem(STORE);
}

// Adresse des eigenen Servers. Nur http und https, ohne Pfad ausser dem Ursprung.
export function portalUrl(input) {
  let raw = String(input || '').trim();
  if (!raw) throw new Error('Bitte die Adresse des Portals eintragen.');
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) raw = `https://${raw}`;
  let url;
  try { url = new URL(raw); } catch { throw new Error('Die Adresse ist ungültig.'); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Die Adresse muss mit https:// oder http:// beginnen.');
  if (!url.hostname) throw new Error('Die Adresse ist ungültig.');
  return url.origin;
}

export function pairCode(input) {
  const code = String(input || '').trim();
  if (!code) return '';
  if (!/^[A-Za-z0-9_-]+$/.test(code)) throw new Error('Der Kopplungscode ist ungültig.');
  return code;
}

export const syncPeriods = [7, 30, 90];

export function phoneReadOptions(days = 30) {
  if (!syncPeriods.includes(days)) throw new Error('Bitte 7, 30 oder 90 Tage wählen.');
  return { days };
}

export async function syncPhoneHealth(days) {
  const options = phoneReadOptions(days);
  const { registerPlugin } = await import('@capacitor/core');
  const PortalHealth = registerPlugin('PortalHealth');
  await PortalHealth.requestPermissions();
  const payload = await PortalHealth.readDaily(options);
  if (!payload?.data?.metrics) throw new Error('Vom Telefon kamen keine Tageswerte.');
  const platform = globalThis.Capacitor?.getPlatform?.();
  return { ...payload, channel: platform === 'android' ? 'connect' : platform === 'ios' ? 'healthkit' : 'phone' };
}
