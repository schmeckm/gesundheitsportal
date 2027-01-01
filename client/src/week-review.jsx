import React, { useEffect, useState } from 'react';
import { CalendarRange, ChevronLeft, ChevronRight } from 'lucide-react';
import { api, put, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import { Formel } from './formula.jsx';
import './goals.css';

const num = (v) => v.toLocaleString('de-CH', { maximumFractionDigits: 1 });
const diffText = (v) => (v === 0 ? 'gleich' : `${v > 0 ? '+' : '−'}${num(Math.abs(v))}`);
const shift = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const daysText = (n) => `${n} ${n === 1 ? 'Tag' : 'Tage'}`;

function valueText(r, s) {
  if (s.value != null) return `${r.sum ? '' : 'Ø '}${num(s.value)} ${r.unit}`;
  return s.partial ? 'Woche unvollständig' : s.days ? `nur ${daysText(s.days)} mit Werten, nötig ${r.min}` : 'keine Werte';
}

function Zeile({ r }) {
  return (
    <li>
      <div className="week-text"><b>{r.parameter}</b><span className="week-values">{valueText(r, r.now)} <span className="muted small">davor: {r.now.value != null && r.before.value != null ? num(r.before.value) : valueText(r, r.before)}</span></span></div>
      {r.diff != null && (
        <div className="week-change">
          <b>{diffText(r.diff)}</b>
          <Formel id="wochenrueckblick" name={r.parameter} values={[['Diese Woche', `${num(r.now.value)} ${r.unit}, ${daysText(r.now.days)} mit Werten`], ['Woche davor', `${num(r.before.value)} ${r.unit}, ${daysText(r.before.days)} mit Werten`]]}
            calc={`${num(r.now.value)} − ${num(r.before.value)} = ${r.diff === 0 ? '0' : diffText(r.diff)}`} />
        </div>
      )}
    </li>
  );
}

// ---- Wochenrückblick: jeden Sonntag die letzten sieben Tage gegen die sieben davor ----
export function Wochenrueckblick({ active, refreshKey, onSeen }) {
  const [end, setEnd] = useState(null); // null = neueste Woche
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    api(`/api/week-review${end ? `?end=${end}` : ''}`).then((r) => { if (current) { setD(r); setError(''); } }).catch((e) => current && setError(e.message));
    return () => { current = false; };
  }, [end, refreshKey]);
  // Gesehen ist er erst, wenn die neueste Woche mit Werten offen ist. Dann verschwindet das To-do.
  const fresh = active && d?.any && d.week[1] === d.latest ? d.latest : null;
  useEffect(() => { if (fresh) put('/api/week-review/seen', {}).then(onSeen).catch(() => {}); }, [fresh]);

  const go = (n) => setEnd(shift(d.week[1], n));
  const filled = d?.rows.filter((r) => r.now.days || r.before.days);
  const newest = d && d.week[1] >= d.latest;
  return (
    <Card title="Wochenrückblick" icon={<CalendarRange size={16} />} wide>
      {error && <div className="alert" role="alert">Fehler: {error}</div>}
      {!d && !error && <p className="muted">Lade …</p>}
      {d && (
        <>
          <div className="week-nav">
            <button type="button" className="icon-btn" aria-label="Woche davor" onClick={() => go(-7)}><ChevronLeft size={20} /></button>
            <b role="status">{fmtDate(d.week[0])} bis {fmtDate(d.week[1])}</b>
            <button type="button" className="icon-btn" aria-label="Woche danach" disabled={newest} onClick={() => go(7)}><ChevronRight size={20} /></button>
          </div>
          {d.any ? (
            <>
              <ul className="week">{filled.map((r) => <Zeile key={r.parameter} r={r} />)}</ul>
              {filled.length < d.rows.length && <p className="small muted">Ohne Werte in beiden Wochen: {d.rows.filter((r) => !filled.includes(r)).map((r) => r.parameter).join(', ')}.</p>}
            </>
          ) : (
            <p className="muted">Für diese Woche gibt es zu wenige Werte. Schlaf und Bewegung kommen aus <a className="link" href="#hinzufuegen/apple">Apple Health</a>, das Befinden aus dem <a className="link" href="#hinzufuegen/checkin">Tages-Check-in</a>.</p>
          )}
          <p className="small muted">Jeden Sonntag kommt ein neuer Rückblick dazu. Kleine Unterschiede sind normal und sagen nichts über die Ursache. Das ist keine ärztliche Beurteilung.</p>
        </>
      )}
    </Card>
  );
}
