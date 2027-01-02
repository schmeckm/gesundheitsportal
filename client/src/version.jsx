import React from 'react';
import { Sheet } from './add.jsx';
import { fmtDate } from './api.js';
import './version.css';

// Version des Portals und was sich geändert hat, aus dem Benutzermenü. Die Liste steht in src/changes.json.
export function Version({ info, onClose }) {
  return (
    <Sheet label="Version" onClose={onClose}>
      <div className="version">
        <h3>{info ? `Version ${info.version}` : 'Version'}</h3>
        {!info && <p className="muted">Die Version lässt sich gerade nicht abrufen. Bitte die Seite neu laden.</p>}
        {info?.build && <p className="small muted">Build {info.build}</p>}
        {info?.stand && <p className="small muted">Stand {info.stand}</p>}
        {info?.changes.map((c, i) => (
          <details key={c.version} open={i === 0}>
            <summary>{i === 0 ? 'Neu in dieser Version' : `Version ${c.version}`}<span className="muted">{fmtDate(c.date)}</span></summary>
            <ul>{c.items.map((text) => <li key={text}>{text}</li>)}</ul>
          </details>
        ))}
      </div>
    </Sheet>
  );
}
