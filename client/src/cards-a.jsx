import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, Pill, Sparkles, PenLine, Plus, Send, Save, FileText, Watch } from 'lucide-react';
import { api, post, put, fmtDate } from './api.js';
import { Markdown } from './markdown.js';
import { themed } from './theme.js';
import { ProfilVorschlag } from './profile.jsx';
import { isNativeApp, syncPhoneHealth } from './native.js';
import { AppleWeg } from './apple-weg.jsx';

export function Card({ title, icon, children, wide = false }) {
  return (
    <section className={`card${wide ? ' wide' : ''}`}>
      <h2>{icon}<span>{title}</span></h2>
      {children}
    </section>
  );
}

export const chartOpts = () => ({
  maintainAspectRatio: false,
  plugins: { legend: { labels: { color: themed('muted') } } },
  scales: {
    x: { ticks: { color: themed('muted') }, grid: { color: themed('line') } },
    y: { ticks: { color: themed('muted') }, grid: { color: themed('line') } },
  },
});

// An wen die Fragen gehen. Der Server lehnt ab, wenn inzwischen ein anderer Anbieter gilt, danach neu laden.
function useProvider(refreshKey) {
  const [provider, setProvider] = useState(null);
  const load = () => api('/api/chat/provider').then(setProvider).catch(() => setProvider(null));
  useEffect(() => { load(); }, [refreshKey]);
  return [provider, load];
}

// ---- Akte fragen ----
export function Chat({ refreshKey }) {
  const [provider, loadProvider] = useProvider(refreshKey);
  const [sent, setSent] = useState(null); // Arztberichte, die bei jeder Frage mitgehen
  useEffect(() => { api('/api/chat/reports').then(setSent).catch(() => setSent(null)); }, [refreshKey]);
  const [msgs, setMsgs] = useState([{ who: 'bot', text: 'Hallo. Ich schaue mir deine Werte an und gebe dir Hinweise. Ich ersetze keine ärztliche Beratung. Womit fangen wir an?' }]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef(null);

  // Zur letzten Frage scrollen, damit lange Antworten von oben gelesen werden
  useEffect(() => {
    const el = box.current;
    const mine = el?.querySelectorAll('.msg.me');
    if (mine?.length) el.scrollTop = mine[mine.length - 1].offsetTop - el.offsetTop - 4;
  }, [msgs]);

  async function send() {
    const m = text.trim();
    if (!m || busy) return;
    setText('');
    setBusy(true);
    setMsgs((x) => [...x, { who: 'me', text: m }, { who: 'bot', text: '…' }]);
    try {
      const r = await post('/api/chat', { message: m, provider: provider?.id });
      setMsgs((x) => [...x.slice(0, -1), { who: 'bot', text: r.reply }]);
    } catch (e) {
      setMsgs((x) => [...x.slice(0, -1), { who: 'bot', text: 'Fehler: ' + e.message }]);
      loadProvider(); // der Anbieter kann inzwischen gewechselt haben
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Akte fragen" icon={<MessageCircle size={16} />} wide>
      <div className="chat" ref={box}>
        {msgs.map((m, i) => <div key={i} className={`msg ${m.who === 'me' ? 'me' : 'bot'}`}>{m.who === 'me' ? m.text : <Markdown text={m.text} />}</div>)}
      </div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input className="input grow" placeholder="Frag mich etwas …" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn primary" type="submit" disabled={busy}><Send size={15} /> Senden</button>
      </form>
      <div className="chat-send">
        {provider && !provider.recipient
          ? 'Es antwortet die lokale KI auf deinem eigenen Rechner, nichts geht hinaus. Sie bekommt bei jeder Frage Laborwerte und Apple-Durchschnitte'
          : `Bei jeder Frage gehen Laborwerte und Apple-Durchschnitte an ${provider ? provider.recipient : 'den eingestellten KI-Anbieter'}`}{sent?.reports.length ? `, dazu ${sent.reports.length === 1 ? 'Zusammenfassung und Auffälligkeiten eines Arztberichts' : `Zusammenfassungen und Auffälligkeiten von ${sent.reports.length} Arztberichten`}` : ''}.
        {sent?.reports.length > 0 && (
          <details>
            <summary>Berichte ansehen, die mitgehen</summary>
            <ul>{sent.reports.map((r, i) => <li key={i}><b>{r.art}{r.datum ? `, ${fmtDate(r.datum)}` : ''}:</b> {[r.zusammenfassung, ...r.auffaelligkeiten].filter(Boolean).join(' · ')}</li>)}</ul>
            {sent.omitted > 0 && <p>{sent.omitted === 1 ? '1 älterer Bericht geht' : `${sent.omitted} ältere Berichte gehen`} nicht mit.</p>}
          </details>
        )}
      </div>
    </Card>
  );
}

// ---- Apple Health: Export-Datei hochladen ----
export function AppleHealth({ onDone, onBusy }) {
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(null);
  const [phone, setPhone] = useState(null);
  const [autoOn, setAutoOn] = useState(false);
  const input = useRef(null);
  const native = isNativeApp();

  useEffect(() => { onBusy?.(busy); }, [busy]);
  useEffect(() => { api('/api/import/apple').then(setAuto).catch(() => {}); }, []);
  useEffect(() => { if (native) api('/api/import/health').then(setPhone).catch(() => {}); }, [native]);
  useEffect(() => { if (native) api('/api/features').then((d) => setAutoOn(!!d.features?.health_auto)).catch(() => {}); }, [native]);

  async function toggleAuto(on) {
    setAutoOn(on);
    try { await put(`/api/features/health_auto`, { on }); } catch { setAutoOn(!on); setError('Der Schalter konnte nicht gespeichert werden.'); }
  }

  async function syncPhone(days = 30) {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const payload = await syncPhoneHealth(days);
      const r = await post('/api/import/health', payload);
      setResult({ imported: r.imported, ignored: r.ignored, parameters: [], profile: [] });
      setPhone(await api('/api/import/health'));
      onDone?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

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
      <p className="small muted hint">Auf dem iPhone: Health-App, Profilbild oben rechts, «Alle Gesundheitsdaten exportieren». Die Zip-Datei hier auswählen. Das Portal holt die Werte nicht selbst vom Telefon.</p>
      <details className="apple-weg-hilfe">
        <summary>Wie kommen die Werte hierher?</summary>
        <AppleWeg compact />
      </details>
      {auto?.active && (
        <p className="small muted hint">Automatisch vom iPhone: {auto.last ? `zuletzt am ${new Date(auto.last).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' })}` : 'eingerichtet, noch nichts empfangen'}. Dafür muss das iPhone dieses Portal erreichen.</p>
      )}
      {auto && !auto.active && (
        <p className="small muted hint">Health Auto Export schaltet ein Admin unter Einstellungen ein. Läuft das Portal nur lokal auf diesem PC, bleibt der Datei-Upload der Weg vom iPhone.</p>
      )}
      {native && (
        <>
          <label className="field health-auto"><span>Daten synchronisieren, einmal am Tag beim Öffnen der App</span>
            <input type="checkbox" role="switch" checked={autoOn} onChange={(e) => toggleAuto(e.target.checked)} disabled={busy} /></label>
          <p className="small muted hint">Letzte Synchronisierung: {phone?.last ? new Date(phone.last).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' }) : 'noch nie'}</p>
          <div className="row">
            <button className="btn primary" type="button" onClick={() => syncPhone(30)} disabled={busy}>Jetzt synchronisieren</button>
            <button className="btn" type="button" onClick={() => syncPhone(90)} disabled={busy}>Vollständig abgleichen (90 Tage)</button>
          </div>
          <details className="apple-weg-hilfe">
            <summary>Falls keine Daten erscheinen</summary>
            <ul className="small muted">
              <li>Health-Zugriff prüfen: iPhone-Einstellungen, Health, Datenfreigabe, Portal auswählen. Die Kategorien müssen eingeschaltet sein.</li>
              <li>Ist ein Wert in der Health-App sichtbar, aber nicht hier, hilft der vollständige Abgleich.</li>
              <li>Hat ein Gerät keine Werte gespeichert, kann das Portal sie nicht holen. Das liegt nicht am Portal.</li>
            </ul>
          </details>
        </>
      )}
      <div className="row">
        <input ref={input} type="file" aria-label="Export-Datei der Health-App" accept=".zip,.xml" disabled={busy} onChange={(e) => { setFile(e.target.files[0] || null); setError(''); }} />
        <button className="btn primary" onClick={upload} disabled={!file || busy}>Importieren</button>
      </div>
      <div className="status" role="status">
        {busy && 'Importiere … bei vielen Jahren kann das einige Minuten dauern. Bitte Seite offen lassen.'}
        {result && `Fertig: ${result.imported.toLocaleString('de-CH')} Tageswerte übernommen.`}
      </div>
      {error && <div className="alert" role="alert">Fehler: {error}</div>}
      {result?.profile.length > 0 && <ProfilVorschlag items={result.profile} onSaved={onDone} />}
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

// ---- Medikament: Einnahme und Auswertung. history: ohne Formular, erfasst wird unter «Hinzufügen» ----
export function Einnahme({ onSaved, refreshKey, history = false }) {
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
  const [edit, setEdit] = useState(null);

  function reload() {
    api('/api/intakes').then(setIntakes).catch(() => {});
    api('/api/intake-summary').then(setSummary).catch(() => {});
  }

  useEffect(() => {
    api('/api/catalog').then(setCatalog).catch(() => {});
  }, [refreshKey]);
  useEffect(reload, [refreshKey]);

  async function save() {
    try {
      if (!med.trim()) return setStatus('Bitte das Medikament eintragen.');
      const r = await post('/api/intakes', {
        medication: med.trim(),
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
    <Card title={history ? 'Medikamente' : 'Medikament: Einnahme'} icon={<Pill size={16} />} wide>
      {history && <a className="btn" href="#hinzufuegen/einnahme"><Plus size={15} /> Einnahme erfassen</a>}
      <div className={history ? undefined : 'grid-2'}>
        {!history && <div>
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
        </div>}
        <div>
          <h3>Letzte Einnahmen</h3>
          <div className="list small">
            {intakes.length ? intakes.slice(0, 10).map((r) => (
              <div key={r.id}>
                {new Date(r.taken_at).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' })} · {r.medication}{r.dose ? ` · ${r.dose}` : ''} · {r.slot}{r.with_food ? ' · mit Essen' : ''}{r.tolerance ? ' · Verträglichkeit ' + r.tolerance : ''}{r.note ? ' · ' + r.note : ''}
                {' '}<button type="button" className="btn" onClick={() => setEdit({ ...r, dose: r.dose || '', note: r.note || '', tolerance: r.tolerance || '' })}>Ändern</button>
                {' '}<button type="button" className="btn" onClick={async () => {
                  if (!window.confirm(`${r.medication} vom ${new Date(r.taken_at).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' })} löschen?`)) return;
                  await post('/api/intakes/delete', { ids: [r.id] });
                  reload();
                  onSaved?.();
                }}>Löschen</button>
                {edit?.id === r.id && (
                  <div className="row">
                    <input className="input grow" aria-label="Medikament" value={edit.medication} onChange={(e) => setEdit({ ...edit, medication: e.target.value })} />
                    <input className="input" aria-label="Dosis" value={edit.dose} onChange={(e) => setEdit({ ...edit, dose: e.target.value })} />
                    <select className="input" aria-label="Zeit" value={edit.slot} onChange={(e) => setEdit({ ...edit, slot: e.target.value })}>
                      <option value="morgens">morgens</option><option value="abends">abends</option><option value="sonstig">sonstig</option>
                    </select>
                    <button type="button" className="btn primary" onClick={async () => {
                      try {
                        await put(`/api/intakes/${edit.id}`, { medication: edit.medication, dose: edit.dose, slot: edit.slot, with_food: !!edit.with_food, tolerance: edit.tolerance ? Number(edit.tolerance) : null, note: edit.note });
                        setEdit(null);
                        reload();
                        onSaved?.();
                      } catch (e) { setStatus('Fehler: ' + e.message); }
                    }}>Speichern</button>
                  </div>
                )}
              </div>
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

// ---- Auswertung: zeigt nur den Bericht, die Werte dafür holt der Server selbst ----
export function Auswertung() {
  const [provider, loadProvider] = useProvider();
  const [explain, setExplain] = useState('');
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setExplain('Akte fragen schreibt den Bericht …');
    try {
      const r = await post('/api/chat', { message: 'Erkläre die Auswertung kurz: was fällt auf, wie belastbar ist es, und welche 2 bis 3 Fragen nehme ich zur Ärztin oder zum Arzt mit?', provider: provider?.id });
      setExplain(r.reply);
    } catch (e) {
      setExplain('Fehler: ' + e.message);
      loadProvider();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Auswertung" icon={<Sparkles size={16} />} wide>
      <p className="small muted hint">Kurzer Bericht über deine Werte: was auffällt, wie belastbar es ist und welche Fragen du zum Arzttermin mitnimmst. {provider && !provider.recipient ? 'Ihn schreibt die lokale KI auf deinem eigenen Rechner.' : `Dafür gehen dieselben Daten wie im Chat an ${provider ? provider.recipient : 'den eingestellten KI-Anbieter'}, das kostet etwas Guthaben.`}</p>
      <button className="btn primary" onClick={run} disabled={busy}>Auswertung erstellen</button>
      {explain && <div className="explain"><Markdown text={explain} /></div>}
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
