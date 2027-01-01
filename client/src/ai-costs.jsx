import React, { useEffect, useRef, useState } from 'react';
import { Coins, TriangleAlert, X } from 'lucide-react';
import { budgetState, lastMonths } from './ai-budget.js';
import { api, fmtDate, put } from './api.js';
import { Formel } from './formula.jsx';
import './accounts.css';
import './ai-costs.css';

const PURPOSE = { befund: 'Befunde auslesen', chat: 'Dr. Assistant', erklaerung: 'Erklärungen zu Werten', empfehlung: 'Empfehlungen' };
export const usd = (n) => (n > 0 && n < 0.01 ? 'unter USD 0.01' : `USD ${n.toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const monthName = (m) => new Date(`${m}-01T12:00:00`).toLocaleDateString('de-CH', { month: 'long', year: 'numeric' });
const calls = (n) => `${n.toLocaleString('de-CH')} ${n === 1 ? 'Aufruf' : 'Aufrufe'}`;

function Balken({ part, state = '', label }) {
  return <div className={`costs-bar ${state}`} role="img" aria-label={label}><span style={{ width: `${Math.min(100, part * 100)}%` }} /></div>;
}

// Eigener Verbrauch heute, zum Beispiel «7 von 20 Berichten»
function Heute({ today, daily }) {
  const row = (used, limit, one, many, dative) => {
    const text = limit == null ? `${used} ${used === 1 ? one : many}, ohne Limit` : `${used} von ${limit} ${limit === 1 ? one : dative}`;
    return (
      <div>
        <p>{text}</p>
        {limit != null && <Balken part={used / limit} state={used >= limit ? 'full' : ''} label={text} />}
        {limit != null && used >= limit && <p className="small">Für heute aufgebraucht, morgen geht es weiter.</p>}
      </div>
    );
  };
  return (
    <div className="costs-today">
      {row(today.reports, daily.reports, 'Bericht', 'Berichte', 'Berichten')}
      {row(today.questions, daily.questions, 'Frage', 'Fragen', 'Fragen')}
    </div>
  );
}

const Zwecke = ({ by }) => (
  <ul className="accounts-list">
    {by.map((r) => <li key={r.purpose} className="accounts-row"><span>{PURPOSE[r.purpose] || r.purpose} <span className="muted small">· {calls(r.calls)}</span></span><span>{usd(r.cost)}</span></li>)}
  </ul>
);

// ---- Eigener Verbrauch, für Konten ohne Admin-Rechte ----
export function KiVerbrauch({ onClose }) {
  const ref = useRef(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { ref.current.showModal(); api('/api/ai-usage').then(setData).catch((e) => setError(e.message)); }, []);
  return (
    <dialog ref={ref} className="dialog accounts" aria-labelledby="verbrauch-titel" onClose={onClose}>
      <div className="accounts-head">
        <h3 id="verbrauch-titel"><Coins size={17} /> KI-Verbrauch</h3>
        <button className="icon-btn" aria-label="Schliessen" onClick={() => ref.current.close()}><X size={18} /></button>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      {data && (
        <>
          <h4>Heute</h4>
          <Heute {...data} />
          <h4>{monthName(data.month)} <Formel id="ki-kosten" /></h4>
          {data.by.length > 0 ? <Zwecke by={data.by} /> : <p className="muted">In diesem Monat noch kein KI-Aufruf gezählt.</p>}
          <p className="small muted">Nur dein eigener Verbrauch, mit geschätzten Kosten. Zu den Fragen zählen Dr. Assistant, Erklärungen und Empfehlungen. Die lokale KI zählt nicht zum Tageslimit. Alle Konten verbrauchen dasselbe Guthaben, das Limit ändert jemand mit Admin-Rechten.</p>
        </>
      )}
    </dialog>
  );
}

// ---- KI-Kosten, Grenze pro Monat und Tageslimit je Konto (nur Admins) ----
export function KiKosten({ onClose }) {
  const ref = useRef(null);
  const [data, setData] = useState(null);
  const [value, setValue] = useState('');
  const [own, setOwn] = useState(null);
  const [perDay, setPerDay] = useState({ reports: '', questions: '' });
  const [error, setError] = useState('');
  const [status, setStatus] = useState(null); // { form, text }
  const [busy, setBusy] = useState(false);
  const showLimit = (d) => { setData(d); setValue(d.limit == null ? '' : String(d.limit)); };
  const showDaily = (d) => { setData(d); setPerDay({ reports: String(d.daily.reports ?? ''), questions: String(d.daily.questions ?? '') }); };
  useEffect(() => {
    ref.current.showModal();
    Promise.all([api('/api/ai-costs'), api('/api/ai-usage')]).then(([d, mine]) => { setOwn(mine.today); showLimit(d); showDaily(d); }).catch((e) => setError(e.message));
  }, []);

  async function send(form, path, body, show, text) {
    setBusy(true);
    setError('');
    setStatus(null);
    try {
      show(await put(path, body));
      setStatus({ form, text });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const save = (limit) => send('month', '/api/ai-costs/limit', { limit }, showLimit, limit == null ? 'Grenze ausgeschaltet.' : 'Grenze gespeichert.');
  function submitDaily(e) {
    e.preventDefault();
    const [reports, questions] = [perDay.reports, perDay.questions].map((v) => (v.trim() ? Number(v.trim()) : null));
    if (![reports, questions].every((n) => n === null || (Number.isInteger(n) && n >= 1))) { setStatus(null); setError('Bitte ganze Zahlen ab 1 eingeben oder das Feld leer lassen.'); return; }
    send('day', '/api/ai-costs/daily', { reports, questions }, showDaily, 'Tageslimit gespeichert.');
  }
  function submit(e) {
    e.preventDefault();
    const n = Number(value.trim().replace(',', '.'));
    if (!value.trim() || !Number.isFinite(n)) { setStatus(null); setError('Bitte einen Betrag eingeben, zum Beispiel 10.'); return; }
    save(n);
  }

  const state = data ? budgetState(data) : '';
  const months = data ? lastMonths(data) : [];
  const most = Math.max(...months.map((m) => m.cost));
  return (
    <dialog ref={ref} className="dialog accounts" aria-labelledby="kosten-titel" onClose={onClose}>
      <div className="accounts-head">
        <h3 id="kosten-titel"><Coins size={17} /> KI-Kosten</h3>
        <button className="icon-btn" aria-label="Schliessen" onClick={() => ref.current.close()}><X size={18} /></button>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      {data && (
        <>
          <p className="costs-total">{usd(data.spent)}</p>
          <p className="muted">geschätzt für {monthName(data.month)}{data.limit != null && `, Grenze ${usd(data.limit)}`} <Formel id="ki-kosten" /></p>
          {data.limit != null && <Balken part={data.spent / data.limit} state={state} label={`${Math.floor((data.spent / data.limit) * 100)} Prozent der Monatsgrenze verbraucht`} />}
          {data.limit != null && <p className="small muted">{Math.floor((data.spent / data.limit) * 100)} Prozent verbraucht</p>}
          {state === 'near' && <p className="costs-warn"><TriangleAlert size={16} /> <span><b>Die Monatsgrenze ist bald erreicht.</b> Danach warten neue KI-Aufrufe bis zum nächsten Monat.</span></p>}
          {state === 'full' && <p className="costs-warn"><TriangleAlert size={16} /> <span><b>Die Grenze ist erreicht.</b> Neue KI-Aufrufe warten bis zum nächsten Monat oder bis du die Grenze änderst. Hochgeladene Befunde bleiben gespeichert.</span></p>}

          {data.by.length > 0 ? <Zwecke by={data.by} /> : <p className="muted">In diesem Monat noch kein KI-Aufruf gezählt.</p>}

          <form className="costs-form" onSubmit={submit}>
            <label className="field"><span>Grenze pro Monat in US-Dollar{data.limit == null && ' (ausgeschaltet)'}</span>
              <input className="input" inputMode="decimal" placeholder="keine Grenze" value={value} onChange={(e) => setValue(e.target.value)} /></label>
            <div className="row">
              <button className="btn primary" disabled={busy}>Speichern</button>
              {data.limit != null && <button className="btn" type="button" disabled={busy} onClick={() => save(null)}>Ausschalten</button>}
            </div>
            <p className="small" role="status">{status?.form === 'month' && status.text}</p>
          </form>

          <h4>Verlauf</h4>
          <ul className="costs-months">
            {months.map((m) => <li key={m.month}><span>{monthName(m.month)}</span><span className="costs-month" aria-hidden="true"><span style={{ width: `${most > 0 ? (m.cost / most) * 100 : 0}%` }} /></span><span>{usd(m.cost)}</span></li>)}
          </ul>
          {months.length === 1 && <p className="small muted">Frühere Monate erscheinen hier, sobald es sie gibt.</p>}

          <h4>Dein Verbrauch heute</h4>
          <Heute today={own} daily={data.daily} />
          <form className="costs-form" onSubmit={submitDaily}>
            <p className="costs-form-title"><b>Tageslimit pro Konto</b></p>
            <div className="costs-pair">
              <label className="field"><span>Berichte pro Tag</span>
                <input className="input" inputMode="numeric" placeholder="kein Limit" value={perDay.reports} onChange={(e) => setPerDay({ ...perDay, reports: e.target.value })} /></label>
              <label className="field"><span>Fragen pro Tag</span>
                <input className="input" inputMode="numeric" placeholder="kein Limit" value={perDay.questions} onChange={(e) => setPerDay({ ...perDay, questions: e.target.value })} /></label>
            </div>
            <button className="btn primary" disabled={busy}>Speichern</button>
            <p className="small" role="status">{status?.form === 'day' && status.text}</p>
            <p className="small muted">Gilt für jedes Konto, auch für deines. Leer heisst kein Limit. Zu den Fragen zählen Dr. Assistant, Erklärungen und Empfehlungen.</p>
          </form>
          {data.unknown.length > 0 && <p className="small">Für {data.unknown.join(', ')} kennt das Portal keinen Preis und rechnet vorsichtshalber mit einem hohen.</p>}
          <p className="small muted">Schätzung aus dem gemeldeten Verbrauch und den Preisen vom {fmtDate(data.prices_as_of)}, ohne Steuern. Gezählt seit {fmtDate(data.since)}, alle Konten zusammen und ohne Inhalte. Die Summe je Konto steht unter «Verwaltung». Die lokale KI kostet nichts. Verbindlich ist die Abrechnung des Anbieters, für Claude in der <a className="link" href="https://platform.claude.com/" target="_blank" rel="noreferrer">Claude Console</a>.</p>
        </>
      )}
    </dialog>
  );
}
