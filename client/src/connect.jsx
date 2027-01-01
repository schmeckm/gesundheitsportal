import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, RefreshCw, Smartphone, Trash2 } from 'lucide-react';
import { api, post, put } from './api.js';
import { Sheet } from './add.jsx';
import { Bestaetigen } from './accounts.jsx';
import { automationLink, ENDPOINT, METRICS, reachable } from './apple-link.js';
import './accounts.css';
import './system.css';

const when = (ms) => new Date(ms).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' });
const n = (x) => x.toLocaleString('de-CH');

export function Kopieren({ label, value, secret }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 2000); } catch { /* ohne https nicht erlaubt, der Text lässt sich markieren */ }
  };
  return (
    <div className="copy-line">
      <span className="small muted">{label}</span>
      <div><code className={secret ? 'secret' : ''}>{value}</code>
        <button type="button" className="btn" onClick={copy} aria-label={`${label} kopieren`}>{done ? <Check size={15} /> : <Copy size={15} />} {done ? 'Kopiert' : 'Kopieren'}</button></div>
    </div>
  );
}

// ---- Apple Health mit der App Health Auto Export verbinden ----
// guided: im Einrichtungsassistenten, ohne Geräteliste und Verlauf
export function AppleVerbinden({ guided = false, onConnected }) {
  const [data, setData] = useState(null);
  const [name, setName] = useState('iPhone');
  const [fresh, setFresh] = useState(null); // { name, token }, der Schlüssel ist nur jetzt sichtbar
  const [ask, setAsk] = useState(null);
  const [test, setTest] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => api('/api/import/devices').then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  async function run(call) {
    setBusy(true);
    setError('');
    setTest('');
    try {
      const d = await call;
      setData(d);
      setFresh(d.token ? { name: d.name, token: d.token } : null);
      if (d.token) onConnected?.();
      setAsk(null);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function check() {
    setTest('');
    setError('');
    try {
      const r = await fetch(ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${fresh.token}` }, body: '{"data":{"metrics":[]}}' });
      if (!r.ok) throw new Error((await r.json()).error);
      setTest('Adresse und Schlüssel stimmen. Jetzt fehlt noch die App auf dem iPhone.');
    } catch (e) { setError(`Der Test ist fehlgeschlagen: ${e.message}`); }
  }

  const url = window.location.origin + ENDPOINT;
  const ok = reachable(window.location);
  if (!data) return error ? <div className="alert" role="alert">{error}</div> : <p className="muted">Lädt …</p>;
  return (
    <div className="connect">
      {!ok && <div className="alert">Dieses Portal ist gerade nur über {window.location.host} geöffnet. Das iPhone erreicht es so nicht. Öffne es über seine Adresse mit https, zum Beispiel direkt auf dem iPhone, und verbinde es dann.</div>}
      {!guided && (
        <p className="connect-state" role="status">
          <span className={`light ${data.last_ok ? 'gruen' : data.devices.length ? 'gelb' : 'grau'}`} />
          {data.last_ok ? `Verbunden, zuletzt übertragen am ${when(data.last_ok)}` : data.devices.length ? 'Eingerichtet, aber noch nichts empfangen' : 'Noch nicht verbunden'}
        </p>
      )}
      {error && <div className="alert" role="alert">{error}</div>}

      {!fresh && (
        <form className="row" onSubmit={(e) => { e.preventDefault(); run(post('/api/import/devices', { name })); }}>
          <label className="field grow"><span>Name für das Gerät</span><input className="input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <button className="btn primary" disabled={busy}><Smartphone size={15} /> Gerät verbinden</button>
        </form>
      )}

      {fresh && (
        <div className="accounts-new">
          <p><b>{fresh.name}: So verbindest du die App</b></p>
          <p className="small">Der Schlüssel erscheint nur jetzt. Geht er verloren, erzeugst du einfach einen neuen.</p>
          <ol className="steps">
            <li>Lade auf dem iPhone die App <b>Health Auto Export</b> aus dem App Store. Die automatische Übertragung ist dort kostenpflichtig (Premium, nach 7 Tagen zum Testen).</li>
            <li>Öffne die App und erlaube ihr, die Daten aus Apple Health zu lesen.</li>
            <li>Tippe auf dem iPhone auf diesen Knopf. Er füllt in der App alles für dich aus:
              <span className="link-row">
                <a className="btn primary" href={automationLink({ url, token: fresh.token, kind: 'healthMetrics' })}><ExternalLink size={15} /> Messwerte einrichten</a>
                <a className="btn" href={automationLink({ url, token: fresh.token, kind: 'workouts' })}><ExternalLink size={15} /> Trainings einrichten</a>
              </span></li>
            <li>Prüfe in der App die Angaben und speichere. Tippe danach einmal auf <b>Manual Export</b>, um die erste Übertragung zu starten.</li>
          </ol>
          <details>
            <summary>Lieber von Hand eintragen</summary>
            <ol className="steps">
              <li>In der App unter «Automations» eine neue Automation vom Typ <b>REST API</b> anlegen.</li>
              <li>Diese Adresse eintragen: <Kopieren label="Adresse" value={url} /></li>
              <li>Unter «Headers» einen Eintrag hinzufügen: <Kopieren label="Name (Key)" value="Authorization" /><Kopieren label="Wert (Value)" value={`Bearer ${fresh.token}`} secret /></li>
              <li>Data Type <b>Health Metrics</b>, Export Format <b>JSON</b>, Version <b>v2</b>, Date Range <b>Previous 7 Days</b>.</li>
              <li><b>Summarize Data</b> einschalten, Time Grouping <b>Day</b>. Ohne das lehnt das Portal die Daten ab.</li>
              <li>Sync Cadence: <b>6 Hours</b>.</li>
              <li>Messwerte auswählen: {METRICS.join(', ')}. Für Essen dazu die Nährwerte.</li>
            </ol>
          </details>
          <div className="row">
            <button type="button" className="btn" onClick={check}>Verbindung testen</button>
            <button type="button" className="btn" onClick={() => { setFresh(null); load(); }}>Fertig</button>
          </div>
          {test && <p className="small" role="status">{test}</p>}
        </div>
      )}

      {!guided && data.devices.length > 0 && (
        <>
          <h4>Geräte</h4>
          <ul className="accounts-list">
            {data.devices.map((d) => (
              <li key={d.id}>
                <div className="accounts-row">
                  <span><b>{d.name}</b><br /><span className="muted small">{d.last_used_at ? `Zuletzt am ${when(d.last_used_at)}` : 'Noch nie benutzt'}</span></span>
                  <span className="accounts-actions">
                    <button className="btn" onClick={() => setAsk({ what: 'rotate', d })}><RefreshCw size={15} /> Neuer Schlüssel</button>
                    <button className="btn danger" onClick={() => setAsk({ what: 'delete', d })}><Trash2 size={15} /> Trennen</button>
                  </span>
                </div>
                {ask?.d.id === d.id && (
                  <div className="accounts-ask">
                    <p className="small">{ask.what === 'rotate' ? 'Der bisherige Schlüssel gilt sofort nicht mehr. Du trägst danach den neuen in der App ein.' : 'Die App kann danach nichts mehr senden. Die bisherigen Werte bleiben.'}</p>
                    <div className="row">
                      <button className="btn primary" disabled={busy} onClick={() => run(post(`/api/import/devices/${d.id}/${ask.what}`, {}))}>{ask.what === 'rotate' ? 'Schlüssel erneuern' : 'Gerät trennen'}</button>
                      <button className="btn" onClick={() => setAsk(null)}>Abbrechen</button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {!guided && <Verlauf data={data} reload={load} />}
      {!guided && (
        <details>
          <summary>Ältere Jahre nachholen</summary>
          <p className="small">In der App bei der Automation auf «Manual Export» tippen und Anfang und Ende wählen. Nimm höchstens ein Jahr auf einmal und warte jeweils, bis es hier im Verlauf steht. Doppelte Werte erkennt das Portal. Ohne die App geht es auch: unter «Hinzufügen» den Export der Health-App als Datei hochladen.</p>
        </details>
      )}
      {!guided && <Aufbewahrung data={data} onDone={setData} />}
      {!guided && <p className="small muted">Das iPhone überträgt nur, wenn es entsperrt ist, und iOS bestimmt den genauen Zeitpunkt. Sechs Stunden sind deshalb ein Richtwert. Was ausfällt, holt die nächste Übertragung nach, weil sie immer die letzten sieben Tage enthält.</p>}
    </div>
  );
}

function Verlauf({ data, reload }) {
  const { totals, runs } = data;
  if (!runs.length) return null;
  return (
    <>
      <div className="section-head"><h4>Übertragungen</h4><button className="btn" onClick={reload}><RefreshCw size={15} /> Aktualisieren</button></div>
      <div className="numbers">
        <div><b>{n(data.values)}</b><span>Tageswerte gespeichert</span></div>
        <div><b>{n(totals.same)}</b><span>Doppelte übersprungen</span></div>
        <div><b>{n(totals.failed)}</b><span>Werte nicht lesbar</span></div>
        <div><b>{n(totals.errors)}</b><span>Sendungen fehlgeschlagen</span></div>
      </div>
      <ul className="accounts-list runs">
        {runs.slice(0, 10).map((r) => (
          <li key={r.id}>
            <span className={`light ${r.ok ? 'gruen' : 'rot'}`} /> <b>{when(r.at)}</b> <span className="muted small">{r.device || 'getrenntes Gerät'}</span>
            <div className="small">{r.ok ? `${n(r.added)} neu, ${n(r.changed)} geändert, ${n(r.same)} schon vorhanden${r.failed ? `, ${n(r.failed)} nicht lesbar` : ''}` : r.error}</div>
            {r.skipped && <div className="small muted">Nicht unterstützt: {r.skipped}</div>}
          </li>
        ))}
      </ul>
    </>
  );
}

function Aufbewahrung({ data, onDone }) {
  const [years, setYears] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const save = async (value, password) => {
    setError('');
    try {
      const d = await put('/api/import/retention', { years: value, password });
      onDone(d);
      setYears(null);
      setStatus(d.deleted ? `Gespeichert. ${n(d.deleted)} ältere Werte gelöscht.` : 'Gespeichert.');
    } catch (e) { setError(e.message); }
  };
  return (
    <details>
      <summary>Wie lange Tageswerte bleiben</summary>
      <label className="field"><span>Gilt für Werte und Trainings aus Apple Health, nicht für Befunde und eigene Einträge</span>
        <select className="input" value={years ?? data.retention} onChange={(e) => { setStatus(''); if (e.target.value) setYears(e.target.value); else save(0); }}>
          <option value="">Unbegrenzt</option>{[10, 5, 2, 1].map((y) => <option key={y} value={y}>{y === 1 ? '1 Jahr' : `${y} Jahre`}</option>)}
        </select></label>
      {error && <div className="alert" role="alert">{error}</div>}
      {status && <p className="small" role="status">{status}</p>}
      {years && <Bestaetigen danger text={`Alle Tageswerte, die älter als ${years === '1' ? 'ein Jahr' : `${years} Jahre`} sind, werden jetzt und künftig gelöscht.`} label="Ältere löschen" onOk={(p) => save(Number(years), p)} onCancel={() => setYears(null)} />}
    </details>
  );
}

export function AppleVerbindung({ onClose }) {
  return <Sheet label="Apple Health verbinden" onClose={onClose}><div className="system"><h3>Apple Health verbinden</h3><AppleVerbinden /></div></Sheet>;
}
