# ADR 2: Datenbank vorerst nicht verschlüsseln

Stand: vorgeschlagen, 1. Januar 2027. Entscheidung liegt beim Produktverantwortlichen (GSP-94).

**Ausgangslage.** Scans, Bilder und Zugänge sind verschlüsselt. Werte, Diagnosen und Notizen stehen lesbar in der SQLite-Datei.

**Geprüft.** `better-sqlite3-multiple-ciphers` 13.2.0 hat dieselbe Schnittstelle. Kurze Messung mit 200 000 Zeilen: Schreiben 560 statt 420 ms, Lesen 66 statt 44 ms. Technisch ist es machbar und schnell genug.

**Was dagegen spricht.**

- Geht der Schlüssel verloren, sind alle Daten weg, nicht nur die Scans. Für Laien ist das das grössere Risiko als ein gestohlenes Volume.
- Liegt der Schlüssel im selben Volume oder beim selben Anbieter, schützt er kaum. Gegen den Anbieter hilft er nie ganz, denn das laufende Portal braucht ihn.
- Abhängigkeit von einem Nebenprojekt statt von better-sqlite3.

**Vorschlag.** Als Zusatz anbieten, nur wenn `APP_ENCRYPTION_KEY` getrennt gesetzt ist und ein Backup als Datei vorliegt. Bis dahin: Festplatte verschlüsseln. Synology, Linux (LUKS) und Windows (BitLocker) können das.
