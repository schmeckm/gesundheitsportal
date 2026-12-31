import React from 'react';
import { Check, X } from 'lucide-react';
import { dueOf } from './due.js';
import { DIAGNOSIS_LABEL } from './diagnoses.jsx';
import './suggestions.css';

const GROUPS = [['diagnose', 'Diagnosen'], ['medikament', 'Medikamente'], ['kontrolle', 'Empfohlene Kontrollen']];
const MED_LABEL = { aktuell: 'Aktuell', abgesetzt: 'Abgesetzt' };

// ---- Vorschläge aus dem Arztbericht, jeder wird einzeln entschieden ----
export function Vorschlaege({ items, docDate, problems, onChange }) {
  if (!items.length) return null;
  const open = items.filter((s) => s.take == null).length;
  return (
    <section className="sug" aria-label="Vorschläge aus dem Bericht">
      <h3>Aus dem Bericht übernehmen?</h3>
      <p className="small muted">Entscheide jeden Punkt einzeln und vergleiche ihn mit dem Original. {open ? `Noch offen: ${open} von ${items.length}.` : 'Alles entschieden.'}</p>
      {GROUPS.map(([kind, title]) => {
        const rows = items.map((s, i) => [s, i]).filter(([s]) => s.kind === kind);
        return rows.length > 0 && (
          <div key={kind}>
            <h4>{title}</h4>
            {rows.map(([s, i]) => <Vorschlag key={i} s={s} docDate={docDate} problems={problems.filter((p) => p.item === i)} onChange={(patch) => onChange(i, patch)} />)}
          </div>
        );
      })}
    </section>
  );
}

function Vorschlag({ s, docDate, problems, onChange }) {
  const off = s.take === false;
  const field = (key, label, extra) => ({
    className: 'input', 'aria-label': `${label}, ${s.name}`, disabled: off, 'aria-invalid': problems.some((p) => p.field === key),
    value: s[key], onChange: (e) => onChange({ [key]: e.target.value }), ...extra,
  });
  const select = (options) => (
    <label className="field"><span>Status</span>
      <select {...field('status', 'Status')}>
        <option value="" disabled>Bitte wählen</option>
        {Object.entries(options).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select>
    </label>
  );
  const undecided = problems.some((p) => p.field === 'take');
  return (
    <div className={`sug-item${off ? ' off' : ''}${s.take ? ' on' : ''}`} role="group" aria-label={s.name || 'Vorschlag'}>
      <div className="sug-fields">
        <label className="field name"><span>Name</span><input {...field('name', 'Name', { maxLength: 120 })} /></label>
        {s.kind === 'diagnose' && select(DIAGNOSIS_LABEL)}
        {s.kind === 'diagnose' && <label className="field year"><span>Seit Jahr</span><input {...field('since_year', 'Seit Jahr', { inputMode: 'numeric', maxLength: 4 })} /></label>}
        {s.kind === 'medikament' && <label className="field"><span>Dosis laut Bericht</span><input {...field('dose', 'Dosis', { maxLength: 200 })} /></label>}
        {s.kind === 'medikament' && select(MED_LABEL)}
        {s.kind === 'kontrolle' && <label className="field"><span>Fällig am, optional</span><input {...field('due', 'Fällig am', { type: 'date', value: dueOf(s, docDate) })} /></label>}
      </div>
      {s.quote && <blockquote>«{s.quote}»</blockquote>}
      <div className="sug-foot">
        <div className="review-hints small">
          {problems.map((p, n) => <span key={n} className="bad">{p.text}</span>)}
          {!s.literal && <span className="out">Name steht so nicht in der Textstelle, bitte im Original prüfen</span>}
          {s.known && <span className="dup">Schon eingetragen: {s.known}.{s.kind !== 'kontrolle' && ' Übernehmen aktualisiert den Eintrag.'}</span>}
        </div>
        <div className="sug-choice">
          <button type="button" className="btn" aria-pressed={off} onClick={() => onChange({ take: false })}><X size={15} /> Weglassen</button>
          <button type="button" className="btn yes" aria-pressed={s.take === true} aria-invalid={undecided || undefined} onClick={() => onChange({ take: true })}><Check size={15} /> Übernehmen</button>
        </div>
      </div>
    </div>
  );
}
