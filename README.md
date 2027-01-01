# Gesundheitsportal

[![Lizenz: MIT](https://img.shields.io/badge/Lizenz-MIT-14b8a6.svg)](LICENSE)
![Node.js 22.9+](https://img.shields.io/badge/Node.js-22.9%2B-339933.svg)
![Status: in Entwicklung](https://img.shields.io/badge/Status-in%20Entwicklung-f59e0b.svg)

Ein persönliches, selbst gehostetes Gesundheitsportal, auf Wunsch mit eigenen Konten für weitere Personen. Befunde hochladen, Laborwerte als Verlauf sehen, Medikamente und Check-ins erfassen und den Dr. Assistant fragen.

> **Kein Medizinprodukt.** Das Portal stellt keine Diagnosen und ersetzt keine ärztliche Beratung. Automatisch erkannte Werte können falsch sein und müssen mit dem Originalbefund verglichen werden.

![Körperansicht im Portal](docs/koerper.png)

*Die Körperansicht aus dem Portal. Die Zeichnung ist selbst gemacht, keine lizenzierte Anatomie-Vorlage.*

## Inhalt

- [Was das Portal kann](#was-das-portal-kann)
- [Technik](#technik)
- [Selbst hosten: welcher Weg passt?](#selbst-hosten-welcher-weg-passt)
- [Vorbereitung](#vorbereitung)
- [Installation auf dem Server](#installation-auf-dem-server)
- [Konten für weitere Personen](#konten-für-weitere-personen)
- [Familie](#familie)
- [Nutzungshinweis, Datenschutz und Zustimmung zur KI](#nutzungshinweis-datenschutz-und-zustimmung-zur-ki)
- [KI-Kosten](#ki-kosten)
- [Mit Passkey anmelden](#mit-passkey-anmelden)
- [Zusammenfassung freigeben](#zusammenfassung-freigeben)
- [Bericht an eine Praxis senden](#bericht-an-eine-praxis-senden)
- [Backup](#backup)
- [Termine und Kalender](#termine-und-kalender)
- [Hinweise über Telegram](#hinweise-über-telegram)
- [Apple-Health-Daten importieren](#apple-health-daten-importieren)
- [Befunde aus Gmail importieren](#befunde-aus-gmail-importieren)
- [Lokal ausprobieren](#lokal-ausprobieren)
  - [Mit Docker Desktop unter Windows](#mit-docker-desktop-unter-windows)
  - [Aktualisieren unter Windows](#aktualisieren-unter-windows)
  - [Ohne Docker](#ohne-docker)
- [Entwicklung](#entwicklung)
- [Hinweise zu Sicherheit und Datenschutz](#hinweise-zu-sicherheit-und-datenschutz)
- [Status](#status)
- [Nächste Schritte](#nächste-schritte)
- [Lizenz](#lizenz)

## Was das Portal kann

- Einen oder mehrere Befunde (PDF, JPG, PNG) auf einmal hochladen. Werte, Referenzbereiche und Datum werden automatisch erkannt.
- Fotos mehrerer Seiten zu einem Befund zusammenfassen und in die richtige Reihenfolge bringen. Das Portal macht daraus ein PDF und liest es in einem Zug. Sind die Fotos zusammen grösser als 22 MB, werden sie vorher verkleinert.
- Befunde aus Gmail holen: Das Portal sucht passende Anhänge, importiert wird nur, was du ankreuzt.
- Erkannte Werte neben dem Original prüfen, korrigieren, streichen oder ergänzen. Erst nach der Bestätigung zählen sie im Verlauf, in Auswertungen und beim Dr. Assistant.
- Dieselbe Datei wird nur einmal eingelesen, das spart Guthaben. Ist derselbe Befund als anderes Foto dabei, streicht die Prüfansicht die schon vorhandenen Werte.
- PDF-Export «Übersicht der Biomarker» aus der App Ornament hochladen: Das Portal liest alle Befunde darin ohne KI ein und zeigt eine Vorschau. Die Referenzbereiche sind als «Ornament» gekennzeichnet, weil sie nicht vom Labor stammen.
- Mehrere Befunde vom selben Tag: Gleiche Werte zählen nur einmal, auch bei anderer Einheit. Neue kommen dazu, abweichende Ergebnisse zeigt die Prüfansicht zur Entscheidung.
- Wechselt ein Labor die Einheit (etwa mg/dl und mmol/l), rechnet der Verlauf auf die Einheit der neuesten Messung um. Gespeichert bleibt der Originalwert.
- Arztberichte: Das Portal schlägt Diagnosen, Eingriffe, Ereignisse, Medikamente und empfohlene Kontrollen aus dem Bericht vor, jeweils mit der Textstelle. Die Zuordnung lässt sich ändern. Jeder Punkt wird einzeln übernommen oder weggelassen und behält den Verweis auf Bericht und Datum. Fällige Kontrollen erscheinen 14 Tage vorher bei den Erinnerungen.
- Befunde einzeln oder gesammelt löschen, samt Scan und erkannten Werten, oder nur einzelne falsch erkannte Werte. Bereits angelegte Backups enthalten sie weiterhin.
- Dokumentenliste mit Vorschaubild, Filter und Sortierung. Ein Befund zeigt Angaben, Ergebnisse und Original, alles lässt sich nachträglich korrigieren.
- Mehrere Originale zusammen als ein PDF speichern, zum Beispiel für den Arzttermin.
- Erklärung zum ausgewählten Wert: fester Text mit Quelle (bisher TSH, freies T4, TPO-Antikörper), dazu auf Klick eine persönliche Einordnung durch den Dr. Assistant.
- Übersicht aller Werte mit Mini-Verlauf, Favoriten, Suche und wählbarem Zeitraum. Antippen öffnet den grossen Verlauf mit dem Referenzbereich des jeweiligen Befunds und Medikamentenwechseln. Apple-Tageswerte erscheinen als Durchschnitt und ohne Ampelpunkt, weil dafür kein Referenzbereich hinterlegt ist. Von Hand erfasste Vitalwerte sind enthalten, Blutdruck als Wertepaar. Der BMI wird aus Gewicht und Grösse im Profil berechnet.
- Export der Apple-Health-App hochladen: Schlaf, Ruhepuls, HRV, Schritte, Gewicht, aktive Energie, VO₂max und Trainingsminuten als Tageswerte, dazu Energie und Nährstoffe aus einer Ernährungs-App wie Yazio. Mit eigenem Schlüssel auch automatisch vom iPhone.
- Zusammenhänge zwischen den Apple-Tageswerten (zum Beispiel Schlaf und HRV), mit der Ernährung und mit Laborwerten, jeweils mit Anzahl der Tage, Belastbarkeit und Unsicherheitsbereich.
- Vorher und nachher: einen Tag wählen, zum Beispiel den Beginn einer Umstellung, und Schlaf, Gewicht und Laborwerte davor und danach vergleichen.
- Seite «Hinzufügen» für schnelle Einträge am Handy: Mahlzeiten als kurze Notiz, Gewicht (kg oder lbs, gespeichert in kg), Blutzucker, Blutdruck, Herzfrequenz und Symptome, dazu Check-in, Einnahme und Befund (Foto, Datei oder von Hand).
- Karte «Fitness» mit VO₂max, Ruhepuls, HRV und Trainingsminuten pro Woche: letzter Stand mit Datum, Verlauf und Vergleich mit dem eigenen Verlauf davor. Angebrochene Wochen sind gekennzeichnet und zählen nicht in den Vergleich, Wochen ohne Angaben erscheinen als Lücke. Die Rechenregeln stehen in `client/src/fitness-data.js`.
- Karte «Ernährung» mit allen Nährwerten eines Tages und dem eigenen Durchschnitt der 30 Tage davor. Sie steht unter «Werte».
- Vitalwerte stehen in derselben Übersicht wie die Laborwerte. Von Hand erfasste Werte und Apple Health bleiben im Diagramm und in der Tabelle als Quelle unterscheidbar. Mahlzeiten, Vitalwerte und Symptome von dieser Seite gehen nicht an den Dr. Assistant.
- Schilddrüse: TSH, fT3 und fT4 aus eingelesenen Befunden oder gesammelt von Hand, mit der Lage von fT3 und fT4 im jeweiligen Referenzbereich, ihrem Abstand im Verlauf und dem Jostel-TSH-Index. Jeder Wert ist nach dem Referenzbereich als gut, grenzwertig (äusserste 10 % des Bereichs) oder auffällig gekennzeichnet. Der Index ist eine Forschungskennzahl, wird nur aus TSH und fT4 vom selben Tag berechnet (fT4 in ng/dl oder ng/l wird dafür in pmol/l umgerechnet) und steht auch in der Zusammenfassung für den Arzttermin.
- Hilfe mit Formel neben jedem berechneten Wert: Formel, eingesetzte eigene Zahlen, Erklärung, Grenzen und Quelle. Alle Formeln stehen auch im Benutzermenü, die Texte in `client/src/formulas.js`.
- Medikamente und Einnahmezeiten erfassen.
- Termine wie eine Blutabnahme eintragen, auch für empfohlene Kontrollen aus Berichten, und als Kalenderdatei herunterladen. Fällige Kontrollen und anstehende Termine stehen bei den Erinnerungen.
- Auf Wunsch Hinweise über Telegram, ohne Werte und ohne Namen.
- Persönliche Ziele für Gewicht, Schritte, Schlaf und Training mit Fortschritt auf der Übersicht. Die Zahlen wählst du selbst. Rechenregeln: `src/goals.js`.
- Wochenrückblick: jeden Sonntag, was sich bei Schlaf, Bewegung, Gewicht und Befinden gegenüber der Woche davor verändert hat. Ein neuer Rückblick steht im To-do, bis du ihn öffnest. Ziele und Rückblick gehen nicht an die Anthropic-API. Rechenregeln: `src/week-review.js`.
- Täglicher Check-in mit Körperkarte und Notiz.
- Helle Oberfläche als Standard, dunkle Ansicht im Benutzermenü. Alle Farben stehen in `client/src/styles.css`.
- Biologisches Alter nach der veröffentlichten Formel PhenoAge (Levine et al. 2018) aus neun Blutwerten derselben Blutentnahme und dem Alter an diesem Tag, mit Verlauf. Fehlt ein Wert oder ist er ungenau, rechnet das Portal nicht und nennt ihn für den nächsten Bluttest. Ein grober Schätzwert, keine ärztliche Beurteilung. Die Auswertung geht nicht an die Anthropic-API. Rechenregeln: `src/phenoage.js`.
- Gesamtstatus oben auf der Übersicht: Laborwerte im Referenzbereich, Kennwerte als Ringe und letzte Aktualisierung.
- Letzte drei Dokumente mit Vorschaubild und Status auf der Übersicht, daneben eine To-do-Liste: Befunde prüfen, Gesundheitsprofil vervollständigen (mit Fortschritt) und nächste Kontrolle planen. Erledigtes verschwindet von selbst. Die Schritte des Profils stehen in `src/todo.js`.
- Körper-Übersicht mit einem Ring pro Organsystem: wie viele Werte im Referenzbereich liegen und wie alt die letzte Messung ist. Ein Tipp öffnet die Einzelwerte. Schlaf, Ruhepuls, HRV und Gewicht färben nach der Abweichung vom eigenen Verlauf (letzte 7 Tage gegen die 30 Tage davor, `src/own-course.js`), der Kopf nach dem Check-in. Die Zuordnung steht in `src/organs.js`.
- Krankheitshistorie: Erkrankungen, Eingriffe und Ereignisse mit Beginn, Ende, Notiz und Quelldokument. Ein Jahr oder ein Monat genügt als Datum. Eingriffe, Ereignisse und Notizen gehen nicht an den Dr. Assistant und nicht in die Empfehlungen ein.
- Impfpass: Impfausweis fotografieren oder von Hand eintragen. Das Portal liest Datum, Impfstoff und Charge aus, jede Impfung wird vor dem Übernehmen geprüft. Unleserliche Daten bleiben leer. Der amtliche Nachweis bleibt der Ausweis.
- Vorsorge-Plan: welche Untersuchungen und Impfungen für Alter und Geschlecht allgemein empfohlen sind, wann die letzte war und wann die nächste ansteht. Ist sie fällig, steht sie bei den Erinnerungen. Grundlage sind der Schweizerische Impfplan 2026 (BAG und EKIF) und EviPrev 2026, ab 18 Jahren. Die Regeln mit Stand und Quellen stehen in `src/prevention.js` und müssen jedes Jahr mit den neuen Ausgaben abgeglichen werden. Der Plan ist keine persönliche ärztliche Empfehlung.
- Zeitachse aller Ereignisse mit wählbarem Zeitraum.
- Zusammenfassung für den Arzttermin zum Drucken oder als PDF: offene Fragen, Krankheitshistorie, Medikamente, Auffälligkeiten, Laborwerte im Verlauf und Zeitachse. Jeder Abschnitt lässt sich abwählen, auch Stimmung, Energie und Schlaf. Der Hinweis auf Herkunft und Erstellungsdatum steht immer dabei. Die Fragen bleiben im Portal und gehen nicht an den Dr. Assistant.
- Notfallblatt fürs Portemonnaie: Notfallkontakte, Allergien, Medikamente, Diagnosen und Blutgruppe, gefaltet so gross wie eine Bankkarte oder als A4-Seite. Medikamente und Diagnosen kommen aus der Akte und lassen sich einzeln abwählen. Fehlt eine Angabe, steht «nicht erfasst» darauf. Passt nicht alles auf die Karte, sagt das Portal das vor dem Drucken. Allergien und Notfallkontakte gehen nicht an den Dr. Assistant und stehen nicht in der Zusammenfassung für den Arzttermin.
- Bericht an eine Praxis senden: als PDF mit Passwort über das eigene Gmail-Konto, jeder Versand einzeln bestätigt. Oder das PDF speichern und selbst verschicken.
- Dr. Assistant, der Fragen zu den eigenen Daten beantwortet.
- Hilfe «Formel» neben berechneten Werten: Rechenweg mit den eigenen Zahlen, Grenzen und Quelle. Eine Liste der Formeln steht im Benutzermenü.
- Diagnosen in der Akte, selbst eingetragen oder aus einem Arztbericht bestätigt (ärztlich bestätigt, Verdacht, früher) und, auf Klick, Empfehlungen zu Lebensstil, Ernährung und Aktivität. Zu jeder Empfehlung stehen die Werte oder Diagnosen, auf die sie sich stützt.

### Wo steht was?

| Bereich | Inhalt |
| --- | --- |
| Übersicht | Gesamtstatus, letzte Dokumente, To-do, Ziele, Erinnerungen und Termine, Arzttermin, Körper-Übersicht |
| Werte | Alle Werte (mit Vitalwerten und Erklärung), Ernährung, Schilddrüse, Zusammenhänge, Befinden, Wochenrückblick |
| Longevity | Biologisches Alter, Fitness, Vorher und nachher |
| Hinzufügen | Alle Eingaben und Importe: Mahlzeiten, Vitalzeichen, Apple Health, Befinden, Einnahmen, Befunde |
| Akte | Krankheitshistorie, Vorsorge, Impfpass, Dokumente, Medikamente, Notfallblatt, Zeitachse, Änderungen |
| Assistant | Dr. Assistant, Auswertung, Empfehlungen |

Profilbild, Grösse (für den BMI), Geburtsdatum (für das biologische Alter und den Vorsorge-Plan), Geschlecht und Blutgruppe stehen im Benutzermenü unter «Profil». Jeder Bereich hat eine eigene Adresse und lässt sich als Lesezeichen speichern. Bereiche und Unterpunkte stehen in `client/src/areas.js`.

## Technik

| Bereich | Eingesetzt |
| --- | --- |
| Server | Node.js, Express |
| Datenbank | SQLite (better-sqlite3) |
| Oberfläche | React, Chart.js, gebaut mit Vite |
| Befund-Erkennung und Dr. Assistant | Anthropic-API, für den Dr. Assistant wahlweise OpenAI, Gemini, Mistral oder Ollama |
| Betrieb | Docker Compose, Zugriff über Tailscale |
| Backup | restic |

## Selbst hosten: welcher Weg passt?

Jede Installation ist eigenständig, mit eigener Datenbank, eigenen Schlüsseln und eigenem Anthropic-Konto. Es gibt keinen zentralen Dienst, an den Daten gehen.

| Ziel | Weg | Erreichbar von |
| --- | --- | --- |
| Ausprobieren oder allein am PC nutzen | [Docker Desktop unter Windows](#mit-docker-desktop-unter-windows) oder [ohne Docker](#ohne-docker) | nur diesem Rechner |
| Auch am Handy und unterwegs nutzen | [Installation auf dem Server](#installation-auf-dem-server), gemietet oder ein Linux-Rechner zu Hause | deinen Geräten im Tailscale-Netz |
| Kein eigener Server, aber jemand hat schon ein Portal | [Konto für weitere Personen](#konten-für-weitere-personen) auf dessen Portal | Geräten, die diesen Server erreichen |

Wer das Portal für andere betreibt, verwahrt deren Gesundheitsdaten und ist für Zugang, Backup und Updates verantwortlich. Kläre vor einem Betrieb ausserhalb von Familie und engem Umfeld, welche Datenschutzpflichten für dich gelten. Dafür ist das Portal nicht geprüft.

## Vorbereitung

Für den Betrieb auf einem Server brauchst du:

- einen Server mit Ubuntu (oder einem anderen Linux mit Docker), zum Beispiel bei Hetzner oder zu Hause
- ein Tailscale-Konto, Tailscale auf dem Server und auf deinen Geräten
- einen API-Schlüssel aus der [Claude Console](https://platform.claude.com/) für die Befund-Erkennung und den Dr. Assistant. Die Nutzung wird [im Voraus mit Guthaben bezahlt](https://support.claude.com/en/articles/8977456-how-do-i-pay-for-my-claude-api-usage). Ohne Schlüssel startet das Portal auch, liest dann aber keine Befunde aus und beantwortet keine Fragen.
- optional: einen Telegram-Bot für Hinweise aufs Handy, ein zweites Laufwerk oder einen Cloud-Speicher für Backups

## Installation auf dem Server

Die Schritte gehen auf einem frischen Ubuntu-Server in dieser Reihenfolge.

**1. Docker und Git installieren**

```bash
sudo apt update && sudo apt install -y git
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh
sudo usermod -aG docker $USER   # danach einmal ab- und wieder anmelden
```

Das Skript ist der kürzeste Weg. Docker selbst empfiehlt für den Dauerbetrieb die [Installation über das Paketverzeichnis](https://docs.docker.com/engine/install/ubuntu/). Wer in der Gruppe `docker` ist, hat auf dem Server praktisch Administratorrechte.

**2. Tailscale installieren und anmelden**

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
```

Danach hat der Server eine Adresse im Tailscale-Netz (`tailscale ip -4`). Diese Adresse brauchst du nur, wenn du ohne https arbeitest (Schritt 6).

**3. Projekt holen**

```bash
git clone https://github.com/schmeckm/gesundheitsportal.git
cd gesundheitsportal
```

Ist das Repository privat, braucht es ein GitHub-Konto mit Zugriff. Git fragt dann nach dem Benutzernamen und statt des Passworts nach einem [persönlichen Zugriffstoken](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/creating-a-personal-access-token).

**4. Einstellungen ausfüllen**

```bash
cp .env.example .env
openssl rand -base64 32   # Ausgabe in APP_ENCRYPTION_KEY eintragen
nano .env
```

Wichtige Werte:

- `APP_USER` und `APP_PASSWORD`: legen beim ersten Start den Benutzer an. Danach gelten sie nicht mehr, das Passwort änderst du im Portal oben rechts im Benutzermenü.
- `APP_ENCRYPTION_KEY`: verschlüsselt die Scans. Ohne diesen Schlüssel sind die Scans nicht mehr lesbar. Bewahre eine Kopie sicher auf.
- `BIND_ADDRESS`: auf `127.0.0.1` lassen, dann ist das Portal nur auf dem Server selbst erreichbar und Tailscale Serve (Schritt 6) macht es im VPN zugänglich. Nie `0.0.0.0` eintragen, damit wäre es im ganzen Internet offen.
- `PORT`: der Port, unter dem das Portal erreichbar ist, normalerweise 3000.
- `ANTHROPIC_API_KEY`: dein Schlüssel für die Befund-Erkennung. Das KI-Modell wählst du später im Portal, `ANTHROPIC_MODEL` ist nur der Startwert und darf leer bleiben.
- `LAB_REMINDER_DAYS` und `TSH_REMINDER_DAYS`: nach wie vielen Tagen das Portal an eine Kontrolle erinnert.
- `RESTIC_PASSWORD` und `BACKUP_DIR`: Passwort und Zielordner für das automatische Backup, siehe [Backup](#backup).
- `IMPORT_TOKEN`: Schlüssel für den automatischen Apple-Import. Ohne Eintrag bleibt dieser Weg gesperrt, siehe [Automatisch vom iPhone](#automatisch-vom-iphone).
- `COOKIE_SECURE` und `TRUST_PROXY`: auf dem Server mit Tailscale Serve `true` und `1`. Auf dem eigenen Rechner ohne Proxy `false` und leer.

Für das Backup den Zielordner anlegen, bevor du startest. Sonst legt Docker ihn so an, dass der Backup-Dienst nicht hineinschreiben darf:

```bash
mkdir -p backup && sudo chown 1000:1000 backup   # oder der Ordner aus BACKUP_DIR
```

**5. Starten**

```bash
docker compose up -d --build
docker compose logs -f portal
```

Fehlt ein Pflichtwert, steht im Log, welcher.

**6. Im VPN über https öffnen**

[Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) gibt dem Portal eine https-Adresse, die nur deine eigenen Geräte im Tailscale-Netz erreichen. Passkeys und die Anmeldung bei Google brauchen https.

```bash
sudo tailscale serve --bg 3000   # bei anderem PORT dessen Nummer
tailscale serve status        # zeigt die Adresse
```

Beim ersten Mal führt Tailscale durch das Einschalten von https. Nicht `tailscale funnel` benutzen, das öffnet die Adresse fürs ganze Internet. Die Anmeldung läuft über das Formular, die Sitzung bleibt sieben Tage auf dem Gerät.

Ohne https geht es auch: `BIND_ADDRESS` auf die Tailscale-Adresse setzen, `COOKIE_SECURE=false`, `TRUST_PROXY` leer, dann `http://<BIND_ADDRESS>:<PORT>` öffnen. Passkeys gehen so nicht.

**Vor dem Umzug mit echten Daten**

- Festplatte des Servers verschlüsseln. Das Portal verschlüsselt Scans, Vorschaubilder und den Google-Zugang, aber Werte, Diagnosen und Notizen stehen lesbar in der Datenbank.
- In der Firewall des Anbieters keinen Port für das Portal öffnen. SSH nur mit Schlüssel, am besten nur über Tailscale.
- Im Portal ein langes, eigenes Passwort setzen und danach `APP_PASSWORD` in der `.env` leeren. Die Datei schützen: `chmod 600 .env`.
- Backup auf ein Ziel ausserhalb des Servers legen und das Zurückholen einmal ausprobieren.
- Sicherheits-Updates des Servers einschalten und das Portal regelmässig aktualisieren.

**Aktualisieren**

```bash
docker compose exec backup node src/backup.js jetzt && git pull && docker compose up -d --build
```

Die Befehle hängen mit `&&` zusammen: Scheitert das Backup, wird nicht aktualisiert. Unter Windows nimmt dir das [ein eigener Befehl](#aktualisieren-unter-windows) ab.

Die Daten liegen im Docker-Volume `portal-data` und bleiben dabei erhalten. Eine neue Version kann die Datenbank umbauen, zurück zur alten Version geht es dann nur mit einem Backup. `docker compose down -v` löscht das Volume samt allen Daten.

## Konten für weitere Personen

Wer das Portal eingerichtet hat, findet oben rechts im Benutzermenü den Punkt „Verwaltung“. Dort stehen alle Konten mit letzter Anmeldung und KI-Kosten im laufenden Monat, dazu der Stand des Backups. Inhalte aus Akten stehen dort nicht.

- **Anlegen:** Benutzername eintragen. Das Portal zeigt einmalig ein Startpasswort. Beim ersten Anmelden muss die Person ein eigenes setzen, vorher zeigt das Portal keine Daten.
- **Zugang:** Die Person muss den Server erreichen. Mit Tailscale lädst du sie in dein Netz ein oder [teilst nur diesen einen Server](https://tailscale.com/docs/features/sharing) mit ihrem eigenen Tailscale-Konto. Das Teilen ist mit dem Portal noch nicht ausprobiert.
- **Getrennte Daten:** Jedes Konto hat eine eigene Akte. Auch Admins sehen die anderen Akten nicht, ausser die Person erlaubt es unter [Familie](#familie).
- **Zweiter Admin:** Das erste Konto kann weitere Konten zu Admins machen, zum Beispiel als Vertretung, falls du dein Passwort vergisst. Admins legen Konten an, löschen sie und setzen Passwörter zurück, auch das des ersten Kontos. Löschen lässt sich das erste Konto nicht, und weitere Admins bestimmt nur das erste.
- **Zurücksetzen:** Vergisst jemand das Passwort, gibt es ein neues Startpasswort. Alle Geräte dieser Person werden abgemeldet, die Daten bleiben.
- **Löschen:** Entfernt das Konto mit allen Werten und Scans. In älteren Backups bleiben die Daten, bis diese ablaufen.

Einige Dinge stehen in der `.env` und gelten deshalb nur für das erste Konto: Telegram-Hinweise und der automatische Apple-Import. Den Hinweis auf fehlende Backups sehen alle Admins. Das Backup sichert immer alle Konten. Die KI-Schlüssel werden gemeinsam benutzt, alle Konten verbrauchen dasselbe Guthaben.

Wer den Rechner oder das Backup-Passwort verwaltet, kann die Datenbank technisch lesen. Ein zurückgesetztes Passwort erlaubt ebenfalls den Zugang, das bemerkt die betroffene Person aber, weil ihres nicht mehr gilt. Es steht danach auch in ihrer Akte unter „Änderungen“.

## Familie

Im Benutzermenü unter „Familie“ führst du die Akten anderer Personen mit. Sobald es mehr als eine gibt, wechselst du oben in der Kopfzeile zwischen ihnen. Ein gelber Hinweis zeigt, wenn gerade nicht deine eigene Akte offen ist.

- **Ohne eigenes Konto,** zum Beispiel ein Kind: „Akte anlegen“ genügt. Auf Wunsch führt eine zweite Person die Akte mit. Löschen geht nur, wenn du sie allein führst.
- **Mit eigenem Konto:** Du fragst an, und die Person stimmt in ihrem Konto mit ihrem Passwort zu. Vorher siehst du nichts. Sie kann es jederzeit beenden, das gilt sofort.
- **Was erlaubt ist:** Die ganze Akte sehen und ändern, auch löschen und an Praxen senden. Passwort, Passkeys und Gmail-Postfach bleiben privat. Gmail-Import und Versand nutzen immer dein eigenes Postfach. Einen Freigabe-Link erstellt bei einem eigenen Konto nur die Person selbst.
- **Nachvollziehbar:** Änderungen durch andere stehen mit ihrem Namen in der Akte unter „Änderungen“.

Ein Konto, das allein eine Akte ohne eigenes Konto führt, lässt sich erst löschen, wenn dort noch jemand mitführt. Eine Akte nachträglich mit einem eigenen Konto zu verbinden, geht noch nicht.

## Nutzungshinweis, Datenschutz und Zustimmung zur KI

- **Nutzungshinweis:** Jedes Konto, auch ein bestehendes, bestätigt ihn einmal, bevor es weitergeht. Datum und Fassung sind gespeichert. Später steht er im Benutzermenü. Er ist kein vollständiger Haftungsausschluss und nicht juristisch geprüft.
- **Datenschutz:** Der Punkt im Benutzermenü zeigt, was gespeichert wird, wer es sehen kann, wie lange es bleibt und auf welchen Wegen Daten das Portal verlassen. Trage unter „Einstellungen“ ein, wer das Portal betreibt und wie man dich erreicht.
- **Zustimmung zur KI:** Ohne sie geht für diese Akte nichts an einen KI-Anbieter, der Server prüft das vor jedem Aufruf. Sie gilt je Anbieter und lässt sich unter „Datenschutz“ zurückziehen. Die lokale KI braucht keine.
- **Ohne KI:** Befunde werden gespeichert, Datum und Werte trägst du unter „Prüfen“ von Hand ein. Später lassen sie sich mit „Mit KI auslesen“ nachholen.
- **Mitgeführte Akten:** Für eine Akte ohne eigenes Konto, etwa die eines Kindes, entscheidet, wer sie führt. Wer ein eigenes Konto hat, entscheidet nur selbst.

Die Texte stehen in `src/notice.js`, `src/consent.js` und `src/privacy.js`. Ändert sich einer der ersten beiden wesentlich, die Fassung dort hochsetzen, dann fragt das Portal alle erneut.

## KI-Kosten

Befunde auslesen, Dr. Assistant, Erklärungen und Empfehlungen verbrauchen Guthaben bei Anthropic, der Dr. Assistant je nach Einstellung bei einem anderen Anbieter. Admins sehen im Benutzermenü unter „KI-Kosten“, wie viel es im laufenden Monat war und wofür.

- **Schätzung:** Das Portal rechnet mit den Tokens, die die API meldet, und den [Preisen von Anthropic](https://platform.claude.com/docs/en/about-claude/pricing), ohne Steuern. Die Preise stehen in `src/ai-costs.js`, die der anderen Anbieter in `src/providers.js`. Verbindlich ist die Abrechnung in der [Claude Console](https://platform.claude.com/).
- **Alle Konten zusammen:** Gespeichert werden Zeitpunkt, Zweck, Modell, Tokenzahl und das Konto, keine Inhalte. Die Summe je Konto steht unter „Verwaltung“. Ältere Aufrufe haben keine Zuordnung. Aufrufe vor dem Einbau dieser Funktion fehlen.
- **Grenze pro Monat:** Anfangs ausgeschaltet. Ist sie erreicht, startet das Portal bis zum Monatsende keine neuen KI-Aufrufe. Hochgeladene Befunde bleiben gespeichert und lassen sich später mit „Nochmal einlesen“ auslesen, alles andere läuft weiter. Schon laufende Aufrufe werden fertig, deshalb kann der Betrag leicht über der Grenze liegen. Ab 80 Prozent zeigt das Benutzermenü der Admins eine Warnung.
- **Tageslimit pro Konto:** Anfangs 20 Berichte und 50 Fragen, auch für Admins. Zu den Fragen zählen Dr. Assistant, Erklärungen und Empfehlungen, die lokale KI zählt nicht. Admins ändern oder leeren die Zahlen unter „KI-Kosten“. Ein neuer Tag beginnt um Mitternacht Schweizer Zeit. Gescheiterte Aufrufe ohne Antwort zählen nicht.
- **Viele Berichte auf einmal:** Das Portal liest sie für jedes Konto nacheinander. Am Tageslimit bleiben die übrigen gespeichert und lassen sich am nächsten Tag mit „Nochmal einlesen“ auslesen.
- **Eigener Verbrauch:** Konten ohne Admin-Rechte sehen im Benutzermenü unter „KI-Verbrauch“ nur ihre eigenen Aufrufe, nicht die Gesamtkosten.

## KI-Modell wählen

Im Benutzermenü unter „Einstellungen“ wählen Admins das KI-Modell. Es gilt ab dem nächsten Aufruf für alle Konten und alle KI-Funktionen, ohne Neustart. Nur der Dr. Assistant kann einen [anderen Anbieter](#anderer-ki-anbieter-für-den-dr-assistant) haben.

- Zur Auswahl stehen Haiku 5.5, Sonnet 5.6, Opus 5.6 und Fable 5.2, jeweils mit den Kosten eines Beispiel-Aufrufs. Die Liste steht in `src/ai-costs.js`.
- Ohne Auswahl gilt `ANTHROPIC_MODEL` aus der `.env`, ohne Eintrag Sonnet 5.6. Eine Auswahl im Portal geht der `.env` vor.
- Für Opus 5.6 und Fable 5.2 verlangt Anthropic, [Anfragen und Antworten 30 Tage aufzubewahren](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention).

## Anderer KI-Anbieter für den Dr. Assistant

Im Chat kann statt Claude ein anderer Anbieter antworten. Befunde, Arztberichte, Erklärungen und Empfehlungen laufen weiter über Claude, weil das Portal darauf abgestimmt ist. Voreingestellt ist Claude.

1. Eintrag in der `.env` ergänzen und mit `docker compose up -d` neu starten.
2. Im Benutzermenü unter „Einstellungen“ bei „Dr. Assistant“ den Anbieter und das Modell wählen. Vor dem Wechsel bestätigst du, an wen die Gesundheitsdaten gehen. Das gilt für alle Konten, und unter dem Chat steht für alle, wer die Daten bekommt.

| Anbieter | Eintrag in der `.env` | Was mit den Daten geschieht |
|---|---|---|
| ChatGPT | `OPENAI_API_KEY` aus der [OpenAI-Plattform](https://platform.openai.com/api-keys) | Kein Training, [bis zu 30 Tage gespeichert](https://developers.openai.com/api/docs/guides/your-data) |
| Gemini | `GEMINI_API_KEY` aus [Google AI Studio](https://aistudio.google.com/apikey), mit Bezahlkonto | [55 Tage gespeichert](https://ai.google.dev/gemini-api/docs/usage-policies). Die [Bedingungen](https://ai.google.dev/gemini-api/terms) verbieten medizinische Beratung und verlangen in der Schweiz und der EU den bezahlten Zugang, wenn andere das Portal mitbenutzen |
| Mistral | `MISTRAL_API_KEY` aus der [Mistral-Konsole](https://console.mistral.ai/) | Rechenzentren in EU und EFTA, 30 Tage gespeichert. [Training im Konto abschalten](https://help.mistral.ai/en/articles/455207-can-i-opt-out-of-my-input-or-output-data-being-used-for-training) |
| Ollama | `OLLAMA_URL=http://host.docker.internal:11434` | Bleibt auf deinem Rechner |

- **Ollama einrichten:** [Ollama](https://ollama.com/download) auf dem Rechner installieren, auf dem Docker läuft, und ein Modell laden, zum Beispiel `ollama pull gemma4`. Unter Linux muss Ollama zusätzlich auf der Docker-Adresse hören (`OLLAMA_HOST`), nie offen im Internet. Cloud-Modelle von Ollama bietet das Portal nicht an, und `OLLAMA_URL` nimmt nur Adressen im eigenen Netz an.
- **Dauer:** Ohne starke Grafikkarte dauert eine lokale Antwort Minuten. Nach knapp fünf Minuten bricht das Portal ab, dann hilft ein kleineres Modell.
- **Kosten:** Sie zählen zu den KI-Kosten und zur Monatsgrenze. Die lokale KI kostet nichts und läuft auch nach erreichter Grenze weiter.
- **Kein stiller Wechsel:** Antwortet der gewählte Anbieter nicht, erscheint eine Meldung. Die Frage geht nie ersatzweise an einen anderen.

## Mit Passkey anmelden

Oben rechts im Benutzermenü unter „Passkeys“ lässt sich die Anmeldung per Fingerabdruck, Gesicht oder Geräte-PIN einrichten. Danach zeigt die Anmeldeseite den Knopf „Mit Passkey anmelden“.

- Das Passwort gilt immer weiter, der Passkey ist der bequemere zweite Weg. Fehlt ein Gerät, meldest du dich mit dem Passwort an und entfernst den Passkey.
- Einrichten verlangt das Passwort. In der Datenbank liegt nur der öffentliche Schlüssel.
- Ein Passkey gilt für eine Adresse. Unter `localhost` eingerichtet, gilt er nicht auf einem Server. Dort braucht es https und einen neuen Passkey. Mit einer IP-Adresse gehen Passkeys nicht.
- Ein geändertes Passwort lässt Passkeys bestehen. Setzt ein Admin das Passwort eines Kontos zurück, werden dessen Passkeys entfernt.

## Zusammenfassung freigeben

In der Karte „Arzttermin“ auf der Übersicht erstellt „Freigeben“ einen Link auf die Arzt-Zusammenfassung, zum Beispiel für die Praxis. Die Person braucht dafür kein Konto.

- **Nur lesend und begrenzt:** Der Link zeigt ausschliesslich die gewählten Abschnitte. Alles andere verlässt den Server nicht.
- **Befristet:** 1 bis 30 Tage, danach ist der Link ungültig.
- **Widerrufbar:** „Widerrufen“ gilt sofort. Die Liste zeigt, wie oft und wann zuletzt ein Link geöffnet wurde.

Wer den Link hat, kann ihn öffnen. Der Schlüssel darin wird nur einmal angezeigt, die Datenbank kennt nur seinen Hash. Der Link funktioniert nur dort, wo das Portal erreichbar ist. Läuft es nur auf dem eigenen Rechner oder im VPN, bleibt für die Praxis der Ausdruck oder das PDF. Nach dem Wiederherstellen eines älteren Backups können inzwischen widerrufene Links wieder gelten, bis sie ablaufen. Die Liste danach bitte prüfen.

## Bericht an eine Praxis senden

In der Karte „Arzttermin“ auf der Übersicht öffnet „An Praxis senden“ den Versand:

1. Praxis mit Name und E-Mail-Adresse einmal speichern und auswählen.
2. Abschnitte der Zusammenfassung ankreuzen, auf Wunsch auch Originalbefunde.
3. „PDF mit Passwort erstellen“. Das Portal zeigt das Passwort, den Empfänger und den Text. Das PDF lässt sich vorher öffnen.
4. Erst „Jetzt an … senden“ verschickt die E-Mail, genau einmal und genau mit diesem PDF.

Das PDF ist mit AES-256 verschlüsselt. Ältere PDF-Programme können das nicht öffnen, aktuelle Versionen von Adobe Reader und die Browser schon. Das Passwort steht nicht in der E-Mail und wird nicht gespeichert. Teile es der Praxis am Telefon oder vor Ort mit. Betreff und Text der E-Mail sind nicht geschützt, dort gehören keine Gesundheitsangaben hinein.

**Gmail einrichten:** Der Versand nutzt denselben Google-Zugang wie der [Import aus Gmail](#befunde-aus-gmail-importieren) (Schritte dort unter 1), aber eine eigene Erlaubnis nur zum Senden. Lesezugriff ist dafür nicht nötig. Ohne Gmail speicherst du das PDF mit Passwort und verschickst es selbst.

Jeder Versand steht mit Praxis und Uhrzeit unter „Akte“, „Änderungen“.

## Backup

Das Backup läuft automatisch als eigener Dienst neben dem Portal. Er sichert Datenbank und Scans alle 24 Stunden, ohne das Portal anzuhalten. War der Rechner aus, holt er das Backup nach dem nächsten Start nach. Aufbewahrt werden 14 tägliche und 8 wöchentliche Stände.

Einmal pro Woche holt der Dienst das letzte Backup probeweise zurück und prüft, ob die Datenbank in Ordnung ist und sich jeder Scan entschlüsseln lässt. Schlägt etwas fehl oder ist das letzte Backup älter als drei Tage, steht das im Portal bei den Erinnerungen. Ist Telegram eingerichtet, kommt bei einem Fehler auch dort ein Hinweis.

**Einrichten**

1. In der `.env` ein `RESTIC_PASSWORD` eintragen, am besten ein langes, zufälliges. Damit wird das Backup verschlüsselt.
2. `BACKUP_DIR` auf einen Ordner setzen, unter Windows mit Schrägstrichen: `BACKUP_DIR=D:/Gesundheitsportal-Backup`. Ohne Eintrag ist es der Ordner `backup` im Projekt.
3. Starten: `docker compose up -d --build`. Das erste Backup folgt nach wenigen Sekunden.

Mit `docker compose logs backup` siehst du, ob es geklappt hat. Dort steht dann «Backup erstellt.» und «Geprüft: Datenbank in Ordnung».

> **Zwei Schlüssel ausserhalb des Rechners aufbewahren,** zum Beispiel im Passwort-Manager. Ohne `RESTIC_PASSWORD` lässt sich das Backup gar nicht öffnen. Ohne `APP_ENCRYPTION_KEY` bekommst du zwar die Werte zurück, aber die Scans sind nicht lesbar. Die `.env` selbst ist nicht im Backup enthalten.

**Wohin mit dem Backup?** Ein Ordner auf derselben Festplatte hilft nicht, wenn die Festplatte kaputtgeht. Besser ist ein externes Laufwerk oder ein Ordner, den OneDrive oder ein ähnlicher Dienst abgleicht. Der Inhalt ist verschlüsselt. Für einen S3-Speicher trägst du statt `BACKUP_DIR` die Adresse als `RESTIC_REPOSITORY` ein, dazu `AWS_ACCESS_KEY_ID` und `AWS_SECRET_ACCESS_KEY`. Nach einem Wechsel des Ziels beginnt dort ein neues Backup, das alte bleibt liegen.

Auf einem Linux-Server muss der Zielordner dem Benutzer des Containers gehören, zum Beispiel: `mkdir -p backup && sudo chown 1000:1000 backup`.

**Von Hand auslösen**

```bash
docker compose exec backup node src/backup.js jetzt     # sofort sichern und prüfen
docker compose exec backup node src/backup.js pruefen   # letztes Backup nur prüfen
docker compose exec backup node src/backup.js liste     # vorhandene Stände anzeigen
```

**Wiederherstellen**

Auf einem neuen Rechner zuerst das Projekt holen, die `.env` mit denselben Schlüsseln anlegen und `BACKUP_DIR` auf den Ordner mit dem Backup setzen. Dann:

```bash
docker compose stop
docker compose run --rm backup wiederherstellen
docker compose up -d
```

Ohne weitere Angabe kommt der neueste Stand zurück, für einen älteren hängst du die Kennung aus der Liste an. Es gilt wieder das Portal-Passwort von damals. Der Befehl prüft das Backup, bevor er etwas ersetzt. Sind einzelne Scans nicht lesbar, bricht er ab. Mit `--trotzdem` holt er die übrigen Daten dennoch zurück.

Die bisherigen Daten bleiben im Datenverzeichnis unter `vor-wiederherstellung-…` liegen. Ist alles in Ordnung, löschst du sie so:

```bash
docker compose exec portal sh -c "rm -r /data/vor-wiederherstellung-*"
```

## Termine und Kalender

In der Karte «Erinnerungen und Termine» auf der Übersicht trägst du Termine ein. Eine Kontrolle aus einem Arztbericht legst du mit dem Stift auf einen festen Tag.

«Kalender» lädt den Termin als Datei `Termin.ics` herunter. Das Portal braucht dafür keinen Zugang zu deinem Kalender:

- **Outlook und Apple Kalender:** Datei öffnen und den Termin speichern.
- **Google Kalender:** am Rechner [calendar.google.com](https://calendar.google.com) öffnen, dann Einstellungen, «Importieren & Exportieren», Datei auswählen.

Die Datei enthält Bezeichnung und Notiz, sie stehen danach auch bei deinem Kalender-Anbieter. Die Erinnerung am Vortag ist in der Datei enthalten, nicht jeder Kalender übernimmt sie. Änderungen im Portal kommen nicht von selbst im Kalender an: alten Eintrag löschen, Datei neu laden.

## Hinweise über Telegram

Freiwillig. Ohne Telegram funktioniert alles andere genauso, die Erinnerungen stehen dann nur im Portal. Mit Telegram bekommst du eine Nachricht

- bei neuen Werten ausserhalb des Referenzbereichs, eine pro Befund oder Eingabe,
- am Tag vor einem Termin oder einer Kontrolle, ab 8 Uhr,
- einmal pro Woche ab Sonntag, 8 Uhr, wenn der Wochenrückblick bereit ist,
- wenn das Backup fehlschlägt.

Bei Terminen stehen Tag und Uhrzeit darin, aber nie Werte, Bezeichnungen, Notizen oder Diagnosen. War der Rechner aus, holt das Portal Termin- und Wochenhinweise nach dem Start nach, solange sie noch aktuell sind.

**Einrichten**

1. In Telegram [@BotFather](https://t.me/BotFather) öffnen, `/newbot` schicken und einen Namen vergeben. Du bekommst einen Token wie `123456:ABC…`.
2. Den neuen Bot öffnen, auf «Starten» tippen und ihm irgendeine Nachricht schicken. Vorher darf er dir nicht schreiben.
3. Im Browser `https://api.telegram.org/bot<TOKEN>/getUpdates` öffnen, mit deinem Token statt `<TOKEN>`. Die Zahl hinter `"chat":{"id":` ist deine Chat-ID.
4. Beides in die `.env` eintragen und neu starten:

   ```
   TELEGRAM_BOT_TOKEN=123456:ABC…
   TELEGRAM_CHAT_ID=987654321
   ```

   ```powershell
   docker compose up -d
   ```

5. Im Portal bei «Erinnerungen und Termine» auf «Hinweise über Telegram» klicken und eine Testnachricht senden. Klappt etwas nicht, steht dort der Grund.

Der Token ist wie ein Passwort: Wer ihn hat, kann im Namen des Bots schreiben.

## Apple-Health-Daten importieren

1. Auf dem iPhone die Health-App öffnen, oben rechts auf das Profilbild tippen und «Alle Gesundheitsdaten exportieren» wählen. Das kann einige Minuten dauern.
2. Die Zip-Datei auf den Rechner übertragen, zum Beispiel über iCloud Drive.
3. Im Portal unter «Hinzufügen» auf «Apple Health» tippen, die Datei auswählen und importieren.

Für neue Daten wiederholst du das. Bereits vorhandene Tage werden aktualisiert, nichts wird doppelt gezählt. So entstehen die Tageswerte:

| Wert | Berechnung |
| --- | --- |
| Ruhepuls, HRV, Gewicht, VO₂max | Mittel aller Messungen des Tages |
| Schritte, aktive Energie, Trainingsminuten | Tagessumme. Pro Stunde zählt nur das Gerät mit dem höchsten Wert, damit iPhone und Watch nicht doppelt zählen. Kleine Abweichungen zur Health-App sind möglich. |
| Energie, Eiweiss, Kohlenhydrate, Zucker, Ballaststoffe, Fett (Ernährung) | Tagessumme aller Einträge. Schreiben mehrere Ernährungs-Apps in Apple Health, zählt pro Tag und Nährwert nur die mit der höchsten Summe. Tage ohne Eintrag fehlen, sie zählen nicht als 0. |
| Schlaf | Geschlafene Stunden von 18 bis 18 Uhr, dem Tag des Aufwachens zugeordnet. Zeit im Bett und Wachphasen zählen nicht. Pro Nacht zählt eine Quelle, bevorzugt die mit Schlafphasen. |

Die Export-Datei wird nach dem Einlesen gelöscht, gespeichert werden nur die Tageswerte. Enthält der Export Grösse, Geburtsdatum, Geschlecht oder Blutgruppe und weichen sie vom Profil ab, schlägt das Portal sie nach dem Import vor und übernimmt nur, was du ankreuzt. Ein Profilbild steht nicht in der Export-Datei, du lädst es unter «Profil» selbst hoch. Fragst du den Dr. Assistant, gehen davon Durchschnitte der letzten 60 Tage und Zusammenhänge mit Laborwerten an die Anthropic-API. Ernährungswerte, VO₂max und Trainingsminuten gehen dabei nicht mit, auch nicht bei den Empfehlungen. Nur wenn du bei einem dieser Werte selbst auf «Meine Messungen erklären» klickst, gehen dessen Monatsmittel hinaus.

### Ernährung aus Yazio

Yazio schreibt Energie und Nährstoffe in Apple Health, wenn du es erlaubst: auf dem iPhone unter Einstellungen, Apps, Health, Datenzugriff & Geräte, Yazio alle Schalter einschalten ([Anleitung von Yazio](https://help.yazio.com/hc/en-us/articles/360018833998-YAZIO-and-Apple-Health)). Danach sind die Werte im Export der Health-App enthalten und kommen mit demselben Upload ins Portal. Trägst du an einem Tag nur einen Teil der Mahlzeiten ein, ist die Tagessumme zu tief, das kann das Portal nicht erkennen.

### Automatisch vom iPhone

Dafür muss das Portal auf einem Server laufen, den das iPhone über Tailscale erreicht. Auf dem iPhone braucht es Tailscale und die App [Health Auto Export](https://help.healthyapps.dev/en/health-auto-export/automations/rest-api/), deren Automationen kostenpflichtig sind. Dieser Weg ist mit nachgestellten Daten nach der Anleitung der App getestet, noch nicht mit einem echten iPhone.

1. Schlüssel erzeugen mit `openssl rand -hex 32`, in der `.env` als `IMPORT_TOKEN` eintragen und mit `docker compose up -d` neu starten.
2. In Health Auto Export eine Automation vom Typ «REST API» anlegen:

| Einstellung | Wert |
| --- | --- |
| URL | `https://<Adresse aus tailscale serve status>/api/import/apple`, ohne https `http://<BIND_ADDRESS>:<PORT>/api/import/apple` |
| HTTP Headers | Name `Authorization`, Wert `Bearer <IMPORT_TOKEN>` |
| Data Type, Format | Health Metrics, JSON |
| Summarize Data, Time Grouping | ein, Day |
| Date Range | Default (gestern und heute). «Since Last Sync» lehnt das Portal ab, weil damit halbe Tage ganze überschreiben würden. |
| Health Metrics | Sleep Analysis, Resting Heart Rate, Heart Rate Variability (SDNN), Step Count, Weight & Body Mass, Active Energy, VO2 Max, Apple Exercise Time, Dietary Energy, Protein, Carbohydrates, Dietary Sugar, Fiber, Total Fat |

3. Einmal von Hand auslösen. Unter «Hinzufügen», «Apple Health» steht danach, wann zuletzt Daten ankamen.

iOS lässt die App nur bei entsperrtem iPhone auf die Gesundheitsdaten zugreifen, der Zeitpunkt schwankt deshalb. Frühere Tage holst du einmal mit dem Datei-Upload nach. Der Schlüssel kann nur Tageswerte schreiben, nichts lesen. Zum Sperren `IMPORT_TOKEN` leeren und neu starten.

### Wie die Zusammenhänge berechnet werden

Die Karte «Zusammenhänge» (Bereich «Werte») rechnet nur auf dem eigenen Server, dafür geht nichts an die Anthropic-API.

- Zeitraum sind die letzten 12 Monate mit Daten. Der letzte Tag zählt nicht, weil er beim Export meist noch nicht zu Ende ist.
- Verglichen wird, wie stark ein Tag vom Mittel der 29 Tage rundherum abweicht. So gelten zwei langsame Veränderungen, etwa über die Jahreszeit, nicht als Zusammenhang.
- Geprüft werden der gleiche Tag und der Folgetag, ab 30 gemeinsamen Tagen (Rangkorrelation nach Spearman).
- Ernährungswerte werden mit Schlaf, Bewegung, Gewicht, Ruhepuls und HRV verglichen, aber nicht untereinander: Wer mehr isst, nimmt von allem mehr auf.
- Weil viele Vergleiche leicht Zufallstreffer liefern, ist die Schwelle verschärft (Holm, 5 %), je einmal über alle Vergleiche mit und ohne Ernährung. Angezeigt wird nur, was diese Schwelle schafft.
- Belastbarkeit «hoch» heisst: mindestens 90 Tage, Schwelle 1 % und gleiche Richtung in beiden Hälften des Zeitraums. Sonst steht «mittel».
- Der genannte Unterschied vergleicht das Drittel der Tage mit den höchsten Werten mit dem Drittel mit den tiefsten.
- Zu jedem r steht der 95-%-Bereich. Er zeigt, wie unsicher der Wert ist, und wird breiter, wenn es wenige Tage sind oder sich aufeinanderfolgende Tage ähneln.
- Laborwerte werden mit dem Apple-Mittel der Woche davor verglichen, ab 5 Messungen.

Ein Zusammenhang ist keine Ursache. Wochenende, Krankheit oder Stress können hinter beiden Werten stecken.

### Wie «Vorher und nachher» rechnet

Die Karte (Bereich «Longevity») rechnet nur auf dem eigenen Server, dafür geht nichts an die Anthropic-API. Der Zeitraum ist wählbar (30 Tage bis 1 Jahr) und auf beiden Seiten gleich lang.

- Schlaf und Gewicht: Durchschnitt je Seite, mehrere Werte am selben Tag zählen als ein Tag. Der gewählte Tag selbst zählt nicht. Nötig sind je Seite 7 Nächte oder 3 Tage mit Gewicht, sonst steht dort, was fehlt.
- Ist der Zeitraum danach noch nicht vorbei, wird für Schlaf und Gewicht auch der davor entsprechend kürzer.
- Die übliche Abweichung einzelner Tage ist die Standardabweichung der Tageswerte um den Durchschnitt ihrer Seite.
- Laborwerte: letzte Messung davor gegen letzte Messung danach, jeweils mit Datum. Eine Blutentnahme am gewählten Tag gilt als davor. Ungenaue Werte wie «< 0,6» und widersprüchliche Ergebnisse vom selben Tag ergeben keinen Unterschied.

Ein Unterschied beweist keine Ursache und ist keine ärztliche Beurteilung.

## Befunde aus Gmail importieren

Für den Import liest das Portal dein Postfach nur, es kann damit nichts senden, ändern oder löschen. Dafür brauchst du einmalig einen eigenen Zugang bei Google.

**1. Zugang bei Google anlegen**

1. Im Portal auf der Seite «Hinzufügen» auf «Aus Gmail» klicken. Das Fenster offen lassen, dort steht die Adresse für Schritt 4.
2. Den [persönlichen Modus](https://console.cloud.google.com/auth/overview/personal?clientType=web) öffnen und mit dem Google-Konto anmelden, in dem die Befunde liegen. Nur dieses Konto kann sich später verbinden.
3. Ein neues Projekt anlegen. Ein Projekt, das schon auf «Extern» oder «Intern» steht, lässt sich nicht umstellen.
4. Anwendungstyp «Webanwendung» wählen, den Haken für KI-Agenten entfernen und als autorisierte Weiterleitungs-URI die Adresse aus dem Portal eintragen, zum Beispiel `http://localhost:3001/gmail`. Sie muss genau übereinstimmen.
5. Client-ID und Clientschlüssel ins Portal kopieren und speichern. Google zeigt den Schlüssel nur einmal.
6. Im selben Projekt die [Gmail-API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) aktivieren.

**2. Verbinden und importieren**

«Mit Google verbinden» klicken und den Lesezugriff erlauben. Danach erscheint die Liste der gefundenen Anhänge. Ankreuzen, importieren und die Werte wie beim Hochladen prüfen. Fehlt ein Befund, hilft der Name des Labors oder der Praxis als Suchbegriff.

**Gut zu wissen**

- Google kennt keinen Lesezugriff nur für Befunde, die Erlaubnis gilt für das ganze Postfach. Das Portal fragt nur Absender, Betreff, Datum und Anhänge der Treffer ab, nicht den Mailtext.
- Clientschlüssel und Anmeldung liegen mit dem `APP_ENCRYPTION_KEY` verschlüsselt in der Datenbank.
- «Trennen» löscht die Anmeldung im Portal und widerruft sie bei Google. Nach einer Änderung des Google-Passworts oder sechs Monaten ohne Nutzung musst du neu verbinden.
- Der persönliche Modus hat keine Ablauffrist. Bei einem Projekt vom Typ «Extern» im Testmodus endet die Anmeldung nach sieben Tagen.

**Portal auf einem Server:** Google erlaubt die Anmeldung nur über `https` oder `localhost`, nicht über die Tailscale-IP. Mit Tailscale Serve öffnest du das Portal über die https-Adresse und trägst bei Google genau diese mit `/gmail` am Ende ein. Ohne https, oder falls Google die Adresse ablehnt, reicht zum Verbinden einmal ein SSH-Tunnel vom eigenen Rechner, danach geht der Import von jedem Gerät:

```bash
ssh -L 3001:<BIND_ADDRESS>:<PORT> <benutzer>@<server>
```

Dann `http://localhost:3001` öffnen und verbinden. Port 3001 muss dafür auf dem Rechner frei sein.

## Lokal ausprobieren

### Mit Docker Desktop unter Windows

Voraussetzung sind [Docker Desktop](https://www.docker.com/products/docker-desktop/) und [Git](https://git-scm.com/downloads/win). Docker Desktop muss laufen, die Befehle gehören in die PowerShell:

```powershell
git clone https://github.com/schmeckm/gesundheitsportal.git
cd gesundheitsportal
Copy-Item .env.example .env
docker run --rm node:22-alpine node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
notepad .env
```

Der vorletzte Befehl gibt den Schlüssel für `APP_ENCRYPTION_KEY` aus. Trage ihn in die `.env` ein, dazu `APP_USER`, `APP_PASSWORD` (mindestens 10 Zeichen) und `ANTHROPIC_API_KEY`. Für das automatische Backup kommen `RESTIC_PASSWORD` und `BACKUP_DIR` dazu, siehe [Backup](#backup). `BIND_ADDRESS` bleibt auf `127.0.0.1`. Danach starten:

```powershell
docker compose up -d --build
```

Im Browser `http://localhost:3000` öffnen. Spätere Versionen holst du mit einem Befehl, siehe [Aktualisieren unter Windows](#aktualisieren-unter-windows). Mit `docker compose down` hältst du das Portal an, die Daten bleiben erhalten.

**Port 3000 ist schon belegt?** Trage in der `.env` einen anderen Port ein, zum Beispiel `PORT=3001`, und starte noch einmal mit `docker compose up -d`. Das Portal ist dann unter `http://localhost:3001` erreichbar. Welches Programm den Port belegt, zeigt dieser Befehl:

```powershell
Get-Process -Id (Get-NetTCPConnection -LocalPort 3000 -State Listen).OwningProcess
```

### Aktualisieren unter Windows

Docker Desktop starten, dann in der PowerShell im Projektordner:

```powershell
.\update.cmd
```

Der Befehl holt die neue Version, baut sie und macht ein Backup. Erst wenn das Backup geprüft ist, stellt er um. So lange läuft das bisherige Portal weiter. Klappt das Bauen oder das Backup nicht, bleibt alles, wie es war. Startet die neue Version nicht, holt er die bisherige und die Daten aus dem Backup von selbst zurück.

Fehlen `RESTIC_PASSWORD` oder `BACKUP_DIR` in der `.env`, fragt er nach dem Ordner, erzeugt das Passwort und trägt beides ein. Er übernimmt auch den Port, unter dem das Portal bisher lief.

**Beim allerersten Mal** ist der Befehl noch nicht im Ordner. Hol ihn vorher so, am laufenden Portal ändert das nichts:

```powershell
git switch main
git pull
.\update.cmd
```

Welche Version läuft und was neu ist, steht im Benutzermenü unter «Version».

### Ohne Docker

```bash
npm ci
cd client && npm ci && npm run build && cd ..
cp .env.example .env   # Werte eintragen, APP_ENCRYPTION_KEY nicht vergessen
npm start
```

Dafür braucht es Node 22.9 oder neuer. Die Daten liegen dann im Ordner `data`. Im Browser `http://localhost:3000` öffnen.

## Entwicklung

```bash
npm test                        # Tests des Servers (der Backup-Test braucht restic auf dem Rechner)
cd client && npm test           # Tests der Oberfläche
cd client && npm run dev        # Oberfläche mit automatischem Neuladen
```

Bei jeder Änderung laufen diese Tests auf GitHub, dazu der Docker-Build mit Start und Backup (`.github/workflows/tests.yml`). Ändern sich Datenbank, Backup, Docker oder das Update-Skript, wird zusätzlich ein Update von einer alten Version durchgespielt (`test/docker/update-test.sh`) und das Skript unter Windows PowerShell geprüft. Änderungen nur an Anleitungen und Bildern starten nichts, das spart Actions-Minuten.

**Neue Funktion?** Eine Zeile in den obersten Eintrag von `src/changes.json`, sie erscheint im Portal unter «Version». Ist der Eintrag nicht von heute, oben einen neuen mit der nächsten Nummer anlegen.

Für `npm run dev` muss der Server parallel auf Port 3000 laufen.

| Ordner | Inhalt |
| --- | --- |
| `src/` | Server: API, Datenbank, Befund-Erkennung, Auswertung |
| `client/` | Oberfläche (React) |
| `public/` | Druckbare Chronologie |
| `test/` | Automatische Tests |
| `docs/` | Bilder für diese Anleitung |

Jede Zeile mit persönlichen Daten gehört einer Person. Lesen geht wie gewohnt (`FROM measurements`), die Datenbankschicht zeigt dabei nur die Daten der angemeldeten Person. Zum Schreiben `main.<tabelle>` und `person_id = person()` angeben. Die Regeln stehen in `src/db.js`, `test/persons.test.js` ruft jeden API-Weg mit fremden Kennungen auf.

Echte Befunde, Datenbanken und Zugangsdaten gehören weder in Commits noch in Tickets oder Screenshots. Für Tests nur erfundene Werte verwenden.

## Hinweise zu Sicherheit und Datenschutz

- Mit `BIND_ADDRESS=127.0.0.1` und Tailscale Serve (oder der Tailscale-Adresse als `BIND_ADDRESS`) ist das Portal nur im VPN erreichbar, es ist kein Port ins offene Internet geöffnet. Auf eine Firewall wie ufw allein nicht verlassen: [Docker umgeht deren Regeln](https://docs.docker.com/engine/install/ubuntu/) für veröffentlichte Ports.
- Die Anmeldung ist nach fünf Fehlversuchen für 15 Minuten gesperrt. Passwörter werden nur als bcrypt-Hash gespeichert.
- Die Datenbank (SQLite) liegt unverschlüsselt im Volume. Die Scans sind mit AES-256-GCM verschlüsselt. Für eine verschlüsselte Datenbank wäre SQLCipher der nächste Schritt.
- Befunde und Fragen an den Dr. Assistant gehen zur Auswertung an die Anthropic-API, Fragen auf Wunsch an einen [anderen Anbieter oder an eine lokale KI](#anderer-ki-anbieter-für-den-dr-assistant). Das geschieht nur, wenn die Person [zugestimmt hat](#nutzungshinweis-datenschutz-und-zustimmung-zur-ki).
- Bei jeder Frage an den Dr. Assistant gehen auch Datum, Art, Zusammenfassung und Auffälligkeiten der neuesten 20 geprüften Arztberichte mit, ohne Name der Praxis. Freitext kann trotzdem Persönliches enthalten. Unter dem Chat steht, welche Berichte das sind.
- Der Knopf „Meine Messungen erklären“ schickt nur die Messungen des ausgewählten Werts an die Anthropic-API, mit Datum und Referenzbereich, aber ohne Labor und Praxis. Ohne Klick geht nichts hinaus.
- Das Profilbild wird im Browser verkleinert, dabei fallen Aufnahmeort und Kameradaten weg. Es liegt verschlüsselt in der Datenbank, nur das eigene Konto sieht es. Bild, Geburtsdatum, Geschlecht und Blutgruppe gehen nicht an die Anthropic-API.
- Ein hochgeladener Impfausweis geht wie ein Befund zur Erkennung an die Anthropic-API. Der Impfpass und der Vorsorge-Plan selbst gehen nicht an den Dr. Assistant.
- Der Gmail-Import ist freiwillig. Ohne Verbindung hat das Portal keinen Zugriff auf dein Postfach.
- Der Versand an eine Praxis braucht eine eigene Erlaubnis bei Google und verschickt nur, was du einzeln bestätigst. Das PDF ist verschlüsselt, Empfänger, Betreff und Text sind es nicht.
- Der automatische Apple-Import hat einen eigenen Schlüssel statt der Anmeldung. Er wird in konstanter Zeit verglichen und nirgends protokolliert.
- Telegram ist freiwillig. Die Nachrichten liegen auf Servern von Telegram und nennen deshalb weder Werte noch Bezeichnungen, bei Terminen nur Tag und Uhrzeit.
- Die `.env` gehört nie ins Git-Repository.
- Der Knopf „Empfehlungen erstellen“ schickt die eingetragenen Diagnosen, den letzten Stand aller Laborwerte und die Apple-Health-Durchschnitte der letzten 30 Tage an die Anthropic-API. Die vollständige Liste steht vor dem Klick im Portal. Medikamente, Check-ins, Labor und Praxis gehen dabei nicht mit. Gespeichert wird nur die letzte Fassung.
- Die Erklärtexte zu Laborwerten sind Entwürfe und müssen von einer Ärztin oder einem Arzt gegengelesen werden.
- Die Hinweise im Portal sind Forschungskennzahlen und Anhaltspunkte, keine Diagnose.

## Status

Der zusammengeführte Stand steht in [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md). Einfache Installation: [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md). Handy: [docs/MOBILE.md](docs/MOBILE.md).

- Im Einsatz: lokal unter Windows mit Docker Desktop, samt Dr. Assistant über die Anthropic-API.
- Lokal getestet: Anmeldung, Befund-Erfassung, Einnahmen, Check-in, Zeitachse, Chronologie, Abmelden.
- Mit Testdaten geprüft: automatisches Backup, Prüfung und Wiederherstellung.
- Mit Docker und Testdaten geprüft: Build, Start, Backup und Update von einer alten Version, samt Rückweg.
- Noch nicht getestet: ein S3-Speicher als Backup-Ziel.
- Noch nicht getestet: Installation auf einem echten Server mit Tailscale Serve, Erkennung mit einem echten Befund über die Anthropic-API, Telegram, Gmail-Import und Versand an eine Praxis mit einem echten Google-Konto, Apple-Health-Import mit einem echten Export oder automatisch vom iPhone (alles bisher nur mit erfundenen Daten).

## Nächste Schritte

- Erklärtexte ärztlich gegenlesen lassen, danach Texte für Ferritin, Vitamin D und B12
- SPINA-GT und SPINA-GD, nach Prüfung der Quelle
- Automatischen Apple-Import mit einem echten iPhone ausprobieren, sobald das Portal auf einem Server läuft

## Lizenz

Dieses Projekt steht unter der [MIT-Lizenz](LICENSE). Du darfst den Code nutzen, ändern und weitergeben, auch kommerziell, solange der Copyright-Hinweis und der Lizenztext erhalten bleiben. Die Software kommt ohne Gewähr.

Die verwendeten Pakete behalten ihre eigenen Lizenzen. Die wichtigsten:

| Paket | Lizenz |
| --- | --- |
| Express, multer, better-sqlite3, yauzl, compression, unpdf, pdf-lib, SimpleWebAuthn | MIT |
| bcryptjs | BSD-3-Clause |
| React, Chart.js, react-chartjs-2, marked | MIT |
| pdfjs-dist | Apache-2.0 |
| lucide-react (Symbole) | ISC |
| DejaVu-Schrift in den PDFs | [eigene freie Lizenz](src/fonts/LICENSE-DejaVu.txt) |

Die vollständige Liste steht in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md). Docker, Tailscale, restic, Telegram, Ollama und die KI-Anbieter sind eigenständige Produkte und Dienste mit eigenen Bedingungen und nicht Teil dieses Projekts.
