import React, { useEffect, useState } from 'react';
import { LayoutDashboard, ChartLine, CirclePlus, FolderHeart, Hourglass, MessageCircle, HeartPulse } from 'lucide-react';
import { Mark } from './Mark.jsx';
import { api, post, setPerson } from './api.js';
import { AREAS, parseHash } from './areas.js';
import Login from './Login.jsx';
import { Ueberblick } from './diagnoses.jsx';
import UserMenu from './UserMenu.jsx';
import { EigenesPasswort } from './accounts.jsx';
import { HinweisBestaetigen, KiFragen, KiZustimmung } from './privacy.jsx';
import { Einrichtung } from './setup.jsx';
import { HandyVerbinden, PairClaim } from './pair.jsx';
import { PortalAdresse } from './connect.jsx';
import { needsPortalAddress, isNativeApp, syncPhoneHealth } from './native.js';
import { AkteHinweis, AkteWechseln, SWITCHED } from './family.jsx';
import { Chat, Einnahme, Auswertung } from './cards-a.jsx';
import { Pruefen } from './review.jsx';
import { GmailImport, cameFromGoogle } from './gmail.jsx';
import { Verlaeufe } from './trends.jsx';
import { Zusammenhaenge } from './correlations.jsx';
import { Ernaehrung } from './nutrition.jsx';
import { LoseCoach } from './lose-coach.jsx';
import { BiologischesAlter } from './longevity.jsx';
import { Fitness } from './fitness.jsx';
import { VorherNachher } from './before-after.jsx';
import { Schilddruese } from './thyroid.jsx';
import { FORMS, Hinzufuegen } from './add.jsx';
import { applyTheme, savedTheme, watchSystemTheme } from './theme.js';
import { ThemeToggle } from './theme-toggle.jsx';
import { Gesamtstatus } from './status.jsx';
import { LetzteDokumente, ToDo } from './home.jsx';
import { Vorsorge } from './prevention.jsx';
import { Impfpass } from './vaccinations.jsx';
import { Ziele } from './goals.jsx';
import { Wochenrueckblick } from './week-review.jsx';
import { Notfallblatt } from './emergency.jsx';
import { Arzttermin } from './appointment.jsx';
import { Koerper, Checkin, Zeitachse, Erinnerungen, Dokumente, Aenderungen } from './cards-b.jsx';
import { Heute } from './heute.jsx';

const ICONS = { '': LayoutDashboard, heute: HeartPulse, werte: ChartLine, longevity: Hourglass, hinzufuegen: CirclePlus, akte: FolderHeart, assistant: MessageCircle };
const current = () => parseHash(window.location.hash);

// Funktion «Medikamente heute»: aktuelle Präparate, abhaken, wenn eingenommen. Nutzt die bestehenden Einnahmen.
const MedHeute = () => {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState('');
  const load = () => api('/api/features/medikamente').then(setData).catch((e) => setMsg('Fehler: ' + e.message));
  useEffect(() => { load(); }, []);
  async function nehmen(m) {
    try {
      await post('/api/intakes', { medication: m.name, dose: m.dose, slot: 'sonstig' });
      setMsg(`${m.name} eingetragen.`);
      load();
    } catch (e) {
      setMsg('Fehler: ' + e.message);
    }
  }
  if (!data) return null;
  return (
    <section className="card">
      <h3>Heute einnehmen</h3>
      {!data.meds.length && <p className="muted">Keine aktuellen Medikamente eingetragen.</p>}
      {data.meds.map((m) => {
        const t = data.taken.find((x) => x.medication === m.name);
        return (
          <div key={m.name} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, margin: '10px 0' }}>
            <span><b>{m.name}</b>{m.dose && <span className="small muted"> · {m.dose}</span>}</span>
            {t
              ? <span role="status">Eingenommen um {new Date(t.taken_at).toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' })}</span>
              : <button className="btn primary" onClick={() => nehmen(m)}>Eingenommen</button>}
          </div>
        );
      })}
      <div className="status" role="status">{msg}</div>
    </section>
  );
};

// Startseite für «Einfache Startseite» (Funktion, vorher einschalten): vier grosse Kacheln
const EinfacheStartseite = () => (
  <div className="einfach-start">
    {[['#heute', 'Heute', 'Was heute ansteht'], ['#hinzufuegen/checkin', 'Tages-Check', 'Wie geht es dir heute?'], ['#akte/notfall', 'Notfallblatt', 'Für Notfälle'], ['#assistant', 'Akte fragen', 'Fragen stellen']].map(([href, title, sub]) => (
      <a key={href} className="card einfach-kachel" href={href}><b>{title}</b><span className="small muted">{sub}</span></a>
    ))}
  </div>
);

// Karte «Akte fragen» auf der Übersicht, ersetzt den Eintrag in der unteren Leiste
const AkteFragenKarte = () => (
  <a className="card" href="#assistant" style={{ display: 'flex', gap: 12, alignItems: 'center', textDecoration: 'none', color: 'inherit' }}>
    <MessageCircle size={22} />
    <span><b>Akte fragen</b><br /><span className="small muted">Fragen zu deinen Werten, Befunden und zur Nutzung der App stellen</span></span>
  </a>
);

export default function App() {
  if (needsPortalAddress()) return <PortalAdresse />;
  return <Portal />;
}

function Portal() {
  const [{ page, sub }, setPlace] = useState(current); // steht in der Adresse, damit Zurück-Taste und Lesezeichen funktionieren
  const [seen, setSeen] = useState(() => new Set()); // schon geöffnete Karten bleiben im Hintergrund bestehen
  const [user, setUserState] = useState(undefined); // undefined = prüft noch
  const [refresh, setRefresh] = useState(0);
  const [docs, setDocs] = useState(0); // nur Befundlisten neu laden, solange keine Werte dazukommen
  const [review, setReview] = useState(null); // Befund, mit dem die Prüfung beginnt
  const [gmail, setGmail] = useState(cameFromGoogle === 'import'); // nach der Google-Anmeldung gleich wieder offen
  const [plan, setPlan] = useState(0); // To-do «Nächste Kontrolle planen» öffnet das Formular in der Terminkarte
  const [theme, setTheme] = useState(savedTheme);
  const [moved, setMoved] = useState(false); // in einem anderen Tab wurde die Akte gewechselt, oder die Erlaubnis ist beendet
  const [consent, setConsent] = useState(false); // ein KI-Aufruf braucht noch die Zustimmung
  const [setup, setSetup] = useState(false);
  const [pairOpen, setPairOpen] = useState(false);
  const pairCode = (window.location.hash.match(/^#pair=([A-Za-z0-9_-]+)$/) || [])[1];
  const docsKey = `${refresh}-${docs}`;
  const setUser = (me) => { setPerson(me?.person ?? null); setUserState(me); };
  // Beim Abmelden offene Dialoge schliessen, das nächste Konto fängt sauber an
  const signedOut = () => { setUser(null); setReview(null); setGmail(false); setConsent(false); setSeen(new Set()); };
  const bump = () => setRefresh((n) => n + 1);
  const [features, setFeatures] = useState({}); // zuschaltbare Funktionen, alle aus bis die Person sie einschaltet
  useEffect(() => { if (user) api('/api/features').then((d) => setFeatures(d.features)).catch(() => {}); }, [user?.person, refresh]);
  useEffect(() => { document.documentElement.classList.toggle('einfach', !!features.einfach); }, [features.einfach]);
  // Telefon-Daten einmal am Tag beim Öffnen der App abgleichen, nur wenn die Person das eingeschaltet hat. Der Knopf bleibt für zwischendurch.
  useEffect(() => {
    if (!user || !features.health_auto || !isNativeApp()) return undefined;
    const key = `health_auto_${user.person}`;
    const sync = async () => {
      const today = new Date().toLocaleDateString('sv-SE');
      let done = null;
      try { done = localStorage.getItem(key); } catch { /* ohne Speicher gilt der Tag als offen */ }
      if (document.visibilityState !== 'visible' || done === today) return;
      try {
        const payload = await syncPhoneHealth();
        await post('/api/import/health', payload);
        try { localStorage.setItem(key, today); } catch { /* ohne Speicher wird am Tag mehrfach abgeglichen */ }
        setDocs((n) => n + 1);
      } catch { /* Fehler stören nicht, der manuelle Knopf bleibt */ }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [user?.person, features.health_auto]);

  useEffect(() => {
    api('/api/me').then((me) => { setUser(me); if (me?.owner) api('/api/setup').then((s) => setSetup(!!s.pending)).catch(() => {}); }).catch(() => setUser(null));
    const ended = () => signedOut();
    const changed = () => setMoved(true);
    const ask = () => setConsent(true);
    const otherTab = (e) => { if (e.key === SWITCHED) setMoved(true); };
    window.addEventListener('session-ended', ended);
    window.addEventListener('record-changed', changed);
    window.addEventListener('storage', otherTab);
    window.addEventListener('ai-consent-missing', ask);
    return () => {
      window.removeEventListener('session-ended', ended);
      window.removeEventListener('record-changed', changed);
      window.removeEventListener('storage', otherTab);
      window.removeEventListener('ai-consent-missing', ask);
    };
  }, []);

  useEffect(() => {
    const go = () => { setPlace(current()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', go);
    return () => window.removeEventListener('hashchange', go);
  }, []);

  useEffect(() => watchSystemTheme((next) => { applyTheme(next, false); setTheme(next); }), []);

  useEffect(() => {
    if (!user?.owner || user.must_change || !user.notice) return undefined;
    let gone = false;
    api('/api/setup').then((s) => { if (!gone) setSetup(!!s.pending); }).catch(() => {});
    return () => { gone = true; };
  }, [user]);

  const here = `${page}/${sub}`;
  useEffect(() => { setSeen((s) => (s.has(here) ? s : new Set(s).add(here))); }, [here]);
  useEffect(() => { if (user?.care && page !== 'heute') window.location.hash = '#heute'; }, [user, page]);

  // Auf dem Handy den gewählten Unterpunkt in die sichtbare Reihe holen
  useEffect(() => {
    const el = document.querySelector('.subpages [aria-current]');
    if (el) el.parentElement.scrollLeft = el.offsetLeft - (el.parentElement.clientWidth - el.offsetWidth) / 2;
  }, [here, user]);

  async function logout() {
    try { await post('/api/logout', {}); } catch {}
    signedOut();
  }

  if (user === undefined) return <div className="center muted pad">Lade …</div>;
  if (!user && pairCode) return <PairClaim code={pairCode} onLogin={(me) => { setUser(me); if (me?.owner) api('/api/setup').then((s) => setSetup(!!s.pending)).catch(() => {}); }} />;
  if (!user) return <Login theme={theme} onTheme={(t) => { applyTheme(t); setTheme(t); }} onLogin={(me) => { setUser(me); if (me?.owner) api('/api/setup').then((s) => setSetup(!!s.pending)).catch(() => {}); }} />;
  if (user.must_change) return <EigenesPasswort username={user.username} onDone={() => setUser({ ...user, must_change: false })} onLogout={logout} />;
  if (!user.notice) return <HinweisBestaetigen onDone={() => setUser({ ...user, notice: true })} onLogout={logout} />;
  if (setup && user.owner) return <Einrichtung onDone={() => setSetup(false)} onLogout={logout} />;
  if (pairOpen) return <HandyVerbinden onClose={() => setPairOpen(false)} />;

  if (moved) {
    return (
      <div className="login-wrap">
        <div className="card login-card" role="alert">
          <h1>Inzwischen ist eine andere Akte offen</h1>
          <p>Du hast in einem anderen Fenster die Akte gewechselt, oder du führst diese Akte nicht mehr mit. Damit nichts in der falschen Akte landet, lade die Seite neu.</p>
          <button className="btn primary" onClick={() => window.location.reload()}>Neu laden</button>
        </div>
      </div>
    );
  }

  if (user.ask_ai) return <KiFragen onDone={() => setUser({ ...user, ask_ai: false })} onLogout={logout} />;

  const area = AREAS.find((a) => a.id === page);
  const { tabs } = area;
  // Adresse -> Karten. Ein neuer Unterpunkt braucht hier und in areas.js je eine Zeile.
  // key mit theme: Diagramme übernehmen Farben nur beim Aufbau.
  const cards = {
    'heute/': () => <Heute me={user} refreshKey={refresh} />,
    '/': () => features.einfach ? (<><EinfacheStartseite />{features.medikamente && <MedHeute />}</>) : (
      <>
        {features.medikamente && <MedHeute />}
        <ToDo refreshKey={docsKey} onChange={bump} onReview={setReview} onPlan={() => setPlan((n) => n + 1)} />
        <Gesamtstatus refreshKey={refresh} />
        {!user.care && <AkteFragenKarte />}
        <LetzteDokumente refreshKey={docsKey} onChange={bump} onReview={setReview} />
        <Ziele refreshKey={refresh} />
        <Erinnerungen refreshKey={refresh} onChange={bump} plan={plan} />
        <Arzttermin />
        <Koerper key={refresh} />
      </>
    ),
    'werte/': () => <Verlaeufe key={theme} refreshKey={refresh} />,
    'werte/ernaehrung': () => <Ernaehrung key={refresh} />,
    'werte/schilddruese': () => <Schilddruese key={theme} refreshKey={refresh} onChange={bump} />,
    'werte/zusammenhaenge': () => <Zusammenhaenge key={refresh} />,
    'werte/befinden': () => <Checkin key={theme} history refreshKey={refresh} />,
    'werte/woche': () => <Wochenrueckblick active={here === 'werte/woche'} refreshKey={refresh} onSeen={() => setDocs((n) => n + 1)} />,
    'werte/longevity': () => <BiologischesAlter key={theme} refreshKey={refresh} onChange={bump} />,
    'werte/longevity-fitness': () => <Fitness key={`${theme}-${refresh}`} />,
    'werte/longevity-vergleich': () => <VorherNachher refreshKey={refresh} />,
    'longevity/': () => <BiologischesAlter key={theme} refreshKey={refresh} onChange={bump} />,
    'longevity/fitness': () => <Fitness key={`${theme}-${refresh}`} />,
    'longevity/vergleich': () => <VorherNachher refreshKey={refresh} />,
    'akte/': () => <Ueberblick part="historie" refreshKey={refresh} onChange={bump} />,
    'akte/vorsorge': () => <Vorsorge refreshKey={refresh} onChange={bump} />,
    'akte/impfpass': () => <Impfpass refreshKey={refresh} onChange={bump} />,
    'akte/dokumente': () => <Dokumente refreshKey={docsKey} onChange={bump} onReview={setReview} />,
    'akte/medikamente': () => <Einnahme history refreshKey={refresh} />,
    'akte/notfall': () => <Notfallblatt refreshKey={refresh} onChange={() => setDocs((n) => n + 1)} />,
    'akte/zeitachse': () => <Zeitachse key={refresh} />,
    'akte/aenderungen': () => <Aenderungen refreshKey={docsKey} />,
    'assistant/': () => (
      <>
        <Chat refreshKey={docsKey} />
        <Auswertung />
        <Ueberblick part="empfehlungen" refreshKey={refresh} onChange={bump} />
        <LoseCoach refreshKey={refresh} />
      </>
    ),
  };

  return (
    <>
      <header className="topbar">
        <a
          className="brand"
          href="#"
          aria-label="Zur Übersicht"
          onClick={(e) => {
            if (page === '' && sub === '') {
              e.preventDefault();
              window.scrollTo(0, 0);
            }
          }}
        >
          <div className="orb"><Mark size={26} /></div>
          <div>
            <h1>Heimakte</h1>
            <div className="muted small">Dein persönliches Gesundheitsportal</div>
          </div>
        </a>
        <nav className="pages" aria-label="Bereiche">
          {(user.care ? AREAS.filter((a) => a.id === 'heute') : AREAS.filter((a) => a.nav !== false)).map(({ id, label }) => {
            const Icon = ICONS[id];
            return <a key={id} href={`#${id}`} aria-current={page === id ? 'page' : undefined}><Icon size={20} /> {label}</a>;
          })}
        </nav>
        <AkteWechseln me={user} />
        <div className="topbar-tools">
          <ThemeToggle theme={theme} onTheme={(t) => { applyTheme(t); setTheme(t); }} />
          <UserMenu me={user} onFamily={() => api('/api/me').then(setUser).catch(() => {})} onProfile={bump} onPair={() => setPairOpen(true)} onLogout={logout} />
        </div>
      </header>
      <AkteHinweis me={user} />

      {page === 'hinzufuegen' && <Hinzufuegen form={FORMS.includes(sub) ? sub : undefined} refresh={refresh} docsKey={docsKey} onSaved={bump} onDocs={() => setDocs((n) => n + 1)} onReview={setReview} onGmail={() => setGmail(true)} />}

      {tabs && (
        <nav className="subpages" aria-label={`Bereich ${area.label}`}>
          {tabs.map(([id, label]) => <a key={id} href={`#${page}${id && `/${id}`}`} aria-current={sub === id ? 'page' : undefined}>{label}</a>)}
        </nav>
      )}
      {/* Einmal geöffnet, nur noch ausgeblendet: So bleibt ein laufendes Gespräch oder eine Suche beim Wechsel erhalten */}
      {Object.entries(cards).map(([id, render]) => (id === here || (seen.has(id) && id !== 'akte/zeitachse')) && (
        <main key={id} className="grid" hidden={id !== here}>{render()}</main>
      ))}
      {gmail && <GmailImport onDone={() => setDocs((n) => n + 1)} onReview={(id) => { setGmail(false); setReview(id); }} onClose={() => setGmail(false)} />}
      {review && <Pruefen startId={review} onChange={bump} onClose={() => setReview(null)} />}
      {consent && <KiZustimmung onClose={() => setConsent(false)} />}
    </>
  );
}
