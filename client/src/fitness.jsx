import React, { useEffect, useMemo, useState } from 'react';
import { Chart, Line } from 'react-chartjs-2';
import { ChevronDown, HeartPulse } from 'lucide-react';
import { api, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import { BETTER, DAILY, RARE, compare, stepTone, trendTone, weekSummary, weeks } from './fitness-data.js';
import { DAY_MS, RANGES, toMs, visiblePoints } from './overview.js';
import { themed } from './theme.js';
import { tickLabel, timeTicks } from './trends.jsx';
import { Formel } from './formula.jsx';
import './fitness.css';

const WHO_MINUTES = 150;
const num = (v, digits) => v.toLocaleString('de-CH', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const stepText = { day: (d) => fmtDate(d), week: (d) => `Ø Woche ab ${fmtDate(d)}`, month: (d) => `Ø Monat ab ${fmtDate(d)}` };
const axis = () => ({ ticks: { color: themed('muted'), maxTicksLimit: 4, font: { size: 11 } }, grid: { color: themed('grid') } });
const toneColor = (tone) => themed(tone === 'good' ? 'good' : tone === 'bad' ? 'danger' : 'teal-text');

const VALUES = [
  { name: 'VO₂max', unit: 'ml/kg/min', digits: 1, rule: RARE, text: 'Ausdauer: wie viel Sauerstoff dein Körper bei voller Belastung aufnehmen kann.', none: 'Die Apple Watch schätzt VO₂max nach zügigem Gehen, Laufen oder Wandern im Freien.' },
  { name: 'Ruhepuls', unit: 'Schläge/min', digits: 0, rule: DAILY, text: 'Herzschläge pro Minute in Ruhe, Mittel des Tages.', none: 'Den Ruhepuls misst die Apple Watch, wenn du sie tagsüber trägst.' },
  { name: 'HRV', unit: 'ms', digits: 0, rule: DAILY, text: 'Herzfrequenzvariabilität: Schwankung zwischen den Herzschlägen, Mittel des Tages.', none: 'Die HRV misst die Apple Watch mehrmals am Tag, wenn du sie trägst.' },
];

function Missing({ children }) {
  return <p className="muted small">Noch keine Werte. {children}</p>;
}

function LineChart({ v, points, step, min, max }) {
  const better = BETTER[v.name];
  const { data, options } = useMemo(() => ({
    data: { datasets: [{
      data: points.map((p) => ({ x: toMs(p.day), y: p.value })),
      borderColor: themed('teal-text'), backgroundColor: themed('teal-text'), borderWidth: 2,
      pointRadius: points.length > 45 ? 0 : 3, pointHitRadius: 14,
      pointBackgroundColor: points.map((p, i) => toneColor(stepTone(points[i - 1]?.value, p.value, better))),
      segment: { borderColor: (ctx) => toneColor(stepTone(ctx.p0.parsed.y, ctx.p1.parsed.y, better)) },
    }] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      scales: {
        x: {
          ...axis(), type: 'linear', min, max,
          afterBuildTicks: (a) => { a.ticks = timeTicks(min, max, a.width || 300); },
          ticks: { color: themed('muted'), maxRotation: 0, autoSkip: false, font: { size: 11 }, callback: (ms) => tickLabel(ms, (max - min) / DAY_MS < 105) },
        },
        y: { ...axis(), grace: '10%' },
      },
      plugins: {
        legend: { display: false },
        tooltip: { displayColors: false, callbacks: { title: ([i]) => stepText[step](points[i.dataIndex].day), label: (i) => `${num(i.parsed.y, 1)} ${v.unit}` } },
      },
    },
  }), [v, points, step, min, max, better]);
  return (
    <>
      <div className="trend-chart fit-chart"><Line data={data} options={options} role="img" aria-label={`Verlauf ${v.name}, ${points.length} Punkte`} /></div>
      <div className="trend-legend small muted">
        <span><i className="fit-key good" /> günstige Richtung</span>
        <span><i className="fit-key bad" /> andere Richtung</span>
      </div>
    </>
  );
}

function Value({ v, points, fromMs, max }) {
  const last = points.at(-1);
  const c = compare(points, v.rule);
  const { points: shown, step } = useMemo(() => visiblePoints({ points, daily: true }, fromMs), [points, fromMs]);
  const values = c && [[`Ø ${v.rule.recent} Tage (${c.count[0]} mit Messung)`, `${num(c.now, 1)} ${v.unit}`], [`Ø ${v.rule.base} Tage davor (${c.count[1]} mit Messung)`, `${num(c.before, 1)} ${v.unit}`]];
  const min = Number.isFinite(fromMs) ? fromMs : toMs(points[0]?.day ?? '2000-01-01') - DAY_MS;
  return (
    <section className="fit-value">
      <h3>{v.name}</h3>
      {!last ? <Missing>{v.none}</Missing> : (
        <>
          <div><b className="fit-num">{num(last.value, v.digits)}</b> {v.unit} <span className="small muted">am {fmtDate(last.day)}</span></div>
          <p className={`small muted${c ? ` fit-${trendTone(c.now, c.before, BETTER[v.name]) || 'flat'}` : ''}`}>
            {c ? <>Ø {v.rule.recent} Tage bis {fmtDate(c.to)}: <b>{num(c.now, 1)}</b>, {v.rule.base} Tage davor: <b>{num(c.before, 1)}</b> {v.rule === RARE ? <Formel id="fitness-vo2max" values={values} /> : <Formel id="fitness-tageswerte" name={v.name} values={values} />}</> : 'Für einen Vergleich mit deinem Verlauf gibt es noch zu wenige Messungen.'}
          </p>
          {shown.length ? <LineChart v={v} points={shown} step={step} min={min} max={max} /> : <p className="small muted">Keine Werte in diesem Zeitraum.</p>}
        </>
      )}
      <p className="small muted">{v.text}</p>
    </section>
  );
}

const openText = (w) => [w.since && `ab ${fmtDate(w.since)}`, w.until && `bis ${fmtDate(w.until)}`].filter(Boolean).join(', ');

function WeekChart({ list }) {
  const { data, options } = useMemo(() => ({
    data: {
      labels: list.map((w) => w.start),
      datasets: [
        {
          data: list.map((w) => w.sum), maxBarThickness: 26, borderWidth: 1.5,
          backgroundColor: list.map((w, i) => {
            const prev = list.slice(0, i).findLast((x) => x.sum != null);
            const tone = stepTone(prev?.sum, w.sum, BETTER.Trainingsminuten);
            if (w.open) return 'transparent';
            return toneColor(tone);
          }),
          borderColor: list.map((w, i) => toneColor(stepTone(list.slice(0, i).findLast((x) => x.sum != null)?.sum, w.sum, BETTER.Trainingsminuten))),
        },
        { type: 'line', data: list.map(() => WHO_MINUTES), borderColor: themed('ref'), borderDash: [5, 4], borderWidth: 1.5, pointRadius: list.length > 1 ? 0 : 2, pointHitRadius: 0 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      scales: {
        x: { ticks: { color: themed('muted'), maxRotation: 0, autoSkipPadding: 14, font: { size: 11 }, callback: (i) => tickLabelWeek(list[i].start, list.length) }, grid: { display: false } },
        y: { ...axis(), beginAtZero: true },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          displayColors: false, filter: (i) => i.datasetIndex === 0,
          callbacks: {
            title: (i) => (i.length ? `Woche ab ${fmtDate(list[i[0].dataIndex].start)}` : ''),
            label: (i) => { const w = list[i.dataIndex]; return `${num(w.sum, 0)} min${w.open ? `, angebrochen (${openText(w)})` : ''}`; },
          },
        },
      },
    },
  }), [list]);
  return <div className="trend-chart fit-chart"><Chart type="bar" data={data} options={options} role="img" aria-label={`Trainingsminuten pro Woche, ${list.length} Wochen`} /></div>;
}
const tickLabelWeek = (day, count) => (count > 60 ? `${day.slice(5, 7)}/${day.slice(2, 4)}` : `${day.slice(8)}.${day.slice(5, 7)}.`);

function Training({ points, last, fromMs }) {
  const all = useMemo(() => weeks(points, last), [points, last]);
  const list = useMemo(() => all.filter((w) => toMs(w.end) >= fromMs), [all, fromMs]);
  const { full, before, sums, current } = weekSummary(all);
  return (
    <section className="fit-value">
      <h3>Trainingsminuten pro Woche</h3>
      {!all.length ? <Missing>Die Apple Watch zählt jede Minute, in der du dich mindestens so anstrengst wie bei zügigem Gehen.</Missing> : (
        <>
          {full
            ? <div><b className="fit-num">{num(full.sum, 0)}</b> min <span className="small muted">Woche vom {fmtDate(full.start)} bis {fmtDate(full.end)}</span></div>
            : <p className="small muted">Noch keine ganze Woche aufgezeichnet.</p>}
          <p className={`small muted${before != null ? ` fit-${trendTone(full.sum, before, BETTER.Trainingsminuten) || 'flat'}` : ''}`}>{before != null ? <>Ø der 4 Wochen davor: <b>{num(before, 0)} min</b> <Formel id="fitness-wochen" values={[['Letzte ganze Woche', `${num(full.sum, 0)} min`]]} calc={`(${sums.map((s) => num(s, 0)).join(' + ')}) ÷ ${sums.length} = ${num(before, 0)} min`} /></> : 'Für einen Vergleich mit den Wochen davor fehlen noch ganze Wochen.'}</p>
          {current && <p className="small">Angebrochene Woche ({openText(current)}): <b>{num(current.sum, 0)} min</b></p>}
          {list.length ? (
            <>
              <WeekChart list={list} />
              <div className="trend-legend small muted">
                <span><i className="fit-key good" /> günstige Richtung</span>
                <span><i className="fit-key bad" /> andere Richtung</span>
                {list.some((w) => w.open) && <span><i className="fit-key open" /> angebrochen</span>}
                <span><i className="fit-key line" /> {WHO_MINUTES} min (WHO)</span>
                {list.some((w) => w.sum == null) && <span>Lücke: keine Angaben</span>}
              </div>
            </>
          ) : <p className="small muted">Keine Werte in diesem Zeitraum.</p>}
        </>
      )}
      <p className="small muted">
        Die WHO empfiehlt Erwachsenen mindestens 150 bis 300 Minuten mässige oder 75 bis 150 Minuten intensive Bewegung pro Woche (<a className="link" href="https://www.who.int/europe/publications/i/item/9789240014886" target="_blank" rel="noreferrer">Quelle</a>). Apple zählt beides gleich, intensive Minuten also nicht doppelt.
      </p>
    </section>
  );
}

// Trainings aus Health Auto Export, die neusten zuerst
function Trainings() {
  const [list, setList] = useState([]);
  useEffect(() => { api('/api/workouts').then(setList).catch(() => {}); }, []);
  if (!list.length) return null;
  return (
    <details>
      <summary>Letzte Trainings ({list.length === 100 ? 'die neusten 100' : list.length})</summary>
      <ul>
        {list.map((w) => (
          <li key={w.id}><b>{w.name}</b> <span className="muted small">{fmtDate(w.started_at)}</span>
            <div className="small">{[w.minutes != null && `${num(w.minutes, 0)} min`, w.distance_km > 0 && `${num(w.distance_km, 2)} km`, w.energy_kcal > 0 && `${num(w.energy_kcal, 0)} kcal`, w.avg_hr && `Puls Ø ${w.avg_hr}`, w.max_hr && `max. ${w.max_hr}`].filter(Boolean).join(' · ')}</div></li>
        ))}
      </ul>
    </details>
  );
}

// ---- Fitness: VO₂max, Ruhepuls, HRV und Trainingsminuten im eigenen Verlauf ----
export function Fitness() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [range, setRange] = useState('1y');
  useEffect(() => { api('/api/fitness').then(setData).catch((e) => setError(e.message)); }, []);

  const card = (body) => <Card title="Fitness" icon={<HeartPulse size={16} />} wide>{body}</Card>;
  if (error) return card(<div className="alert" role="alert">Fehler: {error}</div>);
  if (!data) return card(<p className="muted">Lade …</p>);
  const { series, last } = data;
  const upload = <a className="link" href="#hinzufuegen/apple">Apple Health</a>;
  if (!Object.values(series).some((s) => s.length)) {
    return card(<p className="muted">Noch keine Werte für VO₂max, Ruhepuls, HRV und Trainingsminuten. Sie kommen von der Apple Watch über den Import von {upload}.</p>);
  }
  const isNew = !series['VO₂max'].length || !series.Trainingsminuten.length;
  const { days } = RANGES.find((r) => r.id === range);
  const max = toMs(last) + DAY_MS;
  const fromMs = days ? max - days * DAY_MS : -Infinity;
  return card(
    <>
      {isNew && <p className="small hint">VO₂max und Trainingsminuten liest das Portal erst seit Kurzem ein. Hast du deinen Export schon früher hochgeladen, lade ihn unter {upload} noch einmal hoch. Doppelt wird dabei nichts.</p>}
      <div className="value-range">
        <select aria-label="Zeitraum" value={range} onChange={(e) => setRange(e.target.value)}>{RANGES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select>
        <ChevronDown size={18} aria-hidden="true" />
      </div>
      <div className="fit-values">
        <Value v={VALUES[0]} points={series['VO₂max']} fromMs={fromMs} max={max} />
        <Training points={series.Trainingsminuten} last={last} fromMs={fromMs} />
        {VALUES.slice(1).map((v) => <Value key={v.name} v={v} points={series[v.name]} fromMs={fromMs} max={max} />)}
      </div>
      <Trainings />
      <p className="small muted hint">Verglichen wird nur mit deinem eigenen Verlauf. Grün heisst: der Wert ging in die günstige Richtung, rot in die andere. Bei VO₂max, HRV und Trainingsminuten ist das nach oben, beim Ruhepuls nach unten. Das ist keine ärztliche Bewertung. VO₂max ist eine Schätzung der Apple Watch, keine Messung im Labor. Medikamente, die den Puls senken, können sie verfälschen, wenn sie in der Health-App nicht eingetragen sind (<a className="link" href="https://www.apple.com/health/pdf/Using_Apple_Watch_and_iPhone_to_estimate_Cardio_Fitness_with_VO2_max.pdf" target="_blank" rel="noreferrer">Apple</a>).</p>
    </>,
  );
}
