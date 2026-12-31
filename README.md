# Gesundheitsportal

[![Lizenz: MIT](https://img.shields.io/badge/Lizenz-MIT-14b8a6.svg)](LICENSE)
![Node.js 22.9+](https://img.shields.io/badge/Node.js-22.9%2B-339933.svg)
![Status: in Entwicklung](https://img.shields.io/badge/Status-in%20Entwicklung-f59e0b.svg)

Ein persönliches, selbst gehostetes Gesundheitsportal für eine Person. Befunde hochladen, Laborwerte als Verlauf sehen, Medikamente und Check-ins erfassen und den Dr. Assistant fragen.

> **Kein Medizinprodukt.** Das Portal stellt keine Diagnosen und ersetzt keine ärztliche Beratung. Automatisch erkannte Werte können falsch sein und müssen mit dem Originalbefund verglichen werden.

![Körperansicht im Portal](docs/koerper.png)

*Die Körperansicht aus dem Portal. Die Zeichnung ist selbst gemacht, keine lizenzierte Anatomie-Vorlage.*

## Inhalt

- [Was das Portal kann](#was-das-portal-kann)
- [Technik](#technik)
- [Vorbereitung](#vorbereitung)
- [Installation auf dem Server](#installation-auf-dem-server)
- [Backup](#backup)
- [Apple-Health-Daten importieren](#apple-health-daten-importieren)
- [Befunde aus Gmail importieren](#befunde-aus-gmail-importieren)
- [Lokal ausprobieren](#lokal-ausprobieren)
  - [Mit Docker Desktop unter Windows](#mit-docker-desktop-unter-windows)
  - [Ohne Docker](#ohne-docker)
- [Entwicklung](#entwicklung)
- [Hinweise zu Sicherheit und Datenschutz](#hinweise-zu-sicherheit-und-datenschutz)
- [Status](#status)
- [Nächste Schritte](#nächste-schritte)
- [Lizenz](#lizenz)

## Was das Portal kann

- Einen oder mehrere Befunde (PDF, JPG, PNG) auf einmal hochladen. Werte, Referenzbereiche und Datum werden automatisch erkannt.
- Befunde aus Gmail holen: Das Portal sucht passende Anhänge, importiert wird nur, was du ankreuzt.
- Erkannte Werte neben dem Original prüfen, korrigieren, streichen oder ergänzen. Erst nach der Bestätigung zählen sie im Verlauf, in Auswertungen und beim Dr. Assistant.
- Dieselbe Datei wird nur einmal eingelesen, das spart Guthaben. Ist derselbe Befund als anderes Foto dabei, markiert die Prüfansicht die schon vorhandenen Werte.
- Befunde einzeln oder gesammelt löschen, samt Scan und erkannten Werten, oder nur einzelne falsch erkannte Werte. Bereits angelegte Backups enthalten sie weiterhin.
- Verlauf aller Werte auf gemeinsamer Zeitachse, mit dem Referenzbereich des jeweiligen Befunds und Medikamentenwechseln.
- Export der Apple-Health-App hochladen: Schlaf, Ruhepuls, HRV, Schritte, Gewicht und aktive Energie als Tageswerte.
- Medikamente und Einnahmezeiten erfassen.
- Täglicher Check-in mit Körperkarte und Notiz.
- Zeitachse aller Ereignisse und eine druckbare Chronologie für Arzttermine.
- Dr. Assistant, der Fragen zu den eigenen Daten beantwortet.

## Technik

| Bereich | Eingesetzt |
| --- | --- |
| Server | Node.js, Express |
| Datenbank | SQLite (better-sqlite3) |
| Oberfläche | React, Chart.js, gebaut mit Vite |
| Befund-Erkennung und Dr. Assistant | Anthropic-API |
| Betrieb | Docker Compose, Zugriff über Tailscale |
| Backup | restic |

## Vorbereitung

Du brauchst:

- einen Hetzner-Server mit Ubuntu (oder einem anderen Linux mit Docker)
- ein Tailscale-Konto, Tailscale auf dem Server und auf deinen Geräten
- einen Anthropic-API-Schlüssel für die Befund-Erkennung und den Dr. Assistant
- optional: einen Telegram-Bot für Wochenhinweise und ein restic-Repository für Backups

## Installation auf dem Server

Die Schritte gehen auf einem frischen Ubuntu-Server in dieser Reihenfolge.

**1. Docker installieren**

```bash
curl -fsSL https://get.docker.com | sh
```

**2. Tailscale installieren und anmelden**

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
```

Danach hat der Server eine Adresse im Tailscale-Netz (`tailscale ip -4`). Diese Adresse brauchst du in Schritt 4.

**3. Projekt holen**

```bash
git clone https://github.com/schmeckm/gesundheitsportal.git
cd gesundheitsportal
```

Ist das Repository privat, verlangt Git dabei eine Anmeldung mit einem GitHub-Konto, das Zugriff hat.

**4. Einstellungen ausfüllen**

```bash
cp .env.example .env
openssl rand -base64 32   # Ausgabe in APP_ENCRYPTION_KEY eintragen
nano .env
```

Wichtige Werte:

- `APP_USER` und `APP_PASSWORD`: legen beim ersten Start den Benutzer an. Danach gelten sie nicht mehr, das Passwort änderst du im Portal oben rechts im Benutzermenü.
- `APP_ENCRYPTION_KEY`: verschlüsselt die Scans. Ohne diesen Schlüssel sind die Scans nicht mehr lesbar. Bewahre eine Kopie sicher auf.
- `BIND_ADDRESS`: die Tailscale-Adresse des Servers, damit das Portal nur im VPN erreichbar ist. Ohne Eintrag gilt `127.0.0.1`, dann ist es nur auf dem Server selbst erreichbar.
- `PORT`: der Port, unter dem das Portal erreichbar ist, normalerweise 3000.
- `ANTHROPIC_API_KEY`: dein Schlüssel für die Befund-Erkennung.
- `LAB_REMINDER_DAYS` und `TSH_REMINDER_DAYS`: nach wie vielen Tagen das Portal an eine Kontrolle erinnert.
- `COOKIE_SECURE`: auf `false` lassen, solange kein HTTPS davor liegt.

**5. Starten**

```bash
docker compose up -d --build
docker compose logs -f portal
```

Fehlt ein Pflichtwert, steht im Log, welcher.

Im Browser auf einem Gerät im Tailscale-Netz öffnest du `http://<BIND_ADDRESS>:<PORT>`. Die Anmeldung läuft über das Formular, die Sitzung bleibt sieben Tage auf dem Gerät.

**Aktualisieren**

```bash
git pull
docker compose up -d --build
```

Die Daten liegen im Docker-Volume `portal-data` und bleiben dabei erhalten.

## Backup

Das Backup läuft mit restic und ist ein eigener Dienst, den du von Hand startest.

`RESTIC_REPOSITORY` und `RESTIC_PASSWORD` stehen in der `.env`. Bewahre das Passwort auch ausserhalb des Servers auf, sonst ist das Backup wertlos.

**Einmalig: Repository anlegen**

```bash
docker compose run --rm backup "restic init"
```

**Backup erstellen**

Das Portal kurz anhalten, damit die Datenbank vollständig gesichert wird:

```bash
docker compose stop portal
docker compose run --rm backup
docker compose start portal
```

**Wiederherstellung testen**

Vor dem ersten echten Befund einmal ausführen. Der Befehl schreibt in den Ordner `restore` und ändert die laufenden Daten nicht:

```bash
mkdir -p restore
docker compose run --rm -v "$PWD/restore:/restore" backup "restic restore latest --target /restore && ls -la /restore/data"
```

Im Ordner `restore/data` liegen danach `health.db` (mit zwei Begleitdateien) und `scans`. Lösche ihn nach der Prüfung wieder, er enthält deine Daten.

## Apple-Health-Daten importieren

1. Auf dem iPhone die Health-App öffnen, oben rechts auf das Profilbild tippen und «Alle Gesundheitsdaten exportieren» wählen. Das kann einige Minuten dauern.
2. Die Zip-Datei auf den Rechner übertragen, zum Beispiel über iCloud Drive.
3. Im Portal unter «Apple Health importieren» auswählen und importieren.

Für neue Daten wiederholst du das. Bereits vorhandene Tage werden aktualisiert, nichts wird doppelt gezählt. So entstehen die Tageswerte:

| Wert | Berechnung |
| --- | --- |
| Ruhepuls, HRV, Gewicht | Mittel aller Messungen des Tages |
| Schritte, aktive Energie | Tagessumme. Pro Stunde zählt nur das Gerät mit dem höchsten Wert, damit iPhone und Watch nicht doppelt zählen. Kleine Abweichungen zur Health-App sind möglich. |
| Schlaf | Geschlafene Stunden von 18 bis 18 Uhr, dem Tag des Aufwachens zugeordnet. Zeit im Bett und Wachphasen zählen nicht. Pro Nacht zählt eine Quelle, bevorzugt die mit Schlafphasen. |

Die Export-Datei wird nach dem Einlesen gelöscht, gespeichert werden nur die Tageswerte. Fragst du den Dr. Assistant, gehen davon Durchschnitte der letzten 60 Tage und Zusammenhänge mit Laborwerten an die Anthropic-API.

## Befunde aus Gmail importieren

Das Portal liest dein Postfach nur und kann nichts senden, ändern oder löschen. Dafür brauchst du einmalig einen eigenen Zugang bei Google.

**1. Zugang bei Google anlegen**

1. Im Portal unter «Befunde hochladen» auf «Aus Gmail importieren» klicken. Das Fenster offen lassen, dort steht die Adresse für Schritt 4.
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

**Portal auf einem Server:** Google erlaubt die Anmeldung nur über `https` oder `localhost`, nicht über die Tailscale-IP. Zum Verbinden reicht einmal ein SSH-Tunnel vom eigenen Rechner, danach geht der Import von jedem Gerät:

```bash
ssh -L 3001:<BIND_ADDRESS>:<PORT> <benutzer>@<server>
```

Dann `http://localhost:3001` öffnen und verbinden. Port 3001 muss dafür auf dem Rechner frei sein.

## Lokal ausprobieren

### Mit Docker Desktop unter Windows

Docker Desktop muss laufen. Die Befehle gehören in die PowerShell:

```powershell
git clone https://github.com/schmeckm/gesundheitsportal.git
cd gesundheitsportal
Copy-Item .env.example .env
docker run --rm node:22-alpine node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
notepad .env
```

Der vorletzte Befehl gibt den Schlüssel für `APP_ENCRYPTION_KEY` aus. Trage ihn in die `.env` ein, dazu `APP_USER` und `APP_PASSWORD`. `BIND_ADDRESS` bleibt auf `127.0.0.1`. Danach starten:

```powershell
docker compose up -d --build
```

Im Browser `http://localhost:3000` öffnen. Mit `docker compose down` hältst du das Portal an, die Daten bleiben erhalten.

**Port 3000 ist schon belegt?** Trage in der `.env` einen anderen Port ein, zum Beispiel `PORT=3001`, und starte noch einmal mit `docker compose up -d`. Das Portal ist dann unter `http://localhost:3001` erreichbar. Welches Programm den Port belegt, zeigt dieser Befehl:

```powershell
Get-Process -Id (Get-NetTCPConnection -LocalPort 3000 -State Listen).OwningProcess
```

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
npm test                        # Tests des Servers
cd client && npm test           # Tests der Oberfläche
cd client && npm run dev        # Oberfläche mit automatischem Neuladen
```

Für `npm run dev` muss der Server parallel auf Port 3000 laufen.

| Ordner | Inhalt |
| --- | --- |
| `src/` | Server: API, Datenbank, Befund-Erkennung, Auswertung |
| `client/` | Oberfläche (React) |
| `public/` | Druckbare Chronologie |
| `test/` | Automatische Tests |
| `docs/` | Bilder für diese Anleitung |

Echte Befunde, Datenbanken und Zugangsdaten gehören weder in Commits noch in Tickets oder Screenshots. Für Tests nur erfundene Werte verwenden.

## Hinweise zu Sicherheit und Datenschutz

- Mit der Tailscale-Adresse als `BIND_ADDRESS` ist das Portal nur im VPN erreichbar, es ist kein Port ins offene Internet geöffnet.
- Die Anmeldung ist nach fünf Fehlversuchen für 15 Minuten gesperrt. Passwörter werden nur als bcrypt-Hash gespeichert.
- Die Datenbank (SQLite) liegt unverschlüsselt im Volume. Die Scans sind mit AES-256-GCM verschlüsselt. Für eine verschlüsselte Datenbank wäre SQLCipher der nächste Schritt.
- Befunde und Fragen an den Dr. Assistant gehen zur Auswertung an die Anthropic-API. Das ist eine bewusste Entscheidung, die du kennen solltest.
- Der Gmail-Import ist freiwillig. Ohne Verbindung hat das Portal keinen Zugriff auf dein Postfach.
- Die `.env` gehört nie ins Git-Repository.
- Die Erklärtexte zu Laborwerten sind Entwürfe und müssen von einer Ärztin oder einem Arzt gegengelesen werden.
- Die Hinweise im Portal sind Forschungskennzahlen und Anhaltspunkte, keine Diagnose.

## Status

- Lokal getestet: Anmeldung, Befund-Erfassung, Einnahmen, Check-in, Zeitachse, Chronologie, Abmelden.
- Mit Testdaten geprüft: Backup und Wiederherstellung.
- Noch nicht getestet: Installation auf einem echten Hetzner-Server, Erkennung mit einem echten Befund über die Anthropic-API, Telegram, Gmail-Import mit einem echten Google-Konto, Apple-Health-Import mit einem echten Export (beides bisher nur mit erfundenen Daten).

## Nächste Schritte

- Schilddrüsen-Erklärtexte einbinden, danach Blutbild-Texte
- Körperkarte mit Organstatus (Schilddrüse zuerst)
- Jostel-TSH-Index mit Hinweis, die Formeln für SPINA-GT und GD folgen nach Prüfung der Quelle
- Apple-Health-Daten automatisch vom iPhone übernehmen, dazu Yazio-Daten

## Lizenz

Dieses Projekt steht unter der [MIT-Lizenz](LICENSE). Du darfst den Code nutzen, ändern und weitergeben, auch kommerziell, solange der Copyright-Hinweis und der Lizenztext erhalten bleiben. Die Software kommt ohne Gewähr.

Die verwendeten Pakete behalten ihre eigenen Lizenzen. Die wichtigsten:

| Paket | Lizenz |
| --- | --- |
| Express, multer, better-sqlite3, yauzl | MIT |
| bcryptjs | BSD-3-Clause |
| React, Chart.js, react-chartjs-2 | MIT |
| lucide-react (Symbole) | ISC |

Die vollständige Liste steht in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md). Docker, Tailscale, restic, Telegram und die Anthropic-API sind eigenständige Produkte und Dienste mit eigenen Bedingungen und nicht Teil dieses Projekts.
