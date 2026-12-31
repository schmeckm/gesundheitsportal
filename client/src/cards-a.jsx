import React, { useEffect, useRef, useState } from 'react';
import { Line } from 'react-chartjs-2';
import { MessageCircle, Upload, Pill, Ruler, Sparkles, PenLine, Send, Save, FileText, Activity, Watch } from 'lucide-react';
import { api, post, put, fmtDate } from './api.js';

export function Card({ title, icon, children, wide = false }) {
  return (
    <section className={`card${wide ? ' wide' : ''}`}>
      <h2>{icon}<span>{title}</span></h2>
      {children}
    </section>
  );
}

// Viele Tageswerte (Apple Health) zu Wochen- oder Monatsmitteln zusammenfassen, sonst ist die Linie unlesbar.
// Werte mit Referenzbereich bleiben immer einzeln.
function condense(rows) {
  if (rows.length <= 60 || rows.some((r) => r.ref_low != null || r.ref_high != null)) return { rows, note: '' };
  const monthly = rows.length > 400;
  const groups = new Map();
  for (const r of rows) {
    let key = r.measured_on.slice(0, 7);
    if (!monthly) {
      const d = new Date(`${r.measured_on}T00:00:00Z`);
      if (Number.isNaN(d.getTime())) continue;
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); // Montag
      key = d.toISOString().slice(0, 10);
    }
    const g = groups.get(key) || [0, 0];
    groups.set(key, [g[0] + r.value, g[1] + 1]);
  }
  return {
    rows: [...groups].map(([measured_on, [sum, n]]) => ({ measured_on, value: Math.round((sum / n) * 100) / 100 })),
    note: monthly ? 'Durchschnitt pro Monat' : 'Durchschnitt pro Woche, ab Montag',
  };
}

// ---- Verlauf eines Laborwerts ----
export function Verlauf() {
  const [params, setParams] = useState([]);
  const [param, setParam] = useState('');
  const [raw, setRaw] = useState([]);
  const { rows, note } = condense(raw);

  useEffect(() => {
    api('/api/parameters').then((ps) => {
      setParams(ps);
      if (ps.length) setParam(ps[0]);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!param) return;
    api('/api/values?parameter=' + encodeURIComponent(param)).then(setRaw).catch(() => setRaw([]));
  }, [param]);

  const labels = rows.map((r) => r.measured_on);
  // Referenzbereich aus dem jeweiligen Befund, nicht aus dem ersten
  const hasLo = rows.some((r) => r.ref_low != null);
  const hasHi = rows.some((r) => r.ref_high != null);
  const datasets = [{
    label: param,
    data: rows.map((r) => r.value),
    borderColor: '#14b8a6',
    backgroundColor: '#14b8a622',
    fill: true,
    tension: 0.35,
    pointRadius: rows.length > 60 ? 0 : 4,
    pointBackgroundColor: '#8b5cf6',
  }];
  if (hasLo) datasets.push({ label: 'Ref. min', data: rows.map((r) => r.ref_low), borderColor: '#94a3b8', borderDash: [6, 6], pointRadius: 0 });
  if (hasHi) datasets.push({ label: 'Ref. max', data: rows.map((r) => r.ref_high), borderColor: '#94a3b8', borderDash: [6, 6], pointRadius: 0 });

  return (
    <Card title="Verlauf" icon={<Activity size={16} />}>
      <select className="input" value={param} onChange={(e) => setParam(e.target.value)}>
        {params.map((p) => <option key={p}>{p}</option>)}
      </select>
      <div className="chart-box">
        {rows.length ? <Line data={{ labels, datasets }} options={chartOpts} /> : <p className="muted">Noch keine Werte</p>}
      </div>
      {note && <p className="muted small">{note}</p>}
    </Card>
  );
}

export const chartOpts = {
  plugins: { legend: { labels: { color: '#6b7490' } } },
  scales: {
    x: { ticks: { color: '#6b7490' }, grid: { color: '#e6e9f2' } },
    y: { ticks: { color: '#6b7490' }, grid: { color: '#e6e9f2' } },
  },
};

// ---- Dr. Assistant ----
export function Chat() {
  const [msgs, setMsgs] = useState([{ who: 'bot', text: 'Hallo. Ich schaue mir deine Werte an und gebe dir Hinweise. Ich ersetze keine ärztliche Beratung. Womit fangen wir an?' }]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [msgs]);

  async function send() {
    const m = text.trim();
    if (!m || busy) return;
    setText('');
    setBusy(true);
    setMsgs((x) => [...x, { who: 'me', text: m }, { who: 'bot', text: '…' }]);
    try {
      const r = await post('/api/chat', { message: m });
      setMsgs((x) => [...x.slice(0, -1), { who: 'bot', text: r.reply }]);
    } catch (e) {
      setMsgs((x) => [...x.slice(0, -1), { who: 'bot', text: 'Fehler: ' + e.message }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Dr. Assistant" icon={<MessageCircle size={16} />}>
      <div className="chat" ref={box}>
        {msgs.map((m, i) => <div key={i} className={`msg ${m.who === 'me' ? 'me' : 'bot'}`}>{m.text}</div>)}
      </div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input className="input grow" placeholder="Frag mich etwas …" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn primary" type="submit" disabled={busy}><Send size={15} /> Senden</button>
      </form>
    </Card>
  );
}

// ---- Befund hochladen ----
export function Befund({ onDone }) {
  const [file, setFile] = useState(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function upload() {
    if (!file) return;
    setBusy(true);
    setStatus('Lese Befund … das kann etwas dauern.');
    const fd = new FormData();
    fd.append('file', file);
    try {
      const r = await api('/api/documents', { method: 'POST', body: fd });
      setStatus(`Fertig: ${r.values} Werte erkannt, ${r.alerts} außerhalb des Bereichs.`);
      setFile(null);
      onDone?.();
    } catch (e) {
      setStatus('Fehler: ' + e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Befund hochladen" icon={<Upload size={16} />}>
      <div className="row">
        <input type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setFile(e.target.files[0] || null)} />
        <button className="btn primary" onClick={upload} disabled={!file || busy}>Einlesen</button>
      </div>
      <div className="status">{status}</div>
    </Card>
  );
}

// ---- Apple Health: Export-Datei hochladen ----
export function AppleHealth({ onDone }) {
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef(null);

  async function upload() {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const r = await api('/api/import/apple/file', { method: 'POST', body: file, headers: { 'content-type': 'application/octet-stream' } });
      setResult(r);
      setFile(null);
      if (input.current) input.current.value = '';
      onDone?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Apple Health importieren" icon={<Watch size={16} />}>
      <p className="small muted hint">Auf dem iPhone: Health-App, Profilbild oben rechts, «Alle Gesundheitsdaten exportieren». Die Zip-Datei hier auswählen.</p>
      <div className="row">
        <input ref={input} type="file" aria-label="Export-Datei der Health-App" accept=".zip,.xml" disabled={busy} onChange={(e) => { setFile(e.target.files[0] || null); setError(''); }} />
        <button className="btn primary" onClick={upload} disabled={!file || busy}>Importieren</button>
      </div>
      <div className="status" role="status">
        {busy && 'Importiere … bei vielen Jahren kann das einige Minuten dauern. Bitte Seite offen lassen.'}
        {result && `Fertig: ${result.imported.toLocaleString('de-CH')} Tageswerte übernommen.`}
      </div>
      {error && <div className="alert" role="alert">Fehler: {error}</div>}
      {result && (
        <div className="list small">
          {result.parameters.map((p) => (
            <div key={p.parameter}><b>{p.parameter}</b>: {p.days.toLocaleString('de-CH')} {p.days === 1 ? 'Tag' : 'Tage'}, {fmtDate(p.from)} bis {fmtDate(p.to)}</div>
          ))}
          {result.ignored > 0 && <div className="muted">{result.ignored.toLocaleString('de-CH')} Einträge mit unlesbarem Wert oder unbekannter Einheit ausgelassen</div>}
        </div>
      )}
    </Card>
  );
}

// ---- Medikament: Einnahme und Auswertung ----
export function Einnahme({ onSaved }) {
  const [catalog, setCatalog] = useState([]);
  const [med, setMed] = useState('');
  const [slot, setSlot] = useState('morgens');
  const [dose, setDose] = useState('');
  const [food, setFood] = useState(false);
  const [tol, setTol] = useState('');
  const [note, setNote] = useState('');
  const [status, setStatus] = useState('');
  const [intakes, setIntakes] = useState([]);
  const [summary, setSummary] = useState([]);

  function reload() {
    api('/api/intakes').then(setIntakes).catch(() => {});
    api('/api/intake-summary').then(setSummary).catch(() => {});
  }

  useEffect(() => {
    api('/api/catalog').then(setCatalog).catch(() => {});
    reload();
  }, []);

  async function save() {
    try {
      const r = await post('/api/intakes', {
        medication: med.trim() || 'L-Thyroxin',
        dose,
        slot,
        with_food: food,
        tolerance: tol ? Number(tol) : null,
        note,
      });
      setStatus(r.warning ? '⚠ ' + r.warning : 'Einnahme gespeichert.');
      setNote('');
      reload();
      onSaved?.();
    } catch (e) {
      setStatus('Fehler: ' + e.message);
    }
  }

  return (
    <Card title="Medikament: Einnahme" icon={<Pill size={16} />} wide>
      <div className="grid-2">
        <div>
          <input className="input" list="catalog" placeholder="Medikament wählen oder eintippen" value={med} onChange={(e) => setMed(e.target.value)} />
          <datalist id="catalog">{catalog.map((c) => <option key={c.name} value={c.name}>{c.category}</option>)}</datalist>
          <div className="row">
            <select className="input" value={slot} onChange={(e) => setSlot(e.target.value)}>
              <option value="morgens">morgens</option><option value="abends">abends</option><option value="sonstig">sonstig</option>
            </select>
            <input className="input grow" placeholder="Dosis, z. B. 75 µg" value={dose} onChange={(e) => setDose(e.target.value)} />
          </div>
          <div className="row">
            <label className="check"><input type="checkbox" checked={food} onChange={(e) => setFood(e.target.checked)} /> mit Essen</label>
            <select className="input" value={tol} onChange={(e) => setTol(e.target.value)}>
              <option value="">Verträglichkeit</option>
              {[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}
            </select>
          </div>
          <div className="row">
            <input className="input grow" placeholder="Notiz, optional" value={note} onChange={(e) => setNote(e.target.value)} />
            <button className="btn primary" onClick={save}><Save size={15} /> Speichern</button>
          </div>
          <div className="status">{status}</div>
        </div>
        <div>
          <h3>Letzte Einnahmen</h3>
          <div className="list small">
            {intakes.length ? intakes.slice(0, 10).map((r) => (
              <div key={r.id}>{new Date(r.taken_at).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' })} · {r.slot}{r.with_food ? ' · mit Essen' : ''}{r.tolerance ? ' · Verträglichkeit ' + r.tolerance : ''}{r.note ? ' · ' + r.note : ''}</div>
            )) : <p className="muted">Noch keine Einnahmen erfasst</p>}
          </div>
          <h3>Auswertung nach Einnahmezeit</h3>
          <div className="list small">
            {summary.length ? summary.map((r, i) => (
              <div key={i}><b>{r.medication}</b> · {r.slot} · {r.count}×{r.avg_tolerance != null ? ` · Ø Verträglichkeit ${r.avg_tolerance}` : ''}</div>
            )) : <p className="muted">Noch keine Auswertung. Sie erscheint, sobald Einnahmen gespeichert sind.</p>}
          </div>
        </div>
      </div>
    </Card>
  );
}

// ---- Profil ----
export function Profil() {
  const [height, setHeight] = useState('');
  const [status, setStatus] = useState('');
  useEffect(() => {
    api('/api/profile').then((p) => p.height_cm && setHeight(String(p.height_cm))).catch(() => {});
  }, []);

  async function save() {
    try {
      await put('/api/profile', { height_cm: Number(height) });
      setStatus('Größe gespeichert.');
    } catch (e) {
      setStatus('Fehler: ' + e.message);
    }
  }

  return (
    <Card title="Profil" icon={<Ruler size={16} />}>
      <div className="row">
        <input className="input grow" type="number" min="100" max="230" placeholder="Größe in cm" value={height} onChange={(e) => setHeight(e.target.value)} />
        <button className="btn" onClick={save}>Speichern</button>
      </div>
      <div className="status">{status}</div>
      <Passwort />
    </Card>
  );
}

// ---- Passwort ändern ----
function Passwort() {
  const empty = { current: '', next: '', repeat: '' };
  const [f, setF] = useState(empty);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    if (f.next !== f.repeat) return setMsg({ bad: true, text: 'Die beiden neuen Passwörter sind verschieden.' });
    setBusy(true);
    try {
      await post('/api/password', { current: f.current, next: f.next });
      setF(empty);
      setMsg({ text: 'Passwort geändert. Andere Geräte sind abgemeldet.' });
    } catch (err) {
      setMsg({ bad: true, text: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="pw">
      <summary>Passwort ändern</summary>
      <form onSubmit={save}>
        <label className="field"><span>Bisheriges Passwort</span>
          <input className="input" type="password" autoComplete="current-password" value={f.current} onChange={set('current')} required /></label>
        <label className="field"><span>Neues Passwort, mindestens 10 Zeichen</span>
          <input className="input" type="password" autoComplete="new-password" minLength={10} value={f.next} onChange={set('next')} required /></label>
        <label className="field"><span>Neues Passwort wiederholen</span>
          <input className="input" type="password" autoComplete="new-password" value={f.repeat} onChange={set('repeat')} required /></label>
        <button className="btn primary" disabled={busy}>Passwort ändern</button>
      </form>
      {msg && <div className={msg.bad ? 'alert' : 'status'} role="status">{msg.text}</div>}
    </details>
  );
}

// ---- Auswertung mit Zusammenhängen ----
export function Auswertung() {
  const [analysis, setAnalysis] = useState(null);
  const [explain, setExplain] = useState('');
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setExplain('');
    try {
      const s = await api('/api/analysis');
      setAnalysis(s);
      setExplain('Dr. Assistant erklärt …');
      const r = await post('/api/chat', { message: 'Erkläre die Auswertung kurz: was fällt auf, wie belastbar ist es, und welche 2 bis 3 Fragen nehme ich zur Ärztin oder zum Arzt mit?' });
      setExplain(r.reply);
    } catch (e) {
      setExplain('Fehler: ' + e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Auswertung" icon={<Sparkles size={16} />}>
      <button className="btn primary" onClick={run} disabled={busy}>Auswertung erstellen</button>
      {analysis && (
        <div className="list small">
          <h3>Laborwerte</h3>
          {analysis.laborwerte.map((l, i) => (
            <div key={i}>{l.parameter}: {l.letzter_wert} {l.unit || ''} ({l.referenz}, {l.messungen} Messungen)</div>
          ))}
          <h3>Zusammenhänge</h3>
          {analysis.korrelationen.length ? analysis.korrelationen.map((c, i) => (
            <div key={i}>{c.korrelation != null
              ? `${c.laborwert} ↔ ${c.apple}: r = ${c.korrelation} (${c.paare} Paare)`
              : `${c.laborwert} ↔ ${c.apple}: ${c.hinweis}`}</div>
          )) : <div>Noch keine Paare</div>}
        </div>
      )}
      {explain && <div className="explain">{explain}</div>}
    </Card>
  );
}

// ---- Wert manuell eintragen ----
export function ManuellWert({ onSaved }) {
  const [f, setF] = useState({ parameter: '', value: '', unit: '', measured_on: '', ref_low: '', ref_high: '' });
  const [status, setStatus] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save() {
    try {
      await post('/api/values', f);
      setStatus('Wert gespeichert.');
      setF({ parameter: '', value: '', unit: '', measured_on: '', ref_low: '', ref_high: '' });
      onSaved?.();
    } catch (e) {
      setStatus('Fehler: ' + e.message);
    }
  }

  return (
    <Card title="Wert manuell eintragen" icon={<PenLine size={16} />}>
      <div className="row">
        <input className="input grow" placeholder="Parameter, z. B. TSH" value={f.parameter} onChange={set('parameter')} />
        <input className="input narrow" placeholder="Wert" value={f.value} onChange={set('value')} />
        <input className="input narrow" placeholder="Einheit" value={f.unit} onChange={set('unit')} />
      </div>
      <div className="row">
        <input className="input grow" type="date" value={f.measured_on} onChange={set('measured_on')} />
        <input className="input narrow" placeholder="von" value={f.ref_low} onChange={set('ref_low')} />
        <input className="input narrow" placeholder="bis" value={f.ref_high} onChange={set('ref_high')} />
        <button className="btn primary" onClick={save}>Speichern</button>
      </div>
      <div className="status">{status}</div>
    </Card>
  );
}

export { FileText, fmtDate };
