import React, { useEffect, useState } from 'react';
import { Carrot, Dumbbell, Flower2, HeartPulse, Sparkles, Trash2 } from 'lucide-react';
import { api, post, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import { BerichtEintraege } from './report-items.jsx';
import { Historie } from './history.jsx';
import './diagnoses.css';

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

// ---- Krankheitshistorie (part = historie, Bereich «Akte») und Empfehlungen (part = empfehlungen, Bereich «Akte fragen») ----
export function Ueberblick({ part, refreshKey, onChange }) {
  const card = part === 'historie'
    ? { title: 'Krankheitshistorie', icon: <HeartPulse size={16} />, wide: true }
    : { title: 'Empfehlungen', icon: <Sparkles size={16} />, wide: true };
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/overview').then(setData).catch((e) => setError(e.message));
  }, [refreshKey]);

  function changed(next) {
    setData(next);
    onChange?.(); // Zeitachse und Audit Trail neu laden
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
    return <Card {...card}>{error ? <div className="alert" role="alert">Fehler: {error}</div> : <p className="muted">Lade …</p>}</Card>;
  }

  const { diagnoses, input, recommendations: rec } = data;
  const count = (typ) => input.filter((e) => e.typ === typ).length;
  const parts = [
    diagnoses.length && `deine Diagnosen (${diagnoses.map((d) => d.name).join(', ')})`,
    count('labor') && `der letzte Stand von ${plural(count('labor'), 'Laborwert', 'Laborwerten')}`,
    count('apple') && plural(count('apple'), 'Durchschnitt aus Apple Health', 'Durchschnitte aus Apple Health'),
  ].filter(Boolean);

  if (part === 'historie') return (
    <Card {...card}>
      {error && <div className="alert" role="alert">Fehler: {error}</div>}
      <div className="ov">
        <Historie
          title="Diagnosen" kind="diagnose" items={diagnoses} add="Diagnose eintragen" onChange={changed}
          empty="Noch keine Diagnose eingetragen. Das Portal leitet keine aus deinen Werten ab, du trägst sie selbst ein oder übernimmst sie aus einem Arztbericht."
        />
        <Historie
          title="Eingriffe und Ereignisse" kind="eingriff" items={data.events} add="Eingriff oder Ereignis eintragen" onChange={changed}
          empty="Zum Beispiel Operationen, Unfälle oder Spitalaufenthalte. Eine Jahreszahl genügt. Sie erscheinen in der Zeitachse und im Ausdruck."
        />

        <BerichtEintraege refreshKey={refreshKey} onChange={onChange} />
      </div>
    </Card>
  );

  return (
    <Card {...card}>
      <div className="ov">
        <section>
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
