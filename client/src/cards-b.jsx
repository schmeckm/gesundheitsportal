import React, { useEffect, useState } from 'react';
import { Line } from 'react-chartjs-2';
import { Heart, ClipboardCheck, CalendarClock, Bell, FolderOpen, History, Save } from 'lucide-react';
import { api, post, patch, esc, fmtDate } from './api.js';
import Figure, { REGION_LABEL } from './Figure.jsx';
import { Card, chartOpts } from './cards-a.jsx';

const RING = {
  'im Bereich': '#22c55e',
  'auffällig': '#ef4444',
  'ohne Referenz': '#6b7490',
  'Trend': '#a78bfa',
  'keine Daten': '#334155',
};

// ---- Körper-Übersicht ----
export function Koerper() {
  const [data, setData] = useState([]);
  const [open, setOpen] = useState(null);

  useEffect(() => {
    api('/api/body').then(setData).catch(() => {});
  }, []);

  const s = data.find((x) => x.id === open);

  return (
    <Card title="Körper-Übersicht" icon={<Heart size={16} />}>
      <div className="rings">
        {data.map((s) => (
          <button key={s.id} className="ring" onClick={() => setOpen(s.id)}>
            <svg viewBox="0 0 100 100" width="84" height="84">
              <circle cx="50" cy="50" r="40" fill="none" stroke={RING[s.status] || '#6b7490'} strokeWidth="9" />
            </svg>
            <div className="ring-name">{s.name}</div>
            <div className="muted small">{s.status}</div>
          </button>
        ))}
      </div>
      {s && (
        <div className="detail">
          <b>{s.name}</b>
          {s.details.length ? s.details.map((d, i) => (
            <div key={i}>
              {d.typ === 'labor'
                ? `${d.parameter}: ${d.wert} ${d.einheit || ''} · ${d.referenz} · ${d.messungen} Messungen, letzter Stand ${d.datum}`
                : `${d.parameter}: Ø letzte 30 Tage ${d.mittel_30_tage ?? '–'}, Veränderung ${d.veraenderung_prozent ?? '–'} %`}
            </div>
          )) : <div>Keine Daten für dieses System</div>}
        </div>
      )}
    </Card>
  );
}

// ---- Tages-Check-in ----
export function Checkin({ onSaved }) {
  const [sex, setSex] = useState(localStorage.getItem('figSex') || 'm');
  const [view, setView] = useState(localStorage.getItem('figView') || 'front');
  const [sel, setSel] = useState(new Set());
  const [f, setF] = useState({ energie: '', stimmung: '', schlaf: '', konzentration: '', notiz: '' });
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState('');

  const load = () => api('/api/checkins').then(setRows).catch(() => {});
  useEffect(() => { load(); }, []);

  const pick = (sx) => { setSex(sx); try { localStorage.setItem('figSex', sx); } catch {} };
  const pickView = (v) => { setView(v); try { localStorage.setItem('figView', v); } catch {} };

  function toggle(key) {
    setSel((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  async function save() {
    const n = (v) => (v ? Number(v) : null);
    try {
      await post('/api/checkins', {
        energie: n(f.energie),
        stimmung: n(f.stimmung),
        schlaf: n(f.schlaf),
        konzentration: n(f.konzentration),
        regionen: [...sel],
        notiz: f.notiz,
      });
      setStatus('Check-in gespeichert.');
      load();
      onSaved?.();
    } catch (e) {
      setStatus('Fehler: ' + e.message);
    }
  }

  const asc = [...rows].reverse();
  const chartData = {
    labels: asc.map((r) => r.day),
    datasets: [
      { label: 'Energie', data: asc.map((r) => r.energie), borderColor: '#14b8a6', spanGaps: true },
      { label: 'Stimmung', data: asc.map((r) => r.stimmung), borderColor: '#8b5cf6', spanGaps: true },
      { label: 'Schlaf', data: asc.map((r) => r.schlaf), borderColor: '#f59e0b', spanGaps: true },
    ],
  };
  const scale = { ...chartOpts, scales: { ...chartOpts.scales, y: { ...chartOpts.scales.y, min: 1, max: 5 } } };

  const scaleSelect = (key, label) => (
    <label className="field">
      <span>{label}</span>
      <select className="input" value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })}>
        <option value="">–</option>
        {[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}
      </select>
    </label>
  );

  return (
    <Card title="Tages-Check-in" icon={<ClipboardCheck size={16} />} wide>
      <div className="grid-2">
        <div>
          <div className="tabs">
            <button className={sex === 'm' ? 'tab on' : 'tab'} onClick={() => pick('m')}>Männlich</button>
            <button className={sex === 'f' ? 'tab on' : 'tab'} onClick={() => pick('f')}>Weiblich</button>
            <button className={view === 'front' ? 'tab on' : 'tab'} onClick={() => pickView('front')}>Vorne</button>
            <button className={view === 'back' ? 'tab on' : 'tab'} onClick={() => pickView('back')}>Hinten</button>
          </div>
          <Figure sex={sex} view={view} selected={sel} onToggle={toggle} />
          <p className="muted center small">Stellen antippen, die sich unangenehm anfühlen</p>
          <p className="center small">
            {sel.size ? 'Angetippt: ' + [...sel].map((r) => REGION_LABEL[r] || r).join(', ') : 'Noch nichts angetippt'}
          </p>
        </div>
        <div>
          <div className="row">
            {scaleSelect('energie', 'Energie')}
            {scaleSelect('stimmung', 'Stimmung')}
          </div>
          <div className="row">
            {scaleSelect('schlaf', 'Schlaf')}
            {scaleSelect('konzentration', 'Konzentration')}
          </div>
          <div className="row">
            <input className="input grow" placeholder="Notiz, optional" value={f.notiz} onChange={(e) => setF({ ...f, notiz: e.target.value })} />
            <button className="btn primary" onClick={save}><Save size={15} /> Speichern</button>
          </div>
          <div className="status">{status}</div>
          <div className="chart-box small-chart">
            {rows.length ? <Line data={chartData} options={scale} /> : <p className="muted">Noch kein Check-in</p>}
          </div>
          <div className="list small">
            {rows.slice(0, 5).map((r) => (
              <div key={r.day}>{r.day} · Energie {r.energie ?? '–'} · Stimmung {r.stimmung ?? '–'}{r.regionen ? ' · ' + r.regionen : ''}</div>
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
}

// ---- Zeitachse ----
const LANES = [
  ['befund', 'Befunde', '#6366f1'],
  ['einnahme', 'Medikamente', '#14b8a6'],
  ['checkin', 'Check-ins', '#f59e0b'],
];

export function Zeitachse() {
  const [items, setItems] = useState([]);
  const [detail, setDetail] = useState('Auf einen Punkt tippen, um Details zu sehen');

  useEffect(() => {
    api('/api/timeline').then(setItems).catch(() => {});
  }, []);

  if (!items.length) {
    return (
      <Card title="Zeitachse: wann was angefallen ist" icon={<CalendarClock size={16} />} wide>
        <p className="muted">Noch keine Einträge. Befunde, Einnahmen und Check-ins erscheinen hier.</p>
      </Card>
    );
  }

  const DAY = 86400000;
  const PX = 6;
  const times = items.map((i) => Date.parse(i.day));
  const min = Math.min(...times) - 7 * DAY;
  const max = Math.max(Date.now(), ...times) + 7 * DAY;
  const width = Math.ceil((max - min) / DAY) * PX;
  const xOf = (t) => Math.round(((t - min) / DAY) * PX);

  const months = [];
  const m = new Date(min);
  m.setDate(1);
  m.setHours(0, 0, 0, 0);
  while (m.getTime() < max) {
    months.push({ x: xOf(m.getTime()), label: m.toLocaleDateString('de-CH', { month: 'short', year: '2-digit' }) });
    m.setMonth(m.getMonth() + 1);
  }

  return (
    <Card title="Zeitachse: wann was angefallen ist" icon={<CalendarClock size={16} />} wide>
      <div className="tl-wrap">
        <div className="tl-names">
          <div className="sp" />
          {LANES.map(([, name]) => <div key={name}>{name}</div>)}
        </div>
        <div className="tl-scroll">
          <div style={{ width }}>
            <div className="tl-axis" style={{ width }}>
              {months.map((mo, i) => <div key={i} className="tl-month" style={{ left: mo.x }}>{mo.label}</div>)}
            </div>
            {LANES.map(([key, , color]) => (
              <div key={key} className="tl-lane" style={{ width }}>
                {items.filter((i) => i.lane === key).map((i, idx) => (
                  <button
                    key={idx}
                    className="tl-dot"
                    title={i.label}
                    style={{ left: xOf(Date.parse(i.day)), background: color }}
                    onClick={() => setDetail(`${i.day} · ${i.label}`)}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="muted small">{detail}</p>
      <a className="link" href="/chronologie.html">Chronologie zum Ausdrucken öffnen</a>
    </Card>
  );
}

// ---- Erinnerungen ----
export function Erinnerungen() {
  const [rs, setRs] = useState(null);
  useEffect(() => {
    api('/api/reminders').then(setRs).catch(() => setRs([]));
  }, []);
  return (
    <Card title="Erinnerungen" icon={<Bell size={16} />}>
      {rs == null ? null : rs.length ? (
        <div className="list">{rs.map((r, i) => <div key={i}>• {r}</div>)}</div>
      ) : <p className="muted">Alles im Plan</p>}
    </Card>
  );
}

// ---- Dokumente mit Bearbeitung und Audit Trail ----
export function Dokumente({ refreshKey, onChange }) {
  const [docs, setDocs] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [vals, setVals] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [status, setStatus] = useState('');
  const [audit, setAudit] = useState([]);

  const loadDocs = () => api('/api/documents').then(setDocs).catch(() => {});
  const loadAudit = () => api('/api/audit').then(setAudit).catch(() => {});

  useEffect(() => { loadDocs(); loadAudit(); }, [refreshKey]);

  async function open(id) {
    setOpenId(id);
    setStatus('');
    const rows = await api(`/api/documents/${id}/values`);
    setVals(rows);
    setDrafts({});
  }

  const cell = (row, field) => (drafts[row.id] && drafts[row.id][field] !== undefined ? drafts[row.id][field] : (field === 'value' ? (row.value ?? row.value_text ?? '') : (row[field] ?? '')));
  const edit = (row, field, v) => setDrafts({ ...drafts, [row.id]: { ...(drafts[row.id] || {}), [field]: v } });

  async function save() {
    let n = 0;
    try {
      for (const row of vals) {
        const d = drafts[row.id];
        if (!d) continue;
        const r = await patch(`/api/values/${row.id}`, d);
        n += r.changed;
      }
      setStatus(`${n} Änderung(en) gespeichert.`);
      setDrafts({});
      loadAudit();
      onChange?.();
      if (openId) open(openId);
    } catch (e) {
      setStatus('Fehler: ' + e.message);
    }
  }

  return (
    <>
      <Card title="Dokumente" icon={<FolderOpen size={16} />}>
        {docs.length ? docs.map((d) => (
          <div key={d.id} className="doc-line">
            <button className="link-btn" onClick={() => open(d.id)}>
              {fmtDate(d.doc_date)} · {d.doc_type || '?'} · {d.provider || ''}
            </button>
            <span className="muted small"> [{d.status}]</span>
          </div>
        )) : <p className="muted">Noch keine Dokumente</p>}

        {openId && (vals.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Parameter</th><th>Wert</th><th>Einheit</th><th>von</th><th>bis</th><th>Datum</th></tr></thead>
              <tbody>
                {vals.map((r) => (
                  <tr key={r.id}>
                    <td>{r.parameter}</td>
                    <td><input className="input narrow" value={cell(r, 'value')} onChange={(e) => edit(r, 'value', e.target.value)} /></td>
                    <td><input className="input narrow" value={cell(r, 'unit')} onChange={(e) => edit(r, 'unit', e.target.value)} /></td>
                    <td><input className="input narrow" value={cell(r, 'ref_low')} onChange={(e) => edit(r, 'ref_low', e.target.value)} /></td>
                    <td><input className="input narrow" value={cell(r, 'ref_high')} onChange={(e) => edit(r, 'ref_high', e.target.value)} /></td>
                    <td><input className="input" value={cell(r, 'measured_on')} onChange={(e) => edit(r, 'measured_on', e.target.value)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="row"><button className="btn primary" onClick={save}>Änderungen speichern</button></div>
            <div className="status">{status}</div>
          </div>
        ) : <p className="muted">Keine Werte in diesem Dokument</p>)}
      </Card>

      <Card title="Änderungen (Audit Trail)" icon={<History size={16} />}>
        {audit.length ? audit.slice(0, 20).map((r) => {
          const t = new Date(r.at.replace(' ', 'T') + 'Z').toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' });
          return <div key={r.id ?? r.at + r.parameter + r.field} className="small">{t} · {r.parameter} · {r.field}: {r.old_value ?? '–'} → {r.new_value ?? '–'}</div>;
        }) : <p className="muted">Noch keine manuellen Änderungen</p>}
      </Card>
    </>
  );
}

export { esc };
