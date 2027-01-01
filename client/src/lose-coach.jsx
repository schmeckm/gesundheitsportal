import React, { useEffect, useState } from 'react';
import { Sparkles, Trash2 } from 'lucide-react';
import { api, post, del, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import './diagnoses.css';

const TABS = [
  ['ernaehrung', 'Ernährung'],
  ['lebensstil', 'Lebensstil'],
  ['aktivitaet', 'Aktivität'],
];

function basisText(e) {
  if (e.typ === 'ziel') return 'Abnehmziel';
  if (e.typ === 'band') return `${e.name.replace(' (Ernährung)', '')}: eigene Bandbreite`;
  if (e.typ === 'tag') return `${e.name.replace(' (Ernährung)', '')} am ${fmtDate(e.datum)}`;
  if (e.typ === 'teller') return e.name;
  return e.name;
}

function Tipps({ rec }) {
  const [tab, setTab] = useState('ernaehrung');
  const items = rec.items.filter((r) => r.kategorie === tab);
  return (
    <>
      <p className="muted small">Erstellt am {new Date(rec.created_at).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' })}</p>
      <p className="rec-note">Von einer KI geschrieben und nicht ärztlich geprüft. Die Soll-Zahlen bleiben deine. Besprich Fragen in der Arztpraxis.</p>
      {rec.outdated && <p className="rec-note" role="status">Seither haben sich Ziel, Bandbreite oder Ernährungswerte geändert. Die Tipps berücksichtigen das noch nicht.</p>}
      <div className="tabs" role="group" aria-label="Kategorie">
        {TABS.map(([key, label]) => (
          <button key={key} className={tab === key ? 'tab on' : 'tab'} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>
      {items.length ? items.map((r, i) => (
        <article key={i} className="rec">
          <h4>{r.titel}</h4>
          <p>{r.text}</p>
          <div className="rec-basis">Stützt sich auf: {r.basis.map((b) => <span key={b.id}>{basisText(b)}</span>)}</div>
        </article>
      )) : <p className="muted">In dieser Kategorie gibt es keinen Tipp.</p>}
    </>
  );
}

// ---- Gesundheitscoach: Tipps zum Abnehmen, nur auf Klick ----
export function LoseCoach({ data, onSaved, refreshKey }) {
  const [view, setView] = useState(data || null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (data) { setView(data); return; }
    api('/api/nutrition').then(setView).catch((e) => setError(e.message));
  }, [data, refreshKey]);

  if (!view?.lose) return null;

  async function run(call) {
    setBusy(true);
    setError('');
    try {
      const next = await call();
      setView(next);
      onSaved?.(next);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const rec = view.tips;
  return (
    <Card title="Gesundheitscoach" icon={<Sparkles size={16} />} wide>
      {rec && <Tipps rec={rec} />}
      <p><b>Beim Klick gehen an die Anthropic-API:</b> Abnehmziel, eigene Bandbreite, Soll-Aufteilung und die Ernährungswerte des letzten Tages. Das kostet etwas Guthaben.{rec ? ' Die bisherigen Tipps werden ersetzt.' : ''}</p>
      {error && <div className="alert" role="alert">Fehler: {error}</div>}
      <div className="row">
        <button className="btn primary" disabled={busy} onClick={() => run(() => post('/api/lose-tips', {}))}>
          <Sparkles size={15} /> {rec ? 'Tipps neu erstellen' : 'Tipps zum Abnehmen'}
        </button>
        {rec && <button className="btn danger" disabled={busy} onClick={() => run(() => del('/api/lose-tips'))}><Trash2 size={15} /> Tipps löschen</button>}
      </div>
      <div className="status" role="status">{busy ? 'Einen Moment … das kann bis zu einer Minute dauern.' : ''}</div>
    </Card>
  );
}
