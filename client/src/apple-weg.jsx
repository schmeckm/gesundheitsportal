import React from 'react';
import './apple-weg.css';

// Für Einsteiger: Das Portal holt Apple Health nicht ab. Datei geht lokal, Push braucht ein erreichbares Portal.
export function AppleWeg({ compact = false }) {
  return (
    <div className={`apple-weg${compact ? ' compact' : ''}`}>
      <p className="small">Das Portal holt die Werte nicht vom iPhone ab. Apple Health liegt auf dem Telefon. Entweder lädst du eine Datei hoch, oder eine App auf dem iPhone schickt die Tageswerte.</p>
      <figure className="apple-weg-bild">
        <svg viewBox="0 0 640 248" role="img" aria-labelledby="apple-weg-titel apple-weg-text">
          <title id="apple-weg-titel">Zwei Wege von Apple Health ins Portal</title>
          <desc id="apple-weg-text">Die Datei geht vom iPhone über den Browser auf dem PC ins Portal. Health Auto Export schickt nur, wenn das iPhone das Portal erreicht. Ein lokales Docker auf diesem PC reicht dafür nicht.</desc>
          <rect x="220" y="8" width="200" height="44" rx="10" className="apple-weg-box" />
          <text x="320" y="35" textAnchor="middle">iPhone: Apple Health</text>
          <path d="M320 52 v18" className="apple-weg-line" />
          <path d="M150 70 h340" className="apple-weg-line" />
          <path d="M150 70 v18" className="apple-weg-line" />
          <path d="M490 70 v18" className="apple-weg-line" />
          <rect x="24" y="88" width="252" height="44" rx="10" className="apple-weg-box" />
          <text x="150" y="115" textAnchor="middle">Datei im Browser hochladen</text>
          <rect x="364" y="88" width="252" height="44" rx="10" className="apple-weg-box" />
          <text x="490" y="115" textAnchor="middle">Health Auto Export schickt</text>
          <path d="M150 132 v22" className="apple-weg-line" />
          <path d="M490 132 v22" className="apple-weg-line" />
          <rect x="24" y="154" width="252" height="44" rx="10" className="apple-weg-ok" />
          <text x="150" y="181" textAnchor="middle">Geht auch nur auf diesem PC</text>
          <rect x="364" y="154" width="252" height="44" rx="10" className="apple-weg-warn" />
          <text x="490" y="174" textAnchor="middle">Nur wenn das Handy</text>
          <text x="490" y="190" textAnchor="middle">das Portal erreicht</text>
          <text x="320" y="228" textAnchor="middle" className="apple-weg-note">127.0.0.1 und die Firewall: das iPhone kommt nicht durch</text>
        </svg>
        <figcaption className="small muted">Links der einfache Weg. Rechts der automatische Weg, der ein erreichbares Portal braucht, zum Beispiel über Tailscale oder einen Server.</figcaption>
      </figure>
      {!compact && (
        <ul className="stand-list small">
          <li>Datei: Auf dem iPhone in der Health-App «Alle Gesundheitsdaten exportieren», dann die Zip-Datei unter Hinzufügen, Apple Health wählen. Das geht, auch wenn Heimakte nur lokal in Docker läuft.</li>
          <li>Automatisch: Health Auto Export auf dem iPhone schickt die Tageswerte. Einschalten allein reicht nicht. Das Portal darf nicht nur auf 127.0.0.1 dieses PCs liegen.</li>
          <li>Die eigene Heimakte-App kommt später. Auch sie muss das Portal vom Telefon aus erreichen.</li>
        </ul>
      )}
    </div>
  );
}
