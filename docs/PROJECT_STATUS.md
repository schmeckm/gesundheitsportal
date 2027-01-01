# Projektstand

Stand: 1. Januar 2027. `feature/native-health` ist nach `main` gemerged.

## Ausgangslage

Die frühere Einschätzung stimmt weiterhin:

- `main` enthält den Integrationsstand `health-platform-mvp`.
- React 19, Vite 8, Node.js, Express 5, SQLite mit better-sqlite3, Docker Compose.
- Apple Health Auto Export, mehrere Konten, Verwaltung und Passkeys sind vorhanden.

## Phasen

| Phase | Stand |
| --- | --- |
| 1 Zusammenführung | Beide Zweige sind in `main`. |
| 2 Prüfung | Server-Tests, Oberflächen-Tests, React-Build, Docker-Abbilder, Migration, Speicher, Anmeldung, Konten und Apple-Import mit erfundenen Daten geprüft. |
| 3 Dokumentation | Diese Dateien und die Cursor-Regel sind angelegt. Die README beginnt mit einem Get-Started-Kapitel auf Deutsch und Englisch. Oben steht der medizinische Hinweis. Railway ist mit Volume `/data` und den Pflichtvariablen beschrieben, ohne Ein-Klick-Start. |
| 4 Ersteinrichtung | Erstes Konto muss das Passwort wechseln. Assistent für Profil, optionales Alltagskonto und weitere Personen. Wiederholte Anlage ist gesperrt. |
| 5 Günstiges Hosting | Railway-Vorlage, Einzelcontainer, Erststart-Skript, Messung und Kostenschätzung. README nennt günstige und kostenlose Anbieter samt Grenzen und die Railway-Pflichtwerte. Auf Railway gilt `DB_JOURNAL_MODE=DELETE`, lokal bleibt WAL. Die letzte Stufe des gemeinsamen Dockerfiles ist das Portal. Eine leere öffentliche Probe läuft auf Railway unter HTTPS, ohne echte Gesundheitsdaten. Das lokale Portal bleibt getrennt. |
| 6 Handy | Installierbare PWA. Native iOS- und Android-Projekte mit Capacitor. HealthKit und Health Connect liefern dieselben Tageswerte wie Health Auto Export. Geräte-Builds brauchen Xcode beziehungsweise das Android-SDK. Die Oberfläche heisst Heimakte und nutzt Weiss, dunkle Schrift und Schweizer Rot, in der hellen und in der dunklen Ansicht. README und Architektur beschreiben Name, Zeichen, Installation auf dem Handy als Web-App und als native App, die Mac-Voraussetzung für iOS samt Cloud-Mac und TestFlight und wo die Daten liegen. |

## Bewusst offen

- Keine Veröffentlichung und kein Produktions-Deployment.
- Die öffentliche Railway-Probe ist leer und ersetzt das lokale Portal nicht. Ein Klick aus GitHub ist noch nicht eingerichtet.
- Native Store-Builds und ein Lauf mit echten HealthKit- oder Health-Connect-Daten sind auf diesem Rechner nicht möglich.
- Health Auto Export bleibt der bestehende automatische Weg. Das Portal holt Apple Health nicht ab. Die Datei geht im Browser, auch lokal. Der automatische Weg braucht ein Portal, das das iPhone erreicht. Einstellungen und die Apple-Health-Karte erklären das mit einem Bild.
- Steht der KI-Schlüssel in der `.env`, gilt er für die ganze Installation und alle Konten. Fehlt er, trägt ihn ein Admin unter Einstellungen ein.
- Die native App kommt später. In diesem Stand gelten Browser, Web-App, Datei-Import und Health Auto Export. «Handy verbinden» bleibt im Benutzermenü ausgeblendet, bis die App da ist.
- Passwort vergessen: Code an die hinterlegte E-Mail, Zurücksetzen durch einen Admin, Notweg `src/recover.js` auf dem Server. Die Daten bleiben, auch wenn niemand mehr angemeldet ist.
- Pflege zu Hause: Admin wählt Schweiz oder Deutschland. Seite Heute mit Plan, Gabe und Besuch. Enger Pflegezugang sieht nur diesen Ausschnitt. Papierplan später.
- Native App: Passkey-Anmeldung heisst dort «Mit Gesicht anmelden». Geräte-Abnahme braucht Xcode oder Android Studio.
- Erster Start nennt Speicherort auf dem eigenen Server und wie Löschen samt Backups geht.
- Jedes Konto ausser dem ersten kann sich selbst löschen, die eigenen Daten exportieren und Sitzungen sehen und beenden.
- Die Datenbank ist mit SQLCipher und `APP_ENCRYPTION_KEY` verschlüsselt. Eine alte unverschlüsselte Datei wird beim Start umgeschrieben.
- Einzelcontainer startet den Backup-Dienst mit. Admins laden ein Backup als Datei herunter und spielen es im Browser wieder ein, danach neu starten.
- Ein Klick auf das Heimakte-Zeichen führt zur Übersicht. Admins sehen das letzte Backup unter Einstellungen und unter Verwaltung.
- Der Chat heisst Akte fragen. Die Adresse bleibt `#assistant`.
- Befunde kommen als normale Datei. Ein früherer Sammel-Import ohne KI ist entfernt. Schon übernommene Werte bleiben.
- Einnahmen zeigen Name und Dosis und lassen sich ändern oder löschen. Ein leerer Name wird nicht mehr als L-Thyroxin gespeichert.
- Apple-Tageswerte lassen sich einzeln löschen. Ein späterer Import kann denselben Tag wieder bringen.
- Check-in und Symptome können eine Dauer tragen. Der Beginn einer Periode lässt sich eintragen. Zusammenhänge nutzen die Periode noch nicht.
- Offen bleiben eine Lebensmittel-Datenbank, Zusammenhänge mit der Periode, die native App und der Papierplan.
