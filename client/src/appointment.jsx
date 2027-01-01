import React, { useEffect, useState } from 'react';
import './appointment.css';
import { MessageCircleQuestion, Plus, Printer, Send, Share2, Trash2 } from 'lucide-react';
import { api, post, patch } from './api.js';
import { Card } from './cards-a.jsx';
import { Freigaben } from './shares.jsx';
import { PraxisVersand } from './practice-mail.jsx';
import { cameFromGoogle } from './gmail.jsx';

let resume = cameFromGoogle === 'send'; // nach der Google-Anmeldung gleich wieder offen, aber nur einmal

// ---- Arzttermin: Fragen sammeln und die Zusammenfassung zum Ausdrucken öffnen ----
export function Arzttermin() {
  const [questions, setQuestions] = useState([]);
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [sharing, setSharing] = useState(false);
  const [sending, setSending] = useState(resume);
  useEffect(() => { resume = false; }, []);

  const run = async (request, ok = '') => {
    try {
      setQuestions(await request);
      setStatus(ok);
      return true;
    } catch (e) {
      setStatus('Fehler: ' + e.message);
      return false;
    }
  };
  useEffect(() => { run(api('/api/questions')); }, []);

  async function add(e) {
    e.preventDefault();
    if (await run(post('/api/questions', { text }), 'Frage gespeichert.')) setText('');
  }

  return (
    <Card title="Arzttermin" icon={<MessageCircleQuestion size={16} />}>
      <form className="row" onSubmit={add}>
        <input className="input grow" aria-label="Frage für den Arzttermin" placeholder="Was möchtest du fragen?" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn primary" disabled={!text.trim()}><Plus size={15} /> Hinzufügen</button>
      </form>
      <div className="questions">
        {questions.map((q) => (
          <div key={q.id} className="question">
            <label className={q.done ? 'done' : undefined}>
              <input type="checkbox" checked={q.done} onChange={(e) => run(patch(`/api/questions/${q.id}`, { done: e.target.checked }))} />
              <span>{q.text}</span>
            </label>
            <button className="icon-btn" aria-label={`Frage löschen: ${q.text}`} onClick={() => run(api(`/api/questions/${q.id}`, { method: 'DELETE' }), 'Frage gelöscht.')}><Trash2 size={16} /></button>
          </div>
        ))}
        {!questions.length && <p className="muted small">Noch keine Fragen notiert.</p>}
      </div>
      <p className="muted small">Offene Fragen stehen in der Zusammenfassung ganz oben. Abgehakte nicht mehr.</p>
      <a className="btn summary-link" href="/chronologie.html"><Printer size={15} /> Zusammenfassung öffnen</a>
      <button className="btn summary-link" onClick={() => setSending(true)}><Send size={15} /> An Praxis senden</button>
      <button className="btn summary-link" onClick={() => setSharing(true)}><Share2 size={15} /> Freigeben</button>
      {sending && <PraxisVersand onClose={() => setSending(false)} />}
      {sharing && <Freigaben onClose={() => setSharing(false)} />}
      <div className="status" role="status">{status}</div>
    </Card>
  );
}
