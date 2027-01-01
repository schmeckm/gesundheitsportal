# Einfach selbst hosten

Nicht in Produktion ausrollen, bevor der Stand freigegeben ist.

## Einzelner Rechner

1. Docker installieren.
2. `node scripts/first-start.mjs` ausführen. Das Skript legt fehlende Werte in `.env` an und gibt keine Geheimnisse aus.
3. `docker compose -f docker-compose.single.yml up -d --build`
4. `http://127.0.0.1:3000` öffnen.
5. Wenn `APP_SETUP=generate` gesetzt war, stehen Benutzername und Startpasswort in `data/first-start.txt` beziehungsweise im Volume. Nach dem eigenen Passwort die Datei löschen.

Das Volume `portal-data` bleibt beim Neu-Anlegen des Containers erhalten.

## Railway und Kosten

Siehe [RAILWAY_SETUP.md](RAILWAY_SETUP.md) und [COST_ANALYSIS.md](COST_ANALYSIS.md). Anleitung für Laien: [INSTALLATION.md](INSTALLATION.md).
