import React, { useEffect, useState } from 'react';
import { Check, Trash2, Undo2 } from 'lucide-react';
import { api, put, fmtDate } from './api.js';
import './suggestions.css';

// Verweis auf den Bericht, aus dem ein Eintrag stammt
export function Quelle({ item }) {
  if (!item.source_label) return null;
  return (
    <details className="source">
      <summary>Aus: {item.source_label}{item.source_day ? `, ${fmtDate(item.source_day)}` : ''}</summary>
      {item.quote && <q>{item.quote}</q>}{' '}
      {item.document_id
        ? <a className="link" href={`/api/documents/${item.document_id}/file`} target="_blank" rel="noreferrer">Original ansehen</a>
        : <span>(Bericht nicht mehr im Portal)</span>}
    </details>
  );
}

// ---- Medikamente und Kontrollen, die aus Arztberichten übernommen wurden ----
export function BerichtEintraege({ refreshKey, onChange }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [ask, setAsk] = useState(''); // Eintrag, bei dem das Löschen nachgefragt wird

  useEffect(() => {
    api('/api/report-items').then(setData).catch((e) => setError(e.message));
  }, [refreshKey]);

  async function run(call) {
    setError('');
    try {
      setData(await call);
      setAsk('');
      onChange?.();
    } catch (e) {
      setError(e.message);
    }
  }

  if (error && !data) return <div className="alert" role="alert">Fehler: {error}</div>;
  if (!data) return null;
  const checkups = data.checkups.filter((c) => c.source_label); // eigene Termine stehen bei den Erinnerungen
  const today = new Date().toLocaleDateString('sv-SE');

  const remove = (path, name) => (ask === path ? (
    <>
      <button className="btn danger" onClick={() => run(api(path, { method: 'DELETE' }))}>Endgültig löschen</button>
      <button className="btn" onClick={() => setAsk('')}>Behalten</button>
    </>
  ) : <button className="icon-btn" title="Löschen" aria-label={`${name} löschen`} onClick={() => setAsk(path)}><Trash2 size={16} /></button>);

  return (
    <>
      {data.medications.length > 0 && (
        <section>
          <h3>Medikamente laut Arztbericht</h3>
          <ul className="ri">
            {data.medications.map((m) => {
              const off = m.status === 'abgesetzt';
              return (
                <li key={m.id} className={off ? 'muted' : ''}>
                  <div className="ri-text"><span className="ri-name">{m.name}</span>{m.dose ? ` · ${m.dose}` : ''}{off ? ' · abgesetzt' : ''}<Quelle item={m} /></div>
                  <button className="btn" onClick={() => run(put(`/api/medications/${m.id}`, { status: off ? 'aktuell' : 'abgesetzt' }))} aria-label={`${m.name} als ${off ? 'aktuell' : 'abgesetzt'} markieren`}>
                    {off ? 'Wieder aktuell' : 'Als abgesetzt markieren'}
                  </button>
                  {remove(`/api/medications/${m.id}`, m.name)}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {checkups.length > 0 && (
        <section>
          <h3>Empfohlene Kontrollen</h3>
          <ul className="ri">
            {checkups.map((c) => (
              <li key={c.id} className={c.done_on ? 'muted' : ''}>
                <div className="ri-text"><span className="ri-name">{c.name}</span>
                  {c.done_on ? ` · erledigt am ${fmtDate(c.done_on)}`
                    : c.due_on ? <span className={c.due_on < today ? 'due' : ''}> · {c.due_on < today ? 'war fällig' : 'fällig'} am {fmtDate(c.due_on)}{c.due_time ? `, ${c.due_time} Uhr` : ''}</span> : ' · ohne Termin'}
                  <Quelle item={c} />
                </div>
                <button className="btn" onClick={() => run(put(`/api/checkups/${c.id}`, { done: !c.done_on }))} aria-label={`${c.name} als ${c.done_on ? 'offen' : 'erledigt'} markieren`}>
                  {c.done_on ? <><Undo2 size={14} /> Wieder offen</> : <><Check size={14} /> Erledigt</>}
                </button>
                {remove(`/api/checkups/${c.id}`, c.name)}
              </li>
            ))}
          </ul>
        </section>
      )}
      {error && <div className="alert" role="alert">Fehler: {error}</div>}
    </>
  );
}
