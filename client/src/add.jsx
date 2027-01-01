import React, { useEffect, useRef, useState } from 'react';
import { Camera, Files, Mail, PenLine, Pill, ClipboardCheck, Watch, ChevronDown, ChevronUp, X, Trash2, History, TestTubes } from 'lucide-react';
import { api, post, put, fmtDate } from './api.js';
import { AppleHealth, Card, Einnahme, ManuellWert } from './cards-a.jsx';
import { Checkin, LoeschDialog } from './cards-b.jsx';
import { Befund } from './review.jsx';
import { SchilddruesenForm } from './thyroid-form.jsx';
import { MEALS, VITALS, SYMPTOMS, OTHER, STRENGTH, iconOf, valueText, localNow } from './entry-types.js';
import './add.css';

const remember = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const recall = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

// ---- Seite «Hinzufügen» ----
// form: Formular aus der Adresse, zum Beispiel #hinzufuegen/checkin
export const FORMS = ['checkin', 'einnahme', 'befund', 'apple', 'labor', 'schilddruese'];
export function Hinzufuegen({ form, refresh, docsKey, onSaved, onDocs, onReview, onGmail, onOrnament }) {
  const [open, setOpen] = useState(form ? { form } : null); // { form, … }
  useEffect(() => { if (form) setOpen({ form }); }, [form]);
  const [more, setMore] = useState(false);
  const [saved, setSaved] = useState('');
  useEffect(() => {
    if (!saved) return undefined;
    const t = setTimeout(() => setSaved(''), 4000);
    return () => clearTimeout(t);
  }, [saved]);
  const show = (o) => { setSaved(''); setOpen(o); };
  const entry = (kind, name) => show({ form: 'entry', entry: { kind, name } });
  const pick = (e) => {
    const files = [...e.target.files];
    e.target.value = ''; // dieselbe Datei lässt sich danach nochmal wählen
    if (files.length) show({ form: 'befund', files });
  };
  const close = () => {
    setOpen(null);
    if (form) window.location.replace('#hinzufuegen'); // sonst öffnete ein Neuladen das Formular wieder
  };
  const today = new Date().toLocaleDateString('de-CH', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <main className="add">
      <h2 className="add-title">Hinzufügen</h2>
      <p className="muted add-day">{today}</p>
      <div role="status">{saved && <p className="add-saved">{saved}</p>}</div>

      <Section title="Mahlzeiten" tone="meal">
        {MEALS.map(([name, Icon]) => <Tile key={name} icon={Icon} onClick={() => entry('mahlzeit', name)}>{name}</Tile>)}
      </Section>

      <Section title="Vitalzeichen" tone="vital">
        {VITALS.map((v) => <Tile key={v.name} icon={v.icon} onClick={() => entry('vital', v.name)}>{v.name}</Tile>)}
        <Tile icon={Watch} onClick={() => show({ form: 'apple' })}>Apple Health</Tile>
      </Section>

      <Section title="Dein Befinden" tone="feel">
        <Tile icon={ClipboardCheck} onClick={() => show({ form: 'checkin' })}>Tages-Check-in</Tile>
        {(more ? SYMPTOMS : SYMPTOMS.slice(0, 3)).map(([name, Icon]) => <Tile key={name} icon={Icon} onClick={() => entry('symptom', name)}>{name}</Tile>)}
        {more && <Tile icon={OTHER} onClick={() => entry('symptom', '')}>Anderes</Tile>}
        <Tile icon={more ? ChevronUp : ChevronDown} expanded={more} onClick={() => setMore(!more)}>{more ? 'Weniger' : 'Weitere'}</Tile>
      </Section>

      <Section title="Medikamente" tone="lab">
        <Tile icon={Pill} onClick={() => show({ form: 'einnahme' })}>Einnahme</Tile>
      </Section>

      <Section title="Laborergebnisse" tone="lab">
        <label className="tile"><Camera size={22} /> Foto
          <input className="sr-only" type="file" accept="image/jpeg,image/png" capture="environment" onChange={pick} /></label>
        <label className="tile"><Files size={22} /> Aus Dateien
          <input className="sr-only" type="file" multiple accept="application/pdf,image/jpeg,image/png" onChange={pick} /></label>
        <Tile icon={Mail} onClick={onGmail}>Aus Gmail</Tile>
        <Tile icon={PenLine} onClick={() => show({ form: 'labor' })}>Manuell eingeben</Tile>
        <Tile icon={TestTubes} onClick={() => show({ form: 'schilddruese' })}>Schilddrüse</Tile>
      </Section>

      <Zuletzt refresh={refresh} onEdit={(e) => show({ form: 'entry', entry: e })} onChange={onSaved} />

      {open?.form === 'entry' && (
        <Sheet onClose={close}>
          <EntryForm entry={open.entry} onDone={(text) => { close(); setSaved(text); onSaved(); }} />
        </Sheet>
      )}
      {open?.form === 'checkin' && <Sheet wide onClose={close}><Checkin onSaved={onSaved} refreshKey={refresh} /></Sheet>}
      {open?.form === 'einnahme' && <Sheet wide onClose={close}><Einnahme onSaved={onSaved} refreshKey={refresh} /></Sheet>}
      {open?.form === 'apple' && <AppleSheet onDone={onSaved} onClose={close} />}
      {open?.form === 'labor' && <Sheet onClose={close}><ManuellWert onSaved={onSaved} /></Sheet>}
      {open?.form === 'schilddruese' && <Sheet onClose={close}><SchilddruesenForm onDone={(text) => { close(); setSaved(text); onSaved(); }} /></Sheet>}
      {open?.form === 'befund' && (
        <BefundSheet files={open.files} refreshKey={docsKey} onDone={onDocs} onClose={close} onGmail={open.files ? undefined : () => { close(); onGmail(); }} onReview={(id) => { close(); onReview(id); }} onOrnament={() => { close(); onOrnament(); }} />
      )}
    </main>
  );
}

function Section({ title, tone, children }) {
  return (
    <section className={`add-section ${tone}`}>
      <h3>{title}</h3>
      <div className="tiles">{children}</div>
    </section>
  );
}

function Tile({ icon: Icon, expanded, onClick, children }) {
  return <button type="button" className="tile" aria-expanded={expanded} onClick={onClick}><Icon size={22} /> {children}</button>;
}

// Auf dem Handy von unten, auf dem Desktop in der Mitte
export function Sheet({ label = 'Eintrag erfassen', wide = false, locked = false, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return (
    <dialog ref={ref} className={`dialog sheet${wide ? ' sheet-wide' : ''}`} aria-label={label} onCancel={(e) => { if (e.target !== ref.current) return; e.preventDefault(); if (!locked) onClose(); }}>
      <button type="button" className="icon-btn plain sheet-close" onClick={onClose} disabled={locked} aria-label="Schliessen"><X size={22} /></button>
      {children}
    </dialog>
  );
}

// Während des Einlesens offen halten, sonst gehen wartende Dateien verloren
function BefundSheet({ files, onClose, ...rest }) {
  const [busy, setBusy] = useState(false);
  return <Sheet locked={busy} onClose={onClose}><Befund initialFiles={files} onBusy={setBusy} {...rest} /></Sheet>;
}

function AppleSheet({ onDone, onClose }) {
  const [busy, setBusy] = useState(false);
  return <Sheet locked={busy} onClose={onClose}><AppleHealth onDone={onDone} onBusy={setBusy} /></Sheet>;
}

// ---- Formular für Mahlzeit, Vitalwert oder Symptom, neu oder zum Ändern ----
function EntryForm({ entry, onDone }) {
  const { kind, name, id } = entry;
  const vital = kind === 'vital' ? VITALS.find((v) => v.name === name) : null;
  const text = (n) => (n == null ? '' : String(n).replace('.', ','));
  const [f, setF] = useState({
    name,
    at: entry.at || localNow(),
    value: kind === 'symptom' ? entry.value ?? null : text(entry.value),
    value2: text(entry.value2),
    unit: entry.unit || (vital?.units.includes(recall(`unit-${name}`)) ? recall(`unit-${name}`) : vital?.units[0]),
    context: entry.context || '',
    note: entry.note || '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    if (f.at > localNow()) return setError('Der Zeitpunkt liegt in der Zukunft.');
    setBusy(true);
    setError('');
    try {
      const body = { kind, ...f };
      if (id) await put(`/api/entries/${id}`, body);
      else await post('/api/entries', body);
      if (vital?.units.length > 1) remember(`unit-${name}`, f.unit);
      onDone(`${f.name} ${id ? 'geändert' : 'gespeichert'}.`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const Icon = iconOf(entry);
  const number = (k, label, extra) => (
    <label className="field"><span>{label}</span>
      <input className="input big" inputMode="decimal" autoComplete="off" required value={f[k]} onChange={set(k)} {...extra} /></label>
  );

  return (
    <Card title={`${name || 'Anderes Symptom'}${id ? ' ändern' : ''}`} icon={<Icon size={16} />}>
      <form onSubmit={save}>
        {kind === 'symptom' && !name && (
          <label className="field"><span>Symptom</span><input className="input" maxLength={60} required autoFocus value={f.name} onChange={set('name')} /></label>
        )}
        {vital?.pair && (
          <div className="pair">
            {number('value', vital.pair[0], { placeholder: 'mmHg', autoFocus: true })}
            {number('value2', vital.pair[1], { placeholder: 'mmHg' })}
          </div>
        )}
        {vital && !vital.pair && number('value', vital.units.length > 1 ? 'Wert' : `Wert in ${vital.units[0]}`, { autoFocus: true, placeholder: vital.example })}
        {vital?.units.length > 1 && <Choice legend="Einheit" options={vital.units.map((u) => [u, u])} value={f.unit} onPick={(unit) => setF({ ...f, unit })} />}
        {vital?.contexts && <Choice legend="Gemessen" options={[['', 'ohne Angabe'], ...vital.contexts.map((c) => [c, c])]} value={f.context} onPick={(context) => setF({ ...f, context })} />}
        {kind === 'symptom' && <Choice legend="Wie stark?" options={STRENGTH} value={f.value} onPick={(value) => setF({ ...f, value })} />}
        <label className="field"><span>{kind === 'mahlzeit' ? 'Was gab es?' : 'Notiz, optional'}</span>
          <textarea className="input" rows={2} maxLength={500} required={kind === 'mahlzeit'} autoFocus={kind === 'mahlzeit'} value={f.note} onChange={set('note')} /></label>
        <label className="field"><span>Wann?</span><input className="input" type="datetime-local" required value={f.at} onChange={set('at')} /></label>
        {error && <div className="alert" role="alert">{error}</div>}
        <button className="btn primary sheet-save" disabled={busy}>Speichern</button>
      </form>
    </Card>
  );
}

function Choice({ legend, options, value, onPick }) {
  return (
    <fieldset className="choice">
      <legend>{legend}</legend>
      {options.map(([v, label]) => (
        <button type="button" key={v} className={`tab${value === v ? ' on' : ''}`} aria-pressed={value === v} onClick={() => onPick(v)}>{label}</button>
      ))}
    </fieldset>
  );
}

// ---- Zuletzt erfasst, zum Ändern und Löschen ----
function Zuletzt({ refresh, onEdit, onChange }) {
  const [d, setD] = useState(null);
  const [limit, setLimit] = useState(8);
  const [error, setError] = useState('');
  const [ask, setAsk] = useState(null);

  useEffect(() => {
    api(`/api/entries?limit=${limit}`).then((r) => { setD(r); setError(''); }).catch((e) => setError(e.message));
  }, [refresh, limit]);

  const describe = (e) => [e.name, valueText(e)].filter(Boolean).join(' · ');
  const when = (at) => `${fmtDate(at)}, ${at.slice(11)} Uhr`;

  return (
    <Card title="Zuletzt erfasst" icon={<History size={16} />}>
      {error && <div className="alert" role="alert">Einträge konnten nicht geladen werden: {error}</div>}
      {d && !d.entries.length && <p className="muted">Noch nichts erfasst</p>}
      {d?.entries.map((e) => {
        const Icon = iconOf(e);
        return (
          <div key={e.id} className="entry">
            <Icon size={18} className="muted" />
            <button type="button" className="entry-text" aria-label={`${describe(e)}, ${when(e.at)}, ändern`} onClick={() => onEdit(e)}>
              <span><b>{e.name}</b> {valueText(e)}</span>
              {e.note && <span className="entry-note">{e.note}</span>}
              <span className="muted small">{when(e.at)}</span>
            </button>
            <button type="button" className="icon-btn" title="Löschen" aria-label={`${describe(e)}, ${when(e.at)}, löschen`} onClick={() => setAsk(e)}><Trash2 size={18} /></button>
          </div>
        );
      })}
      {d && d.total > d.entries.length && limit < 500 && <button type="button" className="btn" onClick={() => setLimit(Math.min(limit * 4, 500))}>Ältere anzeigen</button>}
      {ask && (
        <LoeschDialog
          title="Diesen Eintrag löschen?"
          items={[{ id: ask.id, text: `${describe(ask)} (${when(ask.at)})` }]}
          note="Das lässt sich nicht rückgängig machen, der alte Wert steht danach nur noch im Audit Trail."
          onConfirm={async () => { await post('/api/entries/delete', { ids: [ask.id] }); onChange(); }}
          onClose={() => setAsk(null)}
        />
      )}
    </Card>
  );
}
