import React, { useEffect, useState } from 'react';
import { ChevronRight, Plus, Trash2 } from 'lucide-react';
import { api, post, put, fmtDate } from './api.js';
import { Quelle } from './report-items.jsx';
import { fmtPartial, KIND_LABEL, period } from './partial-date.js';

export const DIAGNOSIS_LABEL = { bestaetigt: 'Ärztlich bestätigt', verdacht: 'Verdacht', frueher: 'Früher' };

function Formular({ start, kind, onSave, onDelete, onCancel }) {
  const [f, setF] = useState({
    kind: start?.kind || kind, name: start?.name || '', status: start?.status || '', begin_on: fmtPartial(start?.begin_on), end_on: fmtPartial(start?.end_on),
    note: start?.note || '', document_id: start?.document_id || '',
  });
  const [docs, setDocs] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const dx = f.kind === 'diagnose';
  const ended = dx && !!f.end_on.trim();

  useEffect(() => { api('/api/documents').then((ds) => setDocs(ds.filter((d) => d.status === 'done'))).catch(() => {}); }, []);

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
  // Ist der Bericht gelöscht, bleibt sein Verweis stehen, solange kein anderer gewählt wird
  const save = () => {
    const { document_id: id, ...rest } = f;
    return onSave({ ...rest, status: ended ? 'frueher' : f.status, ...(String(id) !== String(start?.document_id || '') && { document_id: id }) });
  };
  const dateHint = 'z. B. 2018 oder 05.2018';

  return (
    <form className="dx-form" onSubmit={(e) => { e.preventDefault(); run(save); }}>
      <div className="row">
        <label className="field"><span>Art</span>
          <select className="input" value={f.kind} onChange={set('kind')}>
            {Object.entries(KIND_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <label className="field grow"><span>{dx ? 'Diagnose' : 'Bezeichnung'}</span>
          <input className="input" value={f.name} onChange={set('name')} maxLength={120} required autoFocus />
        </label>
        {dx && (
          <label className="field"><span>Status</span>
            <select className="input" value={ended ? 'frueher' : f.status} onChange={set('status')} disabled={ended} required>
              <option value="" disabled>Bitte wählen</option>
              {Object.entries(DIAGNOSIS_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="row">
        <label className="field date"><span>Beginn, optional</span><input className="input" value={f.begin_on} onChange={set('begin_on')} placeholder={dateHint} maxLength={12} autoComplete="off" /></label>
        <label className="field date"><span>Ende, optional</span><input className="input" value={f.end_on} onChange={set('end_on')} placeholder={dateHint} maxLength={12} autoComplete="off" /></label>
        <label className="field grow"><span>Quelldokument, optional</span>
          <select className="input" value={f.document_id} onChange={set('document_id')}>
            <option value="">{start?.source_label && !start.document_id ? `${start.source_label} (nicht mehr im Portal)` : 'Keines'}</option>
            {docs.map((d) => <option key={d.id} value={d.id}>{[fmtDate(d.doc_date), d.doc_type, d.provider].filter(Boolean).join(' · ')}</option>)}
          </select>
        </label>
      </div>
      {ended && <p className="small muted">Mit einem Ende gilt die Diagnose als «Früher».</p>}
      <label className="field"><span>Notiz, optional. Sie steht auch im Ausdruck.</span>
        <textarea className="input" rows={2} maxLength={1000} value={f.note} onChange={set('note')} />
      </label>
      {error && <div className="alert" role="alert">{error}</div>}
      {ask ? (
        <div className="row">
          <span className="small">Eintrag löschen? Im Audit Trail bleibt er stehen.</span>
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

// ---- Diagnosen oder Eingriffe und Ereignisse, zum Eintragen, Ändern und Beenden ----
export function Historie({ title, items, kind, empty, add, onChange }) {
  const [edit, setEdit] = useState(null); // ID, 'neu' oder null
  const change = async (call) => {
    onChange(await call);
    setEdit(null);
  };

  return (
    <section>
      <h3>{title}</h3>
      {items.length > 0 && (
        <ul className="dx-list">
          {items.map((d) => {
            const label = DIAGNOSIS_LABEL[d.status] || KIND_LABEL[d.kind];
            return (
              <li key={d.id}>
                {edit === d.id ? (
                  <Formular
                    start={d}
                    onSave={(f) => change(put(`/api/diagnoses/${d.id}`, f))}
                    onDelete={() => change(api(`/api/diagnoses/${d.id}`, { method: 'DELETE' }))}
                    onCancel={() => setEdit(null)}
                  />
                ) : (
                  <>
                    <button className="dx-row" onClick={() => setEdit(d.id)} aria-label={`${d.name}, ${label}, bearbeiten`}>
                      <span className="dx-text">{d.name}
                        <span className={`dx-status ${d.status || 'frueher'}`}>{[label, period(d)].filter(Boolean).join(' · ')}</span>
                        {d.note && <span className="dx-note">{d.note}</span>}
                      </span>
                      <ChevronRight size={18} color="var(--muted)" />
                    </button>
                    <Quelle item={d} />
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!items.length && edit !== 'neu' && <p className="muted small">{empty}</p>}
      {edit === 'neu'
        ? <Formular kind={kind} onSave={(f) => change(post('/api/diagnoses', f))} onCancel={() => setEdit(null)} />
        : <button className="btn" onClick={() => setEdit('neu')}><Plus size={15} /> {add}</button>}
    </section>
  );
}
