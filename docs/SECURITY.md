# Sicherheit

## Was du tun solltest

1. Ein langes, eigenes Passwort und einen Passkey einrichten.
2. Beim Hoster und bei Apple die Zwei-Faktor-Anmeldung einschalten.
3. Regelmässig ein Backup herunterladen und den `APP_ENCRYPTION_KEY` getrennt aufbewahren.
4. Updates bald einspielen.
5. Zu Hause keinen Port im Router öffnen, sondern Tailscale nutzen.
6. Die Festplatte des Geräts verschlüsseln.

## Was das Portal tut

- Passwörter werden nie im Klartext gespeichert. Nach fünf Fehlversuchen ist Pause.
- Datenbank, Scans, Bilder und Zugangsdaten sind mit `APP_ENCRYPTION_KEY` verschlüsselt. Wer auch diesen Schlüssel hat, kann sie lesen.
- Unter «Konto und Daten» siehst du, wo du angemeldet bist, und meldest andere Geräte ab.
- Jedes iPhone hat einen eigenen Schlüssel, den du einzeln sperren kannst.
- Kein Tracking, keine Statistik, keine Fehlerberichte an den Anbieter der Software.
- Das Handy speichert nur die Oberfläche, keine Gesundheitsdaten.

## Schwachstelle gefunden?

Bitte nicht als öffentliches Issue. Nutze auf GitHub «Security», «Report a vulnerability». Der Anbieter muss das dort einmal einschalten.

Technische Einzelheiten und verbleibende Risiken: [assessment/SECURITY_ASSESSMENT.md](assessment/SECURITY_ASSESSMENT.md).
