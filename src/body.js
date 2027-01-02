import { db } from './db.js';
import { buildSummary } from './analysis.js';
import { attachReports, buildBody } from './organs.js';
import { addCourse, summarize, COURSE } from './own-course.js';

const parseList = (s) => {
  try {
    const v = JSON.parse(s || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};

// Status pro Organsystem. Keine Gesamtnote, sondern nachvollziehbare Einzelwerte.
export function bodyView() {
  const rows = db
    .prepare("SELECT measured_on, parameter, value, value_text, unit, ref_low, ref_high FROM measurements WHERE source != 'apple' ORDER BY id")
    .all();
  const last = db.prepare("SELECT measured_on AS tag, unit FROM measurements WHERE source = 'apple' AND parameter = ? ORDER BY measured_on DESC LIMIT 1");
  const apple = buildSummary({ nutrition: true, correlations: false }).apple_verlauf_60_tage.map((a) => {
    const { tag, unit } = last.get(a.parameter);
    return { ...a, einheit: unit || '', letzter_tag: tag };
  });
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
  const daily = db.prepare("SELECT measured_on AS day, value FROM measurements WHERE source = 'apple' AND parameter = ? AND unit IS ? AND value IS NOT NULL AND measured_on >= date(?, '-40 day')");
  const points = Object.fromEntries(COURSE.map((p) => [p, daily.all(p, last.get(p)?.unit ?? null, today)]));
  const checkin = db.prepare('SELECT * FROM checkins WHERE day <= ? ORDER BY day DESC LIMIT 1').get(today);
  const history = db.prepare('SELECT kind, name, status, begin_on, source_label, source_day FROM diagnoses').all();
  const findings = db.prepare("SELECT doc_date, doc_type, provider, findings FROM documents WHERE status = 'done'").all()
    .flatMap((d) => parseList(d.findings).map((text) => ({ text, doc_date: d.doc_date, doc_type: d.doc_type, provider: d.provider })));
  const body = addCourse(attachReports(buildBody(rows, apple), { history, findings }), { points, checkin, today });
  return { ...body, gesamt: { ...summarize(body), aktualisiert: lastChange() } };
}

// Wann zuletzt Werte oder Befunde dazukamen oder geändert wurden (UTC). Passwort, Gmail-Verbindung und Freigaben zählen nicht.
function lastChange() {
  const { audit, docs } = db.prepare(`
    SELECT (SELECT MAX(at) FROM audit_log WHERE entity NOT IN ('user', 'gmail', 'share')) AS audit,
           (SELECT MAX(created_at) FROM documents) AS docs`).get();
  const auto = db.prepare("SELECT value FROM profile WHERE key = 'apple_auto_last'").get()?.value;
  const all = [audit, docs].filter(Boolean).map((s) => `${s.replace(' ', 'T')}Z`);
  if (auto) all.push(auto);
  return all.sort().at(-1) ?? null;
}
