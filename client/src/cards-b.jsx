import React, { useEffect, useRef, useState } from 'react';
import { Line } from 'react-chartjs-2';
import { Heart, ClipboardCheck, CalendarClock, Bell, FolderOpen, History, Save, Trash2 } from 'lucide-react';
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

// ---- Nachfrage vor dem Löschen, zeigt was gelöscht wird ----
export function LoeschDialog({ title, items, note, onConfirm, onClose }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { ref.current.showModal(); }, []);

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      await onConfirm();
      onClose();
    } catch (e) {
      setError('Fehler: ' + e.message);
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="loesch-titel" onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}>
      <h3 id="loesch-titel">{title}</h3>
      <ul className="dialog-list">{items.map((i) => <li key={i.id}>{i.text}</li>)}</ul>
      <p className="small">{note}</p>
      {error && <div className="alert" role="alert">{error}</div>}
      <div className="row dialog-actions">
        <button className="btn" onClick={onClose} disabled={busy} autoFocus>Abbrechen</button>
        <button className="btn danger" onClick={confirm} disabled={busy}><Trash2 size={15} /> {busy ? 'Lösche …' : 'Endgültig löschen'}</button>
      </div>
    </dialog>
  );
}

export const werte = (n) => (n === 1 ? '1 Wert' : `${n} Werte`);
const pageOf = (d) => (d?.page ? `#page=${d.page}` : '');
export const docName = (d) => [fmtDate(d.doc_date), d.doc_type || d.filename, d.provider].filter(Boolean).join(' · ');
const STATUS = { pending: 'wird gelesen', review: 'noch zu prüfen', done: 'übernommen', error: 'nicht gelesen' };
const toggled = (set, id) => {
  const next = new Set(set);
  next.has(id) ? next.delete(id) : next.add(id);
  return next;
};

// ---- Dokumente mit Bearbeitung, Löschen und Audit Trail ----
export function Dokumente({ refreshKey, onChange, onReview }) {
  const [docs, setDocs] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [vals, setVals] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [status, setStatus] = useState('');
  const [audit, setAudit] = useState([]);
  const [selDocs, setSelDocs] = useState(new Set());
  const [selVals, setSelVals] = useState(new Set());
  const [docStatus, setDocStatus] = useState('');
  const [reading, setReading] = useState(null);
  const [ask, setAsk] = useState(null); // { kind: 'docs' | 'vals', rows }

  const loadDocs = () => api('/api/documents').then(setDocs).catch(() => {});
  const loadAudit = () => api('/api/audit').then(setAudit).catch(() => {});

  useEffect(() => { loadDocs(); loadAudit(); }, [refreshKey]);

  async function open(id) {
    setOpenId(id);
    setStatus('');
    setSelVals(new Set());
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

  // Kostet einen neuen Aufruf der Erkennung, deshalb nur auf Klick
  async function readAgain(d) {
    setReading(d.id);
    setDocStatus('Lese Befund … das kann etwas dauern.');
    try {
      const r = await post(`/api/documents/${d.id}/read`, {});
      setDocStatus(`${werte(r.values)} erkannt, bitte prüfen.`);
    } catch (e) {
      setDocStatus('Fehler: ' + e.message);
    }
    setReading(null);
    onChange?.();
  }

  async function deleteDocs(rows) {
    const r = await post('/api/documents/delete', { ids: rows.map((d) => d.id) });
    setDocStatus(`${r.deleted} Befund${r.deleted === 1 ? '' : 'e'} mit ${r.values === 1 ? '1 Wert' : `${r.values} Werten`} gelöscht.`
      + (r.failed ? ` ${r.failed} nicht gelöscht, weil der Scan nicht entfernt werden konnte.` : ''));
    setSelDocs(new Set());
    if (rows.some((d) => d.id === openId)) setOpenId(null);
    onChange?.();
  }

  async function deleteVals(rows) {
    const r = await post('/api/values/delete', { ids: rows.map((v) => v.id) });
    const gone = new Set(rows.map((v) => v.id));
    // Nur die Zeilen entfernen, damit noch nicht gespeicherte Korrekturen erhalten bleiben
    setVals((prev) => prev.filter((v) => !gone.has(v.id)));
    setDrafts((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !gone.has(Number(id)))));
    setSelVals(new Set());
    setStatus(`${werte(r.deleted)} gelöscht.`);
    onChange?.();
  }

  const pickedDocs = docs.filter((d) => selDocs.has(d.id));
  const pickedVals = vals.filter((v) => selVals.has(v.id));

  return (
    <>
      {ask?.kind === 'docs' && (
        <LoeschDialog
          title={ask.rows.length === 1 ? 'Diesen Befund löschen?' : `${ask.rows.length} Befunde löschen?`}
          items={ask.rows.map((d) => ({ id: d.id, text: `${docName(d)} (${werte(d.value_count)})` }))}
          note="Gelöscht werden der Befund, der Scan und alle daraus erkannten Werte. Das lässt sich nicht rückgängig machen. Frühere Korrekturen bleiben im Audit Trail stehen."
          onConfirm={() => deleteDocs(ask.rows)}
          onClose={() => setAsk(null)}
        />
      )}
      {ask?.kind === 'vals' && (
        <LoeschDialog
          title={ask.rows.length === 1 ? 'Diesen Wert löschen?' : `${ask.rows.length} Werte löschen?`}
          items={ask.rows.map((v) => ({ id: v.id, text: `${v.parameter}: ${v.value ?? v.value_text ?? '–'} ${v.unit || ''} (${fmtDate(v.measured_on)})` }))}
          note="Der Befund und der Scan bleiben erhalten. Das lässt sich nicht rückgängig machen, der alte Wert steht danach nur noch im Audit Trail."
          onConfirm={() => deleteVals(ask.rows)}
          onClose={() => setAsk(null)}
        />
      )}
      <Card title="Dokumente" icon={<FolderOpen size={16} />}>
        {docs.length > 0 && (
          <div className="row doc-actions">
            <label className="check">
              <input
                type="checkbox"
                checked={pickedDocs.length === docs.length}
                onChange={() => setSelDocs(pickedDocs.length === docs.length ? new Set() : new Set(docs.map((d) => d.id)))}
              />
              Alle auswählen
            </label>
            <button className="btn danger" disabled={!pickedDocs.length} onClick={() => setAsk({ kind: 'docs', rows: pickedDocs })}>
              <Trash2 size={15} /> Ausgewählte löschen ({pickedDocs.length})
            </button>
          </div>
        )}
        {docs.length ? docs.map((d) => (
          <div key={d.id} className="doc-line">
            <input type="checkbox" aria-label={`${docName(d)} auswählen`} checked={selDocs.has(d.id)} onChange={() => setSelDocs(toggled(selDocs, d.id))} />
            <span className="doc-name">
              <button className="link-btn" onClick={() => (d.status === 'review' ? onReview(d.id) : open(d.id))}>{docName(d)}</button>
              <span className="muted small"> [{STATUS[d.status] || d.status}] {werte(d.value_count)}</span>
            </span>
            {d.status === 'error' && <button className="btn" onClick={() => readAgain(d)} disabled={reading != null}>Nochmal einlesen</button>}
            <button className="icon-btn" title="Befund löschen" aria-label={`${docName(d)} löschen`} onClick={() => setAsk({ kind: 'docs', rows: [d] })}><Trash2 size={16} /></button>
          </div>
        )) : <p className="muted">Noch keine Dokumente</p>}

        <div className="status" role="status">{docStatus}</div>

        {openId && <a className="link small" href={`/api/documents/${openId}/file${pageOf(docs.find((d) => d.id === openId))}`} target="_blank" rel="noreferrer">Original ansehen</a>}
        {openId && (vals.length ? (
          <>
            <div className="table-wrap"><table>
              <thead><tr><th><span className="sr-only">Auswahl</span></th><th><span className="sr-only">Löschen</span></th><th>Parameter</th><th>Wert</th><th>Einheit</th><th>von</th><th>bis</th><th>Datum</th></tr></thead>
              <tbody>
                {vals.map((r) => (
                  <tr key={r.id}>
                    <td><input type="checkbox" aria-label={`${r.parameter} auswählen`} checked={selVals.has(r.id)} onChange={() => setSelVals(toggled(selVals, r.id))} /></td>
                    <td><button className="icon-btn" title="Wert löschen" aria-label={`${r.parameter} löschen`} onClick={() => setAsk({ kind: 'vals', rows: [r] })}><Trash2 size={16} /></button></td>
                    <td>{r.parameter}</td>
                    <td><input className="input narrow" value={cell(r, 'value')} onChange={(e) => edit(r, 'value', e.target.value)} /></td>
                    <td><input className="input narrow" value={cell(r, 'unit')} onChange={(e) => edit(r, 'unit', e.target.value)} /></td>
                    <td><input className="input narrow" value={cell(r, 'ref_low')} onChange={(e) => edit(r, 'ref_low', e.target.value)} /></td>
                    <td><input className="input narrow" value={cell(r, 'ref_high')} onChange={(e) => edit(r, 'ref_high', e.target.value)} /></td>
                    <td><input className="input" value={cell(r, 'measured_on')} onChange={(e) => edit(r, 'measured_on', e.target.value)} /></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
            <div className="row"><button className="btn primary" onClick={save}>Änderungen speichern</button>
              <button className="btn danger" disabled={!pickedVals.length} onClick={() => setAsk({ kind: 'vals', rows: pickedVals })}>
                <Trash2 size={15} /> Ausgewählte Werte löschen ({pickedVals.length})
              </button>
            </div>
            <div className="status">{status}</div>
          </>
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
