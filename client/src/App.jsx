import React, { useEffect, useState } from 'react';
import { Stethoscope, LayoutDashboard, CirclePlus } from 'lucide-react';
import { api, post } from './api.js';
import Login from './Login.jsx';
import { Ueberblick } from './diagnoses.jsx';
import UserMenu from './UserMenu.jsx';
import { Verlauf, Chat, AppleHealth, Einnahme, Profil, Auswertung, ManuellWert } from './cards-a.jsx';
import { Befund, Pruefen } from './review.jsx';
import { GmailImport, cameFromGoogle } from './gmail.jsx';
import { OrnamentVorschau } from './ornament.jsx';
import { Verlaeufe } from './trends.jsx';
import { Zusammenhaenge } from './correlations.jsx';
import { Schilddruese } from './thyroid.jsx';
import { Hinzufuegen } from './add.jsx';
import { Vitalwerte } from './vitals.jsx';
import { Arzttermin } from './appointment.jsx';
import { Koerper, Checkin, Zeitachse, Erinnerungen, Dokumente } from './cards-b.jsx';

// Seite steht in der Adresse, damit die Zurück-Taste und ein Lesezeichen funktionieren
const PAGES = [['', 'Übersicht', LayoutDashboard], ['hinzufuegen', 'Hinzufügen', CirclePlus]];
const currentPage = () => (window.location.hash === '#hinzufuegen' ? 'hinzufuegen' : '');

export default function App() {
  const [page, setPage] = useState(currentPage);
  const [user, setUser] = useState(undefined); // undefined = prüft noch
  const [refresh, setRefresh] = useState(0);
  const [docs, setDocs] = useState(0); // nur Befundlisten neu laden, solange keine Werte dazukommen
  const [review, setReview] = useState(null); // Befund, mit dem die Prüfung beginnt
  const [gmail, setGmail] = useState(cameFromGoogle); // nach der Google-Anmeldung gleich wieder offen
  const [ornament, setOrnament] = useState(false); // Vorschau eines Ornament-Exports
  const docsKey = `${refresh}-${docs}`;
  const bump = () => setRefresh((n) => n + 1);

  useEffect(() => {
    api('/api/me').then((me) => setUser(me)).catch(() => setUser(null));
    const ended = () => setUser(null);
    window.addEventListener('session-ended', ended);
    return () => window.removeEventListener('session-ended', ended);
  }, []);

  useEffect(() => {
    const go = () => { setPage(currentPage()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', go);
    return () => window.removeEventListener('hashchange', go);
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
        <nav className="pages" aria-label="Seiten">
          {PAGES.map(([id, label, Icon]) => (
            <a key={id} href={`#${id}`} aria-current={page === id ? 'page' : undefined}><Icon size={20} /> {label}</a>
          ))}
        </nav>
        <UserMenu username={user.username} onLogout={logout} />
      </header>

      {page === 'hinzufuegen' && <Hinzufuegen refresh={refresh} docsKey={docsKey} onSaved={bump} onDocs={() => setDocs((n) => n + 1)} onReview={setReview} onGmail={() => setGmail(true)} onOrnament={() => setOrnament(true)} />}

      {/* Nur ausgeblendet, damit ein laufendes Gespräch oder ein Upload beim Wechsel erhalten bleibt */}
      <main className="grid" hidden={page !== ''}>
        <Ueberblick refreshKey={refresh} onChange={bump} />
        <Verlauf key={'v' + refresh} />
        <Chat refreshKey={docsKey} />
        <Verlaeufe key={'t' + refresh} />
        <Schilddruese refreshKey={refresh} onChange={bump} />
        <Zusammenhaenge key={'k' + refresh} />
        <Vitalwerte key={'w' + refresh} />
        <Befund refreshKey={docsKey} onDone={() => setDocs((n) => n + 1)} onReview={setReview} onGmail={() => setGmail(true)} onOrnament={() => setOrnament(true)} />
        <AppleHealth onDone={bump} />
        <Einnahme onSaved={bump} refreshKey={refresh} />
        <Profil />
        <Auswertung />
        <ManuellWert onSaved={bump} />
        <Erinnerungen refreshKey={refresh} onChange={bump} />
        <Arzttermin />
        <Koerper key={'b' + refresh} />
        <Checkin onSaved={bump} refreshKey={refresh} />
        <Zeitachse key={'z' + refresh} />
        <Dokumente refreshKey={docsKey} onChange={bump} onReview={setReview} />
      </main>
      {gmail && <GmailImport onDone={() => setDocs((n) => n + 1)} onReview={(id) => { setGmail(false); setReview(id); }} onOrnament={() => { setGmail(false); setOrnament(true); }} onClose={() => setGmail(false)} />}
      {ornament && !review && <OrnamentVorschau onChange={bump} onReview={setReview} onClose={() => setOrnament(false)} />}
      {review && <Pruefen single={ornament} startId={review} onChange={bump} onClose={() => setReview(null)} />}
    </>
  );
}
