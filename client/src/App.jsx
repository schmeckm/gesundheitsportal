import React, { useEffect, useState } from 'react';
import { Stethoscope } from 'lucide-react';
import { api, post } from './api.js';
import Login from './Login.jsx';
import UserMenu from './UserMenu.jsx';
import { Verlauf, Chat, AppleHealth, Einnahme, Profil, Auswertung, ManuellWert } from './cards-a.jsx';
import { Befund, Pruefen } from './review.jsx';
import { GmailImport, cameFromGoogle } from './gmail.jsx';
import { Verlaeufe } from './trends.jsx';
import { Koerper, Checkin, Zeitachse, Erinnerungen, Dokumente } from './cards-b.jsx';

export default function App() {
  const [user, setUser] = useState(undefined); // undefined = prüft noch
  const [refresh, setRefresh] = useState(0);
  const [docs, setDocs] = useState(0); // nur Befundlisten neu laden, solange keine Werte dazukommen
  const [review, setReview] = useState(null); // Befund, mit dem die Prüfung beginnt
  const [gmail, setGmail] = useState(cameFromGoogle); // nach der Google-Anmeldung gleich wieder offen
  const docsKey = `${refresh}-${docs}`;
  const bump = () => setRefresh((n) => n + 1);

  useEffect(() => {
    api('/api/me').then((me) => setUser(me)).catch(() => setUser(null));
    const ended = () => setUser(null);
    window.addEventListener('session-ended', ended);
    return () => window.removeEventListener('session-ended', ended);
  }, []);

  async function logout() {
    try { await post('/api/logout', {}); } catch {}
    setUser(null);
  }

  if (user === undefined) return <div className="center muted pad">Lade …</div>;
  if (!user) return <Login onLogin={setUser} />;

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <div className="orb"><Stethoscope size={18} /></div>
          <div>
            <h1>Dr. Assistant</h1>
            <div className="muted small">Dein persönliches Gesundheitsportal</div>
          </div>
        </div>
        <UserMenu username={user.username} onLogout={logout} />
      </header>

      <main className="grid">
        <Verlauf key={'v' + refresh} />
        <Chat />
        <Verlaeufe key={'t' + refresh} />
        <Befund refreshKey={docsKey} onDone={() => setDocs((n) => n + 1)} onReview={setReview} onGmail={() => setGmail(true)} />
        <AppleHealth onDone={bump} />
        <Einnahme onSaved={bump} />
        <Profil />
        <Auswertung />
        <ManuellWert onSaved={bump} />
        <Koerper key={'b' + refresh} />
        <Checkin onSaved={bump} />
        <Erinnerungen key={'e' + refresh} />
        <Zeitachse key={'z' + refresh} />
        <Dokumente refreshKey={docsKey} onChange={bump} onReview={setReview} />
      </main>
      {gmail && <GmailImport onDone={() => setDocs((n) => n + 1)} onReview={(id) => { setGmail(false); setReview(id); }} onClose={() => setGmail(false)} />}
      {review && <Pruefen startId={review} onChange={bump} onClose={() => setReview(null)} />}
    </>
  );
}
