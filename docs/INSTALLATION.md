# Installation

Du bekommst ein eigenes Gesundheitsportal mit eigenen Daten. Niemand sonst hat darauf Zugriff, auch nicht der Anbieter der Software. Dafür bist du selbst für Passwort und Backup verantwortlich.

> **Noch nicht verfügbar:** Die Wege 1 und 2 gehen erst, wenn die erste Version veröffentlicht ist. Bis dahin gilt Weg 3.

## Welcher Weg passt?

| | Kosten im Monat | Für wen |
| --- | --- | --- |
| **1. Im Internet bei Railway** | 0 bis 5 USD, [Einzelheiten](COST_ANALYSIS.md) | Du hast kein eigenes Gerät und willst das Portal überall nutzen |
| **2. Zu Hause auf Synology oder Raspberry Pi** | nur Strom | Du hast schon so ein Gerät. Deine Daten bleiben im Haus |
| **3. Auf dem PC** | nichts | Zum Ausprobieren |

## Weg 1: Railway

Schritt für Schritt: [Railway einrichten](RAILWAY_SETUP.md).

## Weg 2: Synology oder Raspberry Pi

**Synology** (mit Container Manager, ohne Kommandozeile)

1. Im Paketzentrum «Container Manager» installieren und öffnen.
2. Links «Projekt» wählen, dann «Erstellen». Name: `gesundheitsportal`.
3. Als Quelle «docker-compose.yml erstellen» wählen und den Inhalt von [deploy/docker-compose.yml](../deploy/docker-compose.yml) einfügen.
4. In den zwei Zeilen mit «HIER» Benutzername und Startpasswort eintragen.
5. Fertigstellen. Danach im Browser `http://<Adresse der Synology>:3000` öffnen.

**Raspberry Pi** (64 Bit): Docker installieren, dieselbe Datei in einen leeren Ordner legen und dort `docker compose up -d` eingeben.

**Auch unterwegs und mit Apple Health:** Dafür braucht es eine Adresse mit https. Am einfachsten geht das mit Tailscale: auf dem Gerät und dem Handy installieren, dann `tailscale serve --bg 3000`. Die Adresse erreichen nur deine eigenen Geräte. Öffne im Router keinen Port.

## Weg 3: PC

Siehe README, [Mit Docker Desktop unter Windows](../README.md#mit-docker-desktop-unter-windows).

## Beim ersten Öffnen

Melde dich mit Benutzername und Startpasswort an. Das Portal führt dich dann durch acht Schritte:

1. Willkommen
2. Eigenes Passwort und Benutzername
3. Sicherheit: Anmelden mit Gesicht oder Fingerabdruck
4. Gesundheitsprofil
5. Apple Health verbinden
6. Erste Übertragung
7. Datensicherung
8. Fertig

Du kannst jederzeit unterbrechen und später weitermachen. Ausser dem Passwort ist alles freiwillig.

## Auf den Startbildschirm legen

- **iPhone:** Portal in Safari öffnen, auf «Teilen» tippen, «Zum Home-Bildschirm».
- **Android:** In Chrome das Menü öffnen, «App installieren».

Das geht nur über eine Adresse mit https.

Klappt etwas nicht? [Hilfe bei Problemen](TROUBLESHOOTING.md).
