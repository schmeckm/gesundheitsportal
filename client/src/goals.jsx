import React, { useEffect, useState } from 'react';
import { ChevronRight, Plus, Target } from 'lucide-react';
import { api, put, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import { Sheet } from './add.jsx';
import { Formel } from './formula.jsx';
import './goals.css';

const num = (v) => v.toLocaleString('de-CH', { maximumFractionDigits: 1 });
const KINDS = {
  gewicht: { label: 'Gewicht', unit: 'kg', per: 'kg', hint: 'Zielgewicht in kg' },
  schritte: { label: 'Schritte', unit: 'Schritte', per: 'pro Tag', hint: 'Schritte pro Tag, mindestens' },
  schlaf: { label: 'Schlaf', unit: 'Std.', per: 'Std. pro Nacht', hint: 'Stunden pro Nacht, mindestens' },
  training: { label: 'Training', unit: 'min', per: 'min in 7 Tagen', hint: 'Trainingsminuten in 7 Tagen, mindestens' },
};
// Unter 18.5 gilt ein BMI bei Erwachsenen laut WHO als Untergewicht
const UNDERWEIGHT = 18.5;

function GoalFormel({ g }) {
  const { label, unit } = KINDS[g.metric];
  if (g.mode === 'way') {
    return <Formel id="ziel-gewicht" values={[[`Start am ${fmtDate(g.start_day)}`, `${num(g.start_value)} kg`], [`Gewicht am ${fmtDate(g.to)}`, `${num(g.now)} kg`], ['Ziel', `${num(g.target)} kg`]]}
      calc={`(${num(g.start_value)} − ${num(g.now)}) ÷ (${num(g.start_value)} − ${num(g.target)}) → ${g.percent} %`} />;
  }
  return <Formel id="ziel-tageswerte" name={label} values={[['Zeitraum', `${fmtDate(g.from)} bis ${fmtDate(g.to)}`], ['Tage mit Werten', String(g.days)], [g.mode === 'sum' ? 'Summe' : 'Durchschnitt', `${num(g.now)} ${unit}`], ['Ziel', `${num(g.target)} ${unit}`]]}
    calc={`${num(g.now)} ÷ ${num(g.target)} → ${g.percent} %`} />;
}

function state(g) {
  const { unit, per } = KINDS[g.metric];
  if (g.missing) return g.missing;
  if (g.reached) return `Erreicht: ${num(g.now)} ${per}`;
  if (g.mode !== 'way') return `${g.mode === 'mean' ? 'Ø ' : ''}${num(g.now)} von ${num(g.target)} ${per}`;
  return `${num(g.now)} kg, noch ${num(Math.abs(g.now - g.target))} ${unit}`;
}
const stand = (g) => (g.mode === 'way' ? `Stand ${fmtDate(g.to)}` : `7 Tage bis ${fmtDate(g.to)}`);

function Ziel({ g, onEdit }) {
  const { label, per } = KINDS[g.metric];
  return (
    <li>
      <button type="button" className="goal-row" onClick={onEdit} aria-label={`Ziel ${label} ändern`}>
        <span className="goal-text"><b>{label}</b><span className="muted small">Ziel {num(g.target)} {per}</span></span>
        <ChevronRight size={18} className="muted" aria-hidden="true" />
      </button>
      {g.percent != null && <div className="goal-bar"><progress value={g.percent} max={100} aria-label={`Fortschritt ${label}`} /><b>{g.percent} %</b></div>}
      <div>{state(g)}</div>
      {g.percent != null && <div className="goal-state"><span className="muted small">{stand(g)}</span><GoalFormel g={g} /></div>}
    </li>
  );
}

const parse = (s) => (/^\s*\d+([.,]\d+)?\s*$/.test(s) ? Number(s.replace(',', '.')) : null);

function ZielForm({ goal, free, weight, height, onSaved, onClose }) {
  const [metric, setMetric] = useState(goal?.metric || free[0]);
  const [target, setTarget] = useState(goal ? String(goal.target) : '');
  const [start, setStart] = useState(String(goal?.start_value ?? weight?.value ?? ''));
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isWeight = metric === 'gewicht';
  const bmi = isWeight && height && parse(target) ? parse(target) / (height / 100) ** 2 : null;

  async function run(call) {
    setBusy(true);
    setError('');
    try {
      onSaved(await call());
      onClose();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  const save = (e) => {
    e.preventDefault();
    run(() => put(`/api/goals/${metric}`, { target: parse(target), ...(isWeight && { start: parse(start) }) }));
  };

  return (
    <form className="goal-form" onSubmit={save}>
      <h3>{goal ? `Ziel ändern: ${KINDS[metric].label}` : 'Neues Ziel'}</h3>
      {!goal && (
        <label className="field"><span>Wofür?</span>
          <select className="input" value={metric} onChange={(e) => { setMetric(e.target.value); setTarget(''); setError(''); }}>
            {free.map((m) => <option key={m} value={m}>{KINDS[m].label}</option>)}
          </select></label>
      )}
      {isWeight && (
        <label className="field"><span>Startgewicht in kg{!goal && weight && ` (zuletzt am ${fmtDate(weight.day)})`}</span>
          <input className="input" inputMode="decimal" required value={start} onChange={(e) => setStart(e.target.value)} /></label>
      )}
      <label className="field"><span>{KINDS[metric].hint}</span>
        <input className="input" inputMode="decimal" required value={target} onChange={(e) => setTarget(e.target.value)} /></label>
      {bmi != null && bmi >= 8 && bmi < UNDERWEIGHT && <p className="small">Mit deiner Grösse wäre das ein BMI von {num(bmi)}. Unter {UNDERWEIGHT} gilt bei Erwachsenen als Untergewicht. Besprich so ein Ziel bitte in der Arztpraxis.</p>}
      {error && <div className="alert" role="alert">{error}</div>}
      <div className="row">
        <button className="btn primary" disabled={busy}>Speichern</button>
        {goal && (ask
          ? <button type="button" className="btn danger" disabled={busy} onClick={() => run(() => api(`/api/goals/${metric}`, { method: 'DELETE' }))}>Endgültig löschen</button>
          : <button type="button" className="btn" onClick={() => setAsk(true)}>Ziel löschen</button>)}
      </div>
    </form>
  );
}

function LoseStand({ lose }) {
  const p = lose.protein;
  const last = lose.last;
  return (
    <div className="lose-stand">
      <p><b>Abnehmziel.</b> {p?.enough == null
        ? 'Für Eiweiss fehlt noch eine Untergrenze oder ein Tageswert.'
        : p.enough
          ? `Eiweiss am ${fmtDate(p.day)}: genug, ${num(p.value)} g.`
          : `Eiweiss am ${fmtDate(p.day)}: unter der Untergrenze, ${num(p.value)} g.`}</p>
      {lose.plate?.ok != null && <p>{lose.plate.ok ? 'Fett und Kohlenhydrate liegen im Soll-Verhältnis.' : 'Die Aufteilung weicht vom Soll ab.'}</p>}
      {lose.status?.length > 0 && (
        <ul className="small">
          {lose.status.map((s) => (
            <li key={s.parameter}>{s.parameter.replace(' (Ernährung)', '')}: {s.place === 'in' ? 'in der Bandbreite' : s.place === 'under' ? 'unter der Bandbreite' : s.place === 'over' ? 'über der Bandbreite' : 'kein Tageswert'}{s.value != null && last ? `, ${num(s.value)} ${s.unit}` : ''}</li>
          ))}
        </ul>
      )}
      <p className="small"><a className="link" href="#werte/ernaehrung">Zur Ernährung</a></p>
    </div>
  );
}

// ---- Persönliche Ziele mit Fortschritt. Eines je Messgrösse, damit die Karte kurz bleibt ----
export function Ziele({ refreshKey }) {
  const [data, setData] = useState(null);
  const [edit, setEdit] = useState(null); // {} = neues Ziel
  const [error, setError] = useState('');
  useEffect(() => { api('/api/goals').then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message)); }, [refreshKey]);
  const goals = data?.goals || [];
  const free = Object.keys(KINDS).filter((m) => !goals.some((g) => g.metric === m));

  return (
    <Card title="Ziele" icon={<Target size={16} />} wide>
      {error && <div className="alert" role="alert">Fehler: {error}</div>}
      {!data && !error && <p className="muted">Lade …</p>}
      {data && !goals.length && <p className="muted">Noch kein Ziel. Möglich sind Gewicht, Schritte, Schlaf und Training.</p>}
      {goals.length > 0 && <ul className="goals">{goals.map((g) => <Ziel key={g.metric} g={g} onEdit={() => setEdit(g)} />)}</ul>}
      {data?.lose && <LoseStand lose={data.lose} />}
      {data && free.length > 0 && <button type="button" className="btn goal-add" onClick={() => setEdit({})}><Plus size={15} /> Ziel setzen</button>}
      {edit && <Sheet label="Ziel" onClose={() => setEdit(null)}><ZielForm goal={edit.metric ? edit : null} free={free} weight={data.weight} height={data.height} onSaved={setData} onClose={() => setEdit(null)} /></Sheet>}
    </Card>
  );
}
