import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Camera, Files, Mail, PenLine, Pill, ClipboardCheck, Watch, ChevronDown, ChevronUp, X, Trash2, History, TestTubes, Syringe } from 'lucide-react';
import { api, post, put, fmtDate } from './api.js';
import { AppleHealth, Card, Einnahme, ManuellWert } from './cards-a.jsx';
import { Checkin, LoeschDialog } from './cards-b.jsx';
import { Befund } from './review.jsx';
import { SchilddruesenForm } from './thyroid-form.jsx';
import { ImpfForm } from './vaccinations.jsx';
import { MEALS, VITALS, SYMPTOMS, OTHER, STRENGTH, DURATIONS, KG_PER_LB, iconOf, valueText, localNow } from './entry-types.js';
import './add.css';

const remember = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const recall = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

// ---- Seite «Hinzufügen» ----
// form: Formular aus der Adresse, zum Beispiel #hinzufuegen/checkin
export const FORMS = ['checkin', 'einnahme', 'befund', 'apple', 'labor', 'schilddruese', 'impfung', 'periode'];
export function Hinzufuegen({ form, refresh, docsKey, onSaved, onDocs, onReview, onGmail }) {
  const [open, setOpen] = useState(form ? { form } : null); // { form, … }
  useEffect(() => { if (form) setOpen({ form }); }, [form]);
  const [more, setMore] = useState(false);
  const [saved, setSaved] = useState('');
  useEffect(() => {
    if (!saved) return undefined;
    const t = setTimeout(() => setSaved(''), 4000);
    return () => clearTimeout(t);
  }, [saved]);
  // Sofort aufbauen: Das iPhone öffnet die Tastatur nur, wenn das Feld noch während des Tippens den Fokus bekommt
  const show = (o) => flushSync(() => { setSaved(''); setOpen(o); });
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
        <Tile icon={ClipboardCheck} onClick={() => show({ form: 'periode' })}>Periode</Tile>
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

      <Section title="Impfungen" tone="vital">
        <label className="tile"><Camera size={22} /> Impfausweis, Foto
          <input className="sr-only" type="file" accept="image/jpeg,image/png" capture="environment" onChange={pick} /></label>
        <label className="tile"><Files size={22} /> Impfausweis, Dateien
          <input className="sr-only" type="file" multiple accept="application/pdf,image/jpeg,image/png" onChange={pick} /></label>
        <Tile icon={Syringe} onClick={() => show({ form: 'impfung' })}>Impfung eintragen</Tile>
      </Section>

      <Zuletzt refresh={refresh} onEdit={(e) => show({ form: 'entry', entry: e })} onChange={onSaved} />

      {open?.form === 'entry' && (
        <Sheet label={open.entry.name || 'Anderes Symptom'} ownHead onClose={close}>
          <EntryForm entry={open.entry} onCancel={close} onDone={(text) => { close(); setSaved(text); onSaved(); }} />
        </Sheet>
      )}
      {open?.form === 'checkin' && <Sheet wide onClose={close}><Checkin onSaved={onSaved} refreshKey={refresh} /></Sheet>}
      {open?.form === 'periode' && <Sheet onClose={close}><Periode onDone={(text) => { close(); setSaved(text); onSaved(); }} /></Sheet>}
      {open?.form === 'einnahme' && <Sheet wide onClose={close}><Einnahme onSaved={onSaved} refreshKey={refresh} /></Sheet>}
      {open?.form === 'apple' && <AppleSheet onDone={onSaved} onClose={close} />}
      {open?.form === 'labor' && <Sheet onClose={close}><ManuellWert onSaved={onSaved} /></Sheet>}
      {open?.form === 'schilddruese' && <Sheet onClose={close}><SchilddruesenForm onDone={(text) => { close(); setSaved(text); onSaved(); }} /></Sheet>}
      {open?.form === 'impfung' && <Sheet label="Impfung eintragen" onClose={close}><Card title="Impfung eintragen" icon={<Syringe size={16} />}><ImpfForm onCancel={close} onSaved={() => { close(); setSaved('Impfung gespeichert.'); onSaved(); }} /></Card></Sheet>}
      {open?.form === 'befund' && (
        <BefundSheet files={open.files} refreshKey={docsKey} onDone={onDocs} onClose={close} onGmail={open.files ? undefined : () => { close(); onGmail(); }} onReview={(id) => { close(); onReview(id); }} />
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

// Auf dem Handy von unten, auf dem Desktop in der Mitte. ownHead: Der Inhalt bringt Abbrechen und Fertig selbst mit.
export function Sheet({ label = 'Eintrag erfassen', wide = false, locked = false, ownHead = false, onClose, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    el.showModal();
    el.querySelector('[data-autofocus]')?.focus();
    // Die Bildschirmtastatur verdeckt sonst den unteren Teil: Fenster auf den sichtbaren Bereich setzen
    const view = window.visualViewport;
    // close() gibt den Fokus an die Taste zurück, die das Fenster geöffnet hat
    if (!view) return () => el.close();
    const fit = () => {
      el.style.setProperty('--keyboard', `${Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop))}px`);
      el.style.setProperty('--visible', `${Math.round(view.height)}px`);
    };
    fit();
    view.addEventListener('resize', fit);
    view.addEventListener('scroll', fit);
    return () => { view.removeEventListener('resize', fit); view.removeEventListener('scroll', fit); el.close(); };
  }, []);
  return (
    <dialog ref={ref} className={`dialog sheet${wide ? ' sheet-wide' : ''}`} aria-label={label} onCancel={(e) => { if (e.target !== ref.current) return; e.preventDefault(); if (!locked) onClose(); }}>
      {!ownHead && <button type="button" className="icon-btn plain sheet-close" onClick={onClose} disabled={locked} aria-label="Schliessen"><X size={22} /></button>}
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
function EntryForm({ entry, onDone, onCancel }) {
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
    duration: entry.duration || '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [noteOpen, setNoteOpen] = useState(!vital || !!entry.note);
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setError(''); };
  const [day, time] = f.at.split('T');
  const filled = f.name.trim() && day && time
    && (kind === 'mahlzeit' ? f.note.trim() : f.value) && (!vital?.pair || f.value2);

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

  const number = (k, label, placeholder, first) => (
    <input
      className="big-number" aria-label={label} inputMode="decimal" autoComplete="off" required maxLength={6}
      data-autofocus={first || undefined} placeholder={placeholder} value={f[k]} onChange={set(k)}
    />
  );
  const pounds = f.unit === 'lbs' && /^\d+([.,]\d+)?$/.test(f.value.trim()) ? Number(f.value.trim().replace(',', '.')) : null;

  return (
    <form className="quick" onSubmit={save}>
      <div className="quick-head">
        <button type="button" className="quick-btn" onClick={onCancel}>Abbrechen</button>
        <button className="quick-btn done" disabled={busy || !filled}>Fertig</button>
      </div>
      <h2 className="quick-title">{name || 'Anderes Symptom'}{id ? ' ändern' : ''}</h2>
      <div className="quick-when">
        <input type="date" aria-label="Datum" required max={localNow().slice(0, 10)} value={day} onChange={(e) => setF({ ...f, at: `${e.target.value}T${time}` })} />
        <input type="time" aria-label="Uhrzeit" required value={time} onChange={(e) => setF({ ...f, at: `${day}T${e.target.value}` })} />
      </div>

      {kind === 'symptom' && !name && (
        <label className="field"><span>Symptom</span><input className="input" maxLength={60} required data-autofocus value={f.name} onChange={set('name')} /></label>
      )}
      {vital && (
        <div className={`quick-value${vital.pair ? ' two' : ''}`}>
          <span>{number('value', vital.pair ? `${vital.pair[0]} (systolisch)` : name, vital.example[f.unit], true)}{vital.pair && <small>{vital.pair[0]}</small>}</span>
          {vital.pair && <b aria-hidden="true">/</b>}
          {vital.pair && <span>{number('value2', `${vital.pair[1]} (diastolisch)`, vital.example2)}<small>{vital.pair[1]}</small></span>}
        </div>
      )}
      {error && <div className="alert" role="alert">{error}</div>}
      {vital?.units.length === 1 && <p className="quick-unit muted">{vital.units[0]}</p>}
      {vital?.units.length > 1 && <Choice legend="Einheit" quiet options={vital.units.map((u) => [u, u])} value={f.unit} onPick={(unit) => setF({ ...f, unit })} />}
      {f.unit === 'lbs' && <p className="quick-unit muted small">{pounds == null ? 'Wird in kg gespeichert' : `Wird als ${(pounds * KG_PER_LB).toLocaleString('de-CH', { maximumFractionDigits: 2 })} kg gespeichert`}</p>}
      {vital?.contexts && <Choice legend="Gemessen" quiet options={[['', 'ohne Angabe'], ...vital.contexts.map((c) => [c, c])]} value={f.context} onPick={(context) => setF({ ...f, context })} />}
      {kind === 'symptom' && <Choice legend="Wie stark?" options={STRENGTH} value={f.value} onPick={(value) => setF({ ...f, value })} />}
      {kind === 'symptom' && <Choice legend="Wie lange schon?" quiet options={[['', 'ohne Angabe'], ...DURATIONS.map((d) => [d, d])]} value={f.duration} onPick={(duration) => setF({ ...f, duration })} />}
      {noteOpen
        ? (
          <label className="field"><span>{kind === 'mahlzeit' ? 'Was gab es?' : 'Notiz, optional'}</span>
            <textarea className="input" rows={2} maxLength={500} required={kind === 'mahlzeit'} data-autofocus={kind === 'mahlzeit' || undefined} value={f.note} onChange={set('note')} /></label>
        )
        : <button type="button" className="quick-btn note" onClick={() => setNoteOpen(true)}>Notiz hinzufügen</button>}
    </form>
  );
}

// quiet: Überschrift nur für Vorleseprogramme, Knöpfe mittig. Die Tastatur bleibt beim Antippen offen.
function Choice({ legend, quiet, options, value, onPick }) {
  return (
    <fieldset className={`choice${quiet ? ' quiet' : ''}`}>
      <legend className={quiet ? 'sr-only' : undefined}>{legend}</legend>
      {options.map(([v, label]) => (
        <button type="button" key={v} className={`tab${value === v ? ' on' : ''}`} aria-pressed={value === v} onPointerDown={quiet ? (e) => e.preventDefault() : undefined} onMouseDown={quiet ? (e) => e.preventDefault() : undefined} onClick={() => onPick(v)}>{label}</button>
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

function Periode({ onDone }) {
  const today = localNow().slice(0, 10);
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState('');
  const [note, setNote] = useState('');
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const load = () => api('/api/periods').then(setRows).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  async function save(e) {
    e.preventDefault();
    setError('');
    try {
      await post('/api/periods', { start_day: start, end_day: end || null, note });
      onDone('Periode gespeichert.');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Card title="Periode" icon={<ClipboardCheck size={16} />}>
      <p className="small muted">Beginn und, wenn bekannt, das Ende. Zusammenhänge rechnen damit noch nicht.</p>
      <form onSubmit={save}>
        <label className="field"><span>Beginn</span><input className="input" type="date" required max={today} value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label className="field"><span>Ende, optional</span><input className="input" type="date" max={today} value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        <label className="field"><span>Notiz, optional</span><input className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {error && <div className="alert" role="alert">{error}</div>}
        <button className="btn primary">Speichern</button>
      </form>
      <div className="list small">
        {rows.map((r) => (
          <div key={r.id}>{fmtDate(r.start_day)}{r.end_day ? ` bis ${fmtDate(r.end_day)}` : ''}{r.note ? ` · ${r.note}` : ''}
            {' '}<button type="button" className="btn" onClick={async () => { await post('/api/periods/delete', { ids: [r.id] }); load(); }}>Löschen</button>
          </div>
        ))}
      </div>
    </Card>
  );
}
