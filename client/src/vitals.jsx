import React, { useEffect, useMemo, useState } from 'react';
import { Line } from 'react-chartjs-2';
import { HeartPulse } from 'lucide-react';
import { api, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import { themed } from './theme.js';

const DAY_MS = 86400000;
const MANUAL = 'teal-text';
const OTHER = 'violet'; // unterer Blutdruckwert oder Apple Health
const num = (v) => Number(v).toLocaleString('de-CH', { maximumFractionDigits: 1 });
const RANGES = [[30, '30 Tage'], [90, '3 Monate'], [365, '1 Jahr'], [0, 'Alles']];

// Zeiten sind Ortszeit wie eingegeben. Apple liefert Tageswerte, sie stehen zur Tagesmitte.
const toMs = (at) => Date.parse(`${at.length > 10 ? at : `${at}T12:00`}:00Z`);
const whenText = (at) => (at.length > 10 ? `${fmtDate(at)}, ${at.slice(11)} Uhr` : fmtDate(at));

// Eine Grafik pro Messgrösse und Einheit. Verschiedene Einheiten werden nie gemischt.
export function buildCharts({ manual, apple }) {
  const own = (name, unit) => manual.filter((m) => m.name === name && m.unit === unit).map((m) => ({ at: m.at, value: m.value, value2: m.value2, extra: m.context }));
  const fromApple = (p) => apple.filter((a) => a.parameter === p).map((a) => ({ at: a.day, value: a.value }));
  const hand = (name, unit) => ({ label: 'Von Hand', color: MANUAL, points: own(name, unit) });
  const bp = own('Blutdruck', 'mmHg');
  return [
    { name: 'Blutdruck', unit: 'mmHg', series: [
      { label: 'Oberer Wert (systolisch)', color: MANUAL, points: bp },
      { label: 'Unterer Wert (diastolisch)', color: OTHER, points: bp.map((p) => ({ ...p, value: p.value2 })) },
    ] },
    { name: 'Gewicht', unit: 'kg', series: [hand('Gewicht', 'kg'), { label: 'Apple Health, Tagesmittel', color: OTHER, points: fromApple('Gewicht') }] },
    { name: 'Blutzucker', unit: 'mmol/l', series: [hand('Blutzucker', 'mmol/l')] },
    { name: 'Blutzucker', unit: 'mg/dl', series: [hand('Blutzucker', 'mg/dl')] },
    { name: 'Herzfrequenz', unit: 'Schläge/min', series: [hand('Herzfrequenz', 'Schläge/min'), { label: 'Apple Health, Ruhepuls', color: OTHER, points: fromApple('Ruhepuls') }] },
  ].map((c) => ({ ...c, series: c.series.filter((s) => s.points.length) })).filter((c) => c.series.length);
}

function ticks(min, max, width) {
  const room = Math.max(2, Math.floor(width / 55));
  const days = (max - min) / DAY_MS;
  const step = [1, 2, 7, 14, 30, 61, 91, 182, 365, 730, 1826].find((s) => days / s <= room) || 3652;
  const out = [];
  // Von heute rückwärts, der rechte Rand (3 %) liegt schon in der Zukunft
  for (let t = Math.floor((max - (max - min) * 0.029) / DAY_MS) * DAY_MS; t >= min; t -= step * DAY_MS) out.unshift({ value: t });
  return out;
}

function VitalChart({ c, min, max }) {
  const series = useMemo(() => c.series
    .map((s) => ({ ...s, points: s.points.filter((p) => toMs(p.at) >= min) }))
    .filter((s) => s.points.length), [c, min]);
  const long = max - min > 200 * DAY_MS;

  const { data, options } = useMemo(() => ({
    data: {
      datasets: series.map((s) => ({
        label: s.label,
        data: s.points.map((p) => ({ x: toMs(p.at), y: p.value, at: p.at, extra: p.extra })),
        borderColor: themed(s.color),
        backgroundColor: themed(s.color),
        borderWidth: 2,
        pointRadius: s.points.length > 60 ? 0 : 4,
        pointHoverRadius: 6,
        pointHitRadius: 14,
        pointStyle: s.color === OTHER ? 'rect' : 'circle',
        pointBorderColor: themed('surface'),
        pointBorderWidth: 1.5,
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'x', intersect: false },
      scales: {
        x: {
          type: 'linear', min, max,
          afterBuildTicks: (axis) => { axis.ticks = ticks(min, max, axis.width || 300); },
          ticks: {
            color: themed('muted'), maxRotation: 0, autoSkip: false, font: { size: 11 },
            callback: (ms) => { const [y, m, d] = new Date(ms).toISOString().slice(0, 10).split('-'); return long ? `${m}/${y.slice(2)}` : `${d}.${m}.`; },
          },
          grid: { color: themed('grid') },
        },
        y: { grace: '12%', ticks: { color: themed('muted'), maxTicksLimit: 5, font: { size: 11 }, callback: num }, grid: { color: themed('grid') } },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          mode: 'nearest', axis: 'x', intersect: false, usePointStyle: true,
          callbacks: {
            title: (items) => (items.length ? whenText(items[0].raw.at) : ''),
            label: (i) => `${i.dataset.label}: ${num(i.raw.y)} ${c.unit}${i.raw.extra ? `, ${i.raw.extra}` : ''}`,
          },
        },
      },
    },
  }), [series, min, max]);

  const bp = c.name === 'Blutdruck';
  const rows = (bp ? c.series.slice(0, 1) : c.series).flatMap((s) => s.points.map((p) => ({ ...p, source: bp ? 'Von Hand' : s.label })))
    .filter((p) => toMs(p.at) >= min).sort((a, b) => toMs(b.at) - toMs(a.at));
  const text = (p) => `${num(p.value)}${bp ? `/${num(p.value2)}` : ''}`;
  const last = rows[0];

  return (
    <article className="trend">
      <div className="trend-head">
        <h3>{c.name}</h3>
        {last && <div><b>{text(last)}</b> <span className="muted">{c.unit}</span></div>}
      </div>
      {last
        ? <div className="small muted">{whenText(last.at)} · {last.source}{last.extra ? ` · ${last.extra}` : ''}</div>
        : <p className="small muted">Keine Werte in diesem Zeitraum</p>}
      {last && (
        <>
          <div className="trend-legend small muted">
            {series.map((s) => <span key={s.label}><i className={s.color === OTHER ? 'key-square' : 'key-dot'} style={{ background: `var(--${s.color})` }} /> {s.label}</span>)}
          </div>
          <div className="trend-chart">
            <Line data={data} options={options} role="img" aria-label={`Verlauf ${c.name}, ${rows.length} Messungen, zuletzt ${text(last)} ${c.unit}`} />
          </div>
          <details className="small">
            <summary>Werte als Tabelle ({rows.length})</summary>
            <div className="table-wrap"><table>
              <thead><tr><th>Zeitpunkt</th><th>{c.unit}</th><th>Quelle</th></tr></thead>
              <tbody>{rows.slice(0, 200).map((p, i) => <tr key={i}><td>{whenText(p.at)}</td><td>{text(p)}</td><td>{p.source}{p.extra ? `, ${p.extra}` : ''}</td></tr>)}</tbody>
            </table></div>
            {rows.length > 200 && <p className="muted">Die neuesten 200 Werte</p>}
          </details>
        </>
      )}
    </article>
  );
}

// ---- Verlauf der Vitalwerte ----
export function Vitalwerte() {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [days, setDays] = useState(() => { try { const n = Number(localStorage.getItem('vitalDays') ?? 90); return RANGES.some(([r]) => r === n) ? n : 90; } catch { return 90; } });
  useEffect(() => { api('/api/vitals').then(setD).catch((e) => setError(e.message)); }, []);

  const charts = useMemo(() => (d ? buildCharts(d) : []), [d]);
  const [min, max] = useMemo(() => {
    const now = new Date();
    const times = charts.flatMap((c) => c.series.flatMap((s) => s.points.map((p) => toMs(p.at))));
    const end = times.reduce((a, b) => Math.max(a, b), now.getTime() - now.getTimezoneOffset() * 60000);
    const start = days ? end - days * DAY_MS : times.reduce((a, b) => Math.min(a, b), end - 7 * DAY_MS);
    const pad = (end - start) * 0.03;
    return [days ? start : start - pad, end + pad];
  }, [charts, days]);
  const pick = (n) => { setDays(n); try { localStorage.setItem('vitalDays', n); } catch {} };

  return (
    <Card title="Vitalwerte" icon={<HeartPulse size={16} />} wide>
      {error && <div className="alert">Vitalwerte konnten nicht geladen werden: {error}</div>}
      {!d && !error && <p className="muted">Lade …</p>}
      {d && !charts.length && <p className="muted">Noch keine Vitalwerte. Du erfasst sie unter <a className="link" href="#hinzufuegen">Hinzufügen</a>.</p>}
      {charts.length > 0 && (
        <>
          <div className="tabs vital-range" role="group" aria-label="Zeitraum">
            {RANGES.map(([n, label]) => <button key={n} className={`tab${days === n ? ' on' : ''}`} aria-pressed={days === n} onClick={() => pick(n)}>{label}</button>)}
          </div>
          <div className="trends">{charts.map((c) => <VitalChart key={c.name + c.unit} c={c} min={min} max={max} />)}</div>
        </>
      )}
    </Card>
  );
}
