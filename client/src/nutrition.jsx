import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Utensils } from 'lucide-react';
import { api, put, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import { ACTIVITY, ageOn, averageBefore, bandPlace, bandText, ENERGY_GOALS, guidePlan, neighbours, plateOf, PROTEIN_GOALS, ratioOk, SHARE_NAMES, SHARE_SLACK, shareSum, valuesBefore, weightChoices } from './nutrition-day.js';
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

const todayHere = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
const de = (n) => n.toLocaleString('de-CH');

function GuideCalc({ choices, profile, onTake }) {
  const [weightId, setWeightId] = useState(choices[0]?.id || '');
  const [goalId, setGoalId] = useState('');
  const [activityId, setActivityId] = useState('');
  const [factorId, setFactorId] = useState('');
  const chosen = choices.find((c) => c.id === weightId) || choices[0];
  const goal = ENERGY_GOALS.find((g) => g.id === goalId);
  const activity = ACTIVITY.find((a) => a.id === activityId);
  const factor = PROTEIN_GOALS.find((g) => g.id === factorId);
  const age = ageOn(profile?.birth_date, todayHere());
  const plan = chosen && goal && activity && factor ? guidePlan({
    kg: chosen.kg, cm: profile?.height_cm, age, sex: profile?.sex, activity: activity.id, goal: goal.id, proteinFactor: factor.g,
  }) : null;
  if (!choices.length) return <p className="small muted">Für die Richtwerte fehlt noch ein Gewicht.</p>;
  const energy = plan && !plan.error ? plan.energy : null;
  const calc = energy && (energy.method === 'mifflin'
    ? `${de(chosen.kg)} kg, ${de(profile.height_cm)} cm, ${age} Jahre: Grundumsatz ${num(energy.bmr)} kcal, × ${de(energy.pal)} ${goal.kcal ? `${goal.kcal > 0 ? '+' : '−'} ${Math.abs(goal.kcal)}` : ''} = ${num(energy.target)} kcal, Bandbreite ${num(energy.low)} bis ${num(energy.high)} kcal`
    : `${de(chosen.kg)} × ${energy.kcalKg}${goal.kcal ? ` ${goal.kcal > 0 ? '+' : '−'} ${Math.abs(goal.kcal)}` : ''} = ${num(energy.target)} kcal, Bandbreite ${num(energy.low)} bis ${num(energy.high)} kcal`);
  return (
    <div className="protein-calc">
      <p className="small muted">Ziel, Alltagsbewegung und Eiweiss-Faktor wählst du selbst. Daraus entstehen Bandbreiten und die Soll-Aufteilung.</p>
      <div className="row">
        <label className="field"><span>Gewicht</span>
          <select className="input" value={chosen.id} onChange={(e) => setWeightId(e.target.value)}>
            {choices.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
        <label className="field"><span>Ziel</span>
          <select className="input" value={goalId} onChange={(e) => setGoalId(e.target.value)}>
            <option value="">Bitte wählen</option>
            {ENERGY_GOALS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
          </select>
        </label>
        <label className="field"><span>Alltagsbewegung</span>
          <select className="input" value={activityId} onChange={(e) => setActivityId(e.target.value)}>
            <option value="">Bitte wählen</option>
            {ACTIVITY.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
        </label>
        <label className="field"><span>Eiweiss-Faktor</span>
          <select className="input" value={factorId} onChange={(e) => setFactorId(e.target.value)}>
            <option value="">Bitte wählen</option>
            {PROTEIN_GOALS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
          </select>
        </label>
      </div>
      {plan?.fallback && <p className="small">Grösse, Alter oder Geschlecht fehlen im Profil. Deshalb gilt die Gewichts-Faustformel. Das Ausfüllen des Profils macht die Schätzung genauer.</p>}
      {plan?.error && <p className="small">{plan.error}</p>}
      {plan && !plan.error && (
        <>
          <p>Vorschlag: Energie <b>{num(plan.bands['Energie (Ernährung)'].low)}–{num(plan.bands['Energie (Ernährung)'].high)} kcal</b>,
            Eiweiss <b>{num(plan.bands['Eiweiss (Ernährung)'].low)}–{num(plan.bands['Eiweiss (Ernährung)'].high)} g</b>,
            Fett <b>{num(plan.bands['Fett (Ernährung)'].low)}–{num(plan.bands['Fett (Ernährung)'].high)} g</b>,
            Kohlenhydrate <b>{num(plan.bands['Kohlenhydrate (Ernährung)'].low)}–{num(plan.bands['Kohlenhydrate (Ernährung)'].high)} g</b>,
            Soll {plan.share['Eiweiss (Ernährung)']} % Eiweiss, {plan.share['Fett (Ernährung)']} % Fett, {plan.share['Kohlenhydrate (Ernährung)']} % Kohlenhydrate
            {' '}<Formel id="eiweiss-gewicht" values={[['Gewicht', `${de(chosen.kg)} kg`], ['Faktor', `${de(factor.g)}–${de(plan.proteinHighFactor)} g/kg`]]} calc={`${de(chosen.kg)} × ${de(factor.g)} = ${num(plan.bands['Eiweiss (Ernährung)'].low)} g, ${de(chosen.kg)} × ${de(plan.proteinHighFactor)} = ${num(plan.bands['Eiweiss (Ernährung)'].high)} g`} />
            {' '}<Formel id="richtwerte-ernaehrung" values={[
              ['Gewicht', `${de(chosen.kg)} kg`],
              ['Ziel', goal.label],
              ['Alltagsbewegung', activity.label],
              ['Energie', `${num(energy.target)} kcal`],
              ...(energy.method === 'mifflin' ? [['Grundumsatz', `${num(energy.bmr)} kcal`], ['Grösse', `${de(profile.height_cm)} cm`], ['Alter', `${age} Jahre`], ['Geschlecht', profile.sex]] : [['Faustformel', `${energy.kcalKg} kcal je kg`]]),
            ]} calc={calc} />
            {' '}<button type="button" className="btn" onClick={() => onTake(plan)}>Richtwerte übernehmen</button></p>
        </>
      )}
    </div>
  );
}

function BandLauf({ days, bands, onDay }) {
  const set = bands.filter((b) => b.low != null || b.high != null);
  if (!set.length || !days.length) return null;
  const shown = days.slice(-30);
  return (
    <div className="band-lauf">
      <p className="small muted">Bandbreite der letzten Tage mit Eintrag. Ein Punkt öffnet den Tag.</p>
      <div className="band-lauf-tage">
        {shown.map((d) => {
          const places = set.map((b) => bandPlace(d.values[b.parameter], b.low, b.high)).filter(Boolean);
          const out = places.some((p) => p !== 'in');
          const text = set.map((b) => {
            const place = bandPlace(d.values[b.parameter], b.low, b.high);
            return place ? `${b.parameter.replace(' (Ernährung)', '')} ${bandText(place)}` : null;
          }).filter(Boolean).join(', ');
          return <button key={d.day} type="button" className={`band-tag${out ? ' out' : places.length ? ' in' : ''}`} title={`${fmtDate(d.day)}: ${text || 'kein Wert'}`} aria-label={`${fmtDate(d.day)}: ${text || 'kein Wert'}`} onClick={() => onDay(d.day)} />;
        })}
      </div>
      <p className="small"><a className="link" href="#akte/zeitachse">Auf der Zeitachse ansehen</a></p>
    </div>
  );
}

function BandForm({ bands, choices, profile, onSaved }) {
  const start = Object.fromEntries(BAND_ORDER.map((p) => {
    const b = bandOf(bands, p) || {};
    return [p, { low: b.low ?? '', high: b.high ?? '', share: b.share ?? '' }];
  }));
  const [form, setForm] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(!bands.length);
  const set = (p, key, value) => setForm((f) => ({ ...f, [p]: { ...f[p], [key]: value } }));
  const tidy = (p) => setForm((f) => {
    const low = parse(String(f[p].low));
    const high = parse(String(f[p].high));
    if (low == null || high == null || Number.isNaN(low) || Number.isNaN(high) || low <= high) return f;
    return { ...f, [p]: { ...f[p], high: '' } };
  });
  const sum = shareSum(form);

  async function save(e) {
    e.preventDefault();
    const rows = BAND_ORDER.map((parameter) => ({
      parameter,
      low: parse(String(form[parameter].low)),
      high: parse(String(form[parameter].high)),
      share: parse(String(form[parameter].share)),
    }));
    if (rows.some((r) => [r.low, r.high, r.share].some((x) => Number.isNaN(x)))) return setError('Bitte nur Zahlen eintragen.');
    const swapped = rows.find((r) => r.low != null && r.high != null && r.low > r.high);
    if (swapped) return setError(`${swapped.parameter.replace(' (Ernährung)', '')}: die Untergrenze liegt über der Obergrenze.`);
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
      <p className="small muted">Die Felder kannst du selbst setzen oder die Richtwerte übernehmen. Leer lassen heisst: kein Bereich.</p>
      <GuideCalc choices={choices} profile={profile} onTake={(plan) => setForm((f) => Object.fromEntries(BAND_ORDER.map((p) => [p, {
        ...f[p],
        low: String(plan.bands[p].low),
        high: String(plan.bands[p].high),
        share: p === 'Energie (Ernährung)' ? f[p].share : String(plan.share[p]),
      }])))} />
      {BAND_ORDER.map((p) => (
        <fieldset key={p}>
          <legend>{p.replace(' (Ernährung)', '')}</legend>
          <label className="field"><span>von</span><input className="input" inputMode="decimal" value={form[p].low} onChange={(e) => set(p, 'low', e.target.value)} onBlur={() => tidy(p)} /></label>
          <label className="field"><span>bis</span><input className="input" inputMode="decimal" value={form[p].high} onChange={(e) => set(p, 'high', e.target.value)} onBlur={() => tidy(p)} /></label>
          {p !== 'Energie (Ernährung)' && <label className="field"><span>Soll %</span><input className="input" inputMode="decimal" value={form[p].share} onChange={(e) => set(p, 'share', e.target.value)} /></label>}
        </fieldset>
      ))}
      {sum != null && <p className="small share-sum">Summe: {sum} %</p>}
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

  const { days, names, bands = [], lose, weight, gewichtsziel, profile } = data;
  const choices = weightChoices({ weight, goal: gewichtsziel });
  if (!days.length) {
    return (
      <>
        <Card title="Ernährung" icon={<Utensils size={16} />} wide>
          <p className="muted">Noch keine Nährwerte. Sie kommen aus einer Ernährungs-App wie Yazio über den Import von <a className="link" href="#hinzufuegen/apple">Apple Health</a>.</p>
          <BandForm bands={bands} choices={choices} profile={profile} onSaved={setData} />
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
        <BandLauf days={days} bands={bands} onDay={setDay} />
        <BandForm key={JSON.stringify(bands)} bands={bands} choices={choices} profile={profile} onSaved={setData} />
        <p className="small muted">Stand {fmtDate(day)}</p>
      </Card>
      {lose && <LoseCoach data={data} onSaved={setData} />}
    </>
  );
}
