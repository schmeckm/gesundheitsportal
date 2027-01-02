import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { portalUrl } from '../client/src/native.js';

// Nach cap sync nur die ignorierten Geräte-Dateien anpassen. Plugin-Registrierung beibehalten.
export function configureMobile(root, input) {
  const origin = portalUrl(input);
  const targets = ['ios/App/App', 'android/app/src/main/assets'].map(dir => {
    const config = join(root, dir, 'capacitor.config.json');
    const data = JSON.parse(readFileSync(config, 'utf8'));
    if (data.server?.url || data.server?.cleartext || data.android?.allowMixedContent) {
      throw new Error('Unerwartete Servereinstellungen. Bitte die Capacitor-Konfiguration prüfen.');
    }
    data.server = { ...data.server, allowNavigation: [new URL(origin).hostname] };
    return { config, data, portal: join(root, dir, 'public', 'portal.json') };
  });
  for (const { config, data, portal } of targets) {
    writeFileSync(config, JSON.stringify(data, null, 2) + '\n');
    writeFileSync(portal, JSON.stringify({ origin }) + '\n');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  configureMobile(process.cwd(), process.argv[2]);
}
