import React, { useEffect, useRef, useState } from 'react';
import { Bell, CalendarPlus, Check, Pencil, Plus, Trash2, Undo2 } from 'lucide-react';
import { api, post, put, patch, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import './reminders.css';

const localDay = () => new Date().toLocaleDateString('sv-SE');
const when = (c) => (c.due_on ? `${fmtDate(c.due_on)}${c.due_time ? `, ${c.due_time} Uhr` : ''}` : 'ohne Termin');
const SUGGESTIONS = ['Arzttermin', 'Zahnarzt', 'Blutabnahme', 'Besprechung der Laborwerte', 'Hausarzt', 'Facharzt', 'Vorsorge'];

// ---- Erinnerungen, eigene Termine und Kontrollen aus Berichten ----
// plan: zählt hoch, sobald die To-do-Liste das Formular für einen neuen Termin öffnet
export function Erinnerungen({ refreshKey, onChange, plan = 0 }) {
  const [hints, setHints] = useState(null);
  const [list, setList] = useState([]);
  const [edit, setEdit] = useState(null); // {} = neuer Termin, sonst der Eintrag
  const [ask, setAsk] = useState(null); // Eintrag, bei dem das Löschen nachgefragt wird
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api('/api/reminders?ohne=termine'), api('/api/report-items')])
      .then(([h, i]) => { setHints(h); setList(i.checkups); setError(''); })
      .catch((e) => setError(e.message));
  }, [refreshKey]);
  useEffect(() => { if (plan) setEdit({}); }, [plan]);

  async function run(call, done) {
    setError('');
    setStatus('');
    try {
      setList((await call).checkups);
      setAsk(null);
      setStatus(done);
      onChange?.();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  }

  const today = localDay();
  const open = list.filter((c) => !c.done_on);
  const done = list.filter((c) => c.done_on);
  const upcoming = open.filter((c) => c.due_on && c.due_on >= today);

  const remove = (c) => (ask === c.id ? (
    <>
      <button className="btn danger" onClick={() => run(api(`/api/checkups/${c.id}`, { method: 'DELETE' }), 'Termin gelöscht.')}>Endgültig löschen</button>
      <button className="btn" onClick={() => setAsk(null)}>Behalten</button>
    </>
  ) : <button className="icon-btn" title="Löschen" aria-label={`${c.name} löschen`} onClick={() => setAsk(c.id)}><Trash2 size={16} /></button>);

  return (
    <Card title="Erinnerungen und Termine" icon={<Bell size={16} />}>
      {hints && (hints.length
        ? <ul className="rem-list">{hints.map((h) => <li key={h}>{h}</li>)}</ul>
        : <p className="muted">{open.some((c) => c.due_on && c.due_on < today) ? 'Sonst nichts offen' : 'Alles im Plan'}</p>)}

      {open.length > 0 && (
        <>
          <h3>Termine und Kontrollen</h3>
          <ul className="ri">
            {open.map((c) => (
              <li key={c.id}>
                <div className="ri-text">
                  <span className="ri-name">{c.name}</span>
                  <span className={c.due_on && c.due_on < today ? 'due' : ''}> · {c.due_on && c.due_on < today ? 'war am ' : ''}{when(c)}</span>
                  {c.note && <span className="rem-note">{c.note}</span>}
                  {c.source_label && <span className="rem-note">Aus: {c.source_label}{c.source_day ? `, ${fmtDate(c.source_day)}` : ''}</span>}
                </div>
                <div className="rem-actions">
                  {c.due_on >= today && <a className="btn" href={`/api/checkups/${c.id}/kalender.ics`} download aria-label={`${c.name} in den Kalender`}><CalendarPlus size={14} /> Kalender</a>}
                  <button className="btn" onClick={() => run(put(`/api/checkups/${c.id}`, { done: true }), `${c.name} erledigt.`)} aria-label={`${c.name} als erledigt markieren`}><Check size={14} /> Erledigt</button>
                  <button className="icon-btn" title="Ändern" aria-label={`${c.name} ändern`} onClick={() => setEdit(c)}><Pencil size={16} /></button>
                  {remove(c)}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {edit ? (
        <TerminForm
          key={edit.id || `neu-${plan}`}
          item={edit}
          onClose={() => setEdit(null)}
          onSave={async (f) => {
            const ok = await run(edit.id ? patch(`/api/checkups/${edit.id}`, f) : post('/api/checkups', f), edit.id ? 'Termin geändert. Steht er schon in deinem Kalender, lösche ihn dort und lade ihn neu.' : 'Termin gespeichert.');
            if (ok) setEdit(null);
          }}
        />
      ) : (
        <div className="row">
          <button className="btn" onClick={() => { setStatus(''); setError(''); setEdit({}); }}><Plus size={15} /> Termin eintragen</button>
          {upcoming.length > 1 && <a className="btn" href="/api/kalender.ics" download><CalendarPlus size={15} /> Alle in den Kalender</a>}
        </div>
      )}
      {error && <div className="alert" role="alert">Fehler: {error}</div>}
      <div className="status" role="status">{status}</div>

      {done.length > 0 && (
        <details className="rem-more">
          <summary>Erledigt ({done.length})</summary>
          <ul className="ri">
            {done.map((c) => (
              <li key={c.id}>
                <div className="ri-text">{c.name} · erledigt am {fmtDate(c.done_on)}</div>
                <div className="rem-actions">
                  <button className="btn" onClick={() => run(put(`/api/checkups/${c.id}`, { done: false }), `${c.name} ist wieder offen.`)} aria-label={`${c.name} wieder öffnen`}><Undo2 size={14} /> Wieder offen</button>
                  {remove(c)}
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
      <Telegram />
    </Card>
  );
}

function TerminForm({ item, onSave, onClose }) {
  const [f, setF] = useState({ name: item.name || 'Blutabnahme', due_on: item.due_on || '', due_time: item.due_time || '', note: item.note || '' });
  const [busy, setBusy] = useState(false);
  const first = useRef(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  useEffect(() => { first.current.focus(); }, []);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    await onSave(f);
    setBusy(false);
  }

  return (
    <form className="rem-form" onSubmit={save}>
      <h3>{item.id ? 'Termin ändern' : 'Neuer Termin'}</h3>
      <label className="field"><span>Bezeichnung</span>
        <input ref={first} className="input" list="termin-namen" required maxLength={100} value={f.name} onChange={set('name')} /></label>
      <datalist id="termin-namen">{SUGGESTIONS.map((s) => <option key={s} value={s} />)}</datalist>
      <div className="rem-when">
        <label className="field"><span>Datum</span><input className="input" type="date" required value={f.due_on} onChange={set('due_on')} /></label>
        <label className="field"><span>Uhrzeit (freiwillig)</span><input className="input" type="time" value={f.due_time} onChange={set('due_time')} /></label>
      </div>
      <label className="field"><span>Notiz (freiwillig)</span>
        <input className="input" maxLength={300} placeholder="zum Beispiel nüchtern, Adresse" value={f.note} onChange={set('note')} /></label>
      <p className="small muted">Bezeichnung und Notiz stehen auch in der Kalenderdatei.</p>
      <div className="row">
        <button className="btn primary" disabled={busy}>Speichern</button>
        <button className="btn" type="button" onClick={onClose}>Abbrechen</button>
      </div>
    </form>
  );
}

// Stand der Telegram-Hinweise. Alles andere funktioniert auch ohne.
function Telegram() {
  const [t, setT] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => api('/api/telegram').then(setT).catch(() => {});
  useEffect(() => { load(); }, []);

  async function test() {
    setBusy(true);
    setText('');
    try {
      await post('/api/telegram/test', {});
      setText('Testnachricht gesendet.');
    } catch {} // Der Grund steht danach in lastError
    await load();
    setBusy(false);
  }

  if (!t || t.available === false) return null;
  return (
    <details className="rem-more" open={!!t.lastError || undefined}>
      <summary>Hinweise über Telegram: {t.lastError ? 'letzter Versand fehlgeschlagen' : t.configured ? 'eingerichtet' : 'nicht eingerichtet'}</summary>
      {t.configured ? (
        <>
          <p>Du bekommst einen Hinweis bei Werten ausserhalb des Referenzbereichs, am Tag vor einem Termin und jeden Sonntag zum Wochenrückblick. Werte, Namen und Notizen stehen nie darin.</p>
          {t.lastError && <div className="alert" role="alert">{t.lastError}</div>}
          <button className="btn" onClick={test} disabled={busy}>{busy ? 'Sende …' : 'Testnachricht senden'}</button>
          <div className="status" role="status">{text}</div>
        </>
      ) : (
        <p>Freiwillig. In der <code>.env</code> {t.missing.length > 1 ? 'fehlen' : 'fehlt'} {t.missing.map((m, i) => <React.Fragment key={m}>{i > 0 && ' und '}<code>{m}</code></React.Fragment>)}. Die Schritte stehen in der README unter «Hinweise über Telegram».</p>
      )}
    </details>
  );
}
