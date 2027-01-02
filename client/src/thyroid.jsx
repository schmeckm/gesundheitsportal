import { ThyroidHistory } from './ThyroidHistory.jsx';
import React, { useEffect, useMemo, useState } from 'react';
import { Line } from 'react-chartjs-2';
import { TestTubes, Plus, Trash2 } from 'lucide-react';
import { api, post, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import { LoeschDialog } from './cards-b.jsx';
import { Sheet } from './add.jsx';
import { SchilddruesenForm } from './thyroid-form.jsx';
import './thyroid.css';
import { themed } from './theme.js';
import { Formel } from './formula.jsx';

const KINDS = [['tsh', 'TSH'], ['ft3', 'fT3'], ['ft4', 'fT4']];
const num = (v) => Number(v).toLocaleString('de-CH', { maximumFractionDigits: 3 });
const idx = (v) => Number(v).toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (l) => `${l} %`.replace('-', '−');
const show = (v) => `${v.wert == null ? v.text : num(v.wert)}${v.einheit ? ` ${v.einheit}` : ''}`;
const toMs = (day) => Date.parse(`${day}T00:00:00Z`);

const refText = (v) => bounds(v) + (v.ref_source ? ` (${v.ref_source})` : '');
function bounds(v) {
  if (v.ref_low != null && v.ref_high != null) return `Referenz ${num(v.ref_low)} bis ${num(v.ref_high)}`;
  if (v.ref_low != null) return `Referenz ab ${num(v.ref_low)}`;
  if (v.ref_high != null) return `Referenz bis ${num(v.ref_high)}`;
  return 'kein Referenzbereich';
}

// Wort und Zeichen stehen immer dabei, damit die Bewertung nicht nur an der Farbe hängt
const RATE = { gut: ['gut', '✓'], grenzwertig: ['rand', '!'], auffällig: ['aus', ''] };
function Urteil({ u, none = false }) {
  if (!u) return none ? <span className="thy-rate">ohne Bewertung</span> : null;
  const [tone, sign] = RATE[u.stufe];
  return <span className={`thy-rate ${tone}`}><span aria-hidden="true">{sign || (u.richtung === 'zu hoch' ? '↑' : '↓')}</span> {u.stufe}{u.richtung ? `, ${u.richtung}` : ''}</span>;
}

// Der Balken zeigt links und rechts vom Referenzbereich noch je einen Viertelbereich
function Lage({ v, name }) {
  if (v.lage == null) return null;
  const at = (Math.min(125, Math.max(-25, v.lage)) + 25) / 1.5;
  return (
    <>
      <div className="thy-bar" aria-hidden="true"><i style={{ left: `${at}%` }} /></div>
      <div className="thy-head small"><span>Lage im Referenzbereich: <b>{pct(v.lage)}</b></span>
        <Formel id="ft-lage" name={name} values={[[name, show(v)], ['Unterer Referenzwert', num(v.ref_low)], ['Oberer Referenzwert', num(v.ref_high)]]}
          calc={`(${num(v.wert)} − ${num(v.ref_low)}) ÷ (${num(v.ref_high)} − ${num(v.ref_low)}) × 100 = ${pct(v.lage)}`} /></div>
    </>
  );
}

// lines: [{ label, color, shape, points: [{ x, y }] }]. Die beiden Grenzen erscheinen als graue Striche.
function Chart({ lines, low, high, format, label }) {
  const { data, options } = useMemo(() => {
    const xs = lines.flatMap((l) => l.points.map((p) => p.x));
    const lo = Math.min(...xs);
    const hi = Math.max(...xs);
    const pad = Math.max((hi - lo) * 0.04, 5 * 86400000);
    const min = lo - pad;
    const max = hi + pad;
    const edge = (y) => ({ data: [{ x: min, y }, { x: max, y }], borderColor: themed('ref'), borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, pointHitRadius: 0 });
    return {
      data: {
        datasets: [
          ...lines.map((l) => ({ label: l.label, data: l.points, borderColor: themed(l.color), backgroundColor: themed(l.color), borderWidth: 2, pointStyle: l.shape || 'circle', pointRadius: 4, pointHitRadius: 14 })),
          edge(low), edge(high),
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        scales: {
          x: { type: 'linear', min, max, afterBuildTicks: (axis) => { axis.ticks = [0.1, 0.3, 0.5, 0.7, 0.9].map((f) => ({ value: min + f * (max - min) })); }, ticks: { color: themed('muted'), maxRotation: 0, autoSkip: false, font: { size: 11 }, callback: (ms) => { const [y, m] = new Date(ms).toISOString().split('-'); return `${m}/${y.slice(2)}`; } }, grid: { color: themed('grid') } },
          y: { ticks: { color: themed('muted'), maxTicksLimit: 5, font: { size: 11 } }, grid: { color: themed('grid') } },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            displayColors: false, filter: (i) => i.datasetIndex < lines.length,
            callbacks: { title: (i) => (i.length ? fmtDate(new Date(i[0].parsed.x).toISOString()) : ''), label: (i) => `${i.dataset.label}: ${format(i.parsed.y)}` },
          },
        },
      },
    };
  }, [lines, low, high]);
  return <div className="trend-chart"><Line data={data} options={options} role="img" aria-label={label} /></div>;
}

const FT3 = 'slate';
const FT4 = 'indigo';

// ---- Schilddrüse: letzte Werte mit Lage im Referenzbereich, darunter der Jostel-TSH-Index ----
export function Schilddruese({ refreshKey, onChange }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(false);
  const [saved, setSaved] = useState('');
  const [ask, setAsk] = useState(null);
  useEffect(() => { api('/api/thyroid').then((r) => { setD(r); setError(''); }).catch((e) => setError(e.message)); }, [refreshKey]);

  const tage = d?.tage || [];
  const { withIndex, indexLines, lageLines } = useMemo(() => {
    const all = [...(d?.tage || [])].reverse();
    const points = (get) => all.filter((t) => get(t) != null).map((t) => ({ x: toMs(t.day), y: get(t) }));
    return {
      withIndex: (d?.tage || []).filter((t) => t.index != null),
      indexLines: [{ label: 'Index', color: 'slate', points: points((t) => t.index) }],
      lageLines: [
        { label: 'fT3', color: FT3, shape: 'rect', points: points((t) => t.lage.ft3) },
        { label: 'fT4', color: FT4, points: points((t) => t.lage.ft4) },
      ].filter((l) => l.points.length),
    };
  }, [d]);
  const pair = tage.find((t) => t.abstand != null);
  const last = withIndex[0];
  const skipped = tage.filter((t) => t.index == null);
  // Jeder Wert vom letzten Tag, an dem er gemessen wurde
  const latest = KINDS.map(([k, name]) => ({ k, name, t: tage.find((t) => t[k].length) }));

  return (
    <Card title="Schilddrüse" icon={<TestTubes size={16} />} wide>
      {error && <div className="alert" role="alert">Fehler: {error}</div>}
      <div className="thy-top">
        <p className="small muted hint">Werte aus deinen eingelesenen Befunden, dazu was du von Hand einträgst.</p>
        <button type="button" className="btn" onClick={() => { setSaved(''); setForm(true); }}><Plus size={16} /> Werte eintragen</button>
      </div>
      <div role="status" className="small">{saved}</div>
      {d && !tage.length && <ThyroidHistory refreshKey={refreshKey} />}
      {d && !tage.length && <p className="muted">Noch keine Werte für TSH, fT3 oder fT4</p>}

      {tage.length > 0 && (
        <>
          <div className="thy-values">
            {latest.map(({ k, name, t }) => (
              <div key={k} className="thy-value">
                <h3>{name}</h3>
                {!t && <p className="muted small">Noch kein Wert</p>}
                {t?.[k].map((v, i) => (
                  <div key={i}>
                    <div className="thy-head"><span className="thy-num">{show(v)}</span> <Urteil u={v.urteil} none /></div>
                    <div className="small muted">{fmtDate(t.day)} · {refText(v)}</div>
                    <Lage v={v} name={name} />
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="thy-legend small">
            <span><Urteil u={{ stufe: 'gut' }} /> im Referenzbereich</span>
            <span><Urteil u={{ stufe: 'grenzwertig' }} /> noch im Bereich, aber in den äussersten 10 %</span>
            <span><span className="thy-rate aus">auffällig</span> ausserhalb, zu tief oder zu hoch</span>
            <Formel id="bewertung" />
          </div>
          <p className="small muted hint">Die Bewertung richtet sich nur nach dem Referenzbereich des jeweiligen Befunds. Die 10 % hat das Portal festgelegt, sie sind keine medizinische Grenze. Was ein Wert für dich bedeutet, klärst du ärztlich.</p>
          <ThyroidHistory refreshKey={refreshKey} />
          {pair && (
            <p className="hint">Am {fmtDate(pair.day)} liegt fT3 bei <b>{pct(pair.lage.ft3)}</b> und fT4 bei <b>{pct(pair.lage.ft4)}</b>, das sind <b>{pair.abstand} {pair.abstand === 1 ? 'Prozentpunkt' : 'Prozentpunkte'}</b> Abstand.{' '}
              <Formel id="ft-abstand" values={[['Lage fT3', pct(pair.lage.ft3)], ['Lage fT4', pct(pair.lage.ft4)]]} calc={`| ${pct(pair.lage.ft3)} − ${pair.lage.ft4 < 0 ? `(${pct(pair.lage.ft4)})` : pct(pair.lage.ft4)} | = ${pair.abstand} ${pair.abstand === 1 ? 'Prozentpunkt' : 'Prozentpunkte'}`} /></p>
          )}
          {pair?.abstand > 5 && (
            <p className="small muted hint">Die Patientenseite lavida-loca.de nennt mehr als 5 Prozentpunkte Abstand auffällig. Das ist nicht medizinisch belegt, deshalb bewertet das Portal den Abstand nicht.</p>
          )}
          {lageLines.some((l) => l.points.length > 1) && (
            <>
              <div className="trend-legend small muted">
                {lageLines.map((l) => <span key={l.label}><i className={l.shape === 'rect' ? 'key-square' : 'key-dot'} style={{ background: `var(--${l.color})` }} /> {l.label}, Lage in %</span>)}
              </div>
              <Chart lines={lageLines} low={0} high={100} format={pct} label="Verlauf der Lage von fT3 und fT4 im Referenzbereich" />
            </>
          )}
          <p className="small muted hint">0 % ist der untere Referenzwert des jeweiligen Befunds, 100 % der obere.</p>

          <h3 className="thy-title">Jostel-TSH-Index</h3>
          {last ? (
            <>
              <div className="thy-head"><b className="thy-num">{idx(last.index)}</b> <Urteil u={last.index_urteil} />
                <Formel id="jostel-index" values={[['Datum', fmtDate(last.day)], ['TSH', `${num(last.tsh_wert)} mU/l`], ['fT4', `${num(last.ft4_wert)} pmol/l${last.ft4_original ? ` (Befund: ${last.ft4_original})` : ''}`]]}
                  calc={`ln(${num(last.tsh_wert)}) + 0.1345 × ${num(last.ft4_wert)} = ${idx(last.index)}`} /></div>
              <div className="small muted">{fmtDate(last.day)} · Vergleichsbereich {idx(d.bereich.low)} bis {idx(d.bereich.high)}</div>
              <p className="small thy-caveat"><b>Nur eingeschränkt gültig bei einer Schilddrüsenerkrankung.</b> Der Vergleichsbereich stammt von Personen ohne bekannte Schilddrüsen- oder Hypophysenerkrankung. Der Index ist eine Forschungskennzahl, keine Diagnose.</p>
              {last.ft4_original && <p className="small muted">fT4 umgerechnet: {last.ft4_original} sind {num(last.ft4_wert)} pmol/l</p>}
              {withIndex.length > 1 && <Chart lines={indexLines} low={d.bereich.low} high={d.bereich.high} format={idx} label={`Verlauf Jostel-TSH-Index, ${withIndex.length} Werte`} />}
            </>
          ) : <p className="muted">Noch nicht berechenbar. Nötig sind TSH und fT4 vom selben Tag. <Formel id="jostel-index" /></p>}
          <details className="corr-more">
            <summary>Alle Werte als Tabelle ({tage.length})</summary>
            <div className="table-wrap"><table className="thy-table">
              <thead><tr><th>Datum</th>{KINDS.map(([k, name]) => <th key={k}>{name}</th>)}<th>Abstand fT3/fT4</th><th>Index</th></tr></thead>
              <tbody>{tage.map((t) => (
                <tr key={t.day}>
                  <td>{fmtDate(t.day)}</td>
                  {KINDS.map(([k, name]) => (
                    <td key={k}>{t[k].length ? t[k].map((v, i) => (
                      <div key={i}>{show(v)}{v.lage != null && <span className="muted"> · {pct(v.lage)}</span>}
                        {v.manuell.length > 0 && <button type="button" className="icon-btn" title="Von Hand eingetragen, löschen" aria-label={`${name} ${show(v)} vom ${fmtDate(t.day)} löschen`} onClick={() => setAsk({ ids: v.manuell, text: `${name} ${show(v)} (${fmtDate(t.day)})` })}><Trash2 size={15} /></button>}
                        <div><Urteil u={v.urteil} none /></div>
                      </div>
                    )) : '–'}</td>
                  ))}
                  <td>{t.abstand == null ? '–' : `${t.abstand} Punkte`}</td>
                  <td>{t.index == null ? '–' : <>{idx(t.index)}<div><Urteil u={t.index_urteil} /></div></>}</td>
                </tr>
              ))}</tbody>
            </table></div>
          </details>
          {skipped.length > 0 && (
            <details className="corr-more">
              <summary>Index nicht berechnet ({skipped.length})</summary>
              {skipped.map((t) => <div key={t.day}>{fmtDate(t.day)}: {t.grund}</div>)}
            </details>
          )}
        </>
      )}

      {form && <Sheet onClose={() => setForm(false)}><SchilddruesenForm onDone={(text) => { setForm(false); setSaved(text); onChange(); }} /></Sheet>}
      {ask && (
        <LoeschDialog
          title="Diesen Wert löschen?"
          items={[{ id: 1, text: ask.text }]}
          note="Gelöscht wird nur dein Eintrag von Hand. Der alte Wert steht danach noch im Audit Trail."
          onConfirm={async () => { await post('/api/thyroid/delete', { ids: ask.ids }); onChange(); }}
          onClose={() => setAsk(null)}
        />
      )}
    </Card>
  );
}
