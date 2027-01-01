import React from 'react';
import { Check, X } from 'lucide-react';
import { dueOf } from './due.js';
import { DIAGNOSIS_LABEL } from './history.jsx';
import { SchuetztGegen } from './vaccinations.jsx';
import './suggestions.css';

const GROUPS = [['impfung', 'Impfungen'], ['diagnose', 'Diagnosen'], ['eingriff', 'Eingriffe'], ['ereignis', 'Ereignisse'], ['medikament', 'Medikamente'], ['kontrolle', 'Empfohlene Kontrollen']];
const TARGET = { impfung: 'Impfungen', diagnose: 'Diagnosen', eingriff: 'Eingriffe', ereignis: 'Ereignisse', medikament: 'Medikamente', kontrolle: 'Kontrollen' };
const MED_LABEL = { aktuell: 'Aktuell', abgesetzt: 'Abgesetzt' };

// ---- Vorschläge aus dem Arztbericht, jeder wird einzeln entschieden ----
export function Vorschlaege({ items, docDate, problems, onChange, onTakeAll }) {
  if (!items.length) return null;
  const open = items.filter((s) => s.take == null).length;
  return (
    <section className="sug" aria-label="Vorschläge aus dem Bericht">
      <h3>Aus dem Bericht übernehmen?</h3>
      <p className="small muted">Entscheide jeden Punkt einzeln und vergleiche ihn mit dem Original. Passt die Zuordnung nicht, ändere sie unter «Ablegen unter». {open ? `Noch offen: ${open} von ${items.length}.` : 'Alles entschieden.'}</p>
      {GROUPS.map(([kind, title]) => {
        const rows = items.map((s, i) => [s, i]).filter(([s]) => s.kind === kind);
        return rows.length > 0 && (
          <div key={kind}>
            <h4>{title}</h4>
            {/* Ein Impfausweis hat oft zwanzig Zeilen. Diagnosen und Medikamente bleiben einzeln. */}
            {kind === 'impfung' && rows.filter(([s]) => s.take == null).length > 1 && <button type="button" className="btn sug-all" onClick={() => onTakeAll(kind)}><Check size={15} /> Alle offenen übernehmen</button>}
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
  const dated = ['diagnose', 'eingriff', 'ereignis'].includes(s.kind);
  const known = s.known?.[s.kind];
  const undecided = problems.some((p) => p.field === 'take');
  return (
    <div className={`sug-item${off ? ' off' : ''}${s.take ? ' on' : ''}`} role="group" aria-label={s.name || 'Vorschlag'}>
      <div className="sug-fields">
        <label className="field name"><span>Name</span><input {...field('name', 'Name', { maxLength: 120 })} /></label>
        <label className="field"><span>Ablegen unter</span>
          <select {...field('kind', 'Ablegen unter', { onChange: (e) => onChange({ kind: e.target.value, status: '' }) })}>
            {Object.entries(TARGET).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        {s.kind === 'diagnose' && select(DIAGNOSIS_LABEL)}
        {dated && <label className="field date"><span>Beginn</span><input {...field('begin', 'Beginn', { placeholder: 'z. B. 2018', maxLength: 12 })} /></label>}
        {dated && <label className="field date"><span>Ende</span><input {...field('end', 'Ende', { maxLength: 12, onChange: (e) => onChange({ end: e.target.value, ...(s.kind === 'diagnose' && e.target.value && { status: 'frueher' }) }) })} /></label>}
        {s.kind === 'medikament' && <label className="field"><span>Dosis laut Bericht</span><input {...field('dose', 'Dosis', { maxLength: 200 })} /></label>}
        {s.kind === 'medikament' && select(MED_LABEL)}
        {s.kind === 'impfung' && <label className="field date"><span>Datum</span><input {...field('begin', 'Datum der Impfung', { placeholder: 'z. B. 09.05.2018', maxLength: 12 })} /></label>}
        {s.kind === 'impfung' && <label className="field"><span>Charge, optional</span><input {...field('lot', 'Charge', { maxLength: 60 })} /></label>}
        {s.kind === 'impfung' && <label className="field"><span>Praxis, optional</span><input {...field('place', 'Praxis', { maxLength: 120 })} /></label>}
        {s.kind === 'kontrolle' && <label className="field"><span>Fällig am, optional</span><input {...field('due', 'Fällig am', { type: 'date', value: dueOf(s, docDate) })} /></label>}
      </div>
      {s.kind === 'impfung' && <SchuetztGegen value={s.diseases || []} disabled={off} invalid={problems.some((p) => p.field === 'diseases')} onChange={(diseases) => onChange({ diseases })} />}
      {s.quote && <blockquote>«{s.quote}»</blockquote>}
      <div className="sug-foot">
        <div className="review-hints small">
          {problems.map((p, n) => <span key={n} className="bad">{p.text}</span>)}
          {!s.literal && s.kind !== 'impfung' && <span className="out">Name steht so nicht in der Textstelle, bitte im Original prüfen</span>}
          {known && <span className="dup">Schon eingetragen: {known}.{s.kind === 'impfung' ? ' Übernehmen ergänzt nur, was fehlt.' : s.kind !== 'kontrolle' && ' Übernehmen aktualisiert den Eintrag.'}</span>}
        </div>
        <div className="sug-choice">
          <button type="button" className="btn" aria-pressed={off} onClick={() => onChange({ take: false })}><X size={15} /> Weglassen</button>
          <button type="button" className="btn yes" aria-pressed={s.take === true} aria-invalid={undecided || undefined} onClick={() => onChange({ take: true })}><Check size={15} /> Übernehmen</button>
        </div>
      </div>
    </div>
  );
}
