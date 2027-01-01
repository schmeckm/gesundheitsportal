import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PencilLine, Plus, Printer, ShieldAlert, Trash2 } from 'lucide-react';
import { api, put, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import './emergency.css';

const NONE = 'nicht erfasst';
const LISTS = [
  { key: 'contacts', title: 'Notfallkontakte', max: 3, add: 'Kontakt hinzufügen', fields: [['name', 'Name', 80], ['relation', 'Beziehung, z. B. Schwester', 40], ['phone', 'Telefon, z. B. +41 …', 30]] },
  { key: 'allergies', title: 'Allergien und Unverträglichkeiten', max: 20, add: 'Allergie hinzufügen', fields: [['name', 'Wogegen', 80], ['reaction', 'Reaktion (freiwillig)', 80]] },
  { key: 'meds', title: 'Weitere Medikamente', max: 20, add: 'Medikament hinzufügen', fields: [['name', 'Name', 80], ['dose', 'Dosis und Zeit', 80]], hint: 'Nur was in der Akte fehlt oder auf dem Blatt anders heissen soll. Bei gleichem Namen gilt dein Eintrag hier.' },
];

// ---- Eigene Angaben ----
function Formular({ start, onSave, onCancel }) {
  const [f, setF] = useState(() => ({ ...start, ...Object.fromEntries(LISTS.slice(0, 2).filter(({ key }) => !start[key].length).map(({ key }) => [key, [{}]])) }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const change = (key, i, next) => setF({ ...f, [key]: next ? f[key].map((r, n) => (n === i ? { ...r, ...next } : r)) : f[key].filter((_, n) => n !== i) });
  const hasAllergy = f.allergies.some((r) => r.name?.trim() || r.reaction?.trim());

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSave(f);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="ec-form" onSubmit={save}>
      <label className="field"><span>Vor- und Nachname</span>
        <input className="input" autoComplete="name" maxLength={80} value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} autoFocus /></label>
      {LISTS.map(({ key, title, max, add, fields, hint }) => (
        <fieldset key={key}>
          <legend>{title}</legend>
          {hint && <p className="muted small">{hint}</p>}
          {f[key].map((r, i) => (
            <div className="row ec-entry" key={i}>
              {fields.map(([name, label, length]) => (
                <input key={name} className="input" type={name === 'phone' ? 'tel' : 'text'} aria-label={`${title} ${i + 1}: ${label}`} placeholder={label} maxLength={length} value={r[name] || ''} onChange={(e) => change(key, i, { [name]: e.target.value })} />
              ))}
              <button type="button" className="icon-btn" aria-label={`${title} ${i + 1} entfernen`} onClick={() => change(key, i, null)}><Trash2 size={16} /></button>
            </div>
          ))}
          {key === 'allergies' && !hasAllergy && (
            <label className="ec-pick"><input type="checkbox" checked={f.no_allergies} onChange={(e) => setF({ ...f, no_allergies: e.target.checked })} /><span>Mir sind keine Allergien bekannt</span></label>
          )}
          {f[key].length < max && <button type="button" className="btn" onClick={() => setF({ ...f, [key]: [...f[key], {}] })}><Plus size={15} /> {add}</button>}
        </fieldset>
      ))}
      <fieldset>
        <legend>Wichtige Hinweise</legend>
        <textarea className="input" rows={3} maxLength={300} aria-label="Wichtige Hinweise" placeholder="Zum Beispiel Implantate, Blutverdünner, Patientenverfügung, Hausarztpraxis" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      </fieldset>
      {error && <div className="alert" role="alert">{error}</div>}
      <div className="row">
        <button className="btn primary" disabled={busy}>Speichern</button>
        <button type="button" className="btn" onClick={onCancel}>Abbrechen</button>
      </div>
    </form>
  );
}

// ---- Auswahl aus der Akte ----
function Auswahl({ title, items, empty, onPick }) {
  return (
    <section>
      <h3>{title}</h3>
      {items.map((i) => (
        <label className="ec-pick" key={i.key}>
          <input type="checkbox" checked={i.on} onChange={(e) => onPick(i.key, e.target.checked)} />
          <span>{i.name}{i.dose ? ` · ${i.dose}` : ''}{i.detail && <small>{i.detail}</small>}{i.hint && <small className="warn">{i.hint}</small>}</span>
        </label>
      ))}
      {!items.length && <p className="muted small">{empty}</p>}
    </section>
  );
}

// ---- Das Blatt selbst, als Karte oder A4-Seite ----
const Titel = ({ de, en }) => <h4>{de} <i>· {en}</i></h4>;
const Auszug = ({ items }) => items.some((i) => i.preset && !i.on) && <p className="ec-soft">Auszug, nicht alle Einträge</p>;

function Blatt({ data, card, innerRef }) {
  const { form, medications, diagnoses } = data;
  const meds = [...form.meds, ...medications.filter((m) => m.on)];
  const dx = diagnoses.filter((d) => d.on);
  const part = (name, content) => <div className="ec-part"><div className="ec-fit" data-part={name}>{content}</div></div>;
  return (
    <div ref={innerRef} className={`ec-sheet ${card ? 'ec-card' : 'ec-page'}`} lang="de">
      {part('Kontakte', (
        <>
          <p className="ec-band">NOTFALL · EMERGENCY</p>
          <p className="ec-name">{form.full_name || `Name ${NONE}`}</p>
          <p>Geboren <span className="ec-soft">· Born</span> {data.birth_date ? fmtDate(data.birth_date) : NONE}</p>
          {data.blood_type && <p>Blutgruppe <span className="ec-soft">· Blood type</span> {data.blood_type.replace('-', '−')}</p>}
          <Titel de="Im Notfall anrufen" en="Emergency contact" />
          {form.contacts.length ? <ul>{form.contacts.map((c, i) => <li key={i}>{c.name}{c.relation ? ` (${c.relation})` : ''}: <b>{c.phone}</b></li>)}</ul> : <p>{NONE}</p>}
          <p className="ec-soft ec-stand">Stand {fmtDate(data.today)}. Eigene Angaben, nicht ärztlich geprüft.</p>
        </>
      ))}
      {part('Allergien und Hinweise', (
        <>
          <Titel de="Allergien" en="Allergies" />
          {form.allergies.length ? <ul>{form.allergies.map((a, i) => <li key={i}><b>{a.name}</b>{a.reaction ? `: ${a.reaction}` : ''}</li>)}</ul> : <p>{form.no_allergies ? 'keine bekannt · none known' : NONE}</p>}
          {form.note && <><Titel de="Wichtige Hinweise" en="Notes" /><p className="ec-note">{form.note}</p></>}
        </>
      ))}
      {part('Medikamente', (
        <>
          <Titel de="Medikamente" en="Medication" />
          {meds.length ? <ul>{meds.map((m, i) => <li key={i}><b>{m.name}</b>{m.dose ? ` ${m.dose}` : ''}</li>)}</ul> : !medications.some((m) => m.preset) && <p>{NONE}</p>}
          <Auszug items={medications} />
        </>
      ))}
      {part('Diagnosen', (
        <>
          <Titel de="Diagnosen" en="Conditions" />
          {dx.length ? <ul>{dx.map((d) => <li key={d.key}><b>{d.name}</b>{d.detail ? `, ${d.detail}` : ''}</li>)}</ul> : !diagnoses.some((d) => d.preset) && <p>{NONE}</p>}
          <Auszug items={diagnoses} />
        </>
      ))}
    </div>
  );
}

// Je Feld die grösste Schrift, mit der alles hineinpasst. Liefert die Felder, die auch mit der kleinsten zu voll sind.
const SIZES = [9, 8.5, 8, 7.5, 7, 6.5];
function fit(sheet) {
  const full = [];
  for (const el of sheet.querySelectorAll('.ec-fit')) {
    const fits = SIZES.some((pt) => { el.style.fontSize = `${pt}pt`; return el.scrollHeight <= el.clientHeight; });
    if (!fits) full.push(el.dataset.part);
  }
  return full;
}

// Druckt nur das Blatt: Eine Kopie liegt direkt im body. Sie bleibt, bis man weitergeht, weil manche Browser
// das Ende des Druckens schon melden, bevor sie die Seite übernommen haben.
const removePrint = () => document.querySelectorAll('.ec-print').forEach((el) => el.remove());
function print(sheet) {
  removePrint();
  const box = document.createElement('div');
  box.className = 'ec-print';
  box.append(sheet.cloneNode(true));
  document.body.append(box);
  window.addEventListener('hashchange', removePrint, { once: true });
  window.print();
}

export function Notfallblatt({ refreshKey, onChange }) {
  const [data, setData] = useState(null);
  const [edit, setEdit] = useState(false);
  const [card, setCard] = useState(true);
  const [full, setFull] = useState([]);
  const [error, setError] = useState('');
  const sheet = useRef(null);

  useEffect(() => { api('/api/emergency').then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message)); }, [refreshKey]);
  useEffect(() => removePrint, []);

  // Misst auch neu, wenn die Karte nach dem Wechsel des Bereichs wieder sichtbar wird
  useLayoutEffect(() => {
    const el = sheet.current;
    if (!el || !card) { setFull([]); return undefined; }
    const measure = () => { if (el.clientWidth) setFull(fit(el)); };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [data, card, edit]);

  const head = { title: 'Notfallblatt', icon: <ShieldAlert size={16} />, wide: true };
  if (!data) return <Card {...head}>{error ? <div className="alert" role="alert">Fehler: {error}</div> : <p className="muted">Lade …</p>}</Card>;

  const { form } = data;
  if (edit) {
    return <Card {...head}><Formular start={form} onCancel={() => setEdit(false)} onSave={async (f) => { setData(await put('/api/emergency', f)); setEdit(false); onChange?.(); }} /></Card>;
  }

  const pick = (key, on) => put('/api/emergency/selection', { key, on }).then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message));
  const missing = [
    !form.full_name && 'Name', !data.birth_date && 'Geburtsdatum (im Benutzermenü unter «Profil»)', !form.contacts.length && 'Notfallkontakt',
    !form.allergies.length && !form.no_allergies && 'Allergien',
  ].filter(Boolean);

  return (
    <Card {...head}>
      {error && <div className="alert" role="alert">Fehler: {error}</div>}
      <div className="ec">
        <div>
          <p className="muted small">Fürs Portemonnaie, damit im Notfall das Wichtigste zur Hand ist. Wer die Karte findet, kann sie lesen. Nimm deshalb nur auf, was helfen würde.</p>
          {missing.length > 0 && <p className="ec-missing">Noch nicht erfasst: {missing.join(', ')}.</p>}
          <button className="btn" onClick={() => setEdit(true)}><PencilLine size={15} /> Kontakte, Allergien und Hinweise bearbeiten</button>
          <Auswahl title="Medikamente auf dem Blatt" items={data.medications} onPick={pick} empty="In der Akte stehen keine weiteren Medikamente. Du kannst sie oben beim Bearbeiten eintragen." />
          <Auswahl title="Diagnosen und Eingriffe auf dem Blatt" items={data.diagnoses} onPick={pick} empty="In der Krankheitshistorie steht noch nichts." />
        </div>
        <div>
          <div className="tabs" role="group" aria-label="Format">
            <button className={card ? 'tab on' : 'tab'} aria-pressed={card} onClick={() => setCard(true)}>Karte zum Falten</button>
            <button className={card ? 'tab' : 'tab on'} aria-pressed={!card} onClick={() => setCard(false)}>A4-Seite</button>
          </div>
          {full.length > 0 && <div className="alert" role="alert">Auf der Karte ist zu wenig Platz für: {full.join(', ')}. Wähle links etwas ab, kürze die Texte oder nimm die A4-Seite.</div>}
          <button className="btn primary" disabled={full.length > 0} onClick={() => print(sheet.current)}><Printer size={15} /> Drucken</button>
          <p className="muted small">{card ? 'In Originalgrösse (100 %) drucken, aussen ausschneiden und an den gestrichelten Linien im Zickzack falten. Gefaltet ist sie so gross wie eine Bankkarte.' : 'Alles auf einer normalen Seite, zum Beispiel für den Kühlschrank oder die Reise.'} Nach einer Änderung neu drucken.</p>
          <div className="ec-view"><Blatt data={data} card={card} innerRef={sheet} key={card ? 'karte' : 'seite'} /></div>
        </div>
      </div>
    </Card>
  );
}
