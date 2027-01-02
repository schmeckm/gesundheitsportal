// Erkennt den Postfach-Anbieter an der Domain der eingegebenen Adresse. Liest nichts aus dem Gerät, sendet nichts.
// route: 'gmail' = Google-Anmeldung, 'imap' = Zugang mit App-Passwort, null = noch nicht angebunden.
const PROVIDERS = [
  { name: 'Gmail', domains: ['gmail.com', 'googlemail.com'], route: 'gmail', key: null },
  { name: 'GMX', domains: ['gmx.net', 'gmx.ch', 'gmx.de'], route: 'imap', key: 'gmx' },
  { name: 'web.de', domains: ['web.de'], route: 'imap', key: 'webde' },
  { name: 'Bluewin', domains: ['bluewin.ch'], route: 'imap', key: 'bluewin' },
  { name: 'Outlook', domains: ['outlook.com', 'hotmail.com', 'live.com', 'msn.com'], route: null, key: null },
  { name: 'iCloud Mail', domains: ['icloud.com', 'me.com', 'mac.com'], route: null, key: null },
];

// null ohne gültige Adresse, sonst der Anbieter oder «unbekannt»
export function mailProvider(address) {
  const at = String(address || '').trim().toLowerCase().lastIndexOf('@');
  if (at < 1) return null;
  const domain = String(address).trim().toLowerCase().slice(at + 1);
  const found = PROVIDERS.find((p) => p.domains.includes(domain));
  return found ? { ...found, available: !!found.route } : { name: null, route: null, key: null, available: false };
}
