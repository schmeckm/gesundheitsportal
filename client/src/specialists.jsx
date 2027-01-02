import React, { useEffect, useState } from 'react';
import { api, post } from './api.js';
import './specialists.css';

const path = '/api/chat/specialists';

export function ChatModes({ children, provider, reloadProvider, refreshKey }) {
  const [modes, setModes] = useState([]);
  const [mode, setMode] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    api(path).then(r => { if (live) { setModes(r); setFailed(false); } }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [refreshKey]);
  return <>
    <div className="special-tabs" role="group" aria-label="Thema wählen">
      <button type="button" disabled={busy} aria-pressed={!mode} onClick={() => setMode(null)}>Allgemein</button>
      {modes.map(m => <button type="button" key={m.id} disabled={busy} aria-pressed={mode?.id === m.id} onClick={() => setMode(m)}>{m.label}</button>)}
    </div>
    {failed && <p role="alert">Fachassistenten konnten nicht geladen werden.</p>}
    <div hidden={!!mode}>{children}</div>
    {mode && <Specialist key={mode.id} {...{ mode, provider, reloadProvider, refreshKey, busy, setBusy }} />}
  </>;
}

function Specialist({ mode, provider, reloadProvider, refreshKey, busy, setBusy }) {
  const [question, setQuestion] = useState(mode.question);
  const [data, setData] = useState(null);
  const [indices, setIndices] = useState([]);
  const [search, setSearch] = useState('');
  const [answer, setAnswer] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const url = path + '/' + mode.id;
  useEffect(() => {
    let live = true;
    setData(null); setIndices([]); setError(''); setSearch('');
    api(url).then(r => { if (live) setData(r); }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [url, refreshKey, reload]);

  const rows = (data?.rows || []).map((text,i) => ({ text,i })).filter(r => r.text.toLowerCase().includes(search.trim().toLowerCase()));
  const recipient = provider && (provider.recipient || provider.name + ' (lokal)');
  async function send(e) {
    e.preventDefault();
    if (busy || !question.trim() || !provider || !data || !indices.length) return;
    setBusy(true); setAnswer(null); setError('');
    try {
      const r = await post(url, { message:question.trim(), version:data.version, indices, provider:provider.id });
      setAnswer({ sections:r.sections, question, recipient });
      setIndices([]);
    } catch (err) {
      setError(err.message);
      if (err.status === 409) { setIndices([]); reloadProvider(); }
    } finally { setBusy(false); }
  }

  return <div className="special-chat">
    <h3>{mode.label}</h3>
    <p className="small muted">Wähle die Belege für diese Frage. Die Vorschau bleibt im Portal. Frühere Nachrichten werden nicht mitgeschickt.</p>
    {error && <p className="alert" role="alert">{error}</p>}
    {!data && !error && <p role="status">Lade Einträge …</p>}
    <form onSubmit={send}>
      <fieldset disabled={busy}>
        <legend>Einträge auswählen · {indices.length} von 24</legend>
        <div className="special-actions">
          <button className="link-btn" type="button" onClick={() => { setReload(n => n + 1); reloadProvider(); }}>Neu laden</button>
          <button className="link-btn" type="button" onClick={() => setIndices([])} disabled={!indices.length}>Auswahl leeren</button>
        </div>
        {data && !data.rows.length && <p className="small">Keine passenden Einträge in dieser Akte. <a href="#hinzufuegen">Daten hinzufügen</a></p>}
        {!!data?.rows.length && <>
          <label className="field"><span>Vorschau durchsuchen</span><input className="input" type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Name, Datum oder Wert" /></label>
          <div className="special-list">
            {!rows.length && <p>Kein Treffer in der Vorschau.</p>}
            {rows.map(({text,i}) => <label key={i}>
              <input type="checkbox" checked={indices.includes(i)} disabled={indices.length >= 24 && !indices.includes(i)}
                onChange={e => setIndices(e.target.checked ? [...indices,i] : indices.filter(n => n !== i))} />
              <span>{text}</span>
            </label>)}
          </div>
          <p className="small muted">Auszug der jüngsten Einträge. Monatsmittel berücksichtigen nur erfasste Tage.</p>
          {!!indices.length && <details open>
            <summary>Diese {indices.length} Einträge werden mit der Frage gesendet</summary>
            <ol>{indices.map(i => <li key={i}>{data.rows[i]}</li>)}</ol>
          </details>}
          <label className="field"><span>Deine Frage</span>
            <textarea className="input" rows={3} maxLength={2000} value={question} onChange={e => setQuestion(e.target.value)} />
          </label>
          <p className="small">{recipient ? 'Empfänger: ' + recipient : 'Anbieter nicht verfügbar. Bitte neu laden.'} {provider?.recipient && 'Die Anfrage kann Kosten verursachen.'}</p>
          <button className="btn primary" type="submit" disabled={!provider || !indices.length || !question.trim()}>{busy ? 'Antwort wird erstellt …' : 'Frage mit Auswahl senden'}</button>
        </>}
      </fieldset>
    </form>
    {answer && <section aria-label="Antwort" role="region" aria-live="polite">
      <h3>Antwort auf „{answer.question}“</h3>
      <p className="muted small">{answer.recipient} · Die KI kann Einträge falsch deuten. Bitte prüfe die Belege. Änderungen der Medikation ärztlich besprechen.</p>
      {answer.sections.map((s,i) => <article key={i}>
        <p>{s.text}</p>
        <details><summary>Aktenbelege ({s.sources.length})</summary>
          <ul>{s.sources.map((source,j) => <li key={j}>{source}</li>)}</ul>
        </details>
      </article>)}
    </section>}
  </div>;
}
