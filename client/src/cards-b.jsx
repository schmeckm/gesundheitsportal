import React, { useEffect, useRef, useState } from 'react';
import { Line } from 'react-chartjs-2';
import { ClipboardCheck, CalendarClock, FolderOpen, History, Plus, Save, Trash2 } from 'lucide-react';
import { api, post, esc, fmtDate } from './api.js';
import { fmtPartial } from './partial-date.js';
import { layoutTimeline, groupDots } from './timeline.js';
import Figure, { REGION_LABEL } from './Figure.jsx';
import { Card, chartOpts } from './cards-a.jsx';
import { DokumentListe, BefundDetail } from './documents.jsx';
import { themed } from './theme.js';

export { Koerper } from './body-map.jsx';
export { Erinnerungen } from './reminders.jsx';

// ---- Tages-Check-in. history: nur der Verlauf, erfasst wird unter «Hinzufügen» ----
export function Checkin({ onSaved, refreshKey, history = false }) {
  const [sex, setSex] = useState(localStorage.getItem('figSex') || 'm');
  const [view, setView] = useState(localStorage.getItem('figView') || 'front');
  const [sel, setSel] = useState(new Set());
  const [f, setF] = useState({ energie: '', stimmung: '', schlaf: '', konzentration: '', notiz: '', dauer: '' });
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState('');

  const load = () => api('/api/checkins').then(setRows).catch(() => {});
  useEffect(() => { load(); }, [refreshKey]);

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
        dauer: f.dauer,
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
    labels: asc.map((r) => fmtDate(r.day).slice(0, 6)),
    datasets: [
      { label: 'Energie', data: asc.map((r) => r.energie), borderColor: themed('teal'), spanGaps: true },
      { label: 'Stimmung', data: asc.map((r) => r.stimmung), borderColor: themed('violet'), spanGaps: true },
      { label: 'Schlaf', data: asc.map((r) => r.schlaf), borderColor: themed('amber'), spanGaps: true },
    ],
  };
  const scale = chartOpts();
  Object.assign(scale.scales.y, { min: 1, max: 5 });

  const scaleSelect = (key, label) => (
    <label className="field">
      <span>{label}</span>
      <select className="input" value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })}>
        <option value="">–</option>
        {[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}
      </select>
    </label>
  );

  const course = (
    <>
      <div className="chart-box small-chart">
        {rows.length ? <Line data={chartData} options={scale} /> : <p className="muted">Noch kein Check-in</p>}
      </div>
      <div className="list small">
        {rows.slice(0, 5).map((r) => (
          <div key={r.day}>{fmtDate(r.day)} · Energie {r.energie ?? '–'} · Stimmung {r.stimmung ?? '–'}{r.dauer ? ' · ' + r.dauer : ''}{r.regionen ? ' · ' + r.regionen.split(',').map((k) => REGION_LABEL[k] || k).join(', ') : ''}</div>
        ))}
      </div>
    </>
  );
  if (history) {
    return (
      <Card title="Befinden" icon={<ClipboardCheck size={16} />} wide>
        <a className="btn" href="#hinzufuegen/checkin"><Plus size={15} /> Tages-Check-in erfassen</a>
        {course}
      </Card>
    );
  }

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
          <label className="field">
            <span>Wie lange schon, optional</span>
            <select className="input" value={f.dauer} onChange={(e) => setF({ ...f, dauer: e.target.value })}>
              <option value="">ohne Angabe</option>
              <option>unter 1 Stunde</option>
              <option>einige Stunden</option>
              <option>1 Tag</option>
              <option>mehrere Tage</option>
            </select>
          </label>
          <div className="row">
            <input className="input grow" placeholder="Notiz, optional" value={f.notiz} onChange={(e) => setF({ ...f, notiz: e.target.value })} />
            <button className="btn primary" onClick={save}><Save size={15} /> Speichern</button>
          </div>
          <div className="status">{status}</div>
          {course}
        </div>
      </div>
    </Card>
  );
}

// ---- Zeitachse ----
const LANES = [
  ['historie', 'Historie', 'var(--slate)'],
  ['befund', 'Befunde', 'var(--indigo)'],
  ['einnahme', 'Medikamente', 'var(--teal)'],
  ['checkin', 'Check-ins', 'var(--amber)'],
  ['symptom', 'Symptome', 'var(--pink)'],
  ['ernaehrung', 'Ernährung', 'var(--plate-carb)'],
];

export function Zeitachse() {
  const [items, setItems] = useState([]);
  const [detail, setDetail] = useState('Auf einen Punkt tippen, um Details zu sehen');
  const [years, setYears] = useState(0); // 0 = alles
  const scroll = useRef(null);

  useEffect(() => {
    api('/api/timeline').then(setItems).catch(() => {});
  }, []);
  // Mit dem heutigen Tag beginnen, ältere Einträge liegen links davon
  useEffect(() => { if (scroll.current) scroll.current.scrollLeft = scroll.current.scrollWidth; }, [items, years]);

  if (!items.length) {
    return (
      <Card title="Zeitachse: wann was angefallen ist" icon={<CalendarClock size={16} />} wide>
        <p className="muted">Noch keine Einträge. Krankheitshistorie, Impfungen, Befunde, Einnahmen, Check-ins, Symptome und die Ernährungs-Bandbreite erscheinen hier.</p>
      </Card>
    );
  }

  const { shown, spans, width, ticks, xOf } = layoutTimeline(items, years, Date.now());

  return (
    <Card title="Zeitachse: wann was angefallen ist" icon={<CalendarClock size={16} />} wide>
      {spans.length > 1 && (
        <div className="tabs tl-range" role="group" aria-label="Zeitraum">
          {spans.map((n) => <button key={n} className={`tab${years === n ? ' on' : ''}`} aria-pressed={years === n} onClick={() => setYears(n)}>{n === 0 ? 'Alles' : n === 1 ? '1 Jahr' : `${n} Jahre`}</button>)}
        </div>
      )}
      <div className="tl-wrap">
        <div className="tl-names">
          <div className="sp" />
          {LANES.map(([, name]) => <div key={name}>{name}</div>)}
        </div>
        <div className="tl-scroll" ref={scroll}>
          <div style={{ width }}>
            <div className="tl-axis" style={{ width }}>
              {ticks.map((t) => <div key={t.x} className="tl-month" style={{ left: t.x }}>{t.label}</div>)}
            </div>
            {LANES.map(([key, , color]) => (
              <div key={key} className="tl-lane" style={{ width }}>
                {shown.filter((i) => i.lane === key && i.to).map((i, idx) => (
                  <div key={idx} className="tl-bar" style={{ left: xOf(i.day) + 8, width: Math.max(0, xOf(i.to) - xOf(i.day)), background: color }} />
                ))}
                {groupDots(shown.filter((i) => i.lane === key), xOf).map((g) => {
                  const text = g.items.map((i) => `${fmtPartial(i.date || i.day)} · ${i.label}`).join('\n');
                  return <button key={g.x} className="tl-dot" title={text} aria-label={text} style={{ left: g.x, '--dot': color }} onClick={() => setDetail(text)} />;
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="muted small tl-detail">{detail}</p>
      <a className="link" href="/chronologie.html">Zusammenfassung für den Arzttermin öffnen</a>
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
export const docName = (d) => [fmtDate(d.doc_date), d.doc_type || d.filename, d.provider].filter(Boolean).join(' · ');
// ---- Dokumente mit Bearbeitung und Löschen ----
export function Dokumente({ refreshKey, onChange, onReview }) {
  const [docs, setDocs] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [docStatus, setDocStatus] = useState('');
  const [reading, setReading] = useState(null);
  const [ask, setAsk] = useState(null); // Befunde, die gelöscht werden sollen

  const loadDocs = () => api('/api/documents').then(setDocs).catch(() => {});

  useEffect(() => { loadDocs(); }, [refreshKey]);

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
    onChange?.();
  }

  return (
    <>
      {ask && (
        <LoeschDialog
          title={ask.length === 1 ? 'Diesen Befund löschen?' : `${ask.length} Befunde löschen?`}
          items={ask.map((d) => ({ id: d.id, text: `${docName(d)} (${werte(d.value_count)})` }))}
          note="Gelöscht werden der Befund, der Scan und alle daraus erkannten Werte. Übernommene Diagnosen, Medikamente und Kontrollen bleiben in der Akte. Das lässt sich nicht rückgängig machen. Frühere Korrekturen bleiben im Audit Trail stehen."
          onConfirm={() => deleteDocs(ask)}
          onClose={() => setAsk(null)}
        />
      )}
      {openId && <BefundDetail id={openId} onChange={onChange} onClose={() => setOpenId(null)} />}
      <Card title="Dokumente" icon={<FolderOpen size={16} />} wide>
        <a className="btn doc-new" href="#hinzufuegen/befund"><Plus size={15} /> Befund hinzufügen</a>
        <DokumentListe
          docs={docs}
          onOpen={(d) => (d.status === 'review' ? onReview(d.id) : setOpenId(d.id))}
          onDelete={setAsk}
          onReadAgain={readAgain}
          reading={reading}
          onStatus={setDocStatus}
        />
        <div className="status" role="status">{docStatus}</div>
      </Card>
    </>
  );
}

// ---- Änderungen an Werten und Einträgen ----
export function Aenderungen({ refreshKey }) {
  const [audit, setAudit] = useState([]);
  useEffect(() => { api('/api/audit').then(setAudit).catch(() => {}); }, [refreshKey]);
  return (
      <Card title="Änderungen (Audit Trail)" icon={<History size={16} />} wide>
        {audit.length ? audit.slice(0, 20).map((r) => {
          const t = new Date(r.at.replace(' ', 'T') + 'Z').toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' });
          return <div key={r.id ?? r.at + r.parameter + r.field} className="small">{t} · {r.parameter} · {r.field}: {r.old_value ?? '–'} → {r.new_value ?? '–'}{r.by && ` (durch ${r.by})`}</div>;
        }) : <p className="muted">Noch keine manuellen Änderungen</p>}
      </Card>
  );
}

export { esc };
