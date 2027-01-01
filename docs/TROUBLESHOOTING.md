# Hilfe bei Problemen

**Ich habe mein Passwort vergessen.**
Melde dich mit Gesicht oder Fingerabdruck an, wenn du das eingerichtet hast. Sonst setzt ein Admin unter «Verwaltung» ein neues. Hast du das Portal selbst eingerichtet und kommst nicht mehr hinein:

1. Beim Hoster unter «Variables» (oder in der Compose-Datei bei `environment`) `APP_PASSWORD_RESET` mit einem neuen Startpasswort eintragen, mindestens 10 Zeichen.
2. Das Portal neu starten und dich damit anmelden. Du wählst gleich ein eigenes Passwort.
3. Den Eintrag wieder entfernen.

**«Zu viele Versuche.»**
Nach fünf falschen Passwörtern ist die Anmeldung für 15 Minuten gesperrt. Warte und versuche es dann noch einmal.

**Die Seite lädt beim ersten Aufruf langsam.**
Bei Railway schläft das Portal, wenn es niemand nutzt. Nach einigen Sekunden ist es wach.

**Das Portal ist gar nicht erreichbar.**
Bei Railway: im Konto nachsehen, ob das Guthaben aufgebraucht ist. Zu Hause: Läuft das Gerät, und ist dein Handy im selben WLAN oder mit Tailscale verbunden?

**Aus Apple Health kommt nichts an.**
1. Im Portal unter «Apple Health verbinden» die letzte Zeile bei «Übertragungen» ansehen. Dort steht der Grund.
2. Steht dort nichts: In Health Auto Export einmal «Manual Export» tippen, das iPhone dabei entsperrt lassen.
3. «Der Schlüssel ist falsch»: im Portal «Neuer Schlüssel» wählen und die App neu einrichten.
4. «Die Sendung ist zu gross»: in der App «Batch Requests» einschalten.
5. Fehlt nur ein Wert, erlaube ihn der App in den iPhone-Einstellungen unter Health, «Datenzugriff & Geräte».

**Der Passkey geht nicht mehr.**
Er gilt nur für die Adresse, unter der du ihn angelegt hast. Nach einem Umzug mit dem Passwort anmelden und einen neuen anlegen.

**Der Speicher ist voll.**
Unter «System und Backup» steht, was Platz braucht. Lade ein Backup herunter, lösche alte Scans oder begrenze unter «Apple Health verbinden», wie lange Tageswerte bleiben.

**Das Portal startet nicht.**
Der Grund steht im Log auf Deutsch und beginnt mit «Start abgebrochen». Bei Railway unter «Deployments», «View Logs», auf der Synology im Container Manager unter «Protokoll». Das Log enthält keine Gesundheitsdaten, du kannst es weitergeben.
