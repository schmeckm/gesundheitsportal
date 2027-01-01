# ADR 3: Backup als eine Datei

Stand: angenommen, 1. Januar 2027

**Ausgangslage.** restic braucht einen zweiten Container und die Kommandozeile. Hoster mit einem Volume je Dienst können das nicht.

**Entscheidung.** Zusätzlich eine Datei aus dem Browser: Datenbank, Scans und Schlüssel, verschlüsselt mit einem eigenen Passwort (scrypt, AES-256-GCM in Blöcken von 1 MB). Zurückholen prüft alles in einem Zwischenordner. Erst beim Neustart tauscht `src/restore-swap.js` die Daten aus, der alte Stand bleibt liegen.

**Folgen.** Die Datei genügt allein, auch nach dem Verlust des Rechners oder beim Wechsel des Anbieters. Ohne das Passwort ist sie wertlos, niemand kann es zurücksetzen. Das Zurückholen braucht kurz den doppelten Speicherplatz.
