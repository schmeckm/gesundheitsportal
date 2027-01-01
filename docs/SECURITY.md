# Sicherheit

## Was du tun solltest

1. Ein langes, eigenes Passwort und einen Passkey einrichten.
2. Beim Hoster und bei Apple die Zwei-Faktor-Anmeldung einschalten.
3. Regelmässig ein Backup herunterladen und das Backup-Passwort getrennt aufbewahren.
4. Updates bald einspielen.
5. Zu Hause keinen Port im Router öffnen, sondern Tailscale nutzen.
6. Die Festplatte des Geräts verschlüsseln.

## Was das Portal tut

- Passwörter werden nie im Klartext gespeichert. Nach fünf Fehlversuchen ist Pause.
- Scans, Bilder und Zugangsdaten sind verschlüsselt. **Werte, Diagnosen und Notizen stehen unverschlüsselt in der Datenbank.** Wer an die Festplatte oder ins Hosting-Konto kommt, kann sie lesen.
- Unter «Meine Daten und Geräte» siehst du, wo du angemeldet bist, und meldest andere Geräte ab.
- Jedes iPhone hat einen eigenen Schlüssel, den du einzeln sperren kannst.
- Kein Tracking, keine Statistik, keine Fehlerberichte an den Anbieter der Software.
- Das Handy speichert nur die Oberfläche, keine Gesundheitsdaten.

## Schwachstelle gefunden?

Bitte nicht als öffentliches Issue. Nutze auf GitHub «Security», «Report a vulnerability». Der Anbieter muss das dort einmal einschalten.

Technische Einzelheiten und verbleibende Risiken: [assessment/SECURITY_ASSESSMENT.md](assessment/SECURITY_ASSESSMENT.md).
