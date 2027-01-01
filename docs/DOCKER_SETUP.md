# Docker

Für Leute, die Docker schon kennen. Alle anderen: [INSTALLATION.md](INSTALLATION.md).

| Datei | Zweck |
| --- | --- |
| `deploy/docker-compose.yml` | fertiges Abbild, ein Container. Geht nach der ersten Veröffentlichung |
| `docker-compose.single.yml` | selbst gebaut, ein Container |
| `docker-compose.yml` | selbst gebaut, dazu automatisches Backup mit restic |

## Einstellungen

Alle stehen mit Erklärung in `.env.example`. Nötig sind nur `APP_USER` und `APP_PASSWORD`, und auch die nur beim ersten Start.

- **`APP_ENCRYPTION_KEY`** ist freiwillig. Fehlt er, erzeugt das Portal einen und legt ihn als `portal-key.json` zu den Daten. Sicherer ist es, ihn getrennt zu setzen.
- **`PORT`**: auf diesem Port hört das Portal. Hoster geben ihn oft vor.
- **`LOG_FORMAT=json`**: eine Zeile JSON je Meldung.
- **`UPDATE_REPO`**: damit ein Admin nach einer neuen Version suchen kann. Nur auf Klick.

## Was das Abbild zusichert

- Läuft als Benutzer 1000, auch mit `read_only` und ohne Rechte (`cap_drop: ALL`). Gehört `/data` root, hilft ein Start als root: `src/boot.js` übernimmt den Ordner und gibt die Rechte ab.
- `/healthz` sagt, ob der Prozess lebt. `/readyz` sagt, ob die Daten erreichbar sind.
- Bei `docker stop` schliesst es Verbindungen und Datenbank.
- Endet es mit Code 75, will es neu gestartet werden, zum Beispiel nach dem Zurückholen eines Backups. Deshalb braucht es `restart: unless-stopped` oder `on-failure`.

Nur ein Container darf gleichzeitig auf `/data` schreiben.

## Selbst bauen

```bash
docker build --target portal -t gesundheitsportal .
docker buildx build --platform linux/amd64,linux/arm64 --target portal .
```
