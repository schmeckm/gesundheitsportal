# Docker

Für Leute, die Docker schon kennen. Alle anderen: [INSTALLATION.md](INSTALLATION.md).

| Datei | Zweck |
| --- | --- |
| `docker-compose.yml` | Portal und Backup-Dienst für den eigenen Rechner |
| `docker-compose.single.yml` | dasselbe mit festem Limit von 512 MB für kleine Rechner |
| `Dockerfile.railway` | nur das Portal, für Railway |

Alle Einstellungen stehen mit Erklärung in `.env.example`. Nötig sind `APP_ENCRYPTION_KEY` und für den ersten Start `APP_USER` und `APP_PASSWORD` oder `APP_SETUP=generate`.

- Läuft als Benutzer 1000, auch mit `read_only` und ohne Rechte (`cap_drop: ALL`).
- `/healthz` sagt, ob der Prozess lebt. `/readyz` sagt, ob die Daten erreichbar sind.
- Bei `docker stop` schliesst es Verbindungen und Datenbank.
- Nur ein Container darf gleichzeitig auf `/data` schreiben.

```bash
docker build --target portal -t gesundheitsportal .
docker buildx build --platform linux/amd64,linux/arm64 --target portal .
```
