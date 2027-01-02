# ADR 2: Datenbank mit SQLCipher verschlüsseln

Stand: angenommen und umgesetzt, 1. Januar 2027 (GSP-94)

**Entscheidung.** Die ganze Datenbank ist mit SQLCipher verschlüsselt (`better-sqlite3-multiple-ciphers`, `src/sqlite.js`). Der Schlüssel ist derselbe `APP_ENCRYPTION_KEY` wie für die Scans. Eine alte unverschlüsselte Datei wird beim Start umgeschrieben.

**Kosten.** Kurze Messung vorab mit 200 000 Zeilen: Schreiben 560 statt 420 ms, Lesen 66 statt 44 ms.

**Folgen.** Geht der Schlüssel verloren, sind alle Daten und alle Backups verloren. Deshalb steht das in jeder Anleitung. Gegen den Hoster schützt die Verschlüsselung nicht ganz, denn das laufende Portal braucht den Schlüssel.
