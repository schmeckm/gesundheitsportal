# Sicherheitsbewertung

Eigene Durchsicht des Codes am 1. und 2. Januar 2027. Kein Ersatz für eine unabhängige Prüfung.

| Thema | Stand | Ort |
| --- | --- | --- |
| Passwörter | bcrypt, Kosten 12. Startpasswort muss ersetzt werden | `src/server.js`, `src/accounts.js` |
| Zweiter Weg | Passkeys | `src/passkeys.js` |
| Sitzung | zufälliges Token, HttpOnly, SameSite, Secure bei HTTPS, sieben Tage. Liste und Abmelden je Gerät | `src/server.js`, `src/account.js` |
| Fremde Seiten (CSRF) | Herkunft wird bei jeder ändernden Anfrage geprüft | `src/protection.js` |
| Eingeschleuste Skripte (XSS) | React maskiert, strenge Content-Security-Policy | `src/protection.js` |
| Raten | Sperre bei Anmeldung, Import, Passwortabfragen | `src/protection.js` |
| Trennung der Personen | Sichten in der Datenbank, Test über alle Wege | `src/db.js`, `test/persons.test.js` |
| Import-Schlüssel | 256 Bit Zufall, nur Prüfsumme gespeichert, kann nur schreiben | `src/health-import.js` |
| Datenbank und Scans | SQLCipher und AES-256-GCM mit `APP_ENCRYPTION_KEY` | `src/sqlite.js`, `src/crypto.js` |
| Backup-Datei | enthält nur Verschlüsseltes, wird vor dem Einspielen geprüft | `src/backup-http.js` |
| Container | kein root, Dateisystem nur lesbar, keine Rechte | `docker-compose*.yml` |
| Logs | keine Inhalte, keine Schlüssel | `src/boot.js`, `src/server.js` |
| Pakete | `npm audit` ohne Meldung am 1. Januar 2027, wöchentliche Prüfung | `.github/workflows/security.yml` |

## Verbleibende Risiken

| Risiko | Einstufung | Umgang |
| --- | --- | --- |
| Beim Hoster liegen Daten und Schlüssel im selben Konto | mittel | Zwei-Faktor-Anmeldung, oder zu Hause betreiben. [ADR 2](../adr/0002-datenbank-verschluesselung.md) |
| Geht der Schlüssel verloren, sind Daten und Backups verloren | mittel | Schlüssel getrennt aufbewahren, steht in jeder Anleitung |
| Betrieb im offenen Internet statt im privaten Netz | mittel | langes Passwort und Passkey, Updates zeitnah. Zu Hause besser Tailscale |
| Wer Zugang zum Hosting-Konto hat, hat Zugang zum Portal | mittel | dort Zwei-Faktor-Anmeldung einschalten |
| Keine unabhängige Prüfung | offen | vor einem Angebot an viele Kunden einplanen |

Eine ungelöste kritische Schwachstelle ist nicht bekannt.
