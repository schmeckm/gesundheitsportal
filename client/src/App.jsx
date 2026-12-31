import React, { useEffect, useState } from 'react';
import { Stethoscope } from 'lucide-react';
import { api, post } from './api.js';
import Login from './Login.jsx';
import { Ueberblick } from './diagnoses.jsx';
import UserMenu from './UserMenu.jsx';
import { Verlauf, Chat, Befund, AppleHealth, Einnahme, Profil, Auswertung, ManuellWert } from './cards-a.jsx';
import { Verlaeufe } from './trends.jsx';
import { Koerper, Checkin, Zeitachse, Erinnerungen, Dokumente } from './cards-b.jsx';

export default function App() {
  const [user, setUser] = useState(undefined); // undefined = prüft noch
  const [refresh, setRefresh] = useState(0);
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
        <Ueberblick refreshKey={refresh} onChange={bump} />
        <Verlauf key={'v' + refresh} />
        <Chat />
        <Verlaeufe key={'t' + refresh} />
        <Befund onDone={bump} />
        <AppleHealth onDone={bump} />
        <Einnahme onSaved={bump} />
        <Profil />
        <Auswertung />
        <ManuellWert onSaved={bump} />
        <Koerper key={'b' + refresh} />
        <Checkin onSaved={bump} />
        <Erinnerungen key={'e' + refresh} />
        <Zeitachse key={'z' + refresh} />
        <Dokumente refreshKey={refresh} onChange={bump} />
      </main>
    </>
  );
}
