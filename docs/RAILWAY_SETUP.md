# Railway einrichten

Railway vermietet Platz im Internet. Dein Portal läuft dort unter deinem eigenen Konto.

> **Stand 1. Januar 2027:** Die Vorlage ist noch nicht angelegt und nichts davon wurde bei Railway ausprobiert. Die Schritte folgen der Anleitung von Railway.

## Für dich als Kundin oder Kunde

1. Auf «Gesundheitsportal installieren» klicken.
2. Ein Railway-Konto anlegen. Für den kostenlosen Plan braucht es keine Kreditkarte.
3. «Deploy» bestätigen und einige Minuten warten.
4. In Railway das Portal anklicken. Unter «Variables» steht `APP_PASSWORD`, dein Startpasswort. Der Benutzername ist `portal`.
5. Unter «Settings», «Networking» steht deine Adresse. Öffnen, anmelden, den acht Schritten folgen.
6. Im Railway-Konto die Zwei-Faktor-Anmeldung einschalten. Wer in dieses Konto kommt, kommt auch an deine Daten.

Linux, Docker, Zertifikate und Datenbanken musst du nicht kennen. Ganz ohne Handgriff gehen nur Schritt 2 und 4 nicht: das Konto muss dir gehören, und das Startpasswort darf niemand sonst sehen.

**Gut zu wissen beim kostenlosen Plan**

- Ohne Zugriff schläft das Portal nach 5 bis 10 Minuten ein. Der nächste Aufruf weckt es, das dauert einige Sekunden. Erinnerungen über Telegram kommen im Schlaf nicht.
- Für Daten gibt es 0,5 GB. Das reicht für viele Jahre Werte, aber nur für einige hundert Scans. Die Seite «System und Backup» zeigt, wie voll es ist.
- Das Guthaben von 5 USD gilt für einen Monat. Ist es aufgebraucht, steht das Portal bis zum nächsten Monat still. Die Daten bleiben.
- Kündigst du, löscht Railway die Daten. Lade vorher ein [Backup](BACKUP_RESTORE.md) herunter.

## Für den Anbieter: Vorlage anlegen

Voraussetzung ist ein öffentliches Abbild, siehe [RELEASE_READINESS.md](RELEASE_READINESS.md).

In Railway unter «Templates» eine neue Vorlage mit einem Dienst anlegen:

| Einstellung | Wert |
| --- | --- |
| Source Image | `ghcr.io/schmeckm/gesundheitsportal:latest` |
| Volume | `/data` |
| Public Networking | ein |
| Healthcheck Path | `/readyz` |
| Restart Policy | On Failure. Das Zurückholen eines Backups braucht den Neustart |
| Serverless (Schlafen) | ein |

| Variable | Wert |
| --- | --- |
| `APP_USER` | `portal` |
| `APP_PASSWORD` | `${{secret(16)}}` |
| `APP_ENCRYPTION_KEY` | `${{secret(43, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/")}}=` |
| `COOKIE_SECURE` | `true` |
| `RAILWAY_RUN_UID` | `0`, nur damit das Portal das Volume übernehmen kann. Es gibt diese Rechte beim Start gleich ab (`src/boot.js`) |
| `NODE_OPTIONS` | `--max-old-space-size=384` |
| `UPDATE_REPO` | `schmeckm/gesundheitsportal` |

`PORT` setzt Railway selbst. Den Proxy erkennt das Portal an `RAILWAY_ENVIRONMENT_ID`.

**Zu `railway.toml`:** Railway hat die Konfiguration über `railway.toml` und `railway.json` abgekündigt und nennt den 1. Januar 2027 als letzten Tag. Die Datei bleibt als Beschreibung im Repository, verlassen sollte sich niemand darauf. Massgeblich ist die Vorlage.

Quellen: [Preise](https://railway.com/pricing), [Dokumentation](https://docs.railway.com), abgerufen am 31. Dezember 2026 und 1. Januar 2027.
