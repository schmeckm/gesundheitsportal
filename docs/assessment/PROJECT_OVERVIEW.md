# Projektüberblick

Stand: 1. Januar 2027, Branch `claude/project-thread-rrtarr`.

Das Gesundheitsportal sammelt Befunde, Laborwerte, Medikamente und Tageswerte einer Person oder Familie. Jede Installation ist eigenständig, mit eigener Datenbank und eigenen Schlüsseln. Der Anbieter der Software erhält keine Daten.

| Teil | Technik | Ort |
| --- | --- | --- |
| Oberfläche | React 19, Vite 8 | `client/` |
| Server | Node.js 22, Express 5 | `src/server.js` |
| Daten | SQLite über better-sqlite3, WAL | `src/db.js`, `src/migrations.js` |
| Scans | AES-256-GCM, je Datei | `src/crypto.js`, `src/keys.js` |
| Backup | restic als eigener Dienst, dazu eine Datei zum Herunterladen | `src/backup.js`, `src/portal-backup.js` |
| Auslieferung | Docker, Compose, GitHub Actions | `Dockerfile`, `.github/workflows/` |

**Fremde Dienste, alle freiwillig:** KI-Anbieter (`src/providers.js`), Gmail (`src/gmail.js`), Telegram (`src/notify.js`), Suche nach einer neuen Version auf GitHub (`src/operations.js`). Die vollständige Liste zeigt das Portal im Datenschutzhinweis (`src/privacy.js`).

**Regeln für die Arbeit am Code:** [AGENTS.md](../../AGENTS.md). Aktueller Stand: [PROJECT_STATUS.md](../PROJECT_STATUS.md).
