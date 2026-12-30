# Gesundheitsportal

Ein persönliches, selbst gehostetes Gesundheitsportal. Befunde hochladen, Laborwerte als Verlauf sehen, Medikamente und Check-ins erfassen und den Dr. Assistant fragen.

![Körperansicht im Portal](docs/koerper.png)

*Die Körperansicht aus dem Portal. Die Zeichnung ist selbst gemacht, keine lizenzierte Anatomie-Vorlage.*

## Was das Portal kann

- Befunde (PDF, JPG, PNG) hochladen. Werte, Referenzbereiche und Datum werden automatisch erkannt und können von Hand korrigiert werden.
- Verlauf aller Werte auf gemeinsamer Zeitachse, mit dem Referenzbereich des jeweiligen Befunds und Medikamentenwechseln.
- Medikamente und Einnahmezeiten erfassen, zum Beispiel L-Thyroxin morgens oder abends.
- Täglicher Check-in mit Körperkarte und Notiz.
- Zeitachse aller Ereignisse und eine druckbare Chronologie für Arzttermine.
- Dr. Assistant, der Fragen zu den eigenen Daten beantwortet.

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
git clone <dein-repo> gesundheitsportal
cd gesundheitsportal
```

Alternativ die Zip entpacken, die du von mir bekommen hast.

**4. Einstellungen ausfüllen**

```bash
cp .env.example .env
openssl rand -base64 32   # Ausgabe in APP_ENCRYPTION_KEY eintragen
nano .env
```

Wichtige Werte:

- `APP_USER` und `APP_PASSWORD`: legen beim ersten Start den Benutzer an. Danach werden sie nicht mehr gelesen.
- `APP_ENCRYPTION_KEY`: verschlüsselt die Scans. Ohne diesen Schlüssel sind die Scans nicht mehr lesbar. Bewahre eine Kopie sicher auf.
- `BIND_ADDRESS`: die Tailscale-Adresse des Servers, damit das Portal nur im VPN erreichbar ist. Ohne Eintrag gilt `127.0.0.1`, dann ist es nur auf dem Server selbst erreichbar.
- `ANTHROPIC_API_KEY`: dein Schlüssel für die Befund-Erkennung.
- `COOKIE_SECURE`: auf `false` lassen, solange kein HTTPS davor liegt.

**5. Starten**

```bash
docker compose up -d --build
docker compose logs -f portal
```

Im Browser auf einem Gerät im Tailscale-Netz öffnest du `http://<BIND_ADDRESS>:3000`. Die Anmeldung läuft über das Formular, die Sitzung bleibt sieben Tage auf dem Gerät.

**Aktualisieren**

```bash
git pull
docker compose up -d --build
```

Die Daten liegen im Docker-Volume `portal-data` und bleiben dabei erhalten.

## Backup

Das Backup läuft mit restic und ist ein eigener Dienst, den du von Hand startest.

```bash
docker compose run --rm -e RESTIC_REPOSITORY -e RESTIC_PASSWORD backup
```

Beim ersten Mal muss das Repository einmal angelegt werden (`restic init`). Eine Wiederherstellung solltest du testen, bevor du den ersten echten Befund einträgst.

## Lokal ausprobieren

Ohne Docker, zum Testen auf dem eigenen Rechner:

```bash
npm install
cd client && npm install && npm run build && cd ..
cp .env.example .env   # Werte eintragen, APP_ENCRYPTION_KEY nicht vergessen
npm start
```

Dann im Browser `http://localhost:3000` öffnen.

## Hinweise zu Sicherheit und Datenschutz

- Das Portal ist nur über Tailscale erreichbar, es ist kein Port ins offene Internet geöffnet.
- Die Datenbank (SQLite) liegt unverschlüsselt im Volume. Die Scans sind verschlüsselt. Für eine verschlüsselte Datenbank wäre SQLCipher der nächste Schritt.
- Befunde und Fragen an den Dr. Assistant gehen zur Auswertung an die Anthropic-API. Das ist eine bewusste Entscheidung, die du kennen solltest.
- Die `.env` gehört nie ins Git-Repository.
- Die Erklärtexte zu Laborwerten sind Entwürfe und müssen von einer Ärztin oder einem Arzt gegengelesen werden.
- Die Hinweise im Portal sind Forschungskennzahlen und Anhaltspunkte, keine Diagnose.

## Status

- Lokal getestet: Anmeldung, Befund-Erfassung, Einnahmen, Check-in, Zeitachse, Chronologie, Abmelden.
- Noch nicht getestet: Installation auf einem echten Hetzner-Server, Erkennung mit einem echten Befund über die Anthropic-API, Telegram, Apple-Health-Import, Backup-Wiederherstellung.

## Nächste Schritte

- Schilddrüsen-Erklärtexte einbinden, danach Blutbild-Texte
- Verlaufsgrafiken pro Wert mit Referenzband
- Körperkarte mit Organstatus (Schilddrüse zuerst)
- Jostel-TSH-Index mit Hinweis, die Formeln für SPINA-GT und GD folgen nach Prüfung der Quelle
- Apple-Health-Import (Schlaf, Puls, HRV) und Yazio-Daten
