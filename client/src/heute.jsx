import React, { useEffect, useState } from 'react';
import { HeartPulse } from 'lucide-react';
import { api, post } from './api.js';
import { Card } from './cards-a.jsx';
import './heute.css';

const SLOT = { morgen: 'Morgen', mittag: 'Mittag', abend: 'Abend', nacht: 'Nacht' };
const STATUS = { genommen: 'genommen', gegeben: 'gegeben', nicht: 'nicht gegeben' };

export function Heute({ me, refreshKey }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [visit, setVisit] = useState({ observation: '', note: '', bp_sys: '', bp_dia: '', pulse: '', weight: '' });
  const load = () => api('/api/care/today').then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, [refreshKey]);

  async function run(call) {
    setBusy(true);
    setError('');
    try { setData(await call()); } catch (e) { setError(e.message); }
    setBusy(false);
  }

  if (!data) return <Card title="Heute" icon={<HeartPulse size={16} />} wide>{error ? <div className="alert" role="alert">{error}</div> : <p className="muted">Lade …</p>}</Card>;

  const vital = (v, unit) => (v ? `${v.value}${v.value2 != null ? `/${v.value2}` : ''} ${v.unit || unit}` : 'noch kein Wert');

  return (
    <Card title="Heute" icon={<HeartPulse size={16} />} wide>
      {error && <div className="alert" role="alert">{error}</div>}
      <p className="heute-lead">Was heute wichtig ist. Grosse Schaltflächen, kurze Sätze.</p>

      <section className="heute-block">
        <h3>Allergien</h3>
        {data.no_allergies ? <p>Keine Allergien eingetragen.</p> : data.allergies.length ? <p>{data.allergies.join(', ')}</p> : <p>Nicht erfasst.</p>}
      </section>

      <section className="heute-block">
        <h3>Notfall</h3>
        {data.contacts.length ? data.contacts.map((c) => <p key={c.phone}><b>{c.name}</b> {c.phone}</p>) : <p>Kein Notfallkontakt erfasst.</p>}
      </section>

      <section className="heute-block">
        <h3>Medikamente heute</h3>
        {!data.due.length && <p>Heute ist kein Mittel fällig.</p>}
        {data.due.map((d) => (
          <div key={`${d.med_id}-${d.slot}`} className="heute-dose">
            <p><b>{d.name}</b>{d.dose ? ` · ${d.dose}` : ''} · {SLOT[d.slot]}</p>
            {d.status ? <p className="muted">{STATUS[d.status]}{d.by ? ` · ${d.by}` : ''}</p> : (
              <div className="heute-actions">
                {!me.care && <button className="btn primary heute-btn" disabled={busy} onClick={() => run(() => post('/api/care/doses', { med_id: d.med_id, slot: d.slot, status: 'genommen' }))}>Genommen</button>}
                {me.care && <button className="btn primary heute-btn" disabled={busy} onClick={() => run(() => post('/api/care/doses', { med_id: d.med_id, slot: d.slot, status: 'gegeben' }))}>Gegeben</button>}
                <button className="btn heute-btn" disabled={busy} onClick={() => run(() => post('/api/care/doses', { med_id: d.med_id, slot: d.slot, status: 'nicht' }))}>Nicht gegeben</button>
              </div>
            )}
          </div>
        ))}
      </section>

      <section className="heute-block">
        <h3>Letzte Werte</h3>
        <p>Blutdruck: {vital(data.vitals.blutdruck, 'mmHg')}</p>
        <p>Puls: {vital(data.vitals.puls, '/min')}</p>
        <p>Gewicht: {vital(data.vitals.gewicht, 'kg')}</p>
      </section>

      <section className="heute-block">
        <h3>Besuch</h3>
        <form className="heute-visit" onSubmit={(e) => { e.preventDefault(); run(() => post('/api/care/visits', visit)).then(() => setVisit({ observation: '', note: '', bp_sys: '', bp_dia: '', pulse: '', weight: '' })); }}>
          <label className="field"><span>Beobachtung</span><input className="input" value={visit.observation} onChange={(e) => setVisit({ ...visit, observation: e.target.value })} /></label>
          <div className="row">
            <label className="field"><span>Blutdruck oben</span><input className="input" inputMode="numeric" value={visit.bp_sys} onChange={(e) => setVisit({ ...visit, bp_sys: e.target.value })} /></label>
            <label className="field"><span>unten</span><input className="input" inputMode="numeric" value={visit.bp_dia} onChange={(e) => setVisit({ ...visit, bp_dia: e.target.value })} /></label>
          </div>
          <div className="row">
            <label className="field"><span>Puls</span><input className="input" inputMode="numeric" value={visit.pulse} onChange={(e) => setVisit({ ...visit, pulse: e.target.value })} /></label>
            <label className="field"><span>Gewicht kg</span><input className="input" inputMode="decimal" value={visit.weight} onChange={(e) => setVisit({ ...visit, weight: e.target.value })} /></label>
          </div>
          <label className="field"><span>Notiz</span><input className="input" value={visit.note} onChange={(e) => setVisit({ ...visit, note: e.target.value })} /></label>
          <button className="btn primary heute-btn" disabled={busy}>Besuch speichern</button>
        </form>
        {data.visits.map((v) => <p key={v.id} className="small">{v.arrived_at.replace('T', ' ')} · {v.by_username}{v.observation ? ` · ${v.observation}` : ''}</p>)}
      </section>

      {!me.care && <Plan data={data} onSaved={setData} />}
    </Card>
  );
}

function Plan({ data, onSaved }) {
  const [f, setF] = useState({ name: '', dose: '', times: ['morgen'], code: '', status: 'aktiv' });
  const [error, setError] = useState('');
  const codeLabel = data.country.code;
  async function save(e) {
    e.preventDefault();
    setError('');
    try {
      onSaved(await post('/api/care/meds', f));
      setF({ name: '', dose: '', times: ['morgen'], code: '', status: 'aktiv' });
    } catch (err) { setError(err.message); }
  }
  return (
    <section className="heute-block">
      <h3>Medikationsplan</h3>
      {data.meds.map((m) => <p key={m.id}>{m.name}{m.dose ? ` · ${m.dose}` : ''} · {m.times.map((t) => SLOT[t]).join(', ') || 'ohne Zeit'}{m.status === 'pausiert' ? ' · pausiert' : ''}{m.code ? ` · ${m.code}` : ''}</p>)}
      <form onSubmit={save}>
        {error && <div className="alert" role="alert">{error}</div>}
        <label className="field"><span>Name</span><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></label>
        <label className="field"><span>Dosis</span><input className="input" value={f.dose} onChange={(e) => setF({ ...f, dose: e.target.value })} /></label>
        <label className="field"><span>{codeLabel}</span><input className="input" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></label>
        <fieldset className="heute-times">
          <legend>Zeiten</legend>
          {Object.entries(SLOT).map(([id, label]) => (
            <label key={id}><input type="checkbox" checked={f.times.includes(id)} onChange={(e) => setF({ ...f, times: e.target.checked ? [...f.times, id] : f.times.filter((t) => t !== id) })} /> {label}</label>
          ))}
        </fieldset>
        <button className="btn primary heute-btn">Mittel eintragen</button>
      </form>
    </section>
  );
}
