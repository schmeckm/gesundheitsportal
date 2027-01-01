import React, { useEffect, useState } from 'react';
import { CalendarPlus, CalendarRange, Check, ChevronDown, ChevronRight, Circle, ClipboardCheck, FolderOpen, ListTodo, Plus, ShieldCheck, UserRound } from 'lucide-react';
import { api, put, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import { Profil } from './profile.jsx';
import { Sheet } from './add.jsx';
import { BefundDetail, Status } from './documents.jsx';
import { Vorschau } from './thumbs.jsx';
import { arrange, docTitle, uploadDay } from './doc-list.js';
import './home.css';

// ---- Die drei zuletzt hochgeladenen Dokumente, alle weiteren stehen in der Akte ----
export function LetzteDokumente({ refreshKey, onChange, onReview }) {
  const [docs, setDocs] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api('/api/documents').then((d) => { setDocs(d); setError(''); }).catch((e) => setError(e.message));
  }, [refreshKey]);

  return (
    <Card title="Dokumente" icon={<FolderOpen size={16} />}>
      {openId && <BefundDetail id={openId} onChange={onChange} onClose={() => setOpenId(null)} />}
      {error && <div className="alert" role="alert">Fehler: {error}</div>}
      {!docs && !error && <p className="muted">Lade …</p>}
      {docs?.length === 0 && (
        <>
          <p className="muted">Noch keine Dokumente</p>
          <a className="btn" href="#hinzufuegen/befund"><Plus size={15} /> Befund hinzufügen</a>
        </>
      )}
      {docs?.length > 0 && (
        <>
          <ul className="doc-list">
            {arrange(docs, 'alle', 'upload').slice(0, 3).map((d) => (
              <li key={d.id} className="doc-card recent">
                <button className="doc-open" onClick={() => (d.status === 'review' ? onReview(d.id) : setOpenId(d.id))}>
                  <Vorschau doc={d} />
                  <span className="doc-text">
                    <span className="doc-date">{d.doc_date ? fmtDate(d.doc_date) : `Hochgeladen ${uploadDay(d.created_at)}`}</span>
                    <span className="doc-title">{docTitle(d)}</span>
                    <Status doc={d} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <a className="btn home-all" href="#akte/dokumente">Alle {docs.length > 3 ? `${docs.length} ` : ''}Dokumente anzeigen</a>
        </>
      )}
    </Card>
  );
}

const STEPS = {
  groesse: ['Grösse'],
  gewicht: ['Gewicht', '#hinzufuegen'],
  blutdruck: ['Blutdruck', '#hinzufuegen'],
  befund: ['Erster Laborbefund', '#hinzufuegen/befund'],
  historie: ['Diagnosen und Eingriffe', '#akte'],
  medikamente: ['Medikamente', '#hinzufuegen/einnahme'],
};
const befunde = (n) => (n === 1 ? '1 Befund' : `${n} Befunde`);

function Punkt({ icon: Icon, title, note, expanded, onClick, children }) {
  const Arrow = expanded ? ChevronDown : ChevronRight;
  return (
    <li>
      <button className="todo-row" aria-expanded={expanded} onClick={onClick}>
        <span className="todo-icon"><Icon size={20} aria-hidden="true" /></span>
        <span className="todo-text"><b>{title}</b>{note}</span>
        <Arrow size={18} className="muted" aria-hidden="true" />
      </button>
      {children}
    </li>
  );
}

// ---- Was noch zu tun ist. Ein Punkt verschwindet von selbst, sobald er erledigt ist. ----
export function ToDo({ refreshKey, onChange, onReview, onOrnament, onPlan }) {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(false); // Schritte des Profils
  const [height, setHeight] = useState(false);
  const [error, setError] = useState('');
  const run = (call) => call.then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message));
  useEffect(() => { run(api('/api/todo')); }, [refreshKey]);

  const steps = data?.profile || [];
  const done = steps.filter((s) => s.done).length;
  const complete = done === steps.length;
  const { review } = data || {};

  return (
    <Card title="To-do" icon={<ListTodo size={16} />}>
      {error && <div className="alert" role="alert">Fehler: {error}</div>}
      {!data && !error && <p className="muted">Lade …</p>}
      {data && (
        <ul className="todo">
          {review.count > 0 && <Punkt icon={ClipboardCheck} title={`${befunde(review.count)} prüfen`} note={<span className="muted small">Erst danach zählen die Werte</span>} onClick={() => onReview(review.first)} />}
          {review.ornament > 0 && <Punkt icon={ClipboardCheck} title={`${befunde(review.ornament)} aus Ornament prüfen`} note={<span className="muted small">Erst danach zählen die Werte</span>} onClick={onOrnament} />}
          {!complete && (
            <Punkt
              icon={UserRound} title="Gesundheitsprofil vervollständigen" expanded={open} onClick={() => setOpen(!open)}
              note={<><progress value={done} max={steps.length} aria-hidden="true" /><span className="muted small">{done} von {steps.length} erledigt</span></>}
            >
              {open && (
                <ul className="todo-steps">
                  {steps.map((s) => {
                    const [label, href] = STEPS[s.key];
                    return (
                      <li key={s.key} className={s.done ? 'done' : undefined}>
                        {s.done ? <Check size={16} aria-label="erledigt" /> : <Circle size={16} aria-label="offen" />}
                        <span className="todo-step">{label}{s.none && ': keine'}</span>
                        {s.none && <button className="btn" onClick={() => run(put(`/api/todo/${s.key}`, { none: false }))} aria-label={`${label}: doch eintragen`}>Ändern</button>}
                        {!s.done && s.can_none && <button className="btn" onClick={() => run(put(`/api/todo/${s.key}`, { none: true }))} aria-label={`${label}: habe ich keine`}>Keine</button>}
                        {!s.done && (href
                          ? <a className="btn" href={href} aria-label={`${label} eintragen`}>Eintragen</a>
                          : <button className="btn" onClick={() => setHeight(true)} aria-label={`${label} eintragen`}>Eintragen</button>)}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Punkt>
          )}
          {!data.prevention.birth && <Punkt icon={ShieldCheck} title="Vorsorge-Plan einrichten" note={<span className="muted small">Dafür fehlt dein Geburtsdatum</span>} onClick={() => { window.location.hash = 'akte/vorsorge'; }} />}
          {data.prevention.open > 0 && <Punkt icon={ShieldCheck} title="Vorsorge-Plan ergänzen" note={<span className="muted small">{data.prevention.open === 1 ? '1 Punkt' : `${data.prevention.open} Punkte`} ohne Datum</span>} onClick={() => { window.location.hash = 'akte/vorsorge'; }} />}
          {data.week_review && <Punkt icon={CalendarRange} title="Wochenrückblick ansehen" note={<span className="muted small">Schlaf, Bewegung, Gewicht und Befinden</span>} onClick={() => { window.location.hash = '#werte/woche'; }} />}
          {!data.planned && <Punkt icon={CalendarPlus} title="Nächste Kontrolle planen" note={<span className="muted small">Zum Beispiel eine Blutabnahme</span>} onClick={onPlan} />}
        </ul>
      )}
      {data && complete && data.planned && data.prevention.birth && !data.prevention.open && !data.week_review && !review.count && !review.ornament && <p className="muted">Alles erledigt</p>}
      {height && <Sheet label="Profil" onClose={() => setHeight(false)}><Profil onSaved={onChange} /></Sheet>}
    </Card>
  );
}
