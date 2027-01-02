import React, { useEffect, useState } from 'react';
import { ScrollText, Sparkles } from 'lucide-react';
import { Sheet } from './add.jsx';
import { api, post, put } from './api.js';
import './privacy.css';

const day = (ms) => new Date(ms).toLocaleDateString('de-CH', { day: 'numeric', month: 'long', year: 'numeric' });

function useLoad(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api(path).then(setData).catch((e) => setError(e.message)); }, [path]);
  return { data, setData, error, setError };
}

// ---- Nutzungshinweis (Text in src/notice.js) ----
function Punkte({ points }) {
  return <ul className="notice-points">{points.map((p) => <li key={p.title}><b>{p.title}</b><br />{p.text}</li>)}</ul>;
}

// Ganze Seite vor der ersten Nutzung und nach einer neuen Fassung
export function HinweisBestaetigen({ onDone, onLogout }) {
  const { data, error, setError } = useLoad('/api/notice');
  const [read, setRead] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [busy, setBusy] = useState(false);
  async function accept(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await post('/api/notice', { version: data.version });
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return (
    <div className="login-wrap">
      <form className="card login-card notice-card" onSubmit={accept}>
        <div className="login-icon"><ScrollText size={22} /></div>
        <h1>{data?.earlier ? 'Der Nutzungshinweis ist neu' : 'Bevor du anfängst'}</h1>
        {data && <Punkte points={data.points} />}
        <p>Was gespeichert wird und was hinausgeht, steht im <button type="button" className="link-btn" onClick={() => setPrivacy(true)}>Datenschutzhinweis</button>.</p>
        <label className="notice-check"><input type="checkbox" checked={read} disabled={!data} onChange={(e) => setRead(e.target.checked)} /> <span>Ich habe den Nutzungshinweis gelesen und verstanden.</span></label>
        {error && <div className="alert" role="alert">{error}</div>}
        <button className="btn primary" disabled={!read || busy}>Weiter</button>
        <button className="btn" type="button" onClick={onLogout}>Abmelden</button>
      </form>
      {privacy && <Datenschutz textOnly onClose={() => setPrivacy(false)} />}
    </div>
  );
}

export function Nutzungshinweis({ onClose }) {
  const { data, error } = useLoad('/api/notice');
  return (
    <Sheet label="Nutzungshinweis" onClose={onClose}>
      <div className="privacy">
        <h3>Nutzungshinweis</h3>
        {error && <div className="alert" role="alert">{error}</div>}
        {data && <Punkte points={data.points} />}
        {data?.accepted_at && <p className="small muted">Von dir bestätigt am {day(data.accepted_at)}, Fassung vom {day(Date.parse(data.version))}.</p>}
      </div>
    </Sheet>
  );
}

// ---- Zustimmung zur KI (Regeln in src/consent.js) ----
// only: nur die Anbieter, für die noch eine Antwort fehlt
function Anbieter({ data, only, busy, onAnswer }) {
  const list = data.providers.filter((p) => !only || (p.active && p.agreed === null));
  if (!list.length) return <p className="small muted">Zurzeit ist keine KI eingerichtet, an die Daten gehen.</p>;
  return list.map((p) => (
    <section key={p.id} className="consent">
      <h4>{p.name}</h4>
      <p>Mit deiner Zustimmung gehen Daten an <b>{p.recipient}</b>.</p>
      <details>
        <summary>Welche Daten genau, und die Regeln des Anbieters</summary>
        <p>Übertragen werden:</p>
        <ul>{p.data.map((t) => <li key={t}>{t}</li>)}</ul>
        <p className="small muted">{p.privacy.join(' ')} <a className="link" href={p.privacy_url} target="_blank" rel="noreferrer">Regeln des Anbieters (englisch)</a></p>
      </details>
      {p.agreed !== null && <p role="status"><b>{p.agreed ? 'Zugestimmt' : 'Nicht zugestimmt'}</b> am {day(p.at)}{p.by && ` durch ${p.by}`}{!p.active && '. Dieser Anbieter ist zurzeit nicht in Gebrauch'}</p>}
      {data.can_decide && (
        <div className="row">
          {p.agreed !== true && <button type="button" className="btn primary" disabled={busy} onClick={() => onAnswer(p, true)}>Zustimmen</button>}
          {p.agreed === null && <button type="button" className="btn" disabled={busy} onClick={() => onAnswer(p, false)}>Nicht zustimmen</button>}
          {p.agreed === true && <button type="button" className="btn" disabled={busy} onClick={() => onAnswer(p, false)}>Zustimmung zurückziehen</button>}
        </div>
      )}
    </section>
  ));
}

function useConsent() {
  const c = useLoad('/api/ai-consent');
  const [busy, setBusy] = useState(false);
  async function answer(p, agreed) {
    setBusy(true);
    c.setError('');
    try {
      const d = await post('/api/ai-consent', { provider: p.id, agreed, version: c.data.version });
      c.setData(d);
      return d;
    } catch (e) {
      c.setError(e.message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { ...c, busy, answer };
}

const Wer = ({ data }) => {
  if (data.own) return null;
  return data.can_decide
    ? <p>Es geht um die Akte von <b>{data.name}</b>. Du entscheidest, weil du sie führst und {data.name} kein eigenes Konto hat.</p>
    : <p>Es geht um die Akte von <b>{data.name}</b>. Darüber entscheidet nur {data.name} selbst, im eigenen Konto.</p>;
};
const WITHOUT = 'Es geht auch ohne: Befunde werden dann gespeichert, und du trägst die Werte von Hand ein. Akte fragen, die Erklärungen und die Empfehlungen antworten nicht.';

// Ganze Seite, sobald für die offene Akte eine Antwort fehlt: beim ersten Mal und wenn ein Anbieter dazukommt
export function KiFragen({ onDone, onLogout }) {
  const { data, error, busy, answer } = useConsent();
  return (
    <div className="login-wrap">
      <div className="card login-card notice-card">
        <div className="login-icon"><Sparkles size={22} /></div>
        <h1>Darf die KI mitlesen?</h1>
        {data && (
          <>
            <Wer data={data} />
            <p>{data.providers.some((p) => p.id === 'claude' && p.agreed === null) ? WITHOUT : 'Im Chat antwortet jetzt ein anderer Anbieter. Ohne Zustimmung antwortet Akte fragen nicht, alles andere bleibt, wie es ist.'}</p>
            <Anbieter data={data} only busy={busy} onAnswer={async (p, yes) => { const d = await answer(p, yes); if (d && !d.pending) onDone(); }} />
            <p className="small muted">Ändern kannst du das jederzeit im Benutzermenü unter «Datenschutz».</p>
          </>
        )}
        {error && <div className="alert" role="alert">{error}</div>}
        <button className="btn" type="button" onClick={onLogout}>Abmelden</button>
      </div>
    </div>
  );
}

// Geht auf, wenn der Server einen KI-Aufruf mangels Zustimmung ablehnt (api.js)
export function KiZustimmung({ onClose }) {
  const { data, error, busy, answer } = useConsent();
  const [done, setDone] = useState(false);
  return (
    <Sheet label="Zustimmung zur KI" onClose={onClose}>
      <div className="privacy">
        <h3>Dafür braucht es deine Zustimmung</h3>
        {error && <div className="alert" role="alert">{error}</div>}
        {data && <><Wer data={data} /><Anbieter data={data} busy={busy} onAnswer={async (p, yes) => setDone(!!await answer(p, yes) && yes)} /></>}
        {done && <p role="status">Gespeichert. Schliesse dieses Fenster und versuche es noch einmal.</p>}
      </div>
    </Sheet>
  );
}

// ---- Datenschutzhinweis (Angaben in src/privacy.js), oben die Zustimmung zur KI ----
// textOnly: vor der Bestätigung des Nutzungshinweises, dort gibt es noch nichts zu entscheiden
export function Datenschutz({ textOnly, admin, onClose }) {
  const { data, error } = useLoad('/api/privacy');
  return (
    <Sheet label="Datenschutz" onClose={onClose}>
      <div className="privacy">
        <h3>Datenschutz</h3>
        {error && <div className="alert" role="alert">{error}</div>}
        {!textOnly && <Entscheidung />}
        {data && (
          <>
            <h4>Wer das Portal betreibt</h4>
            {data.operator.name || data.operator.contact
              ? <p>{[data.operator.name, data.operator.contact].filter(Boolean).join(', ')}</p>
              : <p>Noch nicht eingetragen. {admin ? 'Trage Name und Kontakt im Benutzermenü unter «Einstellungen» ein.' : 'Frage die Person, von der du dein Konto hast.'}</p>}
            {data.sections.map((s) => <section key={s.title}><h4>{s.title}</h4><ul>{s.items.map((t) => <li key={t}>{t}</li>)}</ul></section>)}
            <h4>Was das Portal verlassen kann</h4>
            <p className="small muted">Nur über diese Wege gehen Daten hinaus.</p>
            {data.ways.map((w) => (
              <details key={w.name}>
                <summary><span>{w.name}</span><span className={w.active ? 'way-on' : 'muted'}>{w.active ? 'aktiv' : 'nicht aktiv'}</span></summary>
                <p>An: {w.to}. Stand: {w.state}.</p>
                <ul>{w.data.map((t) => <li key={t}>{t}</li>)}</ul>
                <p>{w.when}</p>
                {w.more && <p className="small muted">{w.more} {w.url && <a className="link" href={w.url} target="_blank" rel="noreferrer">Regeln des Anbieters (englisch)</a>}</p>}
              </details>
            ))}
          </>
        )}
      </div>
    </Sheet>
  );
}

function Entscheidung() {
  const { data, error, busy, answer } = useConsent();
  return (
    <section>
      <h4>Deine Zustimmung zur KI</h4>
      {error && <div className="alert" role="alert">{error}</div>}
      {data && <><Wer data={data} /><p className="small">{WITHOUT}</p><Anbieter data={data} busy={busy} onAnswer={answer} /></>}
    </section>
  );
}

// ---- Einstellungen: wer das Portal betreibt (nur Admins) ----
export function Betreiber() {
  const { data, setData, error, setError } = useLoad('/api/admin/operator');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const field = (k) => ({ className: 'input', value: data[k] || '', onChange: (e) => { setData({ ...data, [k]: e.target.value }); setStatus(''); } });
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      setData(await put('/api/admin/operator', data));
      setStatus('Gespeichert.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="model-form operator-form" onSubmit={save}>
      {error && <div className="alert" role="alert">{error}</div>}
      {data && (
        <fieldset disabled={busy}>
          <legend>Betreiber</legend>
          <p className="muted small">Steht für alle Konten im Datenschutzhinweis.</p>
          <div className="field"><span id="op-name">Name</span><input {...field('name')} aria-labelledby="op-name" maxLength={80} autoComplete="name" /></div>
          <div className="field"><span id="op-contact">Kontakt für Fragen, zum Beispiel E-Mail oder Telefon</span><input {...field('contact')} aria-labelledby="op-contact" maxLength={200} /></div>
          <div className="row"><button className="btn primary">Speichern</button></div>
          <p className="small" role="status">{status}</p>
        </fieldset>
      )}
    </form>
  );
}
