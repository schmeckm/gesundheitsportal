import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Utensils } from 'lucide-react';
import { api } from './api.js';
import { Card } from './cards-a.jsx';
import { averageBefore, neighbours, valuesBefore } from './nutrition-day.js';
import { Formel } from './formula.jsx';
import './nutrition.css';

const num = (v) => Math.round(v).toLocaleString('de-CH');

// ---- Ernährung: alle Nährwerte eines Tages. ----
export function Ernaehrung() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [day, setDay] = useState('');

  useEffect(() => {
    api('/api/nutrition').then((d) => { setData(d); setDay(d.days.at(-1)?.day || ''); }).catch((e) => setError(e.message));
  }, []);

  if (error) return <Card title="Ernährung" icon={<Utensils size={16} />} wide><div className="alert" role="alert">Fehler: {error}</div></Card>;
  if (!data?.days.length) {
    return (
      <Card title="Ernährung" icon={<Utensils size={16} />} wide>
        <p className="muted">{data ? <>Noch keine Nährwerte. Sie kommen aus einer Ernährungs-App wie Yazio über den Import von <a className="link" href="#hinzufuegen/apple">Apple Health</a>.</> : 'Lade …'}</p>
      </Card>
    );
  }

  const { days, names } = data;
  const first = days[0].day;
  const last = days.at(-1).day;
  const { prev, next } = neighbours(days, day);
  const values = days.find((d) => d.day === day)?.values;
  const means = names.map(({ name, label, unit }) => {
    const avg = averageBefore(days, day, name);
    const list = valuesBefore(days, day, name);
    return avg != null && [label, `${num(list.reduce((a, b) => a + b, 0))} ÷ ${list.length} = ${num(avg)} ${unit}`];
  }).filter(Boolean);
  return (
    <Card title="Ernährung" icon={<Utensils size={16} />} wide>
      <div className="food-day">
        <button type="button" className="icon-btn plain" aria-label="Vorheriger Tag mit Einträgen" disabled={!prev} onClick={() => setDay(prev)}><ChevronLeft size={20} /></button>
        <input type="date" aria-label="Tag" value={day} min={first} max={last} onChange={(e) => { if (e.target.value) setDay(e.target.value); }} />
        <button type="button" className="icon-btn plain" aria-label="Nächster Tag mit Einträgen" disabled={!next} onClick={() => setDay(next)}><ChevronRight size={20} /></button>
      </div>
      {values ? (
        <table className="food" aria-live="polite">
          <thead><tr><th>Nährwert</th><th>Tag</th><th>Ø 30 Tage davor</th></tr></thead>
          <tbody>
            {names.map(({ name, label, unit }) => {
              const avg = averageBefore(days, day, name);
              return (
                <tr key={name}>
                  <th scope="row">{label}</th>
                  <td>{values[name] == null ? '–' : <><b>{num(values[name])}</b> {unit}</>}</td>
                  <td className="muted">{avg == null ? '–' : `${num(avg)} ${unit}`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : <p className="muted" aria-live="polite">Für diesen Tag ist nichts eingetragen.</p>}
      <p className="small muted">{day === last ? 'Der neueste Tag ist beim Import oft noch nicht zu Ende. ' : ''}Gezählt wird nur, was in der Ernährungs-App eingetragen ist. Durchschnitt: <Formel id="ernaehrung-schnitt" values={means} /></p>
    </Card>
  );
}
