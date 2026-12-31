import { db } from './db.js';
import { buildSummary } from './analysis.js';
import { buildBody } from './organs.js';

// Status pro Organsystem. Keine Gesamtnote, sondern nachvollziehbare Einzelwerte.
export function bodyView() {
  const rows = db
    .prepare("SELECT measured_on, parameter, value, value_text, unit, ref_low, ref_high FROM measurements WHERE source != 'apple' ORDER BY id")
    .all();
  const last = db.prepare("SELECT measured_on AS tag, unit FROM measurements WHERE source = 'apple' AND parameter = ? ORDER BY measured_on DESC LIMIT 1");
  const apple = buildSummary({ nutrition: true }).apple_verlauf_60_tage.map((a) => {
    const { tag, unit } = last.get(a.parameter);
    return { ...a, einheit: unit || '', letzter_tag: tag };
  });
  return buildBody(rows, apple);
}
