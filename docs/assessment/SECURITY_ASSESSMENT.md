# Sicherheitsbewertung

Eigene Durchsicht des Codes am 1. Januar 2027. Kein Ersatz für eine unabhängige Prüfung.

| Thema | Stand | Ort |
| --- | --- | --- |
| Passwörter | bcrypt, Kosten 12. Startpasswort muss ersetzt werden | `src/server.js`, `src/accounts.js` |
| Zweiter Weg | Passkeys | `src/passkeys.js` |
| Sitzung | zufälliges Token, HttpOnly, SameSite, Secure bei HTTPS, sieben Tage. Liste und Abmelden je Gerät | `src/server.js`, `src/my-data.js` |
| Fremde Seiten (CSRF) | Herkunft wird bei jeder ändernden Anfrage geprüft | `src/protection.js` |
| Eingeschleuste Skripte (XSS) | React maskiert, strenge Content-Security-Policy | `src/protection.js` |
| Raten | Sperre bei Anmeldung, Import, Passwortabfragen | `src/protection.js` |
| Trennung der Personen | Sichten in der Datenbank, Test über alle Wege | `src/db.js`, `test/persons.test.js` |
| Import-Schlüssel | 256 Bit Zufall, nur Prüfsumme gespeichert, kann nur schreiben | `src/health-import.js` |
| Backup-Datei | scrypt und AES-256-GCM in Blöcken, Ändern und Kürzen fällt auf | `src/portal-backup.js` |
| Container | kein root, Dateisystem nur lesbar, keine Rechte | `docker-compose*.yml` |
| Logs | keine Inhalte, keine Schlüssel | `src/boot.js`, `src/server.js` |
| Pakete | `npm audit` ohne Meldung am 1. Januar 2027, wöchentliche Prüfung | `.github/workflows/security.yml` |

## Verbleibende Risiken

| Risiko | Einstufung | Umgang |
| --- | --- | --- |
| Werte, Diagnosen und Notizen stehen unverschlüsselt in der Datenbank. Wer das Volume lesen kann, kann sie lesen | hoch bei gemietetem Hosting | Festplatte verschlüsseln oder zu Hause betreiben. [ADR 2](../adr/0002-datenbank-verschluesselung.md) |
| Ohne `APP_ENCRYPTION_KEY` liegt der erzeugte Schlüssel neben den Daten | mittel | Schlüssel getrennt als Einstellung setzen |
| Betrieb im offenen Internet statt im privaten Netz | mittel | langes Passwort und Passkey, Updates zeitnah. Zu Hause besser Tailscale |
| Wer Zugang zum Hosting-Konto hat, hat Zugang zum Portal | mittel | dort Zwei-Faktor-Anmeldung einschalten |
| Keine unabhängige Prüfung | offen | vor einem Angebot an viele Kunden einplanen |

Eine ungelöste kritische Schwachstelle ist nicht bekannt.
