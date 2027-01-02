// Version und Neuerungen für das Benutzermenü. Die oberste Version in changes.json ist die aktuelle.
// Neue Funktion: eine Zeile in den obersten Eintrag. Ist er nicht von heute, oben einen neuen mit der nächsten Nummer anlegen.
import fs from 'node:fs';

const changes = JSON.parse(fs.readFileSync(new URL('./changes.json', import.meta.url), 'utf8'));

// Kurzer Commit des laufenden Builds (Railway setzt RAILWAY_GIT_COMMIT_SHA), sonst null
const buildStand = () => (process.env.RAILWAY_GIT_COMMIT_SHA || process.env.PORTAL_BUILD || '').slice(0, 7) || null;

export const version = changes[0].version;

export function versionRoutes(app) {
  // PORTAL_STAND: Datum und Kennung des Codes, setzt update.ps1 beim Bauen
  app.get('/api/version', (req, res) => res.json({ version: changes[0].version, stand: process.env.PORTAL_STAND || null, build: buildStand(), changes }));
}
