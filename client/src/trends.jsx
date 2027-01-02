import React, { useEffect, useMemo, useState } from 'react';
import { Line } from 'react-chartjs-2';
import { ChartLine, ChevronDown, Search, Star } from 'lucide-react';
import { api, post, put, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import { Explanation } from './explanation.jsx';
import { DAY_MS, FILTERS, RANGES, bands, groupSeries, headline, lastMonth, seriesKey, status, toMs, visiblePoints, yRange } from './overview.js';
import { themed } from './theme.js';
import { Formel } from './formula.jsx';

const num = (v) => Number(v).toLocaleString('de-CH', { maximumFractionDigits: 3 });
// Mittelwerte gerundet: grosse Zahlen ohne, kleine mit einer Nachkommastelle
const meanNum = (v) => Number(v).toLocaleString('de-CH', { maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : 1 });
const monthName = (day) => new Date(toMs(day)).toLocaleDateString('de-CH', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const whenText = (at) => (at.length > 10 ? `${fmtDate(at)}, ${at.slice(11)} Uhr` : fmtDate(at));
// Blutdruck hat zwei Werte: oben/unten
const valueText = (p, fmt = num) => (p.value2 == null ? fmt(p.value) : `${fmt(p.value)}/${fmt(p.value2)}`);
const stepLabel = { day: whenText, week: (d) => `Woche ab ${fmtDate(d)}`, month: monthName };
// Erst beim Zeichnen lesen, damit hell und dunkel ohne Neuladen wechseln
const C = {
  get line() { return themed('teal-text'); },
  get band() { return themed('band'); },
  get bandEdge() { return themed('band-edge'); },
  get out() { return themed('warn'); },
  get plain() { return themed('neutral'); },
  get event() { return themed('violet'); },
  get text() { return themed('muted'); },
  get grid() { return themed('grid'); },
};

// Grün heisst im Bereich. Ohne bekannten Referenzbereich bleiben Punkt und Linie deshalb neutral grau.
const pointColor = (p) => ({ in: C.line, out: C.out })[status(p)] || C.plain;
const lineColor = (points) => (points.some(status) ? C.line : C.plain);

function refText(p) {
  return bounds(p) + (p.ref_source ? ` (${p.ref_source})` : '');
}

function bounds(p) {
  if (p.ref_low != null && p.ref_high != null) return `${num(p.ref_low)} bis ${num(p.ref_high)}`;
  if (p.ref_low != null) return `ab ${num(p.ref_low)}`;
  if (p.ref_high != null) return `bis ${num(p.ref_high)}`;
  return 'kein Referenzbereich';
}

// Achsenstriche auf Jahres- oder Monatsanfängen, passend zur Breite
export function timeTicks(min, max, width) {
  const months = (max - min) / (30.44 * DAY_MS);
  const room = Math.max(2, Math.floor(width / 62));
  const step = [1, 2, 3, 6, 12, 24, 60, 120].find((s) => months / s <= room) || 120;
  const out = [];
  if (months < 3.5) { // kurzer Zeitraum: Wochen statt Monate
    const every = Math.ceil((max - min) / (7 * DAY_MS) / room) * 7 * DAY_MS;
    for (let t = Math.ceil(min / DAY_MS) * DAY_MS; t <= max; t += every) out.push({ value: t });
    return out;
  }
  const d = new Date(min);
  let m = d.getUTCFullYear() * 12 + d.getUTCMonth();
  m = Math.ceil(m / step) * step;
  for (; ; m += step) {
    const t = Date.UTC(Math.floor(m / 12), m % 12, 1);
    if (t > max) break;
    if (t >= min) out.push({ value: t });
  }
  return out;
}

export function tickLabel(ms, short) {
  const d = new Date(ms);
  if (short) return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.`;
  return d.getUTCMonth() === 0
    ? String(d.getUTCFullYear())
    : `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCFullYear()).slice(2)}`;
}

const bandPlugin = {
  id: 'refBand',
  beforeDatasetsDraw(chart, _args, opts) {
    const { ctx, chartArea: a, scales: { x, y } } = chart;
    ctx.save();
    ctx.beginPath();
    ctx.rect(a.left, a.top, a.width, a.height);
    ctx.clip();
    for (const b of bands(opts.points || [], (v) => x.getPixelForValue(v), (v) => y.getPixelForValue(v), a)) {
      ctx.fillStyle = C.band;
      ctx.fillRect(b.left, b.top, b.right - b.left, b.bottom - b.top);
      ctx.strokeStyle = C.bandEdge;
      ctx.lineWidth = 1;
      for (const [on, yy] of [[b.edgeTop, b.top], [b.edgeBottom, b.bottom]]) {
        if (!on) continue;
        ctx.beginPath();
        ctx.moveTo(b.left, yy);
        ctx.lineTo(b.right, yy);
        ctx.stroke();
      }
    }
    ctx.restore();
  },
};

// Senkrechte Linien mit Nummer. Die Nummern stehen ausgeschrieben unter der Überschrift.
const eventPlugin = {
  id: 'events',
  beforeDatasetsDraw(chart, _args, opts) {
    const { ctx, chartArea: a, scales: { x } } = chart;
    ctx.save();
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    let group = null;
    const labels = [];
    for (const e of opts.items || []) {
      const px = x.getPixelForValue(toMs(e.day));
      ctx.strokeStyle = C.event;
      ctx.globalAlpha = 0.7;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(px, a.top);
      ctx.lineTo(px, a.bottom);
      ctx.stroke();
      // Dicht beieinander liegende Nummern zusammenfassen, zum Beispiel "2–4"
      if (group && px - group.last < 20) Object.assign(group, { last: px, to: e.nr });
      else labels.push(group = { first: px, last: px, from: e.nr, to: e.nr });
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = themed('violet-text');
    for (const g of labels) ctx.fillText(g.from === g.to ? g.from : `${g.from}–${g.to}`, (g.first + g.last) / 2, a.top - 5);
    ctx.restore();
  },
};

// Grosser Verlauf unter der angetippten Zeile
// more: zweite Quelle im selben Diagramm, zum Beispiel Eingaben von Hand neben dem Tagesmittel. Immer als Quadrate.
function TrendChart({ s, points, step, events, min, max, more, onDeleted }) {
  const fmt = s.daily ? meanNum : num;
  const { data, options } = useMemo(() => {
    const short = (max - min) / DAY_MS < 105;
    const dense = points.length > 45;
    const lines = points.some((p) => p.value2 != null) ? ['value', 'value2'] : ['value'];
    const second = { borderColor: themed('violet'), pointBackgroundColor: themed('violet'), pointStyle: 'rect' };
    return {
      data: {
        datasets: [...lines.map((field) => ({
          label: s.parameter,
          data: points.map((p) => ({ x: toMs(p.day), y: p[field] })),
          borderColor: lineColor(points),
          borderWidth: 2,
          pointRadius: points.map((p) => (p.out ? 6 : dense ? 0 : 4)),
          pointHoverRadius: 7,
          pointHitRadius: 14,
          pointStyle: points.map((p) => (p.out ? 'rectRot' : 'circle')),
          pointBackgroundColor: points.map(pointColor),
          pointBorderColor: themed('surface'),
          pointBorderWidth: 1.5,
          ...(field === 'value2' && second),
        })), ...(more ? [{
          label: more.label,
          data: more.points.map((p) => ({ x: toMs(p.day), y: p.value })),
          borderWidth: 2, pointRadius: more.dots ? 4 : more.points.length > 60 ? 0 : 4, pointHoverRadius: 7, pointHitRadius: 14, pointBorderColor: themed('surface'), pointBorderWidth: 1.5,
          ...second,
          showLine: !more.dots,
        }] : [])],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        layout: { padding: { top: 16, right: 6 } },
        scales: {
          x: {
            type: 'linear', min, max,
            afterBuildTicks: (axis) => { axis.ticks = timeTicks(min, max, axis.width || 300); },
            ticks: { color: C.text, maxRotation: 0, autoSkip: false, font: { size: 11 }, callback: (v) => tickLabel(v, short) },
            grid: { color: C.grid },
          },
          y: {
            ...yRange(more ? [...points, ...more.points] : points),
            afterFit: (axis) => { axis.width = 48; },
            ticks: { color: C.text, maxTicksLimit: 5, includeBounds: false, font: { size: 11 }, callback: (v) => num(v) },
            grid: { color: C.grid },
          },
        },
        plugins: {
          legend: { display: false },
          refBand: { points },
          events: { items: events },
          tooltip: {
            displayColors: false,
            filter: (_item, i) => i === 0,
            callbacks: {
              title: ([i]) => (i.datasetIndex < lines.length ? stepLabel[step](points[i.dataIndex].day) : whenText(more.points[i.dataIndex].day)),
              label: (i) => {
                if (i.datasetIndex >= lines.length) return `${more.label}: ${num(more.points[i.dataIndex].value)} ${s.unit}`;
                const p = points[i.dataIndex];
                const value = `${step === 'day' ? '' : 'Ø '}${valueText(p, fmt)} ${s.unit}`;
                if ((s.daily || s.derived) && !s.band) return value;
                if (s.band) return [`${value}${p.out ? ' (ausserhalb)' : ''}`, `Bandbreite: ${bounds(p)}`];
                return [`${value}${p.out ? ' (ausserhalb)' : ''}`, `Referenz: ${refText(p)}`, ...(p.original ? [`Im Befund: ${p.original}`] : []), ...(p.lab ? [p.lab] : [])];
              },
            },
          },
        },
      },
    };
  }, [s, points, step, events, min, max, more]);

  const withRef = s.band || (!s.daily && !s.derived);
  const legend = points.some((p) => p.value2 != null) ? ['Oberer Wert (systolisch)', 'Unterer Wert (diastolisch)'] : more && [more.main, more.label];
  // Eine zweite Linie (Ruhepuls) hat ihre eigene Zeile samt Tabelle, einzelne Eingaben von Hand nur hier
  const table = [...points.map((p) => ({ p })), ...(more?.dots ? more.points.map((p) => ({ p, extra: true })) : [])].sort((a, b) => toMs(b.p.day) - toMs(a.p.day));
  return (
    <>
      <div className="trend-chart">
        <Line data={data} options={options} plugins={[bandPlugin, eventPlugin]} role="img" aria-label={`Verlauf ${s.parameter}, ${points.length} Punkte im Zeitraum`} />
      </div>
      {legend && (
        <div className="trend-legend small muted">
          <span><i className="key-dot key-plain" /> {legend[0]}</span>
          <span><i className="key-square" style={{ background: 'var(--violet)' }} /> {legend[1]}</span>
        </div>
      )}
      {step !== 'day' && <p className="small muted trend-note">Durchschnitt pro {step === 'week' ? 'Woche' : 'Monat'}</p>}
      {events.length > 0 && (
        <ol className="trend-events small">
          {events.map((e) => <li key={e.nr}>{fmtDate(e.day)}: {e.text}</li>)}
        </ol>
      )}
      <details className="small">
        <summary>Werte als Tabelle ({table.length})</summary>
        <div className="table-wrap"><table>
          <thead><tr><th>Datum</th><th>Wert</th>{withRef && <th>{s.band ? 'Bandbreite' : 'Referenz'}</th>}{(withRef || more) && !s.band && <th>Quelle</th>}{s.daily && <th></th>}</tr></thead>
          <tbody>{table.map(({ p, extra }, i) => (
            <tr key={i}><td>{extra ? whenText(p.day) : stepLabel[step](p.day)}</td><td>{valueText(p, extra ? num : fmt)}{p.out ? ' ◆' : ''}{p.original && <span className="muted"> (Befund: {p.original})</span>}</td>{withRef && <td>{extra ? '–' : (s.band ? bounds(p) : refText(p))}</td>}{(withRef || more) && !s.band && <td>{extra ? more.label : p.lab || more?.main || '–'}</td>}
              {s.daily && <td>{!extra && p.ids?.length ? <button type="button" className="btn" onClick={async () => {
                if (!window.confirm(`Apple-Wert vom ${fmtDate(p.day)} löschen? Ein späterer Import kann denselben Tag wieder bringen.`)) return;
                await post('/api/values/apple-delete', { ids: p.ids });
                onDeleted?.();
              }}>Löschen</button> : null}</td>}
            </tr>
          ))}</tbody>
        </table></div>
      </details>
    </>
  );
}

// Kleiner Verlauf in der Zeile, gleiche Skalen und gleiches Referenzband wie die grosse Grafik
const MINI = { left: 0, top: 0, right: 92, bottom: 44 };
function Mini({ points, min, max }) {
  if (!points.length) return <span className="mini mini-empty" aria-hidden="true" />;
  const r = yRange(points);
  const x = (ms) => 6 + ((ms - min) / (max - min)) * (MINI.right - 12);
  const y = (v) => 6 + ((r.max - v) / (r.max - r.min)) * (MINI.bottom - 12);
  const last = points[points.length - 1];
  const lx = x(toMs(last.day));
  const ly = y(last.value);
  return (
    <svg className="mini" viewBox={`0 0 ${MINI.right} ${MINI.bottom}`} aria-hidden="true">
      {bands(points, x, y, MINI).map((b, i) => <rect key={i} x={b.left} y={b.top} width={b.right - b.left} height={b.bottom - b.top} fill={C.band} />)}
      {(last.value2 == null ? ['value'] : ['value', 'value2']).map((f) => (
        <polyline key={f} points={points.map((p) => `${x(toMs(p.day)).toFixed(1)},${y(p[f]).toFixed(1)}`).join(' ')} fill="none" stroke={lineColor(points)} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      ))}
      {last.value2 != null && <circle cx={lx} cy={y(last.value2)} r="4.5" fill={pointColor(last)} stroke="var(--surface)" />}
      {last.out
        ? <rect x={lx - 4} y={ly - 4} width="8" height="8" fill={C.out} stroke="var(--surface)" transform={`rotate(45 ${lx} ${ly})`} />
        : <circle cx={lx} cy={ly} r="4.5" fill={pointColor(last)} stroke="var(--surface)" />}
    </svg>
  );
}

const STATUS = { in: 'im Referenzbereich', out: 'ausserhalb des Referenzbereichs' };
const BAND = { in: 'in der Bandbreite', out: 'ausserhalb der Bandbreite' };

// Erklärung mit festem Text und, auf Klick, durch Akte fragen. Gibt es nur für Werte aus Befunden, Import oder «Manuell eingeben».
function Erklaerung({ parameter, unit, answer, onAsk }) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    let current = true;
    api('/api/values?parameter=' + encodeURIComponent(parameter)).then((r) => { if (current) setRows(r); }).catch(() => { if (current) setRows([]); });
    return () => { current = false; };
  }, [parameter]);
  return rows && <Explanation param={parameter} rows={rows.filter((r) => unit == null || (r.unit || '') === unit)} answer={answer} onAsk={onAsk} />;
}

// Durchschnitt rechts in der Zeile, mit den Zahlen dahinter
function MittelFormel({ s }) {
  const { day, sum, n } = lastMonth(s);
  return <Formel id="mittelwert" name={s.parameter} values={[['Monat', monthName(day)], ['Summe', meanNum(sum)], ['Tage mit Wert', n]]} calc={`${meanNum(sum)} ÷ ${n} = ${meanNum(sum / n)}${s.unit && ` ${s.unit}`}`} />;
}

function BmiFormel({ b }) {
  const m = num(b.groesse_cm / 100);
  const bmi = num(Math.round((b.gewicht / (b.groesse_cm / 100) ** 2) * 10) / 10);
  return <Formel id="bmi" values={[['Datum', fmtDate(b.day)], ['Gewicht', `${num(b.gewicht)} kg`], ['Grösse', `${m} m`]]} calc={`${num(b.gewicht)} ÷ (${m} × ${m}) = ${bmi} kg/m²`} />;
}

// Zeile ohne Verlauf (kein Datum oder keine Zahl), die Erklärung lässt sich trotzdem öffnen
function OhneVerlauf({ parameter, text, answer, onAsk }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{parameter}: {text}</summary>
      {open && <Erklaerung parameter={parameter} answer={answer} onAsk={onAsk} />}
    </details>
  );
}

function Row({ s, range, events, open, onToggle, favorite, onFavorite, second, onDeleted, children }) {
  const { points, step } = useMemo(() => visiblePoints(s, range.from), [s, range]);
  const more = useMemo(() => {
    const inside = second?.points.filter((p) => toMs(p.day) >= range.from);
    return inside?.length ? { ...second, points: inside } : undefined;
  }, [second, range]);
  const last = useMemo(() => headline(s), [s]);
  const mark = s.band ? s.points[s.points.length - 1] : last;
  const state = status(mark);
  const labels = s.band ? BAND : STATUS;
  const converted = s.points.findLast((p) => p.original);
  const shown = useMemo(() => events.filter((e) => toMs(e.day) >= range.min && toMs(e.day) <= range.max), [events, range]);
  return (
    <li className="value-item">
      <div className="value-line">
        <button className="value-row" aria-expanded={open} onClick={onToggle}>
          <Mini points={points} min={range.min} max={range.max} />
          <span className="value-name">{s.parameter}</span>
          <span className="value-last">
            <span><b>{valueText(last, s.daily ? meanNum : num)}</b>{s.unit !== s.parameter && ` ${s.unit.replace('Schläge/', '/')}`}</span>
            <span className="muted small">{last.mean ? `Ø ${monthName(last.day)}` : fmtDate(last.day)}</span>
          </span>
          <span className="value-state">{state && <><i className={state === 'out' ? 'key-out' : 'key-dot'} /><span className="sr-only">{labels[state]}</span></>}</span>
        </button>
        <button className={`star${favorite ? ' on' : ''}`} aria-pressed={favorite} aria-label={`${s.parameter} als Favorit`} title="Favorit" onClick={onFavorite}>
          <Star size={18} fill={favorite ? 'currentColor' : 'none'} />
        </button>
      </div>
      {open && (
        <div className="value-detail">
          {s.derived && <p className="small muted trend-note">Berechnet aus Gewicht und Grösse im Profil <BmiFormel b={s.basis} /></p>}
          {s.daily && last.mean && <p className="small muted trend-note">Ø {monthName(last.day)}: {meanNum(last.value)} {s.unit} <MittelFormel s={s} /></p>}
          {converted && <p className="small muted trend-note">Ältere Werte in anderer Einheit sind umgerechnet <Formel id="umrechnung" name={s.parameter} values={[['Datum', fmtDate(converted.day)], ['Im Befund', converted.original]]} calc={`${converted.original} = ${num(converted.value)} ${s.unit}`} /></p>}
          {s.band && <p className="small muted trend-note">{status(mark) ? `Bandbreite: ${bounds(mark)}` : 'Keine Bandbreite erfasst'}</p>}
          {!s.daily && !s.derived && <p className="small muted trend-note">{status(last) ? `Referenz der letzten Messung: ${refText(last)}` : 'Kein Referenzbereich bekannt'}</p>}
          {points.length
            ? <TrendChart s={s} points={points} step={step} events={shown} min={range.min} max={range.max} more={more} onDeleted={onDeleted} />
            : <p className="muted">Keine Messung in diesem Zeitraum. Wähle oben einen längeren.</p>}
          {children}
        </div>
      )}
    </li>
  );
}

const RANGE_KEY = 'uebersicht-zeitraum';
function savedRange() {
  try {
    const id = localStorage.getItem(RANGE_KEY);
    if (RANGES.some((r) => r.id === id)) return id;
  } catch {}
  return '1y';
}

// ---- Übersicht aller Werte: Zeile mit Mini-Verlauf, Antippen öffnet den grossen ----
export function Verlaeufe({ refreshKey }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [rangeId, setRangeId] = useState(savedRange);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('alle');
  const [weights, setWeights] = useState([]); // von Hand, mit Uhrzeit
  const [known, setKnown] = useState([]); // Werte, zu denen es eine Erklärung geben kann
  const [answers, setAnswers] = useState({}); // je Wert, damit ein Wechsel nichts verwirft und kein zweiter Aufruf nötig ist
  const [open, setOpen] = useState(null);
  const [favorites, setFavorites] = useState([]);
  const [favError, setFavError] = useState('');
  const load = () => {
    api('/api/trends').then((r) => { setD(r); setFavorites(r.favorites); setError(''); }).catch((e) => setError(e.message));
    api('/api/vitals').then((v) => setWeights(v.manual.filter((m) => m.name === 'Gewicht').map((m) => ({ day: m.at, value: m.value })))).catch(() => {});
    api('/api/parameters').then(setKnown).catch(() => {});
  };
  useEffect(load, [refreshKey]);

  async function explain(p) {
    setAnswers((a) => ({ ...a, [p]: { busy: true } }));
    try {
      const r = await post('/api/explain', { parameter: p });
      setAnswers((a) => ({ ...a, [p]: { text: r.reply } }));
    } catch (e) {
      setAnswers((a) => ({ ...a, [p]: { error: e.message } }));
    }
  }

  // Von Hand und Apple Health bleiben im selben Diagramm unterscheidbar
  const second = useMemo(() => {
    const rest = d?.series.find((s) => s.parameter === 'Ruhepuls' && s.daily);
    return {
      Gewicht: weights.length ? { main: 'Tagesmittel', label: 'Von Hand', dots: true, points: weights } : undefined,
      Herzfrequenz: rest && { main: 'Von Hand', label: 'Ruhepuls, Apple Health', points: rest.points },
    };
  }, [d, weights]);

  const events = useMemo(() => (d?.events || []).map((e, i) => ({ ...e, nr: String(i + 1) })), [d]);
  const range = useMemo(() => {
    const { days } = RANGES.find((r) => r.id === rangeId);
    const all = (d?.series || []).flatMap((s) => [s.points[0].day, s.points[s.points.length - 1].day]).map(toMs);
    const now = Math.floor(Date.now() / DAY_MS) * DAY_MS;
    const hi = Math.max(now, ...all);
    if (days) {
      const pad = days * 0.02 * DAY_MS;
      return { from: now - days * DAY_MS, min: now - days * DAY_MS - pad, max: hi + pad };
    }
    const lo = Math.min(now, ...all);
    const pad = Math.max((hi - lo) * 0.03, 15 * DAY_MS);
    return { from: -Infinity, min: lo - pad, max: hi + pad };
  }, [d, rangeId]);

  function chooseRange(id) {
    setRangeId(id);
    try { localStorage.setItem(RANGE_KEY, id); } catch {}
  }

  async function toggleFavorite(parameter) {
    const on = !favorites.includes(parameter);
    const apply = (yes) => setFavorites((f) => (yes ? [...f.filter((p) => p !== parameter), parameter] : f.filter((p) => p !== parameter)));
    setFavError('');
    apply(on);
    try {
      await put('/api/favorites', { parameter, on });
    } catch (e) {
      apply(!on);
      setFavError(`Favorit nicht gespeichert: ${e.message}`);
    }
  }

  const groups = groupSeries(d?.series || [], favorites, search, filter);
  const filters = FILTERS.filter(([id]) => id === 'alle' || id === filter || groupSeries(d?.series || [], favorites, '', id).length);
  return (
    <Card title="Alle Werte" icon={<ChartLine size={16} />} wide>
      {error && <div className="alert">Werte konnten nicht geladen werden: {error}</div>}
      {favError && <div className="alert" role="alert">{favError}</div>}
      {!d && !error && <p className="muted">Lade …</p>}
      {d && !d.series.length && <p className="muted">Noch keine Werte mit Datum</p>}
      {d && d.series.length > 0 && (
        <>
          <div className="value-tools">
            <label className="value-range"><span className="sr-only">Zeitraum</span>
              <select value={rangeId} onChange={(e) => chooseRange(e.target.value)}>
                {RANGES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select><ChevronDown size={18} aria-hidden="true" />
            </label>
            <label className="value-search"><Search size={16} aria-hidden="true" /><span className="sr-only">Wert suchen</span>
              <input className="input" type="search" placeholder="Wert suchen" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
          </div>
          <div className="tabs value-filter" role="group" aria-label="Werte filtern">
            {filters.map(([id, label]) => <button key={id} type="button" className={`tab${filter === id ? ' on' : ''}`} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}
          </div>
          <div className="trend-legend small muted">
            <span><i className="key-band" /> Referenzbereich des Befunds oder eigene Bandbreite</span>
            <span><i className="key-dot" /> im Bereich</span>
            <span><i className="key-out" /> ausserhalb</span>
            <span><i className="key-dot key-plain" /> ohne Bereich</span>
          </div>
          {!groups.length && <p className="muted">{search.trim() ? `Kein Wert passt zu «${search.trim()}»` : 'Keine Werte in dieser Auswahl'}</p>}
          {groups.map((g) => (
            <section key={g.title}>
              <h3 className="value-group">{g.title}</h3>
              <ul className="values">
                {g.items.map((s) => {
                  const key = seriesKey(s);
                  return (
                    <Row key={key} s={s} range={range} events={events} open={open === key} onToggle={() => setOpen(open === key ? null : key)}
                      favorite={favorites.includes(s.parameter)} onFavorite={() => toggleFavorite(s.parameter)}
                      second={(s.parameter !== 'Gewicht' || s.daily) ? second[s.parameter] : undefined} onDeleted={load}>
                      {!s.derived && known.includes(s.parameter) && <Erklaerung parameter={s.parameter} unit={s.unit} answer={answers[s.parameter]} onAsk={() => explain(s.parameter)} />}
                    </Row>
                  );
                })}
              </ul>
            </section>
          ))}
        </>
      )}
      {d?.undated.length > 0 && (
        <div className="small"><h3>Ohne gültiges Datum, nicht eingezeichnet</h3>
          {d.undated.map((u, i) => <OhneVerlauf key={i} parameter={u.parameter} text={`${num(u.value)} ${u.unit}`} answer={answers[u.parameter]} onAsk={() => explain(u.parameter)} />)}</div>
      )}
      {d?.textual.length > 0 && (
        <div className="small"><h3>Ohne Zahlenwert</h3>
          {d.textual.map((u, i) => <OhneVerlauf key={i} parameter={u.parameter} text={`${u.text} (${fmtDate(u.day)})`} answer={answers[u.parameter]} onAsk={() => explain(u.parameter)} />)}</div>
      )}
    </Card>
  );
}
