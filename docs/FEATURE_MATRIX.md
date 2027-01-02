# Funktionsmatrix

Stand der Zusammenführung. Ausführlicher und aktueller: [FEATURE_INVENTORY.md](assessment/FEATURE_INVENTORY.md) und [GAP_ANALYSIS.md](assessment/GAP_ANALYSIS.md).

| Bereich | Stand |
| --- | --- |
| Befunde, Werte, Medikamente, Check-in, Akte | vorhanden |
| Mehrere Konten, Verwaltung, Familie | vorhanden |
| Passkeys | vorhanden |
| Passwort vergessen, Admin-Reset, Notweg auf dem Server | neu |
| Nutzungshinweis, Datenschutz, KI-Zustimmung | übernommen aus PR 63 |
| Apple Health Datei-Import und Health Auto Export | vorhanden, mit erfundenen Daten geprüft. Health Auto Export lässt sich unter Einstellungen einschalten |
| Apple Health je Gerät: eigener Schlüssel, Verlauf, Trainings, Aufbewahrung | neu, mit erfundenen Daten geprüft |
| Systemzustand mit Ampel | neu |
| Docker, Migration, Backup vor Umbau, sauberes Anhalten | übernommen aus `claude/project-thread-rrtarr` |
| Pflicht zum Passwortwechsel beim ersten Admin | neu |
| Einrichtungsassistent | neu |
| Einzelcontainer und Railway-Vorlage | Einzelcontainer lokal. Leere öffentliche Probe auf Railway, ohne echte Gesundheitsdaten |
| Installierbare PWA | neu |
| QR-Kopplung für ein zweites Gerät | vorbereitet über zeitlich begrenzten Code |
| Capacitor-Apps für iOS und Android | Projekte erzeugt, Store-Build braucht die jeweiligen SDKs |
| HealthKit und Health Connect | vorbereitet in der nativen App, kommt später. Health Auto Export bleibt |
| Native Biometrie | Passkey-Weg, in der App als Gesichtsanmeldung |
| Pflege zu Hause | Land, Plan, Gabe, Besuch, Heute, enger Pflegezugang |
| Konto selbst | Export, Sitzungen, eigenes Konto löschen |
| Datenbank verschlüsselt | SQLCipher mit APP_ENCRYPTION_KEY |
| Backup Einzelcontainer und Browser-Datei | vorhanden |
