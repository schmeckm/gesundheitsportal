# Projektstand

Stand: 2. Januar 2027. `feature/native-health` ist nach `main` gemerged. Pull Request 64 setzt darauf auf.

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

## Pull Request 64

- Apple Health je Gerät: eigener Schlüssel für jede Akte, Verlauf, Trainings, mehr Messwerte, Aufbewahrung (`src/health-import.js`, `client/src/apple-connect.jsx`). Der bisherige Schlüssel aus den Einstellungen gilt weiter.
- Systemzustand mit Ampel und Suche nach neuer Version auf Klick (`src/operations.js`).
- Datenbank auf Stand 11. Durchlauf im Browser auch auf GitHub. Anleitungen, ADRs und Bewertung unter `docs/`.
- Eigene Fassungen von Backup-Datei, Kontoverwaltung, Passwort-Rettung und Einrichtung in acht Schritten sind entfallen, weil `main` das inzwischen anders löst.
- Nächste Schritte: [RELEASE_READINESS.md](RELEASE_READINESS.md).

## Bewusst offen

- Keine Veröffentlichung und kein Produktions-Deployment.
- Die öffentliche Railway-Probe ist leer und ersetzt das lokale Portal nicht. Ein Klick aus GitHub ist noch nicht eingerichtet.
- Native Store-Builds und ein Lauf mit echten HealthKit- oder Health-Connect-Daten sind auf diesem Rechner nicht möglich.
- Health Auto Export bleibt der bestehende automatische Weg. Das Portal holt Apple Health nicht ab. Die Datei geht im Browser, auch lokal. Der automatische Weg braucht ein Portal, das das iPhone erreicht. Einstellungen und die Apple-Health-Karte erklären das mit einem Bild.
- Steht der KI-Schlüssel in der `.env`, gilt er für die ganze Installation und alle Konten. Fehlt er, trägt ihn ein Admin unter Einstellungen ein. Ist ein Schlüssel gesetzt, zeigt das Feld `********`, nicht den Schlüssel selbst.
- Die native App kommt später. In diesem Stand gelten Browser, Web-App, Datei-Import und Health Auto Export. «Handy verbinden» bleibt im Benutzermenü ausgeblendet, bis die App da ist.
- Passwort vergessen: Code an die hinterlegte E-Mail, Zurücksetzen durch einen Admin, Notweg `src/recover.js` auf dem Server. Die Daten bleiben, auch wenn niemand mehr angemeldet ist.
- Pflege zu Hause: Admin wählt Schweiz oder Deutschland. Seite Heute mit Plan, Gabe und Besuch. Enger Pflegezugang sieht nur diesen Ausschnitt. Papierplan später.
- Native App: Passkey-Anmeldung heisst dort «Mit Gesicht anmelden». Geräte-Abnahme braucht Xcode oder Android Studio.
- Erster Start nennt Speicherort auf dem eigenen Server und wie Löschen samt Backups geht.
- Jedes Konto ausser dem ersten kann sich selbst löschen, die eigenen Daten exportieren und Sitzungen sehen und beenden.
- Die Datenbank ist mit SQLCipher und `APP_ENCRYPTION_KEY` verschlüsselt. Eine alte unverschlüsselte Datei wird beim Start umgeschrieben.
- Im Einzelcontainer startet der Backup-Dienst nur mit BACKUP_EMBEDDED=true, RESTIC_REPOSITORY und RESTIC_PASSWORD. Compose betreibt ihn separat. Admins laden ein Backup als Datei herunter und spielen es im Browser wieder ein, danach neu starten.
- Ein Klick auf das Heimakte-Zeichen führt zur Übersicht. Admins sehen das letzte Backup unter Einstellungen und unter Verwaltung.
- Der Chat heisst Akte fragen. Die Adresse bleibt `#assistant`.
- Befunde kommen als normale Datei. Ein früherer Sammel-Import ohne KI ist entfernt. Schon übernommene Werte bleiben.
- Im Gmail-Import zeigt «Ansehen» den Anhang, ohne ihn zu speichern und ohne die KI. PDFs werden im Dialog gezeichnet, damit die Vorschau nicht leer bleibt. Ausgelesen wird erst beim Import. Die Suche findet neben Labor auch Arztbrief, Spital und Radiologie. Wahrscheinliche Befunde stehen oben. Der Mailtext bleibt ungelesen.
- Vor dem Einlesen, vor dem Gmail-Import angekreuzter Dateien und vor «Nochmal einlesen» oder «Mit KI auslesen» zeigt das Portal die ungefähren Kosten. Gerechnet wird mit dem aktuellen Modellpreis, ohne die KI aufzurufen. Beim PDF zählt die Seitenzahl, sonst die Dateigrösse. Die Zahl ist eine Schätzung.
- Ist ein Befund für die KI-Antwort zu lang, sagt das Portal das. Admins stellen die Länge unter Einstellungen ein, Standard bleiben 16’000 Tokens. Die Befund-Erkennung nimmt mindestens 64’000 Tokens und wiederholt einen abgeschnittenen Versuch einmal mit 128’000.
- Einnahmen zeigen Name und Dosis und lassen sich ändern oder löschen. Ein leerer Name wird nicht mehr als L-Thyroxin gespeichert.
- Apple-Tageswerte lassen sich einzeln löschen. Ein späterer Import kann denselben Tag wieder bringen.
- Check-in und Symptome können eine Dauer tragen. Der Beginn einer Periode lässt sich eintragen. Zusammenhänge nutzen die Periode noch nicht.
- Die Körper-Übersicht zeigt neben Laborwerten auch Knochen und Gelenke: Messwerte wie den T-Score, Angaben aus Arztbriefen und der Krankheitshistorie sowie angetippte Stellen aus dem Check-in. Hinter den Ringen liegt ein selbst gezeichnetes Skelett in der Silhouette.
- Die Schilddrüsen-Seite erkennt dieselben Namen für TSH, fT3 und fT4 wie die übrigen Laborwerte, auch «Freies Thyroxin (T4)» und «Freies Trijodthyronin (T3)».
- Die dunkle Ansicht steht als Schalter in der Kopfzeile, nicht mehr im Benutzermenü. Die Wahl bleibt in diesem Browser, auch nach An- und Abmelden.
- Auf der Anmeldeseite lässt sich das Passwort mit einem Auge einblenden und wieder verbergen.
- In der Arzt-Zusammenfassung steht bei einem Laborwert ausserhalb des Referenzbereichs das Messdatum, nicht der Tag der Übernahme.
- In der Arzt-Zusammenfassung erscheint derselbe Laborwert einmal, auch wenn er unter anderem Namen, in anderer Einheit oder aus einem zweiten Import noch einmal gelesen wurde.
- Beim Abnehmziel zeigt das Portal, ob Eiweiss reicht und ob die Tage in der eigenen Bandbreite liegen. Unter Ernährung stehen der Teller mit Ist und Soll und, nach Klick, Tipps vom Gesundheitscoach. Richtwerte für Energie, Eiweiss, Fett, Kohlenhydrate und die Soll-Aufteilung lassen sich aus Gewicht, Ziel, Alltagsbewegung und Eiweiss-Faktor rechnen und mit einem Klick übernehmen. Mit Grösse, Alter und Geschlecht im Profil gilt Mifflin-St. Jeor, sonst eine Gewichts-Faustformel. Ob die Tage in der Bandbreite liegen, steht auf der Ernährungskarte und auf der Zeitachse. Die Felder bleiben danach änderbar.
- Die Fitnesskurven sind grün, wenn VO₂max, HRV oder Trainingsminuten steigen oder der Ruhepuls sinkt, und rot in die andere Richtung. Das vergleicht nur mit dem eigenen Verlauf.
- In der Arzt-Zusammenfassung stehen Zeitachse und Jostel-TSH-Index mit dem neuesten Datum zuerst, wie die Krankheitshistorie.
- Laborwerte unter Alle Werte und in der Arzt-Zusammenfassung stehen in Gruppen nach Organsystem, etwa Hormone, Blut, Leber und Vitamine und Mineralstoffe. Unbekannte Namen bleiben unter Weitere Biomarker.
- Offen bleiben eine Lebensmittel-Datenbank, Zusammenhänge mit der Periode, die native App und der Papierplan.
