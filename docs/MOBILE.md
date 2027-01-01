# Handy

## PWA

Die gebaute Oberfläche enthält Manifest, Symbole und einen Service Worker. Der Service Worker speichert nur die Oberfläche. `/api`, `/healthz` und `/readyz` kommen immer vom Server.

Im Browser über HTTPS oder localhost lässt sich das Portal zum Startbildschirm hinzufügen. Auf dem iPhone in Safari über Teilen, «Zum Home-Bildschirm». Auf Android in Chrome über «App installieren» oder «Zum Startbildschirm hinzufügen». Die Web-App braucht keinen Mac und keinen Store. «Vom Telefon übernehmen» gibt es nur in der nativen App.

## Native Apps

`capacitor.config.json` und die Ordner `ios/` und `android/` enthalten die Hülle für iPhone und Android. Auf dem Homescreen heisst die App Heimakte. Das Zeichen ist ein weisses Haus mit Aktenlinien auf Schweizer Rot `#c41e2a`, ohne Kreuz. Dieselbe Datei liegt unter `client/public/icons/logo.png` und `docs/heimakte-logo.png`. Die App startet mit der gebauten Oberfläche, fragt nach der Adresse des eigenen Servers und lädt danach dieses Portal. So bleiben Anmeldung und Cookie auf derselben Herkunft. Die Gesundheitsdaten bleiben auf dem Server.

Beim ersten Start:

1. Adresse des selbst gehosteten Portals eintragen, zum Beispiel `https://portal.example`.
2. Optional den Kopplungscode aus «Handy verbinden».
3. Öffnen. Die Adresse bleibt auf dem Gerät. Eine andere Adresse gilt nach dem Löschen der App-Daten.

Die Projekte sind erzeugt. Die iPhone-App braucht einen Mac mit Xcode. Ein iMac ist nicht nötig. Unter Windows lässt sich das Projekt vorbereiten, die App selbst nicht bauen. Ohne eigenen Mac geht ein gemieteter Cloud-Mac. Das iPhone hängt dort nicht am Kabel, die App kommt über TestFlight und das Apple Developer Program aufs Gerät. Die Android-App braucht Android Studio, SDK API 36 und JDK 21. Hier wurde nichts veröffentlicht. Die Schritte stehen in der [README](../README.md#auf-dem-handy-installieren).

```
npm run cap:sync
npx cap open ios
npx cap open android
```

## Kopplung

Im Benutzermenü erzeugt «Handy verbinden» einen Code für zwei Minuten. Die Adresse trägt den Code nur im Fragment `#pair=...`. `POST /api/pair/claim` tauscht ihn einmal gegen eine Sitzung. Solange die native App fehlt, bleibt der Menüpunkt ausgeblendet. Die Anmeldung im Browser reicht.

## Biometrie

Im Browser und in der PWA bleiben Passkeys der vorhandene Weg. In der nativen App heisst derselbe Knopf «Mit Gesicht anmelden». Face ID, Fingerabdruck oder Gerätecode bleiben auf dem Gerät. Die Geräte-Abnahme braucht Xcode oder Android Studio.

## Gesundheit vom Telefon

Health Auto Export bleibt der bestehende automatische Weg. Admins schalten ihn unter Einstellungen ein. Ein `IMPORT_TOKEN` in der `.env` gilt weiter. Er schreibt weiter nur die erste Person. Die native App kommt später.

In der nativen App liest das lokale Plugin `portal-health` die letzten 30 Tage:

- iPhone: HealthKit
- Android: Health Connect

Die App schickt dieselben Tagesnamen wie Health Auto Export an `POST /api/import/health`. Der Weg verlangt die Anmeldung und schreibt in die offene Akte. Unter «Hinzufügen», Karte Apple Health, erscheint «Vom Telefon übernehmen» nur in der App.

Übernommen werden Ruhepuls, HRV, Gewicht, Schritte, aktive Energie, Schlaf, VO₂max, Trainingsminuten und die Ernährungswerte, soweit das Telefon sie hergibt.

Unterschiede, die bleiben:

- Android-HRV ist RMSSD, Apple und das Portal speichern den Wert als HRV in Millisekunden. Die beiden Masse sind nicht identisch.
- Trainingsminuten auf Android sind die Dauer der Trainingseinheiten, nicht Apples eigene Exercise-Minuten.
- Schlaf vom Telefon zählt die geschlafenen Stunden und ordnet sie dem Tag des Aufwachens zu. Die Datei aus der Health-App bleibt die genauere Quelle für ältere Nächte.

Der Import mit dem Schlüssel bleibt unverändert.
