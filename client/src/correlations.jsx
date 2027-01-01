import React, { useEffect, useState } from 'react';
import { GitCompareArrows } from 'lucide-react';
import { api, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import { Formel } from './formula.jsx';

const pair = (p) => `${p.a} und ${p.b}`;
const spanne = ([von, bis]) => `95-%-Bereich ${von.toFixed(2)} bis ${bis.toFixed(2)}`;
const tage = (n) => (n === 1 ? '1 Tag' : `${n} Tage`);

// ---- Zusammenhänge: Apple-Tageswerte untereinander, dazu Laborwerte gegen Apple ----
export function Zusammenhaenge() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/correlations').then(setData).catch((e) => setError(e.message));
  }, []);

  const d = data?.taeglich;
  const labor = data?.labor.filter((c) => c.korrelation != null) || [];
  const offen = new Map(); // Laborwerte mit zu wenigen Messungen
  for (const c of data?.labor || []) if (c.korrelation == null) offen.set(c.laborwert, Math.max(c.paare, offen.get(c.laborwert) || 0));

  return (
    <Card title="Zusammenhänge" icon={<GitCompareArrows size={16} />} wide>
      {error && <div className="alert" role="alert">Fehler: {error}</div>}
      <p className="small muted">Eine eingetragene Periode steht in der Akte. In diese Zusammenhänge fliesst sie noch nicht ein.</p>
      {d && !d.from && <p className="muted">Noch keine Apple-Daten. Nach dem Import erscheint hier, welche Werte zusammenhängen, zum Beispiel Schlaf und HRV.</p>}
      {d?.from && (
        <>
          <p className="small muted hint">
            Apple-Tageswerte vom {fmtDate(d.from)} bis {fmtDate(d.to)}, jeweils verglichen mit dem, was für dich in den Wochen rundherum üblich war.
            Ein Zusammenhang ist keine Ursache: Wochenende, Krankheit oder Stress können hinter beidem stecken.
          </p>
          {d.found.length ? (
            <ul className="corr">
              {d.found.map((f) => (
                <li key={pair(f)}>
                  <h3>{pair(f)}</h3>
                  <p>{f.text}</p>
                  {f.note && <p>{f.note}</p>}
                  <p className="muted small">{tage(f.days)} · Belastbarkeit {f.reliability} · Zusammenhang {f.strength} (r = {f.r.toFixed(2)}, {spanne(f.range)})</p>
                  <Formel id="zusammenhang" name={pair(f)} values={[['Gemeinsame Tage', f.days], ['Verglichen', f.lag ? 'mit dem Folgetag' : 'am gleichen Tag'], ['Geprüfte Vergleiche insgesamt', d.tests]]} calc={`r = ${f.r.toFixed(2)}\n${spanne(f.range)}`} />
                </li>
              ))}
            </ul>
          ) : <p>{d.none.length ? 'In deinen Tageswerten ist bisher kein belastbarer Zusammenhang zu erkennen.' : 'Noch zu wenige gemeinsame Tage für eine Aussage.'} <Formel id="zusammenhang" /></p>}
          {d.none.length > 0 && (
            <details className="corr-more">
              <summary>Kein Zusammenhang erkennbar ({d.none.length})</summary>
              {d.none.map((p) => <div key={pair(p)}>{pair(p)} · {tage(p.days)}</div>)}
            </details>
          )}
          {d.too_few.length > 0 && (
            <details className="corr-more">
              <summary>Noch zu wenige Tage, nötig sind {d.min_days} ({d.too_few.length})</summary>
              {d.too_few.map((p) => <div key={pair(p)}>{pair(p)} · {tage(p.days)}</div>)}
            </details>
          )}
        </>
      )}
      {labor.length > 0 && (
        <details className="corr-more">
          <summary>Laborwerte und Apple-Daten der Woche davor ({labor.length})</summary>
          <p className="muted">Wenige Messungen, deshalb schwach belastbar: Auch ein hohes r ist hier oft Zufall.</p>
          {labor.map((c) => <div key={c.laborwert + c.apple}>{c.laborwert} und {c.apple} · {c.paare} Messungen · r = {c.korrelation.toFixed(2)}, {spanne(c.bereich_95)}{' '}
            <Formel id="zusammenhang-labor" name={`${c.laborwert} und ${c.apple}`} values={[['Messungen', c.paare]]} calc={`r = ${c.korrelation.toFixed(2)}\ntanh( artanh(${c.korrelation.toFixed(2)}) ± 1.96 ÷ √(${c.paare} − 3) ) = ${c.bereich_95.map((v) => v.toFixed(2)).join(' bis ')}`} /></div>)}
        </details>
      )}
      {offen.size > 0 && (
        <details className="corr-more">
          <summary>Laborwerte mit zu wenigen Messungen, nötig sind {data.labor_min} ({offen.size})</summary>
          <div>{[...offen].map(([name, n]) => `${name} (${n})`).join(', ')}</div>
        </details>
      )}
    </Card>
  );
}
