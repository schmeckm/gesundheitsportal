import React, { useEffect, useRef, useState } from 'react';
import { Calculator, ChevronDown, Coins, Fingerprint, KeyRound, LogOut, Moon, Settings, Sun, UserRound, Users } from 'lucide-react';
import { post } from './api.js';
import { Konten } from './accounts.jsx';
import { KiKosten } from './ai-costs.jsx';
import { Einstellungen } from './settings.jsx';
import { Passkeys } from './passkeys.jsx';
import { MenuBild, Profil } from './profile.jsx';
import { Sheet } from './add.jsx';
import { Formeln } from './formula.jsx';

// Benutzermenü oben rechts: Profil, Passwort ändern, Passkeys, Konten, KI-Kosten, Einstellungen, Formeln, hell oder dunkel, Abmelden
export default function UserMenu({ username, owner, onLogout, theme, onTheme, onProfile }) {
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [accounts, setAccounts] = useState(false);
  const [costs, setCosts] = useState(false);
  const [settings, setSettings] = useState(false);
  const [formulas, setFormulas] = useState(false);
  const [passkeys, setPasskeys] = useState(false);
  const wrap = useRef(null);
  const trigger = useRef(null);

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
      <button ref={trigger} className="btn" aria-label={`Benutzermenü ${username}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <MenuBild /> <span className="usermenu-name">{username}</span> <ChevronDown size={15} />
      </button>
      {open && (
        <div className="usermenu-list">
          <button onClick={() => { setOpen(false); setProfile(true); }}><UserRound size={16} /> Profil</button>
          <button onClick={() => { setOpen(false); setPwOpen(true); }}><KeyRound size={16} /> Passwort ändern</button>
          <button onClick={() => { setOpen(false); setPasskeys(true); }}><Fingerprint size={16} /> Passkeys</button>
          {owner && <button onClick={() => { setOpen(false); setAccounts(true); }}><Users size={16} /> Konten</button>}
          {owner && <button onClick={() => { setOpen(false); setCosts(true); }}><Coins size={16} /> KI-Kosten</button>}
          {owner && <button onClick={() => { setOpen(false); setSettings(true); }}><Settings size={16} /> Einstellungen</button>}
          <button onClick={() => { setOpen(false); setFormulas(true); }}><Calculator size={16} /> Formeln</button>
          <button onClick={() => { setOpen(false); onTheme(theme === 'hell' ? 'dunkel' : 'hell'); }}>{theme === 'hell' ? <Moon size={16} /> : <Sun size={16} />} {theme === 'hell' ? 'Dunkle Ansicht' : 'Helle Ansicht'}</button>
          <button onClick={onLogout}><LogOut size={16} /> Abmelden</button>
        </div>
      )}
      {profile && <Sheet label="Profil" onClose={() => { setProfile(false); trigger.current?.focus(); }}><Profil onSaved={onProfile} /></Sheet>}
      {formulas && <Formeln onClose={() => { setFormulas(false); trigger.current?.focus(); }} />}
      {pwOpen && <PasswordDialog username={username} onClose={closePassword} />}
      {passkeys && <Passkeys username={username} onClose={() => { setPasskeys(false); trigger.current?.focus(); }} />}
      {accounts && <Konten onClose={() => { setAccounts(false); trigger.current?.focus(); }} />}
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
