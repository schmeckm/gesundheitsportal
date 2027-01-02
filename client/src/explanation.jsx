import React, { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { api, fmtDate } from './api.js';
import { Markdown } from './markdown.js';

const num = (v) => Number(v).toLocaleString('de-CH', { maximumFractionDigits: 3 });

// Letzte Messung gegen den Referenzbereich ihres Befunds, ohne KI
function lastText(r) {
  const value = `Letzter Wert: ${num(r.value)}${r.unit ? ` ${r.unit}` : ''} (${fmtDate(r.measured_on)})`;
  const { ref_low: lo, ref_high: hi } = r;
  const food = /\(Ernährung\)$/.test(r.parameter || '');
  if (lo == null && hi == null) return `${value}. Dazu ist ${food ? 'keine Bandbreite' : 'kein Referenzbereich'} erfasst.`;
  const range = lo != null && hi != null ? `${num(lo)} bis ${num(hi)}` : lo != null ? `ab ${num(lo)}` : `bis ${num(hi)}`;
  const where = lo != null && r.value < lo ? 'unter' : hi != null && r.value > hi ? 'über' : 'in';
  if (food) return `${value}, ${where === 'in' ? 'in der' : `${where} der`} Bandbreite (${range}).`;
  const whereLab = lo != null && r.value < lo ? 'unter dem' : hi != null && r.value > hi ? 'über dem' : 'im';
  return `${value}, ${whereLab} Referenzbereich des Befunds (${range}).`;
}

// ---- Erklärung zum ausgewählten Wert ----
export function Explanation({ param, rows, answer, onAsk }) {
  const [info, setInfo] = useState(undefined); // undefined = lädt, null = kein Text vorhanden
  useEffect(() => {
    let current = true;
    api('/api/knowledge?parameter=' + encodeURIComponent(param))
      .then((k) => { if (current) setInfo(k); })
      .catch(() => { if (current) setInfo(null); });
    return () => { current = false; };
  }, [param]);

  const dated = rows.filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.measured_on || ''));
  const last = dated[dated.length - 1];

  return (
    <div className="explanation">
      <h3>Was bedeutet {info?.title || param}?</h3>
      {last && <p>{lastText({ ...last, parameter: param })}</p>}
      {info === null && <p className="muted">Für diesen Wert gibt es noch keinen festen Erklärtext.</p>}
      {info && (
        <>
          <p>{info.what}</p>
          <dl>
            <dt>Erhöht</dt><dd>{info.high}</dd>
            <dt>Erniedrigt</dt><dd>{info.low}</dd>
            <dt>Gut zu wissen</dt><dd>{info.note}</dd>
          </dl>
          <p className="small">
            <span className="draft">Entwurf, nicht ärztlich geprüft</span>{' '}
            Quelle: <a href={info.source.url} target="_blank" rel="noopener noreferrer">{info.source.name}</a>
          </p>
        </>
      )}
      <div className="row">
        <button className="btn primary" type="button" onClick={onAsk} disabled={answer?.busy}>
          <Sparkles size={15} /> {answer?.busy ? 'Akte fragen erklärt …' : answer?.text ? 'Neu erklären' : 'Meine Messungen erklären'}
        </button>
      </div>
      <p className="muted small">Schickt die Messungen dieses Werts an die Anthropic-API und braucht etwas Guthaben.</p>
      <div aria-live="polite">
        {answer?.error && <div className="alert">Erklärung nicht möglich: {answer.error}</div>}
        {answer?.text && (
          <div className="answer">
            <Markdown text={answer.text} />
            <p className="muted small" style={{ margin: '10px 0 0' }}>Von KI erstellt, keine Diagnose. Bei Beschwerden oder auffälligen Werten ärztlich abklären.</p>
          </div>
        )}
      </div>
    </div>
  );
}
