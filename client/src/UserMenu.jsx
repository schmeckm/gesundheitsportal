import React, { useEffect, useRef, useState } from 'react';
import { Calculator, ChevronDown, Coins, Fingerprint, HeartHandshake, Info, KeyRound, LogOut, Moon, ScrollText, Settings, Shield, ShieldCheck, Sun, User, UserRound } from 'lucide-react';
import { api, post } from './api.js';
import { Verwaltung } from './accounts.jsx';
import { Familie } from './family.jsx';
import { KiKosten } from './ai-costs.jsx';
import { Einstellungen } from './settings.jsx';
import { Passkeys } from './passkeys.jsx';
import { MenuBild, Profil } from './profile.jsx';
import { Version } from './version.jsx';
import { Sheet } from './add.jsx';
import { Formeln } from './formula.jsx';
import { Datenschutz, Nutzungshinweis } from './privacy.jsx';

// Benutzermenü oben rechts: Profil, Familie, Passwort ändern, Version, Passkeys, Verwaltung, KI-Kosten, Einstellungen, Formeln, Datenschutz, Nutzungshinweis, hell oder dunkel, Abmelden
export default function UserMenu({ me, onFamily, onLogout, theme, onTheme, onProfile }) {
  const { username, admin, requests } = me;
  const own = me.person === me.account; // in einer anderen Akte zeigt «Profil» deren Angaben, der Knopf bleibt dein Konto
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [family, setFamily] = useState(false);
  const [accounts, setAccounts] = useState(false);
  const [costs, setCosts] = useState(false);
  const [settings, setSettings] = useState(false);
  const [formulas, setFormulas] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [notice, setNotice] = useState(false);
  const [passkeys, setPasskeys] = useState(false);
  const [version, setVersion] = useState(false);
  const [info, setInfo] = useState(null);
  const wrap = useRef(null);
  const trigger = useRef(null);

  useEffect(() => { api('/api/version').then(setInfo).catch(() => {}); }, []);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false); };
    const escape = (e) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  function closePassword() {
    setPwOpen(false);
    trigger.current?.focus();
  }

  return (
    <div className="usermenu" ref={wrap}>
      <button ref={trigger} className="btn" aria-label={`Benutzermenü ${username}${requests ? ', neue Anfrage' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        {own ? <MenuBild /> : <User size={18} />} <span className="usermenu-name">{username}</span>{requests > 0 && <span className="badge-dot" aria-hidden="true">{requests}</span>} <ChevronDown size={15} />
      </button>
      {open && (
        <div className="usermenu-list">
          <button onClick={() => { setOpen(false); setProfile(true); }}><UserRound size={16} /> {own ? 'Profil' : `Profil von ${me.records.find((r) => r.id === me.person).name}`}</button>
          <button onClick={() => { setOpen(false); setFamily(true); }}><HeartHandshake size={16} /> Familie{requests > 0 && <span className="badge-dot">{requests}</span>}</button>
          <button onClick={() => { setOpen(false); setPwOpen(true); }}><KeyRound size={16} /> Passwort ändern</button>
          <button onClick={() => { setOpen(false); setVersion(true); }}><Info size={16} /> Version {info?.version}</button>
          <button onClick={() => { setOpen(false); setPasskeys(true); }}><Fingerprint size={16} /> Passkeys</button>
          {admin && <button onClick={() => { setOpen(false); setAccounts(true); }}><ShieldCheck size={16} /> Verwaltung</button>}
          {admin && <button onClick={() => { setOpen(false); setCosts(true); }}><Coins size={16} /> KI-Kosten</button>}
          {admin && <button onClick={() => { setOpen(false); setSettings(true); }}><Settings size={16} /> Einstellungen</button>}
          <button onClick={() => { setOpen(false); setFormulas(true); }}><Calculator size={16} /> Formeln</button>
          <button onClick={() => { setOpen(false); setPrivacy(true); }}><Shield size={16} /> Datenschutz</button>
          <button onClick={() => { setOpen(false); setNotice(true); }}><ScrollText size={16} /> Nutzungshinweis</button>
          <button onClick={() => { setOpen(false); onTheme(theme === 'hell' ? 'dunkel' : 'hell'); }}>{theme === 'hell' ? <Moon size={16} /> : <Sun size={16} />} {theme === 'hell' ? 'Dunkle Ansicht' : 'Helle Ansicht'}</button>
          <button onClick={onLogout}><LogOut size={16} /> Abmelden</button>
        </div>
      )}
      {profile && <Sheet label="Profil" onClose={() => { setProfile(false); trigger.current?.focus(); }}><Profil onSaved={onProfile} /></Sheet>}
      {formulas && <Formeln onClose={() => { setFormulas(false); trigger.current?.focus(); }} />}
      {privacy && <Datenschutz admin={admin} onClose={() => { setPrivacy(false); trigger.current?.focus(); }} />}
      {notice && <Nutzungshinweis onClose={() => { setNotice(false); trigger.current?.focus(); }} />}
      {pwOpen && <PasswordDialog username={username} onClose={closePassword} />}
      {version && <Version info={info} onClose={() => { setVersion(false); trigger.current?.focus(); }} />}
      {passkeys && <Passkeys username={username} onClose={() => { setPasskeys(false); trigger.current?.focus(); }} />}
      {family && <Familie me={me} onChange={onFamily} onClose={() => { setFamily(false); trigger.current?.focus(); }} />}
      {accounts && <Verwaltung me={me} onCosts={() => setCosts(true)} onClose={() => { setAccounts(false); trigger.current?.focus(); }} />}
      {costs && <KiKosten onClose={() => { setCosts(false); trigger.current?.focus(); }} />}
      {settings && <Einstellungen onClose={() => { setSettings(false); trigger.current?.focus(); }} />}
    </div>
  );
}

function PasswordDialog({ username, onClose }) {
  const [f, setF] = useState({ current: '', next: '', repeat: '' });
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const dialog = useRef(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => { dialog.current.showModal(); }, []);

  async function save(e) {
    e.preventDefault();
    if (f.next !== f.repeat) return setError('Die beiden neuen Passwörter sind verschieden.');
    setBusy(true);
    setError('');
    try {
      await post('/api/password', { current: f.current, next: f.next });
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog className="card pw-dialog" ref={dialog} onClose={onClose} aria-labelledby="pw-title">
      <h1 id="pw-title">Passwort ändern</h1>
      {done ? (
        <>
          <p role="status">Passwort geändert. Andere Geräte sind abgemeldet.</p>
          <button className="btn primary" autoFocus onClick={() => dialog.current.close()}>Fertig</button>
        </>
      ) : (
        <form onSubmit={save}>
          <input type="text" autoComplete="username" value={username} readOnly hidden />
          <label className="field"><span>Bisheriges Passwort</span>
            <input className="input" type="password" autoComplete="current-password" value={f.current} onChange={set('current')} required /></label>
          <label className="field"><span>Neues Passwort, mindestens 10 Zeichen</span>
            <input className="input" type="password" autoComplete="new-password" minLength={10} value={f.next} onChange={set('next')} required /></label>
          <label className="field"><span>Neues Passwort wiederholen</span>
            <input className="input" type="password" autoComplete="new-password" value={f.repeat} onChange={set('repeat')} required /></label>
          {error && <div className="alert" role="alert">{error}</div>}
          <div className="row">
            <button className="btn primary" disabled={busy}>Speichern</button>
            <button className="btn" type="button" onClick={() => dialog.current.close()}>Abbrechen</button>
          </div>
        </form>
      )}
    </dialog>
  );
}
