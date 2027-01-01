# Handy

## PWA

Die gebaute Oberfläche enthält Manifest, Symbole und einen Service Worker. Der Service Worker speichert nur die Oberfläche. `/api`, `/healthz` und `/readyz` kommen immer vom Server.

Im Browser über HTTPS oder localhost lässt sich das Portal zum Startbildschirm hinzufügen.

## Capacitor

`capacitor.config.json` bereitet iOS und Android vor. Die native Hülle soll dieselbe React-Oberfläche laden und mit dem eigenen Server sprechen.

Noch nicht erzeugt:

- `npx cap add ios`
- `npx cap add android`

Dafür braucht es die jeweiligen SDKs. Es wurde nichts in einem Store veröffentlicht.

## Kopplung

Im Benutzermenü erzeugt «Handy verbinden» einen Code für zwei Minuten. Die Adresse trägt den Code nur im Fragment `#pair=...`. `POST /api/pair/claim` tauscht ihn einmal gegen eine Sitzung.

## Biometrie

Im Browser und in der PWA bleiben Passkeys der vorhandene Weg. Native Biometrie kann später an denselben Anmeldeweg angebunden werden.

## Gesundheit vom Telefon

- iPhone: Health Auto Export bleibt der bestehende automatische Weg. HealthKit ist die spätere native Ergänzung und soll dieselben Tageswerte liefern.
- Android: Health Connect ist vorbereitet als spätere Quelle für dieselben Tageswerte.

Beide nativen Anbindungen sind noch nicht eingebaut. Neue Quellen kommen als Eintrag in `SOURCES` dazu, siehe [ADR 4](adr/0004-import-adapter.md).
