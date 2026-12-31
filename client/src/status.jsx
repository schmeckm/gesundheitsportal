import React, { useEffect, useState } from 'react';
import { api } from './api.js';
import { headline } from './status-text.js';
import './status.css';

const num = (n) => n.toLocaleString('de-CH', { maximumFractionDigits: Math.abs(n) < 100 ? 1 : 0 });
const UNIT = { count: '', h: 'Std.' };

// Kennwert als Ring: grosse Zahl, kleine Einheit. share = gefüllter Anteil des Rings
export function Kennwert({ name, value, unit, note, share = 1, tone }) {
  const r = 45;
  const len = 2 * Math.PI * r;
  return (
    <li className={`kpi ${tone}`}>
      <div className="kpi-ring">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle className="track" cx="50" cy="50" r={r} />
          {share > 0 && <circle className="arc" cx="50" cy="50" r={r} strokeDasharray={`${share * len} ${len}`} transform="rotate(-90 50 50)" />}
        </svg>
        <span className="kpi-num">{value}</span>
        <span className="kpi-unit">{unit}</span>
      </div>
      <b>{name}</b>
      <span className="small muted">{note}</span>
    </li>
  );
}

// ---- Oben auf der Übersicht: Gesamtstatus, Kennwerte und Schalter Überblick/Einzelheiten ----
export function Gesamtstatus({ refreshKey, view, onView }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api('/api/body').then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message));
  }, [refreshKey]);

  const g = data?.gesamt;
  const line = g && headline(g);
  const course = data?.systeme.flatMap((s) => s.apple).filter((a) => a.verlauf) || [];
  return (
    <section className="card wide state" aria-labelledby="gesamtstatus">
      {error && <div className="alert" role="alert">Fehler: {error}</div>}
      <h2 className="state-title" id="gesamtstatus">{line ? line.title : error ? 'Gesamtstatus nicht verfügbar' : 'Lade …'}</h2>
      {line?.details.map((t) => <p key={t} className="state-detail">{t}</p>)}
      {g?.aktualisiert && <p className="small muted state-detail">Daten zuletzt aktualisiert am {new Date(g.aktualisiert).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' })}</p>}
      {(g?.bewertet > 0 || course.length > 0) && (
        <ul className="kpis">
          {g.bewertet > 0 && <Kennwert name="Laborwerte" value={g.im_bereich} unit={`von ${g.bewertet}`} note="im Referenzbereich" share={g.im_bereich / g.bewertet} tone={g.ausserhalb.length ? 'gelb' : 'gruen'} />}
          {course.map((a) => (
            <Kennwert key={a.parameter} name={a.parameter} value={num(a.verlauf.letzte_7_tage)} unit={UNIT[a.einheit] ?? a.einheit} note={a.verlauf.weicht_ab ? 'weicht ab' : 'wie üblich'} tone={a.verlauf.weicht_ab ? 'gelb' : 'gruen'} />
          ))}
        </ul>
      )}
      {course.length > 0 && <p className="small muted state-note">Apple Health: Durchschnitt der letzten 7 Tage, verglichen mit den 30 Tagen davor.</p>}
      <div className="segment state-switch" role="group" aria-label="Ansicht">
        <button type="button" aria-pressed={view === 'ueberblick'} onClick={() => onView('ueberblick')}>Überblick</button>
        <button type="button" aria-pressed={view === 'einzelheiten'} onClick={() => onView('einzelheiten')}>Einzelheiten</button>
      </div>
    </section>
  );
}
