# Railway einrichten

Die nötigen Einstellungen und ihre Gründe stehen in [SELF_HOSTING.md](SELF_HOSTING.md#railway). Eine leere Probe ohne echte Daten läuft dort unter https. Einen Knopf zum Installieren gibt es noch nicht.

## Gut zu wissen beim kostenlosen Plan

- Ohne Zugriff schläft das Portal ein. Der nächste Aufruf weckt es, das dauert einige Sekunden. Erinnerungen über Telegram kommen im Schlaf nicht.
- Für Daten gibt es 0,5 GB. Das reicht für viele Jahre Werte, aber nur für einige hundert Scans. «Systemzustand» im Benutzermenü zeigt, wie voll es ist.
- Ist das Guthaben aufgebraucht, steht das Portal still.
- Kündigst du, löscht Railway die Daten. Lade vorher ein [Backup](BACKUP_RESTORE.md) herunter.
- Schalte im Railway-Konto die Zwei-Faktor-Anmeldung ein. Wer dort hineinkommt, sieht auch den Schlüssel deiner Daten.

## Geplante Vorlage für den Knopf

Noch nicht angelegt und nicht ausprobiert. Sie braucht ein öffentliches Abbild.

| Einstellung | Wert |
| --- | --- |
| Source Image | `ghcr.io/schmeckm/gesundheitsportal:latest` |
| Volume | `/data` |
| Healthcheck Path | `/healthz` |
| Restart Policy | On Failure |
| Serverless (Schlafen) | ein |

| Variable | Wert |
| --- | --- |
| `APP_USER` | `portal` |
| `APP_PASSWORD` | `${{secret(16)}}` |
| `APP_ENCRYPTION_KEY` | `${{secret(43, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/")}}=` |
| `COOKIE_SECURE` | `true` |
| `TRUST_PROXY` | `1` |
| `DB_JOURNAL_MODE` | `DELETE` |
| `RAILWAY_RUN_UID` | `0` |

Quellen: [Preise](https://railway.com/pricing), [Dokumentation](https://docs.railway.com), abgerufen am 31. Dezember 2026 und 1. Januar 2027.
