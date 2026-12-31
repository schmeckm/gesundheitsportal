import React, { useState } from 'react';
import { TestTubes } from 'lucide-react';
import { post } from './api.js';
import { Card } from './cards-a.jsx';
import { localNow } from './entry-types.js';

const FIELDS = [['tsh', 'TSH basal', ['mU/l']], ['ft3', 'fT3', ['pmol/l', 'pg/ml']], ['ft4', 'fT4', ['pmol/l', 'ng/dl']]];
const recall = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const remember = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const today = () => localNow().slice(0, 10);

// ---- TSH, fT3 und fT4 einer Blutabnahme zusammen eintragen ----
export function SchilddruesenForm({ onDone }) {
  const [day, setDay] = useState(today);
  const [f, setF] = useState(() => Object.fromEntries(FIELDS.map(([k, , units]) => {
    const last = recall(`unit-${k}`);
    return [k, { value: '', ref_low: '', ref_high: '', unit: units.includes(last) ? last : units[0] }];
  })));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, field) => (e) => setF({ ...f, [k]: { ...f[k], [field]: e.target.value } });

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await post('/api/thyroid', { measured_on: day, ...f });
      for (const [k, , units] of FIELDS) if (units.length > 1 && f[k].value) remember(`unit-${k}`, f[k].unit);
      onDone([r.saved.length && `${r.saved.join(', ')} gespeichert.`, r.existing.length && `${r.existing.join(', ')} war schon im Portal.`].filter(Boolean).join(' '));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const input = (k, field, label) => (
    <label className="field"><span>{label}</span>
      <input className="input" inputMode="decimal" autoComplete="off" value={f[k][field]} onChange={set(k, field)} /></label>
  );
  return (
    <Card title="Schilddrüsenwerte" icon={<TestTubes size={16} />}>
      <form onSubmit={save} className="thy-form">
        <p className="small muted hint">Eingelesene Befunde sind schon drin. Trage nur ein, was fehlt, mit den Referenzwerten vom Laborblatt.</p>
        <label className="field"><span>Datum der Blutabnahme</span><input className="input" type="date" required max={today()} value={day} onChange={(e) => setDay(e.target.value)} /></label>
        {FIELDS.map(([k, name, units]) => (
          <fieldset key={k}>
            <legend>{name}</legend>
            <div className="thy-inputs">
              {input(k, 'value', units.length > 1 ? 'Wert' : `Wert (${units[0]})`)}
              {input(k, 'ref_low', 'Referenz von')}
              {input(k, 'ref_high', 'Referenz bis')}
            </div>
            {units.length > 1 && (
              <div className="thy-units" role="group" aria-label={`Einheit ${name}`}>
                {units.map((u) => <button type="button" key={u} className={`tab${f[k].unit === u ? ' on' : ''}`} aria-pressed={f[k].unit === u} onClick={() => setF({ ...f, [k]: { ...f[k], unit: u } })}>{u}</button>)}
              </div>
            )}
          </fieldset>
        ))}
        {error && <div className="alert" role="alert">{error}</div>}
        <button className="btn primary sheet-save" disabled={busy}>Speichern</button>
      </form>
    </Card>
  );
}
