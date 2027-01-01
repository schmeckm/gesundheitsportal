# ADR 5: Startzugang aus der Installation

Stand: angenommen, 1. Januar 2027

**Ausgangslage.** Ein frisches Portal steht bei einem Hoster sofort im Internet. Eine offene Seite «erstes Konto anlegen» könnte ein Fremder zuerst finden.

**Entscheidung.** Das erste Konto entsteht beim Start aus `APP_USER` und `APP_PASSWORD` oder aus `APP_SETUP=generate`. Nur wer Zugang zur Installation hat, kennt es. Beim ersten Anmelden ist ein eigenes Passwort Pflicht, danach folgt der Assistent. Eine öffentliche Registrierung gibt es nicht.

**Folgen.** Der Kunde muss das Startpasswort einmal aus den Einstellungen des Hosters abschreiben. Das ist ein Schritt mehr, schliesst aber die Lücke.
