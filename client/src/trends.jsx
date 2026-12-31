import React, { useEffect, useMemo, useState } from 'react';
import { Line } from 'react-chartjs-2';
import { ChartLine } from 'lucide-react';
import { api, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';

const DAY_MS = 86400000;
const toMs = (day) => Date.parse(`${day}T00:00:00Z`);
const num = (v) => Number(v).toLocaleString('de-CH', { maximumFractionDigits: 3 });
const msToDate = (ms) => fmtDate(new Date(ms).toISOString().slice(0, 10));
const C = { line: '#0f766e', band: '#14b8a62e', bandEdge: '#14b8a680', out: '#b45309', event: '#8b5cf6', text: '#6b7490', grid: '#eef0f6' };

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

function tickLabel(ms) {
  const d = new Date(ms);
  return d.getUTCMonth() === 0
    ? String(d.getUTCFullYear())
    : `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCFullYear()).slice(2)}`;
}

// Band je Befund: gilt bis zur Mitte zum nächsten Messpunkt. Ohne Referenzbereich bleibt die Stelle leer.
const bandPlugin = {
  id: 'refBand',
  beforeDatasetsDraw(chart, _args, opts) {
    const { ctx, chartArea: a, scales: { x, y } } = chart;
    const pts = opts.points || [];
    ctx.save();
    ctx.beginPath();
    ctx.rect(a.left, a.top, a.width, a.height);
    ctx.clip();
    pts.forEach((p, i) => {
      if (p.ref_low == null && p.ref_high == null) return;
      const px = x.getPixelForValue(toMs(p.day));
      const left = i ? (x.getPixelForValue(toMs(pts[i - 1].day)) + px) / 2 : a.left;
      const right = i < pts.length - 1 ? (x.getPixelForValue(toMs(pts[i + 1].day)) + px) / 2 : a.right;
      const top = p.ref_high != null ? y.getPixelForValue(p.ref_high) : a.top;
      const bottom = p.ref_low != null ? y.getPixelForValue(p.ref_low) : a.bottom;
      ctx.fillStyle = C.band;
      ctx.fillRect(left, top, right - left, bottom - top);
      ctx.strokeStyle = C.bandEdge;
      ctx.lineWidth = 1;
      for (const [on, yy] of [[p.ref_high != null, top], [p.ref_low != null, bottom]]) {
        if (!on) continue;
        ctx.beginPath();
        ctx.moveTo(left, yy);
        ctx.lineTo(right, yy);
        ctx.stroke();
      }
    });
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
    ctx.fillStyle = '#6d28d9';
    for (const g of labels) ctx.fillText(g.from === g.to ? g.from : `${g.from}–${g.to}`, (g.first + g.last) / 2, a.top - 5);
    ctx.restore();
  },
};

function TrendChart({ s, events, min, max }) {
  const last = s.points[s.points.length - 1];
  const { data, options } = useMemo(() => {
    const ys = s.points.flatMap((p) => [p.value, p.ref_low, p.ref_high]).filter((v) => v != null);
    const lo = Math.min(...ys);
    const hi = Math.max(...ys);
    const pad = (hi - lo || Math.abs(hi) || 1) * 0.12;
    return {
      data: {
        datasets: [{
          label: s.parameter,
          data: s.points.map((p) => ({ x: toMs(p.day), y: p.value })),
          borderColor: C.line,
          borderWidth: 2,
          pointRadius: s.points.map((p) => (p.out ? 6 : 4)),
          pointHoverRadius: 7,
          pointHitRadius: 14,
          pointStyle: s.points.map((p) => (p.out ? 'rectRot' : 'circle')),
          pointBackgroundColor: s.points.map((p) => (p.out ? C.out : C.line)),
          pointBorderColor: '#fff',
          pointBorderWidth: 1.5,
        }],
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
            ticks: { color: C.text, maxRotation: 0, autoSkip: false, font: { size: 11 }, callback: tickLabel },
            grid: { color: C.grid },
          },
          y: {
            min: lo >= 0 ? Math.max(0, lo - pad) : lo - pad,
            max: hi + pad,
            afterFit: (axis) => { axis.width = 48; }, // gleiche Breite, damit die Zeitachsen fluchten
            ticks: { color: C.text, maxTicksLimit: 5, includeBounds: false, font: { size: 11 }, callback: (v) => num(v) },
            grid: { color: C.grid },
          },
        },
        plugins: {
          legend: { display: false },
          refBand: { points: s.points },
          events: { items: events },
          tooltip: {
            displayColors: false,
            callbacks: {
              title: (items) => msToDate(items[0].parsed.x),
              label: (i) => {
                const p = s.points[i.dataIndex];
                return [`${num(p.value)} ${s.unit}${p.out ? ' (ausserhalb)' : ''}`, `Referenz: ${refText(p)}`, ...(p.original ? [`Im Befund: ${p.original}`] : []), ...(p.lab ? [p.lab] : [])];
              },
            },
          },
        },
      },
    };
  }, [s, events, min, max]);

  return (
    <article className="trend">
      <div className="trend-head">
        <h3>{s.parameter}</h3>
        <div><b>{num(last.value)}</b> <span className="muted">{s.unit || 'ohne Einheit'}</span></div>
      </div>
      <div className="small muted">{fmtDate(last.day)} · Referenz: {refText(last)}{last.out ? ' · ◆ ausserhalb' : ''}</div>
      <div className="trend-chart">
        <Line data={data} options={options} plugins={[bandPlugin, eventPlugin]} role="img" aria-label={`Verlauf ${s.parameter}, ${s.points.length} Messungen, zuletzt ${num(last.value)} ${s.unit}`} />
      </div>
      <details className="small">
        <summary>Werte als Tabelle ({s.points.length})</summary>
        <div className="table-wrap"><table>
          <thead><tr><th>Datum</th><th>Wert</th><th>Referenz</th><th>Labor</th></tr></thead>
          <tbody>{[...s.points].reverse().map((p, i) => (
            <tr key={i}><td>{fmtDate(p.day)}</td><td>{num(p.value)}{p.out ? ' ◆' : ''}{p.original && <span className="muted"> (Befund: {p.original})</span>}</td><td>{refText(p)}</td><td>{p.lab || '–'}</td></tr>
          ))}</tbody>
        </table></div>
      </details>
    </article>
  );
}

// ---- Verläufe aller Werte ----
export function Verlaeufe() {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/api/trends').then(setD).catch((e) => setError(e.message)); }, []);

  const events = useMemo(() => (d?.events || []).map((e, i) => ({ ...e, nr: String(i + 1) })), [d]);
  const range = useMemo(() => {
    const days = [...(d?.series || []).flatMap((s) => s.points.map((p) => p.day)), ...events.map((e) => e.day)].map(toMs);
    if (!days.length) return null;
    const lo = days.reduce((a, b) => Math.min(a, b));
    const hi = days.reduce((a, b) => Math.max(a, b));
    const pad = Math.max((hi - lo) * 0.03, 15 * DAY_MS);
    return { min: lo - pad, max: hi + pad };
  }, [d, events]);

  return (
    <Card title="Verläufe aller Werte" icon={<ChartLine size={16} />} wide>
      {error && <div className="alert">Verläufe konnten nicht geladen werden: {error}</div>}
      {!d && !error && <p className="muted">Lade …</p>}
      {d && !d.series.length && <p className="muted">Noch keine Werte mit Datum</p>}
      {d && d.series.length > 0 && (
        <>
          <div className="trend-legend small muted">
            <span><i className="key-band" /> Referenzbereich des Befunds</span>
            <span><i className="key-dot" /> im Bereich</span>
            <span><i className="key-out" /> ausserhalb</span>
            {events.length > 0 && <span><i className="key-event" /> Medikament</span>}
          </div>
          {events.length > 0 && (
            <ol className="trend-events small">
              {events.map((e) => <li key={e.nr}>{fmtDate(e.day)}: {e.text}</li>)}
            </ol>
          )}
          <div className="trends">
            {d.series.map((s) => <TrendChart key={s.parameter + '|' + s.unit} s={s} events={events} {...range} />)}
          </div>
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
