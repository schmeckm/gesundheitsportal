# Installation

Du bekommst ein eigenes Portal mit eigenen Daten. Niemand sonst hat darauf Zugriff, auch nicht der Anbieter der Software. Dafür bist du selbst für Passwort, Schlüssel und Backup verantwortlich.

> Eine Installation mit einem Klick gibt es noch nicht. Sie braucht zuerst ein veröffentlichtes Abbild, siehe [RELEASE_READINESS.md](RELEASE_READINESS.md).

| Weg | Kosten im Monat | Anleitung |
| --- | --- | --- |
| Auf dem PC | nichts | [README, Get Started](../README.md#get-started) |
| Synology, Raspberry Pi oder kleiner Server | nur Strom oder Miete | [Einzelner Rechner](SELF_HOSTING.md#einzelner-rechner) |
| Railway | 0 bis 5 USD, [Einzelheiten](COST_ANALYSIS.md) | [RAILWAY_SETUP.md](RAILWAY_SETUP.md) |

**Das Wichtigste vorweg:** `APP_ENCRYPTION_KEY` verschlüsselt alle Daten. Bewahre ihn getrennt auf, am besten in einem Passwort-Manager. Ohne ihn kann niemand deine Daten oder ein Backup öffnen.

## Beim ersten Öffnen

1. Mit Benutzername und Startpasswort anmelden und ein eigenes Passwort setzen.
2. Den Nutzungshinweis bestätigen.
3. Das Portal fragt nach Gesundheitsprofil, einem Alltagskonto und weiteren Personen. Alles ist freiwillig.
4. Danach im Benutzermenü: [Apple Health verbinden](APPLE_HEALTH_SETUP.md), einen Passkey einrichten und ein [Backup](BACKUP_RESTORE.md) machen.

## Unterwegs und mit Apple Health

Dafür braucht es eine Adresse mit https. Zu Hause geht das am einfachsten mit Tailscale, siehe README. Öffne im Router keinen Port.

Klappt etwas nicht? [Hilfe bei Problemen](TROUBLESHOOTING.md).
