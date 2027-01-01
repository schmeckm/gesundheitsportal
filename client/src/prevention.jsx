import React, { useEffect, useState } from 'react';
import { CalendarPlus, Check, ShieldCheck, Syringe, Trash2 } from 'lucide-react';
import { api, post, put } from './api.js';
import { Card } from './cards-a.jsx';
import { Profil } from './profile.jsx';
import { Sheet } from './add.jsx';
import { fmtPartial } from './partial-date.js';
import './reminders.css';
import './suggestions.css';
import './prevention.css';

const localDay = () => new Date().toLocaleDateString('sv-SE');
const STATUS = {
  faellig: (i) => (i.last && i.doses ? 'Nächste Dosis fällig' : i.last ? `Fällig seit ${fmtPartial(i.due)}` : 'Jetzt fällig'),
  offen: () => 'Noch kein Datum',
  bald: (i) => `Bald fällig, ab ${fmtPartial(i.due)}`,
  ok: (i) => `Nächstes Mal ab ${fmtPartial(i.due)}`,
  erledigt: () => 'Nichts mehr nötig',
};
const ORDER = ['faellig', 'bald', 'offen', 'ok', 'erledigt'];

// ---- Vorsorge-Plan: was zum eigenen Alter gehört, wann es zuletzt war und wann es wieder ansteht ----
export function Vorsorge({ refreshKey, onChange }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState(false);
  useEffect(() => { api('/api/prevention').then((r) => { setD(r); setError(''); }).catch((e) => setError(e.message)); }, [refreshKey]);

  // Meldung bei einem Fehler, sonst Plan und Erinnerungen neu laden
  async function run(call) {
    setError('');
    try {
      await call;
      setD(await api('/api/prevention'));
      onChange();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  }
  const choose = (i, state) => run(put(`/api/prevention/items/${i.key}`, { state }));
  const by = (state) => d.items.filter((i) => i.state === state);
  const plan = d ? by('plan').sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status)) : [];
  const group = (kind, title) => {
    const items = plan.filter((i) => i.kind === kind);
    return items.length > 0 && <><h3>{title}</h3><ul className="ri">{items.map((i) => <Punkt key={i.key} i={i} run={run} onOff={() => choose(i, 'aus')} />)}</ul></>;
  };

  return (
    <Card title="Vorsorge-Plan" icon={<ShieldCheck size={16} />} wide>
      {error && <div className="alert" role="alert">Fehler: {error}</div>}
      {!d && !error && <p className="muted">Lade …</p>}
      {d && !d.birth && (
        <>
          <p>Der Plan richtet sich nach deinem Alter. Dafür braucht er dein Geburtsdatum.</p>
          <button type="button" className="btn primary" onClick={() => setProfile(true)}>Geburtsdatum eintragen</button>
        </>
      )}
      {d?.birth && d.age < d.mindestalter && <p className="muted">Der Plan gilt ab {d.mindestalter} Jahren. Für Kinder und Jugendliche nennt die Kinderarztpraxis die nächsten Termine.</p>}
      {d?.birth && d.age >= d.mindestalter && (
        <>
          <p className="prev-note"><b>Allgemeine Empfehlungen für dein Alter ({d.age}), keine persönliche ärztliche Empfehlung.</b> Mit Vorerkrankungen, Risiken in der Familie oder in der Schwangerschaft kann anderes gelten. Besprich den Plan in deiner Praxis.</p>
          {d.veraltet && <p className="prev-note">Die Empfehlungen sind vom {d.stand} und möglicherweise nicht mehr aktuell.</p>}
          {d.sexMissing && <p className="small muted">Einige Untersuchungen hängen vom Geschlecht ab und fehlen hier. <button type="button" className="link-btn" onClick={() => setProfile(true)}>Geschlecht eintragen</button></p>}
          {group('untersuchung', 'Untersuchungen')}
          {group('impfung', 'Impfungen')}

          {by('frage').length > 0 && (
            <>
              <h3>Nur in bestimmten Situationen</h3>
              <ul className="ri">
                {by('frage').map((i) => (
                  <li key={i.key}>
                    <div className="ri-text"><b>{i.name}</b><span className="rem-note">{i.when}. {i.rule}.{i.note && ` ${i.note}`}</span></div>
                    <div className="rem-actions"><button className="btn" aria-label={`${i.name} in den Plan`} onClick={() => choose(i, 'an')}>In den Plan</button></div>
                  </li>
                ))}
              </ul>
            </>
          )}
          {by('aus').length > 0 && (
            <details className="rem-more">
              <summary>Aus dem Plan genommen ({by('aus').length})</summary>
              <ul className="ri">{by('aus').map((i) => <li key={i.key}><div className="ri-text">{i.name}</div><button className="btn" aria-label={`${i.name} wieder aufnehmen`} onClick={() => choose(i, 'an')}>Wieder aufnehmen</button></li>)}</ul>
            </details>
          )}
          {d.later.length > 0 && (
            <details className="rem-more">
              <summary>Kommt später dazu ({d.later.length})</summary>
              <ul className="rem-list">{d.later.map((i) => <li key={i.name}>{i.name}: ab {i.from}, für dich ab {i.year}</li>)}</ul>
            </details>
          )}
          <p className="small muted prev-source">
            Quellen: {Object.values(d.quellen).map((q, n) => <React.Fragment key={q.url}>{n > 0 && ' und '}<a href={q.url} target="_blank" rel="noreferrer">{q.name}</a></React.Fragment>)}. Stand: {d.stand}.
            Nennt eine Quelle eine Spanne, erinnert das Portal am Ende davon. Weitere Impfungen gibt es bei Reisen, im Beruf und bei bestimmten Krankheiten. Der Plan geht nicht an den Dr. Assistant.
          </p>
        </>
      )}
      {profile && <Sheet label="Profil" onClose={() => setProfile(false)}><Profil onSaved={onChange} /></Sheet>}
    </Card>
  );
}

function Punkt({ i, run, onOff }) {
  const [form, setForm] = useState(null); // 'datum' oder 'termin'
  const shot = i.kind === 'impfung';
  const needed = i.status !== 'erledigt' && i.status !== 'ok';
  return (
    <li className="prev-item">
      <div className="ri-text">
        <b>{i.name}</b>
        <span className={`prev-state ${i.status}`}>{STATUS[i.status](i)}{i.doses && i.status !== 'erledigt' && `, ${i.doses[0]} von ${i.doses[1]} Dosen`}</span>
        {i.appointment && <span className="rem-note">Termin eingetragen: {fmtPartial(i.appointment)}</span>}
        {i.last && <span className="rem-note">Zuletzt: {fmtPartial(i.last.day)}{i.last.text && `, ${i.last.text}`}</span>}
        <span className="rem-note">{i.rule}</span>
        <details className="source">
          <summary aria-label={`Mehr zu ${i.name}`}>Mehr</summary>
          {i.note && <p>{i.note}</p>}
          {i.entries.map((e) => (
            <p key={e.id} className="prev-entry">{fmtPartial(e.day)}{e.text && `, ${e.text}`}
              <button className="icon-btn" title="Eintrag löschen" aria-label={`${i.name} vom ${fmtPartial(e.day)} löschen`} onClick={() => run(api(`/api/prevention/records/${e.id}`, { method: 'DELETE' }))}><Trash2 size={16} /></button></p>
          ))}
          <button className="btn" aria-label={`${i.name} aus dem Plan nehmen`} onClick={onOff}>Betrifft mich nicht</button>
        </details>
      </div>
      {!form && (
        <div className="rem-actions">
          {shot
            ? i.status !== 'erledigt' && <a className="btn" href="#hinzufuegen/impfung" aria-label={`${i.name}: Impfung eintragen`}><Syringe size={14} /> Eintragen</a>
            : <button className="btn" aria-label={`${i.name}: Datum eintragen`} onClick={() => setForm('datum')}><Check size={14} /> War am …</button>}
          {needed && !i.appointment && <button className="btn" aria-label={`${i.name}: Termin planen`} onClick={() => setForm('termin')}><CalendarPlus size={14} /> Termin</button>}
        </div>
      )}
      {form && <DatumForm i={i} termin={form === 'termin'} run={run} onClose={() => setForm(null)} />}
    </li>
  );
}

// Entweder das Datum der letzten Untersuchung oder ein neuer Termin. Der Termin steht danach bei «Erinnerungen und Termine».
function DatumForm({ i, termin, run, onClose }) {
  const [day, setDay] = useState('');
  const [time, setTime] = useState('');
  const [way, setWay] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    const ok = await run(termin ? post('/api/checkups', { name: i.name, due_on: day, due_time: time }) : post('/api/prevention/records', { item: i.key, done_on: day, way }));
    if (ok) onClose();
    else setBusy(false);
  }

  return (
    <form className="prev-form" onSubmit={save}>
      {!termin && i.ways && (
        <label className="field"><span>Was wurde gemacht?</span>
          <select className="input" required autoFocus value={way} onChange={(e) => setWay(e.target.value)}><option value="" disabled>Bitte wählen</option>{i.ways.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      )}
      {termin
        ? <label className="field"><span>Datum des Termins</span><input className="input" type="date" required autoFocus min={localDay()} value={day} onChange={(e) => setDay(e.target.value)} /></label>
        : <label className="field"><span>Zuletzt am</span><input className="input" required autoFocus={!i.ways} maxLength={12} placeholder="09.05.2018 oder nur 2018" autoComplete="off" value={day} onChange={(e) => setDay(e.target.value)} /></label>}
      {termin && <label className="field"><span>Uhrzeit, optional</span><input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>}
      <button className="btn primary" disabled={busy}>Speichern</button>
      <button className="btn" type="button" onClick={onClose}>Abbrechen</button>
    </form>
  );
}
