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

// Nur ein eigener HTTPS-Server pro Build. Keine Zugangsdaten oder Kopplungscodes in der Konfiguration.
export function portalUrl(input) {
  const raw = String(input || '').trim();
  const invalid = new Error('Eine HTTPS-Adresse ohne Pfad angeben, z. B. https://portal.example');
  if (!/^https:\/\/[a-z0-9.-]+(?::\d+)?\/?$/i.test(raw)) throw invalid;
  let url;
  try { url = new URL(raw); } catch { throw invalid; }
  if (url.hostname === 'localhost' || url.hostname.endsWith('.localhost') ||
      url.hostname.startsWith('127.') || url.hostname === '0.0.0.0' ||
      !url.hostname.split('.').every(s => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(s)) ||
      url.port === '0') throw invalid;
  return url.origin;
}

export function pairCode(input) {
  const code = String(input || '').trim();
  if (!code) return '';
  if (!/^[A-Za-z0-9_-]{22}$/.test(code)) throw new Error('Der Kopplungscode ist ungültig.');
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
