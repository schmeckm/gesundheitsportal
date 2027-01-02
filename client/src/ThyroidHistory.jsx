import React, { useEffect, useState } from 'react';
import { api, fmtDate } from './api.js';
import { Range } from './Dashboard.jsx';
import { startDay, today } from './dashboard.js';

const ratings = [['energie','Energie'], ['stimmung','Stimmung'], ['schlaf','Schlaf'], ['konzentration','Konzentration']];
function rating(c) {
  return ratings.filter(([k]) => c?.[k] != null).map(([k,n]) => n + ' ' + c[k] + '/5').join(' · ');
}
function Lab({ row }) {
  return <div><b>{row.label} {row.value_text || row.value} {row.unit}</b>
    <span className="muted">
      {(row.ref_low != null || row.ref_high != null) && <> · Referenz {row.ref_low ?? '–'} bis {row.ref_high ?? '–'}</>}
      {row.lab && <> · {row.lab}</>}{row.source === 'manuell' && ' · manuell'}
    </span>
  </div>;
}

export function ThyroidHistory({ refreshKey }) {
  const [rows, setRows] = useState(null);
  const [days, setDays] = useState(365);
  const [limit, setLimit] = useState(12);
  const [filter, setFilter] = useState('labs');
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    api('/api/thyroid/history').then(r => {
      if (live) { setRows(r); setError(''); }
    }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [refreshKey]);
  const end = today(), start = startDay(end, days);
  const recent = (rows || []).filter(r => r.day >= start && r.day <= end);
  const show = recent.filter(r => filter === 'all' || (filter === 'labs' ? r.labs.length : filter === 'changes' ? r.intakes.some(v => v.previous) : filter === 'meds' ? r.intakes.length : r.symptoms.length || rating(r.checkin)));
  return <section className="thy-history" aria-label="Hashimoto-Verlauf">
    <h3>Hashimoto-Verlauf</h3>
    <p className="small muted">TSH, fT3, fT4, TPO-AK und Tg-AK mit protokollierten Thyroxin-Einnahmen und Befinden am selben Tag. Die zeitliche Nähe belegt keine Ursache.</p>
    <Range days={days} change={n => { setDays(n); setLimit(12); }} />
    <label className="dash-head small">Tage anzeigen
      <select className="input" value={filter} onChange={e => { setFilter(e.target.value); setLimit(12); }}>
        <option value="labs">Mit Laborwerten</option>
        <option value="changes">Mit anderer Dosisangabe</option>
        <option value="meds">Mit Einnahmen</option>
        <option value="feel">Mit Befinden oder Symptomen</option>
        <option value="all">Alle Einträge</option>
      </select>
    </label>
    {error && <p className="alert" role="alert">{error}</p>}
    {!rows && !error && <p role="status">Lade Verlauf …</p>}
    {rows && !show.length && <p className="small muted">Keine Einträge für diese Auswahl. Zeitraum oder Filter ändern.</p>}
    <ol className="thy-days small">
      {show.slice(0,limit).map(r => <li key={r.day}>
        <time dateTime={r.day}>{fmtDate(r.day)}</time>
        <div>
          {r.labs.map((v,i) => <Lab key={i} row={v} />)}
          {r.intakes.map((v,i) => <div key={i}>{v.time} · {v.name} {v.dose || ' · Dosis nicht erfasst'}{v.previous && <strong> · zuvor protokolliert {v.previous}</strong>}</div>)}
          {r.checkin && <div>{rating(r.checkin)}</div>}
          {r.symptoms.map((v,i) => <div key={i}>{v.name}{v.value != null && ' · ' + v.value}{v.duration && ' · ' + v.duration}</div>)}
        </div>
      </li>)}
    </ol>
    {show.length > limit && <button className="btn" onClick={() => setLimit(limit + 12)}>Weitere Tage anzeigen ({show.length - limit})</button>}
    <p className="small muted">Einnahmen werden nach dem eingetragenen Präparatnamen zugeordnet. Nicht erkannte Namen fehlen hier. <a href="#akte/medikamente">Alle Einnahmen prüfen</a></p>
  </section>;
}
