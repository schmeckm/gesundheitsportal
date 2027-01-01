#!/usr/bin/env bash
# Probiert update.ps1 mit echtem Docker aus, mit erfundenen Daten: Update von einem alten Stand, abgelehntes Backup, kaputter neuer Stand.
# Braucht docker, git, pwsh und die Versionsgeschichte. Aufruf: bash test/docker/update-test.sh
set -euo pipefail

ALT=e2a2312   # Stand nach PR 5: noch ohne Backup-Dienst und mit Datenbank ohne Personen
PWSH=${PWSH:-pwsh}
REPO=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
TMP=$(mktemp -d)
export COMPOSE_PROJECT_NAME=updatetest
ORDNER=$TMP/updatetest

aufraeumen() {
  code=$?
  (cd "$ORDNER" && docker compose down -v --remove-orphans) >/dev/null 2>&1 || true
  docker image rm updatetest-portal:vorher updatetest-portal updatetest-backup >/dev/null 2>&1 || true
  sudo -n rm -rf "$TMP" 2>/dev/null || rm -rf "$TMP" 2>/dev/null || true
  exit $code
}
trap aufraeumen EXIT
fehler() { echo "FEHLER: $*" >&2; exit 1; }
titel() { echo; echo "######## $*"; }

warte() { for _ in $(seq 40); do curl -fs http://127.0.0.1:3981/healthz >/dev/null && return; sleep 1; done; docker compose logs portal; fehler 'Portal antwortet nicht'; }
sql() { docker compose exec -T portal node --input-type=module -e "import fs from 'node:fs'; const file='/data/health.db'; const d=fs.existsSync('./src/sqlite.js') ? (await import('./src/sqlite.js')).openDatabase(file,{fileMustExist:true}) : new (await import('better-sqlite3')).default(file); $1"; }
wert() { sql "console.log(d.prepare(\"SELECT value FROM main.measurements WHERE parameter='TSH'\").get().value)"; }
laufend() { docker inspect -f '{{.Image}}' "$(docker compose ps -q portal)"; }
neuer_stand() { git -C "$TMP/quelle" add -A; git -C "$TMP/quelle" -c user.name=Test -c user.email=test@example.com commit -qm "$1"; }
aktualisiere() { "$PWSH" -NoProfile -File ./update.ps1; }

titel 'Altes Portal starten, Port nur über die Umgebung gesetzt'
git clone -q "$REPO" "$TMP/quelle"
git -C "$TMP/quelle" checkout -q -B main "$ALT"
git clone -q -b main "$TMP/quelle" "$ORDNER"
cd "$ORDNER"
if [ -f "$REPO/docker-compose.override.yml" ]; then cp "$REPO/docker-compose.override.yml" .; fi
sed -e 's/^APP_USER=.*/APP_USER=test/' -e 's/^APP_PASSWORD=.*/APP_PASSWORD=nur-ein-test/' \
  -e "s|^APP_ENCRYPTION_KEY=.*|APP_ENCRYPTION_KEY=$(openssl rand -base64 32)|" .env.example > .env
PORT=3981 docker compose up -d --build portal
warte
sql "d.prepare(\"INSERT INTO measurements (measured_on, parameter, value, unit) VALUES ('2026-01-01','TSH',1.23,'mU/l')\").run()"
ALTES_IMAGE=$(laufend)

titel 'Backup scheitert: nichts wird umgestellt'
git -C "$TMP/quelle" checkout -q -B main "$(git -C "$REPO" rev-parse HEAD)"
git pull -q   # so kommt beim ersten Mal das Skript in den Ordner
ERSTER=$(git rev-parse HEAD)
mkdir "$TMP/sicherung"; chmod 777 "$TMP/sicherung"
docker run --rm -v "$TMP/sicherung:/r" -e RESTIC_PASSWORD=ein-anderes restic/restic:0.20.0 init -r /r >/dev/null
docker run --rm -v "$TMP/sicherung:/r" --entrypoint chown restic/restic:0.20.0 -R 1000:1000 /r
cp .env .env.sicher
sed -i -e 's/^RESTIC_PASSWORD=.*/RESTIC_PASSWORD=falsch/' .env
echo "BACKUP_DIR=$TMP/sicherung" >> .env
echo '// neu' >> "$TMP/quelle/src/version.js"; neuer_stand 'harmlos'
if aktualisiere 2>&1 | tee "$TMP/ausgabe"; then fehler 'Update lief trotz gescheitertem Backup'; fi
grep -q 'RESTIC_PASSWORD passt nicht' "$TMP/ausgabe" || fehler 'Anderer Grund als erwartet'
[ "$(laufend)" = "$ALTES_IMAGE" ] || fehler 'Portal wurde umgestellt'
[ "$(docker image inspect -f '{{.Id}}' updatetest-portal)" = "$ALTES_IMAGE" ] || fehler 'Name zeigt auf den neuen Stand'
[ "$(git rev-parse HEAD)" = "$ERSTER" ] || fehler 'Code blieb auf dem neuen Stand'
[ "$(wert)" = 1.23 ] || fehler 'Wert fehlt'
mv .env.sicher .env

titel 'Erstes Update: Backup wird eingerichtet, Datenbank umgebaut'
mkdir "$TMP/neu ordner"; chmod 777 "$TMP/neu ordner"
printf '%s\n\n' "$TMP/neu ordner" | aktualisiere || fehler 'Update gescheitert'
grep -q '^PORT=3981' .env || fehler 'Port nicht übernommen'
grep -Eq '^RESTIC_PASSWORD=[0-9a-f]{48}' .env || fehler 'Kein Passwort eingetragen'
[ -f "$TMP/neu ordner/config" ] || fehler 'Kein Backup am gewählten Ort'
warte
[ "$(laufend)" != "$ALTES_IMAGE" ] || fehler 'Portal ist noch das alte'
[ "$(wert)" = 1.23 ] || fehler 'Wert fehlt nach dem Update'
docker compose exec -T portal printenv PORTAL_STAND | grep -q "$(git rev-parse --short HEAD)" || fehler 'Stand fehlt'
GUTES_IMAGE=$(laufend); GUTER_STAND=$(git rev-parse HEAD)

titel 'Neuer Stand verändert Daten und startet nicht: alles kommt zurück'
sed -i "1i import { openDatabase } from './sqlite.js'; openDatabase(process.env.DB_PATH).exec('UPDATE main.measurements SET value = 9'); process.exit(1);" "$TMP/quelle/src/server.js"
neuer_stand 'kaputt'
if aktualisiere; then fehler 'Kaputter Stand gilt als Erfolg'; fi
warte
[ "$(laufend)" = "$GUTES_IMAGE" ] || fehler 'Nicht das bisherige Portal'
[ "$(git rev-parse HEAD)" = "$GUTER_STAND" ] || fehler 'Code nicht zurückgesetzt'
[ "$(wert)" = 1.23 ] || fehler 'Daten nicht zurückgeholt'

titel 'Alles in Ordnung'
