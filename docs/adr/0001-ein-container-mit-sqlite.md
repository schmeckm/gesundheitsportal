# ADR 1: Ein Container mit SQLite

Stand: angenommen, 1. Januar 2027

**Ausgangslage.** Jede Installation hat eine bis wenige Personen. Hosting soll 0 bis 3 Euro im Monat kosten.

**Entscheidung.** Node.js, Express und SQLite bleiben. Ein Container genügt, der Backup-Dienst mit restic ist ein Zusatz für den eigenen Rechner. Kein Redis, keine Warteschlange, keine Datenbank als Dienst.

**Begründung.** Fünf Jahre Tageswerte ergeben rund 16 MB und brauchen höchstens 270 MB Arbeitsspeicher ([TEST_REPORT.md](../TEST_REPORT.md)). PostgreSQL brächte hier nichts Messbares, kostet aber einen zweiten Dienst.

**Folgen.** Nur ein Container darf gleichzeitig auf die Daten zugreifen. Auf Railway steht das Portal bei jedem Update kurz still.
