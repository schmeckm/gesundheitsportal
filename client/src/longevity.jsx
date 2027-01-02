import React, { useEffect, useMemo, useState } from 'react';
import { Line } from 'react-chartjs-2';
import { Hourglass } from 'lucide-react';
import { api, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import { Profil } from './profile.jsx';
import { Sheet } from './add.jsx';
import { Formel } from './formula.jsx';
import { themed } from './theme.js';
import './thyroid.css';
import './longevity.css';

const year1 = (v) => Number(v).toLocaleString('de-CH', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const years = (n) => `${n} ${n === 1 ? 'Jahr' : 'Jahre'}`;
const toMs = (day) => Date.parse(`${day}T00:00:00Z`);

function gapText(t) {
  const n = Math.round(Math.abs(t.abstand));
  return n === 0 ? 'etwa so viel wie dein Alter' : `rund ${years(n)} ${t.abstand < 0 ? 'unter' : 'über'} deinem Alter`;
}

const num = (v) => Number(v).toLocaleString('de-CH', { maximumFractionDigits: 4, useGrouping: false });

// Dieselbe Rechnung wie in der Formel, mit den eigenen Zahlen
function calcText(t, { formel: F, marker }) {
  const value = Object.fromEntries(t.werte.map((w) => [w.key, w.value]));
  const terms = marker.map((m) => `${m.weight < 0 ? '−' : '+'} ${Math.abs(m.weight)} × ${m.log ? `ln(${num(value[m.key])})` : num(value[m.key])}`);
  const sum = String(t.summe).replace('-', '−');
  return [`S = −${Math.abs(F.intercept)}`, `+ ${F.age} × ${t.alter_genau}`, ...terms, `= ${sum}`, '',
    `${F.offset} + (ln(${F.scale} × ${F.rate} ÷ ${F.gamma}) ${t.summe < 0 ? '−' : '+'} ${Math.abs(t.summe)}) ÷ ${F.divisor} = ${year1(t.bio)} Jahre`].join('\n');
}
const inserted = (t) => [['Blutentnahme', fmtDate(t.day)], ['Alter', `${t.alter_genau} Jahre`], ...t.werte.map((w) => [w.name, `${num(w.value)} ${w.unit}${w.original ? ` (Befund: ${w.original})` : ''}`])];

// Durchgezogen das biologische Alter, gestrichelt das tatsächliche
function Verlauf({ points }) {
  const { data, options } = useMemo(() => {
    const xs = points.map((t) => toMs(t.day));
    const pad = Math.max((xs.at(-1) - xs[0]) * 0.04, 5 * 86400000);
    const min = xs[0] - pad;
    const max = xs.at(-1) + pad;
    const line = (key) => points.map((t, i) => ({ x: xs[i], y: t[key] }));
    return {
      data: {
        datasets: [
          { label: 'Vergleichswert (Forschung)', data: line('bio'), borderColor: themed('indigo'), backgroundColor: themed('indigo'), borderWidth: 2, pointRadius: 4, pointHitRadius: 14 },
          { label: 'Dein Alter', data: line('alter'), borderColor: themed('ref'), backgroundColor: themed('ref'), borderDash: [5, 4], borderWidth: 2, pointRadius: 0, pointHitRadius: 14 },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
        scales: {
          x: { type: 'linear', min, max, afterBuildTicks: (axis) => { axis.ticks = [0.1, 0.3, 0.5, 0.7, 0.9].map((f) => ({ value: min + f * (max - min) })); }, ticks: { color: themed('muted'), maxRotation: 0, autoSkip: false, font: { size: 11 }, callback: (ms) => { const [y, m] = new Date(ms).toISOString().split('-'); return `${m}/${y.slice(2)}`; } }, grid: { color: themed('grid') } },
          y: { grace: '10%', ticks: { color: themed('muted'), maxTicksLimit: 5, precision: 0, font: { size: 11 } }, grid: { color: themed('grid') } },
        },
        plugins: {
          legend: { display: false },
          tooltip: { displayColors: false, callbacks: { title: (i) => (i.length ? fmtDate(new Date(i[0].parsed.x).toISOString()) : ''), label: (i) => `${i.dataset.label}: ${year1(i.parsed.y)} Jahre` } },
        },
      },
    };
  }, [points]);
  return (
    <>
      <div className="trend-legend small muted">
        <span><i className="key-dot" style={{ background: 'var(--indigo)' }} /> Vergleichswert (Forschung)</span>
        <span><i className="key-line" /> Dein Alter</span>
      </div>
      <div className="trend-chart"><Line data={data} options={options} role="img" aria-label={`Verlauf des biologischen Alters, ${points.length} Blutentnahmen`} /></div>
    </>
  );
}

// ---- Biologisches Alter nach PhenoAge: letzter Schätzwert, Verlauf und was für eine Berechnung noch fehlt ----
export function BiologischesAlter({ refreshKey, onChange }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState(false);
  useEffect(() => { api('/api/phenoage').then((r) => { setD(r); setError(''); }).catch((e) => setError(e.message)); }, [refreshKey]);

  const { points, last, open } = useMemo(() => {
    const done = (d?.tage || []).filter((t) => t.bio != null);
    return { points: [...done].reverse(), last: done[0], open: (d?.tage || []).filter((t) => t.fehlt.length) };
  }, [d]);
  const gap = d?.luecke;
  const complete = d?.tage.some((t) => !t.fehlt.length);
  const all = d?.marker.map((m) => m.name).join(', ');

  return (
    <Card title="Vergleichswert (Forschung)" icon={<Hourglass size={16} />} wide>
      {error && <div className="alert" role="alert">Fehler: {error}</div>}
      {!d && !error && <p className="muted">Lade …</p>}
      {d && (
        <>
          {last && (
            <>
              <div className="bio-head"><span className="bio-num">rund {years(Math.round(last.bio))}</span><span>{gapText(last)}</span> <Formel id="phenoage" values={inserted(last)} calc={calcText(last, d)} /></div>
              <div className="small muted">Blutentnahme vom {fmtDate(last.day)}, damals warst du {year1(last.alter)} Jahre alt</div>
            </>
          )}
          {!last && <p className="muted">Noch nicht berechenbar. <Formel id="phenoage" /></p>}
          {!d.geburtsdatum && (
            <div className="bio-gap">
              <h3>Dein Geburtsdatum fehlt</h3>
              <p>Die Formel braucht dein Alter am Tag der Blutentnahme.</p>
              <button type="button" className="btn primary" onClick={() => setProfile(true)}>Geburtsdatum eintragen</button>
            </div>
          )}
          {d.tage.some((t) => t.zu_jung) && !last && <p className="muted">Die Formel gilt erst ab {d.mindestalter} Jahren.</p>}

          <p className="small thy-caveat"><b>Grober Schätzwert, keine ärztliche Beurteilung.</b> Er beruht auf einer Studie mit vielen Erwachsenen in den USA und sagt für eine einzelne Person wenig Genaues. Aussagekräftiger als die Zahl ist der Verlauf über mehrere Blutentnahmen. Ein Infekt, eine Erkrankung oder ein anderes Labor können ihn deutlich verschieben.</p>

          {points.length > 1 && <Verlauf points={points} />}
          {points.length === 1 && <p className="small muted hint">Den Verlauf siehst du ab der zweiten vollständigen Blutentnahme.</p>}

          {(gap || !d.tage.length) && (
            <div className="bio-gap">
              <h3>Für den nächsten Bluttest</h3>
              {gap ? (
                <>
                  <p>{complete && 'Seit der letzten Berechnung: '}Am nächsten dran warst du am {fmtDate(gap.day)}. Es {gap.fehlt.length === 1 ? 'fehlte' : 'fehlten'}:</p>
                  <ul>{gap.fehlt.map((f) => <li key={f.key}><b>{f.name}</b>{f.grund !== 'nicht gemessen' && <span className="muted">: {f.grund}</span>}</li>)}</ul>
                </>
              ) : <p>Noch keiner der neun nötigen Werte ist erfasst.</p>}
              <p className="small muted">Nötig sind alle neun Werte aus derselben Blutentnahme: {all}. Glukose am besten nüchtern. Frag beim CRP nach dem empfindlichen hs-CRP, sonst steht oft nur «&lt;&nbsp;5» im Befund.</p>
              {gap && <p className="small muted">Liegt der Befund vor und ein Wert ist nur nicht erfasst? <a className="link" href="#hinzufuegen/labor">Laborwert eintragen</a></p>}
            </div>
          )}

          <details className="corr-more">
            <summary>Welche Werte zählen?</summary>
            <div>
              Gerechnet wird nur, wenn alle neun Werte vom selben Tag stammen. Das Portal schätzt nichts und mischt keine Blutentnahmen.
              Andere Einheiten werden umgerechnet. Angaben wie «&lt;&nbsp;0,6» und verschiedene Ergebnisse vom selben Tag zählen nicht.
              Lymphozyten und RDW zählen nur als Prozentwert. Gibt es CRP und hs-CRP, geht hs-CRP vor.
              Diese Auswertung geht nicht an Akte fragen.
            </div>
          </details>
          {points.length > 1 && (
            <details className="corr-more">
              <summary>Alle Ergebnisse als Tabelle ({points.length})</summary>
              <div className="table-wrap"><table className="thy-table">
                <thead><tr><th>Datum</th><th>Vergleichswert</th><th>Dein Alter</th><th>Abstand</th></tr></thead>
                <tbody>{[...points].reverse().map((t) => <tr key={t.day}><td>{fmtDate(t.day)}</td><td>{year1(t.bio)}</td><td>{year1(t.alter)}</td><td>{t.abstand > 0 && '+'}{year1(t.abstand).replace('-', '−')}</td></tr>)}</tbody>
              </table></div>
            </details>
          )}
          {open.length > 0 && (
            <details className="corr-more">
              <summary>Nicht berechnet ({open.length})</summary>
              {open.map((t) => <div key={t.day}>{fmtDate(t.day)}: {t.fehlt.map((f) => (f.grund === 'nicht gemessen' ? f.name : `${f.name} (${f.grund})`)).join(', ')}</div>)}
            </details>
          )}
        </>
      )}
      {profile && <Sheet label="Profil" onClose={() => setProfile(false)}><Profil onSaved={onChange} /></Sheet>}
    </Card>
  );
}
