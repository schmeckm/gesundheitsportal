import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Utensils } from 'lucide-react';
import { api, put, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import { averageBefore, bandPlace, bandText, neighbours, plateOf, ratioOk, SHARE_NAMES, SHARE_SLACK, valuesBefore } from './nutrition-day.js';
import { Formel } from './formula.jsx';
import { LoseCoach } from './lose-coach.jsx';
import './nutrition.css';

const num = (v) => Math.round(v).toLocaleString('de-CH');
const parse = (s) => (s === '' ? null : (/^\s*\d+([.,]\d+)?\s*$/.test(s) ? Number(s.replace(',', '.')) : NaN));
const BAND_ORDER = ['Energie (Ernährung)', 'Eiweiss (Ernährung)', 'Fett (Ernährung)', 'Kohlenhydrate (Ernährung)'];
const COLORS = { 'Eiweiss (Ernährung)': 'var(--plate-protein)', 'Fett (Ernährung)': 'var(--plate-fat)', 'Kohlenhydrate (Ernährung)': 'var(--plate-carb)' };

function bandOf(bands, parameter) {
  return bands.find((b) => b.parameter === parameter) || null;
}

function Plate({ title, share }) {
  if (!share) return <div className="plate-empty muted">{title}: noch keine Aufteilung</div>;
  let at = 0;
  const parts = SHARE_NAMES.map((n) => {
    const from = at;
    at += share[n];
    return `${COLORS[n]} ${from}% ${at}%`;
  });
  return (
    <figure className="plate-wrap">
      <div className="plate" style={{ background: `conic-gradient(${parts.join(', ')})` }} role="img" aria-label={`${title}: ${SHARE_NAMES.map((n) => `${n.replace(' (Ernährung)', '')} ${share[n]} %`).join(', ')}`} />
      <figcaption>
        <b>{title}</b>
        <ul>{SHARE_NAMES.map((n) => <li key={n}><i style={{ background: COLORS[n] }} />{n.replace(' (Ernährung)', '')} {share[n]} %</li>)}</ul>
      </figcaption>
    </figure>
  );
}

function BandForm({ bands, onSaved }) {
  const start = Object.fromEntries(BAND_ORDER.map((p) => {
    const b = bandOf(bands, p) || {};
    return [p, { low: b.low ?? '', high: b.high ?? '', share: b.share ?? '' }];
  }));
  const [form, setForm] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(!bands.length);
  const set = (p, key, value) => setForm((f) => ({ ...f, [p]: { ...f[p], [key]: value } }));

  async function save(e) {
    e.preventDefault();
    const rows = BAND_ORDER.map((parameter) => ({
      parameter,
      low: parse(String(form[parameter].low)),
      high: parse(String(form[parameter].high)),
      share: parse(String(form[parameter].share)),
    }));
    if (rows.some((r) => [r.low, r.high, r.share].some((x) => Number.isNaN(x)))) return setError('Bitte nur Zahlen eintragen.');
    setBusy(true);
    setError('');
    try {
      onSaved(await put('/api/nutrition/bands', { bands: rows }));
      setOpen(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!open) return <button type="button" className="btn" onClick={() => setOpen(true)}>Bandbreite und Soll-Aufteilung</button>;
  return (
    <form className="band-form" onSubmit={save}>
      <h3>Eigene Bandbreite und Soll-Aufteilung</h3>
      <p className="small muted">Die Zahlen setzt du selbst. Das Portal empfiehlt keine. Leer lassen heisst: kein Bereich.</p>
      {BAND_ORDER.map((p) => (
        <fieldset key={p}>
          <legend>{p.replace(' (Ernährung)', '')}</legend>
          <label className="field"><span>von</span><input className="input" inputMode="decimal" value={form[p].low} onChange={(e) => set(p, 'low', e.target.value)} /></label>
          <label className="field"><span>bis</span><input className="input" inputMode="decimal" value={form[p].high} onChange={(e) => set(p, 'high', e.target.value)} /></label>
          {p !== 'Energie (Ernährung)' && <label className="field"><span>Soll %</span><input className="input" inputMode="decimal" value={form[p].share} onChange={(e) => set(p, 'share', e.target.value)} /></label>}
        </fieldset>
      ))}
      {error && <div className="alert" role="alert">{error}</div>}
      <div className="row">
        <button className="btn primary" disabled={busy}>Speichern</button>
        <button type="button" className="btn" onClick={() => setOpen(false)}>Abbrechen</button>
      </div>
    </form>
  );
}

// ---- Ernährung: alle Nährwerte eines Tages. ----
export function Ernaehrung() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [day, setDay] = useState('');

  useEffect(() => {
    api('/api/nutrition').then((d) => { setData(d); setDay(d.days.at(-1)?.day || ''); }).catch((e) => setError(e.message));
  }, []);

  if (error) return <Card title="Ernährung" icon={<Utensils size={16} />} wide><div className="alert" role="alert">Fehler: {error}</div></Card>;
  if (!data) return <Card title="Ernährung" icon={<Utensils size={16} />} wide><p className="muted">Lade …</p></Card>;

  const { days, names, bands = [], lose } = data;
  if (!days.length) {
    return (
      <>
        <Card title="Ernährung" icon={<Utensils size={16} />} wide>
          <p className="muted">Noch keine Nährwerte. Sie kommen aus einer Ernährungs-App wie Yazio über den Import von <a className="link" href="#hinzufuegen/apple">Apple Health</a>.</p>
          <BandForm bands={bands} onSaved={setData} />
        </Card>
        {lose && <LoseCoach data={data} onSaved={setData} />}
      </>
    );
  }

  const first = days[0].day;
  const last = days.at(-1).day;
  const { prev, next } = neighbours(days, day);
  const values = days.find((d) => d.day === day)?.values;
  const means = names.map(({ name, label, unit }) => {
    const avg = averageBefore(days, day, name);
    const list = valuesBefore(days, day, name);
    return avg != null && [label, `${num(list.reduce((a, b) => a + b, 0))} ÷ ${list.length} = ${num(avg)} ${unit}`];
  }).filter(Boolean);
  const ist = plateOf(values);
  const soll = SHARE_NAMES.every((n) => bandOf(bands, n)?.share != null) ? Object.fromEntries(SHARE_NAMES.map((n) => [n, bandOf(bands, n).share])) : null;
  const ratio = ratioOk(ist?.share, soll);
  const protein = bandOf(bands, 'Eiweiss (Ernährung)');
  const proteinValue = values?.['Eiweiss (Ernährung)'];

  return (
    <>
      <Card title="Ernährung" icon={<Utensils size={16} />} wide>
        <div className="food-day">
          <button type="button" className="icon-btn plain" aria-label="Vorheriger Tag mit Einträgen" disabled={!prev} onClick={() => setDay(prev)}><ChevronLeft size={20} /></button>
          <input type="date" aria-label="Tag" value={day} min={first} max={last} onChange={(e) => { if (e.target.value) setDay(e.target.value); }} />
          <button type="button" className="icon-btn plain" aria-label="Nächster Tag mit Einträgen" disabled={!next} onClick={() => setDay(next)}><ChevronRight size={20} /></button>
        </div>
        {lose && (
          <div className="lose-note">
            <p><b>Abnehmziel.</b> {protein?.low != null && proteinValue != null
              ? (proteinValue >= protein.low ? `Eiweiss an diesem Tag: genug, ${num(proteinValue)} g.` : `Eiweiss an diesem Tag: unter der Untergrenze, ${num(proteinValue)} g.`)
              : 'Für Eiweiss fehlt noch eine Untergrenze oder ein Tageswert.'}</p>
            {ratio != null && <p>{ratio ? 'Fett und Kohlenhydrate liegen im Soll-Verhältnis.' : 'Die Aufteilung weicht vom Soll ab.'} <Formel id="teller-anteil" values={SHARE_NAMES.map((n) => [n.replace(' (Ernährung)', ''), `${ist.share[n]} % Ist, ${soll[n]} % Soll`])} calc={`höchstens ${SHARE_SLACK} Prozentpunkte Abstand`} /></p>}
          </div>
        )}
        {lose && (
          <div className="plates">
            <Plate title="Ist" share={ist?.share} />
            {soll ? <Plate title="Soll" share={soll} /> : <p className="muted">Für den Soll-Teller fehlt die eigene Aufteilung von Eiweiss, Fett und Kohlenhydraten.</p>}
          </div>
        )}
        {values ? (
          <div className="food-scroll">
          <table className="food" aria-live="polite">
            <thead><tr><th>Nährwert</th><th>Tag</th><th>Ø 30 Tage davor</th><th>Bandbreite</th></tr></thead>
            <tbody>
              {names.map(({ name, label, unit }) => {
                const avg = averageBefore(days, day, name);
                const band = bandOf(bands, name);
                const place = bandPlace(values[name], band?.low, band?.high);
                return (
                  <tr key={name}>
                    <th scope="row">{label}</th>
                    <td>{values[name] == null ? '–' : <><b>{num(values[name])}</b> {unit}</>}</td>
                    <td className="muted">{avg == null ? '–' : `${num(avg)} ${unit}`}</td>
                    <td className="muted">{place ? bandText(place) : '–'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        ) : <p className="muted" aria-live="polite">Für diesen Tag ist nichts eingetragen.</p>}
        <p className="small muted">{day === last ? 'Der neueste Tag ist beim Import oft noch nicht zu Ende. ' : ''}Gezählt wird nur, was in der Ernährungs-App eingetragen ist. Durchschnitt: <Formel id="ernaehrung-schnitt" values={means} /></p>
        <BandForm key={JSON.stringify(bands)} bands={bands} onSaved={setData} />
        <p className="small muted">Stand {fmtDate(day)}</p>
      </Card>
      {lose && <LoseCoach data={data} onSaved={setData} />}
    </>
  );
}
