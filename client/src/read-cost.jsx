import React, { useEffect, useState } from 'react';
import { usd } from './ai-costs.jsx';
import { Formel } from './formula.jsx';

export function KostenHinweis({ estimate, pending, error, many }) {
  if (error) return <p className="small muted read-cost">Die ungefähren Kosten liessen sich gerade nicht schätzen.</p>;
  if (pending || !estimate) return <p className="small muted read-cost">Schätze die ungefähren Kosten …</p>;
  return (
    <p className="small muted read-cost">
      Ungefähre Kosten{many ? ` für ${many}` : ''}: {usd(estimate.cost)}. Die Schätzung ruft die KI nicht auf. Der tatsächliche Betrag kann abweichen.
      {' '}<Formel id="befund-kosten" />
    </p>
  );
}

export function useEstimate(load, key) {
  const [estimate, setEstimate] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!key) { setEstimate(null); setPending(false); setError(false); return undefined; }
    let on = true;
    setPending(true);
    setError(false);
    load().then((data) => { if (on) { setEstimate(data); setPending(false); } }).catch(() => { if (on) { setError(true); setPending(false); } });
    return () => { on = false; };
  }, [key]);
  return { estimate, pending, error };
}
