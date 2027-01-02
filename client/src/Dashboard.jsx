import React, { useEffect, useState } from 'react';
import { api, fmtDate, put } from './api.js';
import { choose, period, ranges, seriesKey, today } from './dashboard.js';
import './dashboard.css';

const num = n => n.toLocaleString('de-CH', { maximumSignificantDigits: 6 });
const reading = p => (p.sign || '') + num(p.value) + (p.value2 != null ? ' / ' + num(p.value2) : '');

export function Range({ days, change }) {
  return <div className="dash-range" role="group" aria-label="Zeitraum">
    {ranges.map(n => <button key={n} type="button" aria-pressed={days === n} onClick={() => change(n)}>{n ? n + ' Tage' : 'Alle'}</button>)}
  </div>;
}

function Spark({ points }) {
  if (points.length < 2 || points.some(p => p.sign)) return null;
  const values = points.map(p => p.value);
  const paired = points.every(p => Number.isFinite(p.value2));
  if (!paired && points.some(p => p.value2 != null)) return null;
  const both = paired ? values.concat(points.map(p => p.value2)) : values;
  const lo = both.reduce((a,b) => Math.min(a,b)), span = both.reduce((a,b) => Math.max(a,b)) - lo;
  const times = points.map(p => Date.parse(p.day.slice(0,10)));
  const duration = times.at(-1) - times[0];
  if (!(duration > 0)) return null;
  const y = v => span ? 37 - 32 * (v-lo)/span : 21;
  const xy = values.map((v,i) => [3 + (times[i] - times[0]) * 194 / duration, y(v)]);
  return <svg className="dash-spark" viewBox="0 0 200 42" aria-hidden="true">
    <polyline points={xy.map(p => p.join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    {paired && <polyline points={xy.map(([x],i) => [x, y(points[i].value2)].join(',')).join(' ')} fill="none" stroke="var(--muted)" strokeDasharray="4 2" strokeWidth="2" />}
    <circle cx="197" cy={xy.at(-1)[1]} r="3" fill="currentColor" />
  </svg>;
}

function Metric({ s, end, days }) {
  const [expanded, setExpanded] = useState(false);
  const { visible, last, diff } = period(s.points, end, days);
  const recent = last || s.points.filter(p => p.day.slice(0,10) <= end).at(-1);
  return <details className="dash-metric" onToggle={e => setExpanded(e.currentTarget.open)}>
    <summary>
      <span className="dash-name">{s.parameter}</span>
      {last ? <>
        <span className="dash-reading">{reading(last)} <small>{s.unit}</small></span>
        <span className="small muted">{fmtDate(last.day)} · {visible.length} {visible.length === 1 ? 'Wert' : 'Werte'}</span>
        <Spark points={visible} />
        {last.value2 != null && visible.length > 1 && visible.every(p => Number.isFinite(p.value2) && !p.sign) && visible[0].day.slice(0,10) !== last.day.slice(0,10) && <span className="small">Zweiter Wert gestrichelt</span>}
        {diff != null && <span className="small">{diff > 0 ? '+' : ''}{num(diff)} {s.unit} seit {fmtDate(visible[0].day)}</span>}
      </> : <span className="small muted">Keine Messung im Zeitraum{recent && ' · letzter Wert am ' + fmtDate(recent.day)}</span>}
    </summary>
    {expanded && <div className="dash-values" tabIndex={0}>
      {[...visible].reverse().map((p,i) => <p key={i}>{fmtDate(p.day)}{p.day.length > 10 ? ' ' + p.day.slice(11,16) : ''} · <b>{reading(p)} {s.unit}</b>
        {p.original && <> (Original {p.original})</>}{p.lab && <> · {p.lab}</>}
        {(p.ref_low != null || p.ref_high != null) && <span className="muted"> · Referenz {p.ref_low ?? '–'} bis {p.ref_high ?? '–'}</span>}
      </p>)}
      <a href="#werte">Alle Werte öffnen</a>
    </div>}
  </details>;
}

export function Dashboard({ refreshKey, own, active }) {
  const [data, setData] = useState(null);
  const [days, setDays] = useState(90);
  const [edit, setEdit] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!active) return;
    let live = true;
    Promise.all([api('/api/trends'), api('/api/dashboard/selection')]).then(([r, selection]) => {
      if (live) { setData({ ...r, keys: selection.keys, series: r.series.filter(s => s.points.length) }); setError(''); }
    }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [refreshKey, active]);
  const selected = data ? choose(data.series, data.favorites, data.keys) : [];
  const end = today();
  async function save() {
    setBusy(true);
    try {
      const { keys } = await put('/api/dashboard/selection', { keys: edit });
      setData(d => ({ ...d, keys })); setError(''); setEdit(null);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <section className="card wide health-dash" aria-label="Meine Verläufe">
    <div className="dash-head"><h2>Meine Verläufe</h2>
      {own && data?.series.length > 0 && !edit && <button type="button" className="btn" onClick={() => setEdit(selected.map(seriesKey))}>Kacheln anpassen</button>}
    </div>
    {error && <p role="alert" className="alert">{error}</p>}
    {!data && !error && <p role="status">Lade Werte …</p>}
    {data && !data.series.length && <p>Noch keine Messwerte mit Datum. <a href="#hinzufuegen">Werte hinzufügen</a></p>}
    {edit && <fieldset className="dash-edit" disabled={busy}>
      <legend>{edit.length} von 8 ausgewählt · ohne Auswahl erscheinen Favoriten und häufige Werte</legend>
      <div>{data.series.map(s => {
        const key = seriesKey(s), on = edit.includes(key);
        return <label key={key}><input type="checkbox" checked={on} disabled={!on && edit.length >= 8}
          onChange={() => setEdit(on ? edit.filter(k => k !== key) : [...edit,key])} /> {s.parameter} {s.unit}</label>;
      })}</div>
      <div className="dash-head"><button className="link-btn" onClick={() => setEdit([])}>Auswahl leeren</button>
        <button className="btn" onClick={() => setEdit(null)}>Abbrechen</button>
        <button className="btn primary" onClick={save}>Speichern</button></div>
    </fieldset>}
    {!!data?.series.length && <>
      <Range days={days} change={setDays} />
      {data.keys.length > selected.length && <p className="small muted">Für einen Teil der Auswahl liegen keine passenden Werte mehr vor.</p>}
      <div className="dash-grid">{selected.map(s => <Metric key={seriesKey(s)} s={s} days={days} end={end} />)}</div>
      <p className="small muted">Kachel öffnen für Einzelwerte. Die Differenz vergleicht die erste und letzte Messung im Zeitraum.</p>
    </>}
    <a className="link-btn" href="#werte/schilddruese">Schilddrüse und Hashimoto öffnen</a>
  </section>;
}
