# Kosten

Preise abgerufen am 31. Dezember 2026 und 1. Januar 2027. USD ohne Steuern.

## Gemessen

Auf einem Linux-Rechner, nicht beim Anbieter. Einzelheiten: [TEST_REPORT.md](TEST_REPORT.md).

| | Wert |
| --- | --- |
| Arbeitsspeicher im Container, Leerlauf | 52 MB |
| Nach Nutzung, fünf Jahre Daten | rund 230 MB (ganzer Prozess) |
| Höchststand | rund 230 MB |
| Rechenzeit im Leerlauf | 0 bis 1 Prozent eines Kerns |
| Datenbank mit fünf Jahren Tageswerten | 16 MB |

## Geschätzt für Railway

Railway rechnet ab: Arbeitsspeicher 10 USD je GB und Monat, Rechenzeit 20 USD je Kern und Monat, Speicherplatz 0,15 USD je GB und Monat.

| Annahme | Speicher | Rechenzeit | Platz 0,5 GB | Summe im Monat |
| --- | --- | --- | --- | --- |
| Schläft meistens, wach 2 Stunden am Tag mit 150 MB | 0,12 | 0,03 | 0,08 | **rund 0,25 USD** |
| Immer wach, 100 MB | 1,00 | 0,20 | 0,08 | **rund 1,30 USD** |
| Immer wach, 230 MB | 2,30 | 0,20 | 0,08 | **rund 2,60 USD** |

Alle drei liegen unter dem Guthaben von 5 USD im kostenlosen Plan.

## Ergebnis

| Weg | Im Monat | Grenze |
| --- | --- | --- |
| Railway Free | **0 USD** | 0,5 GB Platz, schläft ohne Zugriff, kein Anspruch auf Dauer |
| Railway Hobby | 5 USD, die Nutzung ist darin enthalten | 5 GB Platz |
| Hetzner CAX11 oder CX23 | 5,99 oder 5,49 EUR ohne Steuer und IPv4 | braucht jemanden, der Linux kennt |
| Synology oder Raspberry Pi vorhanden | nur Strom. Bei 5 Watt sind das 3,6 kWh | du sorgst selbst für das Gerät |

**0 Euro ist erreichbar**, aber nur mit wenig Platz für Scans und solange Railway den kostenlosen Plan anbietet. **1 bis 3 Euro gibt es bei den geprüften Anbietern nicht:** Nach 0 kommen gleich rund 5 bis 6. Wer viele Scans hat, fährt zu Hause am günstigsten.

Dazu kommen nach Wunsch: Health Auto Export mit 6,99 USD im Jahr oder 24,99 USD einmalig, und die KI nach Verbrauch. Beides ist freiwillig.
