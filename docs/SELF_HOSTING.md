# Einfach selbst hosten

Nicht in Produktion ausrollen, bevor der Stand freigegeben ist.

Docker läuft auf dem Rechner oder Server. Das Handy installiert kein Docker, es öffnet nur die Adresse des Portals. Anbieter, Preise und Grenzen stehen in der [README](../README.md#günstige-und-kostenlose-anbieter).

## Einzelner Rechner

1. Docker installieren.
2. `node scripts/first-start.mjs` ausführen. Das Skript legt fehlende Werte in `.env` an und gibt keine Geheimnisse aus.
3. In der `.env` ein `RESTIC_PASSWORD` setzen und `docker compose -f docker-compose.single.yml up -d --build`. Der Backup-Dienst läuft mit.
4. `http://127.0.0.1:3000` öffnen.
5. Wenn `APP_SETUP=generate` gesetzt war, stehen Benutzername und Startpasswort in `data/first-start.txt` beziehungsweise im Volume. Nach dem eigenen Passwort die Datei löschen.

Das Volume `portal-data` bleibt beim Neu-Anlegen des Containers erhalten.

## Railway

`railway.toml` beschreibt Build und Healthcheck. Neue Railway-Dienste lesen diese Datei nicht mehr. Dann Build, Healthcheck `/healthz` und Volume über die Railway-Einstellungen oder Infrastructure as Code setzen. Railway baut immer die letzte Stufe des Dockerfiles. Die letzte Stufe der gemeinsamen Datei ist das Portal. Compose bleibt bei `target: portal` und `target: backup`. `Dockerfile.railway` bleibt die schlanke Datei ohne Backup-Stufe. Im Projekt ein Volume auf `/data` legen und mindestens `APP_ENCRYPTION_KEY` setzen. Für den ersten Start entweder `APP_USER` und `APP_PASSWORD` oder `APP_SETUP=generate`. `COOKIE_SECURE=true` und `TRUST_PROXY=1` setzen, weil Railway HTTPS und einen Proxy davor hat. `DB_JOURNAL_MODE=DELETE` setzen, weil WAL auf dem Railway-Volume hängen kann. Volumes gehören `root`. Läuft das Image als Benutzer `node`, `RAILWAY_RUN_UID=0` setzen, sonst lässt sich die Datenbank nicht öffnen.

Eine leere öffentliche Probe läuft auf Railway. Das lokale Portal bleibt davon getrennt.

## Messung und Kosten

Am 1. Januar 2027 brauchte der laufende Portal-Container im Leerlauf etwa 45 MiB Arbeitsspeicher. Ein Limit von 512 MB ist für den Leerlauf und die geprüften Anfragen ausreichend. Grosse PDF-Erkennung und KI-Aufrufe brauchen mehr Reserve.

Railway Free kostet 0 USD, der Dienst schläft bei Nichtbenutzung, das Volume hat 0,5 GB. Railway Hobby kostet 5 USD im Monat und enthält 5 USD Nutzung. Speicher kostet dort 10 USD pro GB und Monat, Volume 0,15 USD pro GB und Monat. Ein dauerhaft laufender Container mit 0,5 GB reserviertem Speicher läge rechnerisch bei etwa 5 USD Speicher plus kleinem CPU- und Volume-Anteil. Die tatsächliche Abrechnung folgt der gemessenen Nutzung, nicht dem Limit. Hetzner, Oracle Free und Tailscale stehen in der README.

## 512 MB

`docker-compose.single.yml` setzt `mem_limit: 512m` und `NODE_OPTIONS=--max-old-space-size=384`. Das ist eine Obergrenze für kleine Hosts, keine Zusage für jede gleichzeitige Auswertung.
