import React, { useEffect, useState } from 'react';
import { Camera, Pencil, Plus, Syringe, Trash2 } from 'lucide-react';
import { api, post, put } from './api.js';
import { Card } from './cards-a.jsx';
import { Quelle } from './report-items.jsx';
import { fmtPartial } from './partial-date.js';
import { DISEASES } from './vaccines.js';
import './prevention.css';

// Ankreuzen, wogegen eine Impfung schützt. Auch in der Prüfansicht, danach richtet sich der Vorsorge-Plan.
export function SchuetztGegen({ value, disabled, invalid, onChange }) {
  const [all, setAll] = useState(!value.length);
  const shown = Object.entries(DISEASES).filter(([k]) => all || value.includes(k));
  const toggle = (k) => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k]);
  return (
    <fieldset className={`vac-against${invalid ? ' bad' : ''}`} disabled={disabled}>
      <legend>Schützt gegen</legend>
      {shown.map(([k, label]) => <button key={k} type="button" className={`tab${value.includes(k) ? ' on' : ''}`} aria-pressed={value.includes(k)} aria-invalid={invalid || undefined} onClick={() => toggle(k)}>{label}</button>)}
      {!all && <button type="button" className="tab" onClick={() => setAll(true)}>Ändern</button>}
    </fieldset>
  );
}

export function ImpfForm({ start, onSaved, onCancel }) {
  const [f, setF] = useState({ name: start?.name || '', diseases: start?.diseases || [], given_on: fmtPartial(start?.given_on), lot: start?.lot || '', place: start?.place || '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSaved(await (start ? put(`/api/vaccinations/${start.id}`, f) : post('/api/vaccinations', f)));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="vac-form" onSubmit={save}>
      <SchuetztGegen value={f.diseases} onChange={(diseases) => setF({ ...f, diseases })} />
      <div className="vac-fields">
        <label className="field"><span>Datum</span><input className="input" required maxLength={12} placeholder="09.05.2018 oder nur 2018" autoComplete="off" value={f.given_on} onChange={set('given_on')} /></label>
        <label className="field"><span>Impfstoff, optional</span><input className="input" maxLength={120} placeholder="z. B. Boostrix" value={f.name} onChange={set('name')} /></label>
        <label className="field"><span>Charge, optional</span><input className="input" maxLength={60} value={f.lot} onChange={set('lot')} /></label>
        <label className="field"><span>Praxis, optional</span><input className="input" maxLength={120} value={f.place} onChange={set('place')} /></label>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      <div className="row">
        <button className="btn primary" disabled={busy}>Speichern</button>
        <button className="btn" type="button" disabled={busy} onClick={onCancel}>Abbrechen</button>
      </div>
    </form>
  );
}

// ---- Impfpass: alle Impfungen mit Datum ----
export function Impfpass({ refreshKey, onChange }) {
  const [list, setList] = useState(null);
  const [edit, setEdit] = useState(null);
  const [ask, setAsk] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/api/vaccinations').then((l) => { setList(l); setError(''); }).catch((e) => setError(e.message)); }, [refreshKey]);

  const changed = (next) => { setList(next); setEdit(null); setAsk(null); onChange(); };
  const remove = (id) => api(`/api/vaccinations/${id}`, { method: 'DELETE' }).then(changed).catch((e) => setError(e.message));

  return (
    <Card title="Impfpass" icon={<Syringe size={16} />} wide>
      <p className="small muted hint">Fotografiere die Seiten deines Impfausweises. Das Portal liest die Impfungen aus, und du prüfst sie, bevor sie hier stehen. Der amtliche Nachweis bleibt dein Ausweis.</p>
      <div className="row">
        <a className="btn primary" href="#hinzufuegen/befund"><Camera size={15} /> Impfausweis hochladen</a>
        <a className="btn" href="#hinzufuegen/impfung"><Plus size={15} /> Impfung eintragen</a>
        {list?.length > 0 && <a className="btn" href="#akte/vorsorge">Was steht an?</a>}
      </div>
      {error && <div className="alert" role="alert">Fehler: {error}</div>}
      {!list && !error && <p className="muted">Lade …</p>}
      {list?.length === 0 && <p className="muted">Noch keine Impfungen</p>}
      {list?.length > 0 && (
        <ul className="ri vac-list">
          {list.map((v) => (edit === v.id ? (
            <li key={v.id}><ImpfForm start={v} onSaved={changed} onCancel={() => setEdit(null)} /></li>
          ) : (
            <li key={v.id}>
              <span className="vac-day">{fmtPartial(v.given_on)}</span>
              <div className="ri-text">
                <b>{v.diseases.map((k) => DISEASES[k]).join(', ')}</b>
                <span className="rem-note">{[!v.name.startsWith('Impfung gegen ') && v.name, v.lot && `Charge ${v.lot}`, v.place].filter(Boolean).join(' · ')}</span>
                <Quelle item={v} />
              </div>
              <div className="rem-actions">
                {ask === v.id ? (
                  <>
                    <button className="btn danger" onClick={() => remove(v.id)}>Endgültig löschen</button>
                    <button className="btn" onClick={() => setAsk(null)}>Behalten</button>
                  </>
                ) : (
                  <>
                    <button className="icon-btn" title="Ändern" aria-label={`${v.name} vom ${fmtPartial(v.given_on)} ändern`} onClick={() => setEdit(v.id)}><Pencil size={16} /></button>
                    <button className="icon-btn" title="Löschen" aria-label={`${v.name} vom ${fmtPartial(v.given_on)} löschen`} onClick={() => setAsk(v.id)}><Trash2 size={16} /></button>
                  </>
                )}
              </div>
            </li>
          )))}
        </ul>
      )}
    </Card>
  );
}
