import React, { useEffect, useRef, useState } from 'react';
import { Camera, Trash2, User, UserRound } from 'lucide-react';
import { api, put, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import './profile.css';

const SEXES = ['weiblich', 'männlich', 'divers'];
const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', '0+', '0-'];
const minus = (s) => s.replace('-', '−');

// ---- Profilbild ----
const SIZE = 320;
const CHANGED = 'photo-changed'; // Menü und Profil zeigen dasselbe Bild

function usePhoto() {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let gone = false;
    let run = 0;
    let current = null;
    const show = (next) => { if (current) URL.revokeObjectURL(current); current = next; setUrl(next); };
    const load = async () => {
      const mine = ++run;
      const blob = await api('/api/profile/photo', { blob: true }).catch(() => null);
      if (!gone && mine === run) show(blob?.size ? URL.createObjectURL(blob) : null);
    };
    load();
    window.addEventListener(CHANGED, load);
    return () => { gone = true; window.removeEventListener(CHANGED, load); if (current) URL.revokeObjectURL(current); };
  }, []);
  return url;
}

export function MenuBild() {
  const url = usePhoto();
  return url ? <img className="avatar" src={url} alt="" /> : <User size={18} />;
}

// Quadratisch zuschneiden und verkleinern. Dabei fallen auch Aufnahmeort und Kameradaten weg.
async function square(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const { naturalWidth: w, naturalHeight: h } = img;
    const side = Math.min(w, h);
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, SIZE, SIZE);
    // Im Hochformat sitzt das Gesicht meist im oberen Teil
    ctx.drawImage(img, (w - side) / 2, (h - side) / 4, side, side, 0, 0, SIZE, SIZE);
    const jpeg = await new Promise((r) => { canvas.toBlob(r, 'image/jpeg', 0.85); });
    if (!jpeg) throw new Error();
    return jpeg;
  } catch {
    throw new Error('Dieses Bild lässt sich hier nicht öffnen. Bitte ein JPG oder PNG wählen.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Profilbild() {
  const url = usePhoto();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef(null);

  async function run(work, done) {
    setBusy(true);
    setStatus('');
    setError('');
    try {
      await work();
      window.dispatchEvent(new Event(CHANGED));
      setStatus(done);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const pick = (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // dieselbe Datei lässt sich danach nochmal wählen
    if (file) run(async () => api('/api/profile/photo', { method: 'PUT', body: await square(file), headers: { 'content-type': 'image/jpeg' } }), 'Bild gespeichert.');
  };

  return (
    <div className="photo">
      {url ? <img className="avatar big" src={url} alt="Dein Profilbild" /> : <span className="avatar big"><UserRound size={40} aria-hidden="true" /></span>}
      <div>
        <div className="photo-actions">
          <button type="button" className="btn" disabled={busy} onClick={() => input.current.click()}><Camera size={16} /> {url ? 'Bild ändern' : 'Bild hochladen'}</button>
          {url && <button type="button" className="icon-btn" disabled={busy} title="Bild entfernen" aria-label="Bild entfernen" onClick={() => run(() => api('/api/profile/photo', { method: 'DELETE' }), 'Bild entfernt.')}><Trash2 size={16} /></button>}
        </div>
        <input ref={input} type="file" hidden aria-label="Profilbild auswählen" accept="image/jpeg,image/png,image/webp" onChange={pick} />
        <div className="small muted" role="status">{status}</div>
        {error && <div className="alert" role="alert">{error}</div>}
      </div>
    </div>
  );
}

// ---- Profil ----
const EMPTY = { height_cm: '', birth_date: '', sex: '', blood_type: '' };
// Zuschaltbare Funktionen: alle aus, die Person schaltet sie selbst ein oder aus (Regeln in src/features.js)
function Funktionen() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { api('/api/features').then(setData).catch((e) => setMsg('Fehler: ' + e.message)); }, []);
  async function toggle(key, on) {
    try {
      setData(await put(`/api/features/${key}`, { on }));
      setMsg('Gespeichert.');
    } catch (e) {
      setMsg('Fehler: ' + e.message);
    }
  }
  if (!data) return null;
  return (
    <section className="features">
      <h3>Funktionen</h3>
      <p className="small muted">Alles ist aus. Du schaltest ein, was du nutzen willst. Ausschalten geht jederzeit.</p>
      {Object.entries(data.labels).map(([key, label]) => (
        <label key={key} className="notice-check"><input type="checkbox" checked={!!data.features[key]} onChange={(e) => toggle(key, e.target.checked)} /> <span>{label}</span></label>
      ))}
      <div className="status" role="status">{msg}</div>
    </section>
  );
}

// Rechtliche Texte liegen auf der Homepage. Adresse hier eintragen, sobald die Homepage online ist.
export const HOMEPAGE_URL = '';
const RECHT = [
  { label: 'Datenschutzbestimmungen', anchor: 'datenschutz' },
  { label: 'Nutzungsbedingungen', anchor: 'nutzung' },
  { label: 'Impressum', anchor: 'impressum' },
];
function Rechtliches() {
  return (
    <section className="rechtlich">
      <h3>Rechtliches</h3>
      {HOMEPAGE_URL
        ? <ul>{RECHT.map((r) => <li key={r.anchor}><a href={`${HOMEPAGE_URL}#${r.anchor}`} target="_blank" rel="noreferrer">{r.label}</a></li>)}</ul>
        : <p className="small muted">Die Texte sind auf der Homepage, sobald sie online ist.</p>}
    </section>
  );
}

export function Profil({ onSaved }) {
  const [f, setF] = useState(EMPTY);
  const [ready, setReady] = useState(false); // vorher nicht speichern, leere Felder löschen den Eintrag
  const [status, setStatus] = useState('');
  useEffect(() => {
    api('/api/profile').then((p) => { setF(Object.fromEntries(Object.keys(EMPTY).map((k) => [k, p[k] || '']))); setReady(true); }).catch((e) => setStatus('Fehler: ' + e.message));
  }, []);
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setStatus(''); };

  async function save(e) {
    e.preventDefault();
    try {
      await put('/api/profile', f);
      setStatus('Gespeichert.');
      onSaved?.(); // BMI, biologisches Alter und Vorsorge-Plan hängen davon ab
    } catch (err) {
      setStatus('Fehler: ' + err.message);
    }
  }

  return (
    <Card title="Profil" icon={<UserRound size={16} />}>
      <Profilbild />
      <form onSubmit={save}>
        <label className="field"><span>Grösse in cm, für den BMI</span>
          <input className="input" type="number" min="100" max="230" step="any" value={f.height_cm} onChange={set('height_cm')} /></label>
        <label className="field"><span>Geburtsdatum, für biologisches Alter und Vorsorge</span>
          <input className="input" type="date" min="1900-01-01" autoComplete="bday" value={f.birth_date} onChange={set('birth_date')} /></label>
        <div className="profile-pair">
          <label className="field"><span>Geschlecht, für die Vorsorge</span>
            <select className="input" value={f.sex} onChange={set('sex')}><option value="">keine Angabe</option>{SEXES.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label className="field"><span>Blutgruppe</span>
            <select className="input" value={f.blood_type} onChange={set('blood_type')}><option value="">keine Angabe</option>{BLOOD.map((b) => <option key={b} value={b}>{minus(b)}</option>)}</select></label>
        </div>
        <button className="btn primary" disabled={!ready}>Speichern</button>
        <div className="status" role="status">{status}</div>
      </form>
      <p className="small muted">Beim Import aus Apple Health schlägt das Portal diese Angaben vor. Ein Bild liefern Apple Health und Yazio nicht.</p>
      <Funktionen />
      <Rechtliches />
    </Card>
  );
}

// ---- Angaben aus dem Apple-Export, die vom Profil abweichen. Übernommen wird nur, was angekreuzt ist ----
const LABEL = { height_cm: 'Grösse', birth_date: 'Geburtsdatum', sex: 'Geschlecht', blood_type: 'Blutgruppe' };
const text = (key, v) => (key === 'birth_date' ? fmtDate(v) : key === 'height_cm' ? `${v.replace('.', ',')} cm` : key === 'blood_type' ? minus(v) : v);

export function ProfilVorschlag({ items, onSaved }) {
  // Eigene Eingaben werden nur ersetzt, wenn man das selbst ankreuzt
  const [on, setOn] = useState(() => items.filter((i) => !i.current).map((i) => i.key));
  const [state, setState] = useState({});

  async function save() {
    setState({ busy: true });
    try {
      await put('/api/profile', Object.fromEntries(items.filter((i) => on.includes(i.key)).map((i) => [i.key, i.value])));
      setState({ done: true });
      onSaved?.();
    } catch (e) {
      setState({ error: e.message });
    }
  }

  if (state.done) return <p className="profile-hint" role="status">Ins Profil übernommen.</p>;
  return (
    <fieldset className="profile-hint">
      <legend>Ins Profil übernehmen?</legend>
      {items.map(({ key, value, current }) => (
        <label className="check" key={key}>
          <input type="checkbox" checked={on.includes(key)} onChange={(e) => setOn(e.target.checked ? [...on, key] : on.filter((k) => k !== key))} />
          <span>{LABEL[key]}: <b>{text(key, value)}</b>{current && <span className="muted"> (im Profil: {text(key, current)})</span>}</span>
        </label>
      ))}
      <button type="button" className="btn primary" disabled={!on.length || state.busy} onClick={save}>Übernehmen</button>
      {state.error && <div className="alert" role="alert">Fehler: {state.error}</div>}
    </fieldset>
  );
}
