# Apple Health verbinden

Apple erlaubt keinem Portal, direkt auf deine Gesundheitsdaten zuzugreifen. Es braucht eine App auf dem iPhone, die sie schickt. Dafür nutzt das Portal **Health Auto Export**.

> Mit erfundenen Daten geprüft, noch nicht mit einem echten iPhone.

## Was du brauchst

- ein Portal mit einer Adresse, die mit `https://` beginnt und die dein iPhone erreicht
- die App [Health Auto Export](https://help.healthyapps.dev/en/health-auto-export/automations/rest-api/). Die automatische Übertragung ist kostenpflichtig: 6,99 USD im Jahr oder 24,99 USD einmalig, sieben Tage zum Testen (Stand 1. Januar 2027)

Ohne die App geht es auch: Du lädst ab und zu den Export aus der Health-App hoch, unter «Hinzufügen», «Apple Health».

## Einrichten

Mach das am besten direkt auf dem iPhone.

1. Im Portal das Benutzermenü öffnen und «Apple Health» wählen.
2. Einen Namen eingeben, zum Beispiel «iPhone», und auf «Gerät verbinden» tippen.
3. Health Auto Export installieren und ihr erlauben, Apple Health zu lesen.
4. Zurück im Portal auf «Messwerte einrichten» tippen. Die App öffnet sich mit allen Angaben. Prüfen und speichern.
5. In der App einmal auf «Manual Export» tippen.
6. Im Portal unter «Übertragungen» siehst du, was angekommen ist.

Für Trainings tippst du zusätzlich auf «Trainings einrichten». Standorte fordert das Portal nicht an.

Öffnet sich die App nicht, klappe «Lieber von Hand eintragen» auf und kopiere die Angaben.

## Gut zu wissen

- **Wie oft?** Eingestellt sind sechs Stunden. iOS lässt die App nur arbeiten, wenn das iPhone entsperrt ist, der Zeitpunkt schwankt also.
- **Ausgefallen?** Die App schickt immer die letzten sieben Tage. Die nächste Übertragung holt Verpasstes nach, doppelt wird nichts.
- **Ältere Jahre:** Den Export aus der Health-App einmal als Datei hochladen. Oder in der App von Hand einen Zeitraum exportieren, am besten höchstens ein Jahr auf einmal.
- **Beurer, OMRON und andere:** Schreibt deren App in Apple Health, kommen Gewicht und Blutdruck mit.
- **Mehrere Geräte:** Nutzt du iPhone und Watch, rechnet Apple die Schritte selbst zusammen. Die Reihenfolge der Quellen legst du in der Health-App fest.

## Gerät verloren oder verkauft

«Trennen» sperrt den Schlüssel sofort. «Neuer Schlüssel» ersetzt ihn, danach die App neu einrichten. Ein Schlüssel kann nur Werte in deine Akte schreiben, nie etwas lesen.

## Der frühere Weg

Unter «Einstellungen» gibt es weiterhin einen einzelnen Schlüssel für Health Auto Export. Er schreibt nur in die Akte der ersten Person und hat keinen Verlauf. Bestehende Einrichtungen laufen unverändert weiter.
