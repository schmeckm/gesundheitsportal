import React, { useEffect, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { api, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import { Formel } from './formula.jsx';
import './before-after.css';

const SPANS = [[30, '30 Tage'], [90, '3 Monate'], [180, '6 Monate'], [365, '1 Jahr']];
const num = (v) => v.toLocaleString('de-CH', { maximumFractionDigits: 4 });
const diffText = (v) => (v === 0 ? '±0' : `${v > 0 ? '+' : '−'}${num(Math.abs(v))}`);
// Einzelne Laborwerte wie der Basenüberschuss können negativ sein, dann in Klammern
const calcText = (after, before, { diff, unit }) => `${num(after)} − ${before < 0 ? `(${num(before)})` : num(before)} = ${diffText(diff)} ${unit}`;
const range = ([from, to]) => `${fmtDate(from)} bis ${fmtDate(to)}`;
const pointText = (p, unit) => `${p.sign ? `${p.sign} ` : ''}${p.value == null ? p.text : num(p.value)}${p.value != null && unit ? ` ${unit}` : ''}`;
const localDay = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toLocaleDateString('sv-SE');
};

function Zeiten({ before, after }) {
  return <p className="small muted ba-range"><span><b>Davor</b> {range(before)}</span> <span><b>Danach</b> {range(after)}</span></p>;
}

function Zeile({ name, before, after, diff, children }) {
  return (
    <tr>
      <th scope="row">{name}</th>
      <td data-label="Davor">{before}</td>
      <td data-label="Danach">{after}</td>
      <td data-label="Unterschied"><div>{diff && <b>{diff}</b>}{children}</div></td>
    </tr>
  );
}

function Tabelle({ children }) {
  return (
    <table className="ba-table">
      <thead><tr><th scope="col">Wert</th><th scope="col">Davor</th><th scope="col">Danach</th><th scope="col">Unterschied</th></tr></thead>
      <tbody>{children}</tbody>
    </table>
  );
}

const Seite = ({ s, unit }) => <div>{s.mean != null && <>Ø {num(s.mean)} {unit}</>}<div className="muted small">{s.days} {s.days === 1 ? 'Tag' : 'Tage'} mit Daten</div></div>;

function Messungen({ side, unit }) {
  return (
    <div>
      {side.used.map((p, i) => (
        <div key={i}>{pointText(p, unit)}<div className="muted small">{fmtDate(p.day)}{p.out && ', ausserhalb Referenz'}{p.original && `, im Befund ${p.original}`}</div></div>
      ))}
      {side.more.length > 0 && (
        <details className="corr-more">
          <summary>{side.more.length === 1 ? '1 frühere Messung' : `${side.more.length} frühere Messungen`}</summary>
          {side.more.map((p, i) => <div key={i}>{fmtDate(p.day)}: {pointText(p, unit)}</div>)}
        </details>
      )}
    </div>
  );
}

function Ergebnis({ d }) {
  const { daily, labs } = d;
  return (
    <>
      <p className="rec-note">
        Ein Unterschied beweist keine Ursache: Jahreszeit, Krankheit, Training oder Zufall können genauso dahinterstecken. Bei wenigen Messungen sagt er wenig aus.
        Das ist keine ärztliche Beurteilung. Ändere deswegen keine Medikamente, sondern besprich es in der Arztpraxis.
      </p>

      <h3>Schlaf und Gewicht</h3>
      <Zeiten {...daily} />
      {daily.days < d.span && <p className="small muted">Seit dem gewählten Tag sind erst {daily.days} {daily.days === 1 ? 'Tag' : 'Tage'} vergangen. Damit beide Seiten gleich lang sind, zählen auch davor nur so viele.</p>}
      <Tabelle>
        {daily.values.map((v) => (
          <Zeile key={v.parameter} name={v.parameter} before={<Seite s={v.before} unit={v.unit} />} after={<Seite s={v.after} unit={v.unit} />} diff={v.diff != null && `${diffText(v.diff)} ${v.unit}`}>
            {v.diff != null && <div className="muted small">Einzelne Tage weichen üblicherweise um etwa {num(v.spread)} {v.unit} vom Durchschnitt ab</div>}
            {v.diff != null && <Formel id="vergleich-tageswerte" name={v.parameter} calc={calcText(v.after.mean, v.before.mean, v)}
              values={[['Durchschnitt davor', `${num(v.before.mean)} ${v.unit}, ${v.before.days} Tage`], ['Durchschnitt danach', `${num(v.after.mean)} ${v.unit}, ${v.after.days} Tage`], ['Übliche Abweichung', `${num(v.spread)} ${v.unit}`]]} />}
            {v.missing.map((m) => <div key={m} className="small">{m}</div>)}
          </Zeile>
        ))}
      </Tabelle>

      <h3>Laborwerte</h3>
      <Zeiten {...labs} />
      {labs.running && <p className="small muted">Der Zeitraum danach läuft noch, es können Messungen dazukommen.</p>}
      {labs.values.length > 0 ? (
        <>
          <p className="small muted">Verglichen wird die letzte Messung davor mit der letzten danach.</p>
          <Tabelle>
            {labs.values.map((v) => (
              <Zeile key={`${v.parameter}|${v.unit}`} name={v.parameter} before={<Messungen side={v.before} unit={v.unit} />} after={<Messungen side={v.after} unit={v.unit} />} diff={v.diff != null && `${diffText(v.diff)} ${v.unit}`}>
                {v.missing && <div className="small">{v.missing}</div>}
                {v.diff != null && <div><Formel id="vergleich-labor" name={v.parameter} calc={calcText(v.after.used[0].value, v.before.used[0].value, v)}
                  values={[['Davor', v.before.used[0]], ['Danach', v.after.used[0]]].map(([side, p]) => [`${side}, ${fmtDate(p.day)}`, pointText(p, v.unit) + (p.original ? ` (Befund: ${p.original})` : '')])} /></div>}
              </Zeile>
            ))}
          </Tabelle>
        </>
      ) : <p>Kein Laborwert wurde in beiden Zeiträumen gemessen. Ein längerer Zeitraum hilft vielleicht.</p>}
      {labs.one_sided.length > 0 && (
        <details className="corr-more">
          <summary>Nur auf einer Seite gemessen ({labs.one_sided.length})</summary>
          {labs.one_sided.map((v) => {
            const [p] = [...v.before.used, ...v.after.used];
            return <div key={`${v.parameter}|${v.unit}`}>{v.parameter}: {pointText(p, v.unit)} am {fmtDate(p.day)}. {v.missing}</div>;
          })}
        </details>
      )}
      {labs.outside > 0 && <p className="small muted">{labs.outside === 1 ? '1 weiterer Laborwert hat' : `${labs.outside} weitere Laborwerte haben`} in diesen Zeiträumen keine Messung.</p>}
    </>
  );
}

// ---- Vorher und nachher: Schlaf, Gewicht und Laborwerte rund um einen gewählten Tag ----
export function VorherNachher({ refreshKey }) {
  const [day, setDay] = useState('');
  const [span, setSpan] = useState(90);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const ready = day >= '1900'; // beim Tippen entstehen kurz Jahre wie 0002

  useEffect(() => {
    setError('');
    if (!ready) { setData(null); return undefined; }
    let current = true; // eine langsame ältere Antwort überschreibt die neue nicht
    api(`/api/before-after?day=${day}&days=${span}`)
      .then((d) => current && setData(d))
      .catch((e) => { if (current) { setData(null); setError(e.message); } });
    return () => { current = false; };
  }, [day, span, ready, refreshKey]);

  return (
    <Card title="Vorher und nachher" icon={<ArrowLeftRight size={16} />} wide>
      <div className="row ba-choice">
        <label className="field">Tag der Umstellung
          <input className="input" type="date" value={day} min="1900-01-01" max={localDay(-1)} onChange={(e) => setDay(e.target.value)} />
        </label>
        <label className="field">Zeitraum je Seite
          <select value={span} onChange={(e) => setSpan(Number(e.target.value))}>
            {SPANS.map(([n, label]) => <option key={n} value={n}>{label}</option>)}
          </select>
        </label>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      {!ready && <p className="muted">Wähle einen Tag, zum Beispiel den Start eines Medikaments oder einer Ernährungsumstellung. Dann siehst du Schlaf, Gewicht und Laborwerte davor und danach.</p>}
      {data && <Ergebnis d={data} />}
    </Card>
  );
}
