# ADR 4: Eine Quelle ist ein Eintrag

Stand: angenommen, 1. Januar 2027

**Ausgangslage.** Health Auto Export ist kostenpflichtig und fremd. Später soll eine eigene iPhone-App mit HealthKit möglich sein.

**Entscheidung.** `POST /api/v1/import/:source` ist für alle Quellen gleich: Schlüssel prüfen, lesen, in einem Zug speichern, im Verlauf festhalten. `SOURCES` in `src/health-import.js` bestimmt nur, wie ein Format gelesen wird. Das Ergebnis ist immer `{ rows, workouts, ignored, skipped }`.

**Folgen.** Eine eigene App braucht einen weiteren Eintrag, einen Leser und Tests. Geräte, Schlüssel, Verlauf und Oberfläche bleiben.
