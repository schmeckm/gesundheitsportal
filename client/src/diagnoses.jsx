import React, { useEffect, useState } from 'react';
import { Carrot, ChevronRight, Dumbbell, Flower2, HeartPulse, Plus, Sparkles, Trash2 } from 'lucide-react';
import { api, post, put, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import { BerichtEintraege, Quelle } from './report-items.jsx';
import './diagnoses.css';

export const DIAGNOSIS_LABEL = { bestaetigt: 'Ärztlich bestätigt', verdacht: 'Verdacht', frueher: 'Früher' };
const TABS = [
  ['lebensstil', 'Lebensstil', Flower2],
  ['ernaehrung', 'Ernährung', Carrot],
  ['aktivitaet', 'Aktivität', Dumbbell],
];
const num = (n) => n.toLocaleString('de-CH');

// Ein Eintrag, auf den sich eine Empfehlung stützt oder der an die API geht
function entryText(e) {
  if (e.typ === 'diagnose') return `${e.name} (${e.status}${e.seit ? `, seit ${e.seit}` : ''})`;
  const unit = e.einheit ? ` ${e.einheit}` : '';
  if (e.typ === 'apple') return `${e.name}: Durchschnitt 30 Tage ${num(e.mittel_30_tage)}${unit}`;
  return `${e.name}: ${num(e.wert)}${unit}, ${e.referenz}, ${fmtDate(e.datum)}`;
}

function DiagnoseForm({ start, onSave, onDelete, onCancel }) {
  const [f, setF] = useState({ name: start?.name || '', status: start?.status || '', since_year: start?.since_year ?? '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function run(action) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <form className="dx-form" onSubmit={(e) => { e.preventDefault(); run(() => onSave(f)); }}>
      <div className="row">
        <label className="field grow"><span>Diagnose</span>
          <input className="input" value={f.name} onChange={set('name')} maxLength={120} required autoFocus />
        </label>
        <label className="field"><span>Status</span>
          <select className="input" value={f.status} onChange={set('status')} required>
            <option value="" disabled>Bitte wählen</option>
            {Object.entries(DIAGNOSIS_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <label className="field year"><span>Seit Jahr, optional</span>
          <input className="input" type="number" min="1900" max={new Date().getFullYear()} value={f.since_year} onChange={set('since_year')} />
        </label>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      {ask ? (
        <div className="row">
          <span className="small">Diagnose löschen? Im Audit Trail bleibt der Eintrag stehen.</span>
          <button type="button" className="btn danger" disabled={busy} onClick={() => run(onDelete)}><Trash2 size={15} /> Endgültig löschen</button>
          <button type="button" className="btn" disabled={busy} onClick={() => setAsk(false)}>Behalten</button>
        </div>
      ) : (
        <div className="row">
          <button className="btn primary" disabled={busy}>Speichern</button>
          <button type="button" className="btn" disabled={busy} onClick={onCancel}>Abbrechen</button>
          {onDelete && <button type="button" className="btn danger" disabled={busy} onClick={() => setAsk(true)}><Trash2 size={15} /> Löschen</button>}
        </div>
      )}
    </form>
  );
}

function Empfehlungen({ rec }) {
  const [tab, setTab] = useState('lebensstil');
  const items = rec.items.filter((r) => r.kategorie === tab);
  return (
    <>
      <p className="muted small">Erstellt am {new Date(rec.created_at).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' })}</p>
      <p className="rec-note">Von einer KI geschrieben und nicht ärztlich geprüft. Ändere deswegen keine Medikamente und besprich Fragen in der Arztpraxis.</p>
      {rec.outdated && <p className="rec-note" role="status">Seither haben sich Diagnosen oder Laborwerte geändert. Die Empfehlungen berücksichtigen das noch nicht.</p>}
      <div className="tabs" role="group" aria-label="Kategorie">
        {TABS.map(([key, label, Icon]) => (
          <button key={key} className={tab === key ? 'tab on' : 'tab'} aria-pressed={tab === key} onClick={() => setTab(key)}><Icon size={16} /> {label}</button>
        ))}
      </div>
      {items.length ? items.map((r, i) => (
        <article key={i} className="rec">
          <h4>{r.titel}</h4>
          <p>{r.text}</p>
          <div className="rec-basis">Stützt sich auf: {r.basis.map((b) => <span key={b.id}>{entryText(b)}</span>)}</div>
        </article>
      )) : <p className="muted">In dieser Kategorie gibt es keine Empfehlung.</p>}
      {rec.omitted > 0 && (
        <p className="muted small">{rec.omitted === 1 ? '1 Empfehlung wurde' : `${rec.omitted} Empfehlungen wurden`} ausgelassen, weil die Grundlage fehlte oder es um eine Dosis ging.</p>
      )}
    </>
  );
}

function plural(n, one, many) { return n === 1 ? `1 ${one}` : `${n} ${many}`; }

export function Ueberblick({ refreshKey, onChange }) {
  const [data, setData] = useState(null);
  const [edit, setEdit] = useState(null); // ID, 'neu' oder null
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/overview').then(setData).catch((e) => setError(e.message));
  }, [refreshKey]);

  async function change(call) {
    setData(await call);
    setEdit(null);
    onChange?.(); // Audit Trail neu laden
  }

  async function run(call) {
    setBusy(true);
    setError('');
    try {
      setData(await call());
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return <Card title="Überblick" icon={<HeartPulse size={16} />} wide>{error ? <div className="alert" role="alert">Fehler: {error}</div> : <p className="muted">Lade …</p>}</Card>;
  }

  const { diagnoses, input, recommendations: rec } = data;
  const count = (typ) => input.filter((e) => e.typ === typ).length;
  const parts = [
    diagnoses.length && `deine Diagnosen (${diagnoses.map((d) => d.name).join(', ')})`,
    count('labor') && `der letzte Stand von ${plural(count('labor'), 'Laborwert', 'Laborwerten')}`,
    count('apple') && plural(count('apple'), 'Durchschnitt aus Apple Health', 'Durchschnitte aus Apple Health'),
  ].filter(Boolean);

  return (
    <Card title="Überblick" icon={<HeartPulse size={16} />} wide>
      <div className="ov">
        <section>
          <h3>Diagnosen</h3>
          {diagnoses.length > 0 && (
            <ul className="dx-list">
              {diagnoses.map((d) => (
                <li key={d.id}>
                  {edit === d.id ? (
                    <DiagnoseForm
                      start={d}
                      onSave={(f) => change(put(`/api/diagnoses/${d.id}`, f))}
                      onDelete={() => change(api(`/api/diagnoses/${d.id}`, { method: 'DELETE' }))}
                      onCancel={() => setEdit(null)}
                    />
                  ) : (
                    <button className="dx-row" onClick={() => setEdit(d.id)} aria-label={`${d.name}, ${DIAGNOSIS_LABEL[d.status]}, bearbeiten`}>
                      <span className="dx-text">{d.name}
                        <span className={`dx-status ${d.status}`}>{DIAGNOSIS_LABEL[d.status]}{d.since_year ? ` · seit ${d.since_year}` : ''}</span>
                      </span>
                      <ChevronRight size={18} color="#6b7490" />
                    </button>
                  )}
                  {edit !== d.id && <Quelle item={d} />}
                </li>
              ))}
            </ul>
          )}
          {!diagnoses.length && edit !== 'neu' && <p className="muted small">Noch keine Diagnose eingetragen. Das Portal leitet keine aus deinen Werten ab, du trägst sie selbst ein oder übernimmst sie aus einem Arztbericht.</p>}
          {edit === 'neu'
            ? <DiagnoseForm onSave={(f) => change(post('/api/diagnoses', f))} onCancel={() => setEdit(null)} />
            : <button className="btn" onClick={() => setEdit('neu')}><Plus size={15} /> Diagnose eintragen</button>}
        </section>

        <BerichtEintraege refreshKey={refreshKey} onChange={onChange} />

        <section>
          <h3>Empfehlungen</h3>
          {rec && <Empfehlungen rec={rec} />}
          {input.length ? (
            <div className="send">
              <p><b>Beim Klick gehen an die Anthropic-API:</b> {parts.join(', ')}. Das kostet etwas Guthaben.{rec ? ' Die bisherigen Empfehlungen werden ersetzt.' : ''}</p>
              <details>
                <summary>Alles ansehen, was gesendet wird</summary>
                <ul>{input.map((e) => <li key={e.id}>{entryText(e)}</li>)}</ul>
              </details>
            </div>
          ) : <p className="muted small">Trage eine Diagnose ein oder erfasse Messwerte, dann kannst du Empfehlungen erstellen.</p>}
          {error && <div className="alert" role="alert">Fehler: {error}</div>}
          <div className="row">
            <button className="btn primary" disabled={busy || !input.length} onClick={() => run(() => post('/api/recommendations', {}))}>
              <Sparkles size={15} /> {rec ? 'Neu erstellen' : 'Empfehlungen erstellen'}
            </button>
            {rec && <button className="btn danger" disabled={busy} onClick={() => run(() => api('/api/recommendations', { method: 'DELETE' }))}><Trash2 size={15} /> Empfehlungen löschen</button>}
          </div>
          <div className="status" role="status">{busy ? 'Einen Moment … das kann bis zu einer Minute dauern.' : ''}</div>
        </section>
      </div>
    </Card>
  );
}
