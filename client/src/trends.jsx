import React, { useEffect, useMemo, useState } from 'react';
import { Line } from 'react-chartjs-2';
import { ChartLine, ChevronDown, Search, Star } from 'lucide-react';
import { api, put, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import { DAY_MS, RANGES, bands, groupSeries, headline, seriesKey, status, toMs, visiblePoints, yRange } from './overview.js';
import { themed } from './theme.js';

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
function timeTicks(min, max, width) {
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

function tickLabel(ms, short) {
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
function TrendChart({ s, points, step, events, min, max }) {
  const fmt = s.daily ? meanNum : num;
  const { data, options } = useMemo(() => {
    const short = (max - min) / DAY_MS < 105;
    const dense = points.length > 45;
    const lines = points.some((p) => p.value2 != null) ? ['value', 'value2'] : ['value'];
    return {
      data: {
        datasets: lines.map((field) => ({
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
        })),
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
            ...yRange(points),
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
              title: (items) => stepLabel[step](points[items[0].dataIndex].day),
              label: (i) => {
                const p = points[i.dataIndex];
                const value = `${step === 'day' ? '' : 'Ø '}${valueText(p, fmt)} ${s.unit}`;
                if (s.daily || s.derived) return value;
                return [`${value}${p.out ? ' (ausserhalb)' : ''}`, `Referenz: ${refText(p)}`, ...(p.original ? [`Im Befund: ${p.original}`] : []), ...(p.lab ? [p.lab] : [])];
              },
            },
          },
        },
      },
    };
  }, [s, points, step, events, min, max]);

  const withRef = !s.daily && !s.derived;
  return (
    <>
      <div className="trend-chart">
        <Line data={data} options={options} plugins={[bandPlugin, eventPlugin]} role="img" aria-label={`Verlauf ${s.parameter}, ${points.length} Punkte im Zeitraum`} />
      </div>
      {step !== 'day' && <p className="small muted trend-note">Durchschnitt pro {step === 'week' ? 'Woche' : 'Monat'}</p>}
      {events.length > 0 && (
        <ol className="trend-events small">
          {events.map((e) => <li key={e.nr}>{fmtDate(e.day)}: {e.text}</li>)}
        </ol>
      )}
      <details className="small">
        <summary>Werte als Tabelle ({points.length})</summary>
        <div className="table-wrap"><table>
          <thead><tr><th>Datum</th><th>Wert</th>{withRef && <><th>Referenz</th><th>Quelle</th></>}</tr></thead>
          <tbody>{[...points].reverse().map((p, i) => (
            <tr key={i}><td>{stepLabel[step](p.day)}</td><td>{valueText(p, fmt)}{p.out ? ' ◆' : ''}{p.original && <span className="muted"> (Befund: {p.original})</span>}</td>{withRef && <><td>{refText(p)}</td><td>{p.lab || '–'}</td></>}</tr>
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

function Row({ s, range, events, open, onToggle, favorite, onFavorite }) {
  const { points, step } = useMemo(() => visiblePoints(s, range.from), [s, range]);
  const last = useMemo(() => headline(s), [s]);
  const state = status(last);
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
          <span className="value-state">{state && <><i className={state === 'out' ? 'key-out' : 'key-dot'} /><span className="sr-only">{STATUS[state]}</span></>}</span>
        </button>
        <button className={`star${favorite ? ' on' : ''}`} aria-pressed={favorite} aria-label={`${s.parameter} als Favorit`} title="Favorit" onClick={onFavorite}>
          <Star size={18} fill={favorite ? 'currentColor' : 'none'} />
        </button>
      </div>
      {open && (
        <div className="value-detail">
          {s.derived && <p className="small muted trend-note">Berechnet aus Gewicht und Grösse im Profil</p>}
          {!s.daily && !s.derived && <p className="small muted trend-note">{status(last) ? `Referenz der letzten Messung: ${refText(last)}` : 'Kein Referenzbereich bekannt'}</p>}
          {points.length
            ? <TrendChart s={s} points={points} step={step} events={shown} min={range.min} max={range.max} />
            : <p className="muted">Keine Messung in diesem Zeitraum. Wähle oben einen längeren.</p>}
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
export function Verlaeufe() {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [rangeId, setRangeId] = useState(savedRange);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(null);
  const [favorites, setFavorites] = useState([]);
  const [favError, setFavError] = useState('');
  useEffect(() => {
    api('/api/trends').then((r) => { setD(r); setFavorites(r.favorites); }).catch((e) => setError(e.message));
  }, []);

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

  const groups = groupSeries(d?.series || [], favorites, search);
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
          <div className="trend-legend small muted">
            <span><i className="key-band" /> Referenzbereich des Befunds</span>
            <span><i className="key-dot" /> im Bereich</span>
            <span><i className="key-out" /> ausserhalb</span>
            <span><i className="key-dot key-plain" /> ohne Referenzbereich</span>
          </div>
          {!groups.length && <p className="muted">Kein Wert passt zu «{search.trim()}»</p>}
          {groups.map((g) => (
            <section key={g.title}>
              <h3 className="value-group">{g.title}</h3>
              <ul className="values">
                {g.items.map((s) => {
                  const key = seriesKey(s);
                  return (
                    <Row key={key} s={s} range={range} events={events} open={open === key} onToggle={() => setOpen(open === key ? null : key)}
                      favorite={favorites.includes(s.parameter)} onFavorite={() => toggleFavorite(s.parameter)} />
                  );
                })}
              </ul>
            </section>
          ))}
        </>
      )}
      {d?.undated.length > 0 && (
        <div className="small"><h3>Ohne gültiges Datum, nicht eingezeichnet</h3>
          {d.undated.map((u, i) => <div key={i}>{u.parameter}: {num(u.value)} {u.unit}</div>)}</div>
      )}
      {d?.textual.length > 0 && (
        <div className="small"><h3>Ohne Zahlenwert</h3>
          {d.textual.map((u, i) => <div key={i}>{u.parameter}: {u.text} ({fmtDate(u.day)})</div>)}</div>
      )}
    </Card>
  );
}
