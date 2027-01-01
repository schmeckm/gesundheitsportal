import React, { useState } from 'react';
import { Calculator } from 'lucide-react';
import { Sheet } from './add.jsx';
import { FORMULAS } from './formulas.js';
import './formula.css';

function Erklaerung({ f }) {
  return (
    <>
      <p>{f.text}</p>
      {f.limits && <p><b>Grenzen:</b> {f.limits}</p>}
      <p className="small muted">Quelle: {f.source ? <a className="link" href={f.source.url} target="_blank" rel="noreferrer">{f.source.name}</a> : 'eigene Rechenregel des Portals'}</p>
    </>
  );
}

// Hilfe neben einem berechneten Wert: Formel, eigene Zahlen, Erklärung, Quelle. Der Text steht in formulas.js.
// values: [['TSH', '2.1 mU/l'], …] die eingesetzten Werte, schon formatiert
// calc:   dieselbe Formel mit Zahlen und Ergebnis, zum Beispiel 'ln(2.1) + 0.1345 × 15.3 = 2.80'
// name:   wofür, falls die Hilfe mehrmals auf der Seite steht, zum Beispiel 'fT3'
export function Formel({ id, values = [], calc, name }) {
  const f = FORMULAS[id];
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="formula-btn" aria-haspopup="dialog" aria-label={`Formel: ${f.title}${name ? `, ${name}` : ''}`} onClick={() => setOpen(true)}><Calculator size={14} aria-hidden="true" /> Formel</button>
      {open && (
        <Sheet label={`Formel: ${f.title}`} onClose={() => setOpen(false)}>
          <div className="formula">
            <h3>{f.title}</h3>
            <p className="formula-box">{f.formula}</p>
            {(values.length > 0 || calc) && (
              <>
                <h4>Mit deinen Werten{name ? `: ${name}` : ''}</h4>
                {values.length > 0 && <dl>{values.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
                {calc && <p className="formula-box own">{calc}</p>}
              </>
            )}
            <h4>Erklärung</h4>
            <Erklaerung f={f} />
          </div>
        </Sheet>
      )}
    </>
  );
}

const num = (n) => n.toLocaleString('de-CH', { maximumFractionDigits: 2 });

// Apple-Wert gegen den eigenen Verlauf, auf der Übersicht und in der Körper-Übersicht. a: { parameter, einheit, verlauf }
export function VerlaufFormel({ a }) {
  const { letzte_7_tage: now, mittel_30_tage: base, schwankung, weicht_ab: off } = a.verlauf;
  return (
    <Formel id="eigener-verlauf" name={a.parameter} values={[['Ø letzte 7 Tage', num(now)], ['Ø 30 Tage davor', num(base)], ['Übliche Schwankung', num(schwankung)]]}
      calc={`| ${num(now)} − ${num(base)} | = ${num(Math.abs(now - base))}\n${off ? 'grösser als' : 'nicht grösser als'} ${num(schwankung)}, also ${off ? '«weicht ab»' : '«wie üblich»'}`} />
  );
}

// Alle Formeln zum Nachlesen, aus dem Benutzermenü
export function Formeln({ onClose }) {
  const all = Object.entries(FORMULAS);
  const groups = [...new Set(all.map(([, f]) => f.group))];
  return (
    <Sheet label="Formeln" onClose={onClose}>
      <div className="formula">
        <h3>Formeln</h3>
        <p className="small muted">So rechnet das Portal. Mit deinen eigenen Zahlen siehst du jede Formel, wenn du neben dem Wert auf «Formel» tippst.</p>
        {groups.map((group) => (
          <section key={group}>
            <h4>{group}</h4>
            {all.filter(([, f]) => f.group === group).map(([id, f]) => (
              <details key={id}>
                <summary>{f.title}</summary>
                <p className="formula-box">{f.formula}</p>
                <Erklaerung f={f} />
              </details>
            ))}
          </section>
        ))}
      </div>
    </Sheet>
  );
}
