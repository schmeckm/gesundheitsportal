import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Copy, Download, FileLock2, Plus, Send, Trash2, Unplug, X } from 'lucide-react';
import { api, post, put, fmtDate } from './api.js';
import { SECTIONS } from './shares.jsx';
import { GETRENNT, Setup, finishGoogle, startGoogle } from './gmail.jsx';
import './accounts.css';
import './gmail.css';
import './practice-mail.css';

// Ohne Gesundheitsangaben: Betreff und Text gehen unverschlüsselt durchs Netz
const SUBJECT = 'Unterlagen für die Praxis';
const TEXT = `Guten Tag

Im Anhang finden Sie meine Unterlagen als PDF. Die Datei ist mit einem Passwort geschützt, das ich Ihnen separat mitteile, zum Beispiel am Telefon.

Freundliche Grüsse`;
const mb = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

// ---- Bericht an eine Praxis: auswählen, PDF mit Passwort prüfen, senden. Nichts geht ohne den letzten Klick raus. ----
export function PraxisVersand({ onClose }) {
  const ref = useRef(null);
  const [practices, setPractices] = useState([]);
  const [to, setTo] = useState(null); // Kennung der gewählten Praxis
  const [docs, setDocs] = useState([]);
  const [acc, setAcc] = useState(null); // Gmail-Zugang
  const [f, setF] = useState({ name: '', sections: ['historie', 'medikamente', 'auffaellig', 'labor'], documents: [] });
  const [mail, setMail] = useState({ subject: SUBJECT, text: TEXT });
  const [report, setReport] = useState(null); // fertiges PDF mit Passwort
  const [sent, setSent] = useState(''); // '', 'ok' oder 'unclear'
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const top = useRef(null);
  const practice = practices.find((p) => p.id === to);

  async function run(fn) {
    setBusy(true);
    setError('');
    setNote('');
    try {
      await fn();
    } catch (e) {
      setError(e.message);
      if (e.data?.unclear) setSent('unclear');
      ref.current?.scrollTo(0, 0);
    } finally {
      setBusy(false);
    }
  }
  const loadAcc = async () => setAcc(await api('/api/gmail'));

  useEffect(() => {
    ref.current.showModal();
    run(async () => {
      const list = await api('/api/practices');
      setPractices(list);
      if (list.length === 1) setTo(list[0].id);
      setDocs((await api('/api/documents')).filter((d) => d.status === 'done'));
      const name = (await api('/api/profile')).report_name;
      if (name) setF((old) => ({ ...old, name }));
      try { await finishGoogle(); } finally { await loadAcc(); }
    });
  }, []);
  // Beim Wechsel des Schritts oben beginnen, auch für Screenreader
  const step = sent || (report ? 'check' : 'choose');
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    ref.current.scrollTo(0, 0);
    top.current.focus({ preventScroll: true });
  }, [step]);

  const toggle = (key, id) => setF({ ...f, [key]: f[key].includes(id) ? f[key].filter((x) => x !== id) : [...f[key], id] });
  const create = () => run(async () => setReport(await post('/api/practice-mail', f)));
  const back = () => { setReport(null); setSent(''); setError(''); setNote(''); };
  const copy = async (text, ok) => {
    try { await navigator.clipboard.writeText(text); setNote(ok); } catch { setNote('Kopieren ging nicht. Bitte von Hand markieren.'); }
  };
  const save = () => run(async () => {
    const url = URL.createObjectURL(await api(`/api/practice-mail/${report.id}/file`, { blob: true }));
    Object.assign(document.createElement('a'), { href: url, download: report.filename }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  });
  const send = () => run(async () => {
    await post(`/api/practice-mail/${report.id}/send`, { practice_id: practice.id, email: practice.email, ...mail });
    setSent('ok');
  });
  const disconnect = () => run(async () => {
    const r = await post('/api/gmail/disconnect', {});
    await loadAcc();
    setNote(r.revoked ? 'Verbindung zu Gmail getrennt.' : GETRENNT);
  });
  const summary = f.sections.some((s) => s !== 'checkin');
  const title = { choose: 'An Praxis senden', check: acc?.send && practice ? 'Prüfen und senden' : 'PDF mit Passwort', ok: 'Gesendet', unclear: 'Versand nicht bestätigt' }[step];

  const password = report && (
    <div className="accounts-new">
      <p>{sent ? 'Passwort für die Praxis:' : 'Passwort für das PDF, nur jetzt sichtbar:'}</p>
      <code>{report.password}</code>
      <button type="button" className="btn" onClick={() => copy(report.password, 'Passwort kopiert.')}><Copy size={15} /> Passwort kopieren</button>
      <p className="small muted">Teile es der Praxis am Telefon oder vor Ort mit, nicht per E-Mail. Das Portal speichert es nicht.</p>
    </div>
  );

  return (
    <dialog ref={ref} className="dialog accounts practice-mail" aria-labelledby="praxis-titel" onCancel={(e) => { if (e.target === ref.current && busy) e.preventDefault(); }} onClose={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="accounts-head">
        <h3 id="praxis-titel" ref={top} tabIndex={-1}><Send size={17} /> {title}</h3>
        <button className="icon-btn" aria-label="Schliessen" disabled={busy} onClick={() => ref.current.close()}><X size={18} /></button>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      <div role="status">{note && <p className="small">{note}</p>}</div>

      {step === 'choose' && (
        <>
          <Praxen list={practices} to={to} setTo={setTo} setList={setPractices} run={run} busy={busy} />
          <fieldset>
            <legend>Was soll in den Bericht?</legend>
            {SECTIONS.map(([id, name]) => <label key={id}><input type="checkbox" checked={f.sections.includes(id)} onChange={() => toggle('sections', id)} /> {name}</label>)}
            <p className="small muted">Stimmung, Energie und Schlaf erscheinen unter Auffälligkeiten und in der Zeitachse.</p>
            {docs.length > 0 && (
              <details>
                <summary>Originalbefunde anhängen ({f.documents.length} von {docs.length})</summary>
                <div className="practice-mail-docs">
                  {docs.map((d) => (
                    <label key={d.id}><input type="checkbox" checked={f.documents.includes(d.id)} onChange={() => toggle('documents', d.id)} />
                      <span>{[fmtDate(d.doc_date), d.doc_type || 'Befund', d.provider || d.filename].join(' · ')}{d.origin === 'ornament' && <><br /><span className="small muted">Hängt den ganzen Ornament-Export mit allen Befunden darin an</span></>}</span></label>
                  ))}
                </div>
              </details>
            )}
          </fieldset>
          {summary && (
            <label className="field"><span>Dein Name und Geburtsdatum (freiwillig)</span>
              <input className="input" maxLength={120} autoComplete="off" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
              <span className="small muted">Steht oben im PDF, damit die Praxis es zuordnen kann. Nicht in der E-Mail.</span></label>
          )}
          <Versand acc={acc} run={run} busy={busy} loadAcc={loadAcc} disconnect={disconnect} />
          <button className="btn primary" disabled={busy || !acc || (!summary && !f.documents.length) || (acc.send && !practice)} onClick={create}><FileLock2 size={15} /> {busy ? 'Moment …' : 'PDF mit Passwort erstellen'}</button>
          <p className="small muted">{acc?.send && !practice ? 'Bitte zuerst eine Praxis auswählen.' : 'Damit wird noch nichts verschickt.'}</p>
        </>
      )}

      {step === 'check' && (
        <>
          {password}
          <p className="small">{report.content}, {report.pages === 1 ? '1 Seite' : `${report.pages} Seiten`}, {mb(report.size)}. Öffne das PDF einmal und prüfe, was die Praxis bekommt.</p>
          <button className="btn" disabled={busy} onClick={save}><Download size={15} /> PDF speichern</button>
          {acc?.send && practice ? (
            <form onSubmit={(e) => { e.preventDefault(); send(); }}>
              <dl><dt>An</dt><dd><b>{practice.name}</b><br />{practice.email}</dd><dt>Von</dt><dd>{acc.email || 'deinem Gmail-Konto'}</dd><dt>Anhang</dt><dd>{report.filename}</dd></dl>
              <label className="field"><span>Betreff</span><input className="input" required maxLength={150} value={mail.subject} onChange={(e) => setMail({ ...mail, subject: e.target.value })} /></label>
              <label className="field"><span>Text</span><textarea className="input" required maxLength={5000} value={mail.text} onChange={(e) => setMail({ ...mail, text: e.target.value })} /></label>
              <p className="small muted">Betreff und Text sind nicht geschützt. Schreib dort keine Gesundheitsangaben hinein.</p>
              <div className="row">
                <button type="button" className="btn" disabled={busy} onClick={back}><ArrowLeft size={15} /> Zurück</button>
                <button className="btn primary" disabled={busy}><Send size={15} /> {busy ? 'Wird gesendet …' : `Jetzt an ${practice.email} senden`}</button>
              </div>
            </form>
          ) : (
            <>
              <p className="small">Hänge das PDF selbst an eine E-Mail{practice ? <> an <b>{practice.email}</b></> : ''}. Schreib dort weder das Passwort noch Gesundheitsangaben hinein.</p>
              <div className="row">
                <button className="btn" disabled={busy} onClick={back}><ArrowLeft size={15} /> Zurück</button>
                <button className="btn" onClick={() => copy(TEXT, 'Text kopiert.')}><Copy size={15} /> Textvorschlag kopieren</button>
              </div>
            </>
          )}
        </>
      )}

      {sent && (
        <>
          {sent === 'ok' && <p>Der Bericht ist unterwegs an <b>{practice.name}</b> ({practice.email}). Du findest die E-Mail in Gmail unter «Gesendet».</p>}
          {password}
          <div className="row">
            {sent === 'unclear' && <button className="btn" onClick={back}><ArrowLeft size={15} /> Neu erstellen</button>}
            <button className="btn primary" onClick={() => ref.current.close()}>Fertig</button>
          </div>
        </>
      )}
    </dialog>
  );
}

function Praxen({ list, to, setTo, setList, run, busy }) {
  const [n, setN] = useState({ name: '', email: '' });
  const [adding, setAdding] = useState(false);
  const [ask, setAsk] = useState(null); // Löschen nachfragen
  const add = (e) => {
    e.preventDefault();
    run(async () => {
      const r = await post('/api/practices', n);
      setList(r.practices);
      setTo(r.id);
      setN({ name: '', email: '' });
      setAdding(false);
    });
  };
  const remove = (p) => run(async () => {
    setList(await api(`/api/practices/${p.id}`, { method: 'DELETE' }));
    if (to === p.id) setTo(null);
    setAsk(null);
  });
  return (
    <fieldset>
      <legend>An welche Praxis?</legend>
      {list.map((p) => (
        <div key={p.id} className="practice-mail-row">
          <label><input type="radio" name="praxis" checked={to === p.id} onChange={() => setTo(p.id)} /><span><b>{p.name}</b><br /><span className="small muted">{p.email}</span></span></label>
          {ask === p.id
            ? <><button className="btn danger" disabled={busy} onClick={() => remove(p)}>Löschen</button><button className="btn" onClick={() => setAsk(null)}>Behalten</button></>
            : <button className="icon-btn" aria-label={`${p.name} löschen`} disabled={busy} onClick={() => setAsk(p.id)}><Trash2 size={16} /></button>}
        </div>
      ))}
      {adding || !list.length ? (
        <form className="practice-mail-add" onSubmit={add}>
          <label className="field"><span>Name</span><input className="input" required maxLength={80} placeholder="Praxis Muster" value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} /></label>
          <label className="field"><span>E-Mail-Adresse</span><input className="input" type="email" required maxLength={254} autoComplete="off" value={n.email} onChange={(e) => setN({ ...n, email: e.target.value })} /></label>
          <button className="btn" disabled={busy || !n.name.trim() || !n.email.trim()}><Plus size={15} /> Praxis speichern</button>
        </form>
      ) : <button className="btn" onClick={() => setAdding(true)}><Plus size={15} /> Weitere Praxis</button>}
    </fieldset>
  );
}

// Zustand der Gmail-Verbindung. Ohne sie bleibt das PDF zum Selbstverschicken.
function Versand({ acc, run, busy, loadAcc, disconnect }) {
  if (!acc) return null;
  if (acc.send) {
    return (
      <div className="gmail-account small">
        <span>Versand über Gmail{acc.email ? `, ${acc.email}` : ''}</span>
        <button className="btn" disabled={busy} onClick={disconnect}><Unplug size={15} /> Trennen</button>
      </div>
    );
  }
  return (
    <details className="accounts-new gmail">
      <summary>Direkt aus dem Portal senden: Gmail einmal einrichten</summary>
      {!acc.configured
        ? <Setup onSave={(v) => run(async () => { await put('/api/gmail/client', v); await loadAcc(); })} />
        : (
          <>
            {acc.expired && <p>Die Anmeldung bei Google gilt nicht mehr. Verbinde dein Konto neu.</p>}
            <p className="small">Google fragt dich, ob das Portal E-Mails in deinem Namen senden darf. Das Portal verschickt nur, was du hier einzeln bestätigst. Zum Senden braucht es keinen Lesezugriff auf dein Postfach.</p>
            <button className="btn" disabled={busy} onClick={() => run(() => startGoogle(true))}>Senden über Gmail erlauben</button>
          </>
        )}
      <p className="small muted">Ohne Gmail geht es auch: PDF mit Passwort erstellen, speichern und selbst verschicken.</p>
    </details>
  );
}
