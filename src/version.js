// Version und Neuerungen für das Benutzermenü. Die oberste Version in changes.json ist die aktuelle.
// Neue Funktion: eine Zeile in den obersten Eintrag. Ist er nicht von heute, oben einen neuen mit der nächsten Nummer anlegen.
import fs from 'node:fs';

const changes = JSON.parse(fs.readFileSync(new URL('./changes.json', import.meta.url), 'utf8'));

export const version = changes[0].version;

export function versionRoutes(app) {
  // PORTAL_STAND: Datum und Kennung des Codes, setzt update.ps1 beim Bauen
  app.get('/api/version', (req, res) => res.json({ version: changes[0].version, stand: process.env.PORTAL_STAND || null, changes }));
}
