# Bereit zur Veröffentlichung?

Stand: 1. Januar 2027. **Ergebnis: bereit für einen Probebetrieb mit wenigen Leuten, noch nicht für Kunden.**

| Bedingung | Erfüllt? | Beleg |
| --- | --- | --- |
| Bisherige Funktionen erhalten | ja | alle bisherigen Tests bestehen |
| Docker-Installation wiederholbar | ja, AMD64 | [TEST_REPORT.md](TEST_REPORT.md) |
| Daten bleiben beim Neuanlegen | ja | Container |
| Installation ohne Kommandozeile | **vorbereitet** | braucht ein veröffentlichtes Abbild |
| HTTPS geprüft | **nein** | nichts ausgerollt |
| Anmeldung sicher | ja | [SECURITY_ASSESSMENT.md](assessment/SECURITY_ASSESSMENT.md) |
| Apple-Import | **teilweise** | nur mit nachgestellten Daten, nicht mit einem iPhone |
| Keine doppelten Werte | ja | `test/health-import.test.js` |
| Backup und Zurückholen | ja | Browser und Container |
| Unter 512 MB | ja | höchstens 273 MB |
| Kosten aus Messungen | ja | [COST_ANALYSIS.md](COST_ANALYSIS.md) |
| Automatische Tests | ja | [TEST_REPORT.md](TEST_REPORT.md) |
| Keine offene kritische Schwachstelle | keine bekannt | eigene Durchsicht, keine unabhängige Prüfung |
| Anleitungen | ja | `docs/` |

## Was fehlt, und wer es tun kann

**Entscheidung des Inhabers**

1. Version 0.7 veröffentlichen: `git tag v0.7.0 && git push origin v0.7.0`. Das baut die Abbilder für AMD64 und ARM64 und legt sie in die GitHub Container Registry. Vorher den Ablauf «Version veröffentlichen» einmal von Hand starten, er baut dann nur zur Probe.
2. Das Paket in der Registry öffentlich schalten. Ohne das kann es kein Kunde laden. Das Repository selbst kann privat bleiben, die Suche nach neuen Versionen findet dann aber nichts.
3. Datenbank verschlüsseln oder nicht, [ADR 2](adr/0002-datenbank-verschluesselung.md).
4. Texte zu Datenschutz und Haftung prüfen lassen (GSP-98). Ebenso, ob Auswertungen als Medizinprodukt gelten.

**Danach zu prüfen**

5. Railway-Vorlage anlegen und einmal ganz durchspielen, mit HTTPS, Schlafen und Aufwachen.
6. Health Auto Export mit einem echten iPhone, vor allem die Namen mit * in `src/body-values.js`.
7. Synology und Raspberry Pi (ARM64).
8. Startbildschirm und Passkey auf einem echten iPhone und einem Android-Gerät.
9. Node 24 vor dem 30. April 2027 (GSP-103).
