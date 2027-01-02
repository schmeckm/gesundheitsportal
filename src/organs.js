import { isDay } from './trends.js';
import { portalName } from './names.js';

// Zuordnung von Messwerten zu Organsystemen. Anpassbar, transparent.
// Jeder Laborwert gehört zu genau einem System, damit er nirgends doppelt zählt.
// werte: eine Zeile pro Laborwert mit allen Schreibweisen. apple: Tageswerte aus Apple Health, verglichen mit dem eigenen Verlauf (own-course.js).
export const SYSTEMS = [
  { id: 'nerven', name: 'Kopf und Nerven', apple: ['Schlaf'], werte: [['Neurofilament', 'NfL', 'Neurofilament-Leichtketten'], ['NSE', 'Neuronenspezifische Enolase']] },
  {
    id: 'hormone', name: 'Hormone', werte: [
      ['TSH', 'TSH basal', 'basales TSH', 'TSH sensitiv', 'TSH ultrasensitiv', 'Thyreotropin'],
      ['fT4', 'Freies T4', 'T4 frei', 'T4 freies', 'Free T4', 'Freies Thyroxin', 'Thyroxin frei', 'Freies Thyroxin (T4)', 'Freies T4 (fT4)'],
      ['fT3', 'Freies T3', 'T3 frei', 'T3 freies', 'Free T3', 'Freies Trijodthyronin', 'Trijodthyronin frei', 'Freies Trijodthyronin (T3)', 'Freies T3 (fT3)'],
      ['T4', 'T4 gesamt', 'Thyroxin'], ['T3', 'T3 gesamt', 'Trijodthyronin'],
      ['TPO-Antikörper', 'TPO-AK', 'Anti-TPO', 'Anti-TPO-Antikörper', 'Anti-TPO-AK', 'TPO', 'Thyreoperoxidase-Antikörper'],
      ['Thyreoglobulin-Antikörper', 'Tg-AK', 'TAK', 'Anti-Tg', 'Tg-Antikörper'], ['Thyreoglobulin'],
      ['TSH-Rezeptor-Antikörper', 'TRAK', 'TSH-Rezeptor-AK'],
      ['Cortisol', 'Kortisol'], ['ACTH'], ['Testosteron', 'Testosteron gesamt'], ['Freies Testosteron', 'Testosteron frei'], ['SHBG'],
      ['Östradiol', 'Estradiol', 'E2'], ['Progesteron'], ['Prolaktin'], ['LH'], ['FSH'], ['DHEA-S', 'DHEAS'], ['IGF-1'], ['Parathormon', 'PTH', 'Parathormon intakt'],
    ],
  },
  {
    id: 'immun', name: 'Immunsystem', werte: [
      ['Leukozyten', 'Leukocyten', 'WBC'], ['Neutrophile', 'Neutrophile Granulozyten'], ['Lymphozyten'], ['Monozyten'],
      ['Eosinophile', 'Eosinophile Granulozyten'], ['Basophile', 'Basophile Granulozyten'], ['Unreife Granulozyten'],
      ['CRP', 'C-reaktives Protein'], ['hsCRP', 'CRP hochsensitiv', 'CRP ultrasensitiv'],
      ['Blutsenkung', 'BSG', 'BKS', 'Blutsenkungsgeschwindigkeit'], ['Procalcitonin', 'PCT'],
      ['IgG', 'Immunglobulin G'], ['IgA', 'Immunglobulin A'], ['IgM', 'Immunglobulin M'], ['IgE', 'IgE gesamt', 'Gesamt-IgE', 'Immunglobulin E'],
      ['Rheumafaktor', 'RF'], ['ANA', 'Antinukleäre Antikörper'],
    ],
  },
  { id: 'atmung', name: 'Atmung', werte: [['Sauerstoffsättigung', 'SpO2', 'SaO2'], ['FEV1'], ['FVC', 'Vitalkapazität'], ['Peak Flow', 'PEF'], ['pO2'], ['pCO2']] },
  {
    id: 'herz', name: 'Herz und Gefäße', apple: ['Ruhepuls', 'HRV'], werte: [
      ['Cholesterin', 'Cholesterin gesamt', 'Gesamtcholesterin', 'Cholesterol'], ['LDL', 'LDL-Cholesterin', 'LDL-C'], ['HDL', 'HDL-Cholesterin', 'HDL-C'],
      ['Non-HDL-Cholesterin', 'Non-HDL', 'Nicht-HDL-Cholesterin'], ['LDL/HDL-Quotient', 'LDL/HDL'], ['Triglyzeride', 'Triglyceride', 'Neutralfette'],
      ['Lipoprotein (a)', 'Lp(a)'], ['Apolipoprotein B', 'ApoB'], ['Homocystein'],
      ['NT-proBNP'], ['BNP'], ['Troponin', 'Troponin T', 'Troponin I', 'hs-Troponin', 'Troponin T hs'],
      ['Blutdruck systolisch', 'Systolischer Blutdruck'], ['Blutdruck diastolisch', 'Diastolischer Blutdruck'],
    ],
  },
  {
    id: 'leber', name: 'Leber', werte: [
      ['ALT', 'GPT', 'ALAT', 'GPT/ALT', 'ALT/GPT'], ['AST', 'GOT', 'ASAT', 'GOT/AST', 'AST/GOT'],
      ['GGT', 'Gamma-GT', 'γ-GT', 'g-GT', 'yGT'], ['Bilirubin', 'Bilirubin gesamt', 'Gesamtbilirubin'], ['Bilirubin direkt', 'Direktes Bilirubin'], ['Bilirubin indirekt', 'Indirektes Bilirubin'],
      ['Alkalische Phosphatase', 'AP', 'ALP'], ['Albumin'], ['Gesamteiweiß', 'Gesamteiweiss', 'Gesamtprotein'], ['GLDH'], ['Cholinesterase', 'CHE'], ['LDH', 'Laktatdehydrogenase'],
    ],
  },
  {
    id: 'verdauung', name: 'Verdauung', werte: [
      ['Lipase'], ['Amylase', 'Alpha-Amylase'], ['Pankreas-Amylase'], ['Calprotectin'], ['Pankreas-Elastase', 'Elastase'],
      ['Transglutaminase-Antikörper', 'tTG-IgA', 'Transglutaminase-IgA'], ['Gastrin'],
    ],
  },
  {
    id: 'blut', name: 'Blut', werte: [
      ['Hämoglobin', 'Hb', 'Haemoglobin'], ['Hämatokrit', 'Hkt', 'Hk'], ['Erythrozyten', 'Erythrocyten', 'RBC'], ['MCV'], ['MCH'], ['MCHC'], ['RDW', 'EVB'],
      ['Thrombozyten', 'Thrombocyten', 'PLT'], ['MPV'], ['Retikulozyten'],
      ['Ferritin'], ['Eisen'], ['Transferrin'], ['Transferrinsättigung'], ['Quick', 'Thromboplastinzeit'], ['INR'], ['PTT', 'aPTT'], ['Fibrinogen'], ['D-Dimere', 'D-Dimer'],
    ],
  },
  {
    id: 'stoffwechsel', name: 'Stoffwechsel', apple: ['Gewicht'], werte: [
      ['Glukose', 'Glucose', 'Blutzucker', 'Glukose nüchtern', 'Nüchternglukose', 'Nüchternblutzucker'], ['HbA1c', 'Hämoglobin A1c'], ['Insulin', 'Insulin nüchtern'], ['HOMA-Index', 'HOMA-IR', 'HOMA'], ['C-Peptid'],
    ],
  },
  {
    id: 'niere', name: 'Niere und Harnwege', werte: [
      ['Kreatinin', 'Creatinin'], ['eGFR', 'GFR', 'eGFR CKD-EPI', 'GFR CKD-EPI', 'Glomeruläre Filtrationsrate'], ['Harnstoff', 'Harnstoff-N', 'BUN'], ['Harnsäure'], ['Cystatin C'], ['PSA', 'PSA gesamt'], ['PSA frei', 'Freies PSA'],
    ],
  },
  {
    id: 'vitamine', name: 'Vitamine und Mineralstoffe', werte: [
      ['Vitamin D', '25-OH-Vitamin D', 'Vitamin D3', '25-OH-Vitamin D3', '25-Hydroxy-Vitamin D', 'Vitamin D 25-OH'], ['Vitamin B12', 'B12', 'Cobalamin'], ['Holotranscobalamin', 'Holo-TC', 'aktives B12'],
      ['Folsäure', 'Folat'], ['Vitamin B6'], ['Vitamin B1'], ['Vitamin A'], ['Vitamin C'], ['Vitamin E'],
      ['Magnesium'], ['Calcium', 'Kalzium'], ['Kalium'], ['Natrium'], ['Chlorid'], ['Phosphat', 'Phosphat anorganisch'], ['Zink'], ['Selen'], ['Kupfer'], ['Jod'],
    ],
  },
  // Knochenwerte aus Dexa und Knochenstoffwechsel. Calcium, Vitamin D und AP bleiben bei den bisherigen Systemen.
  {
    id: 'knochen', name: 'Knochen und Gelenke', werte: [
      ['T-Score', 'T-Wert', 'T Score', 'T-Score LWS', 'T-Score Hüfte'], ['Z-Score', 'Z-Wert', 'Z Score'],
      ['Knochendichte', 'BMD', 'Bone Mineral Density'], ['Osteocalcin'], ['CTX', 'Beta-CrossLaps', 'β-CrossLaps'], ['P1NP', 'PINP'],
    ],
  },
];

const norm = (s) => String(s || '').toLowerCase().replace(/ß/g, 'ss').replace(/[^a-z0-9äöüγ]/g, '');
const KNOWN = new Map(SYSTEMS.flatMap((s) => s.werte.flatMap((names) => names.map((n) => [norm(n), { system: s.id, key: names[0] }]))));

export const OTHER_BIOMARKERS = 'Weitere Biomarker';

// Findet das Organsystem zu einem Wert. Unbekannte Namen geben null, geraten wird nicht.
export function findOrgan(parameter) {
  const name = String(parameter || '');
  // Dieselben Namen in anderem Material sind andere Werte (Glukose im Urin ist kein Blutzucker)
  if (/urin|(^|[^a-zäöü])harn($|[^a-zäöü])|^u-/i.test(name)) return { system: 'niere', key: norm(name) };
  if (/liquor|punktat|speichel/i.test(name)) return null;
  if (/stuhl/i.test(name)) return { system: 'verdauung', key: norm(name) };

  const whole = KNOWN.get(norm(name));
  if (whole) return whole;
  // "GPT (ALT)" oder "Glukose (nüchtern)": Teile dürfen sich nicht widersprechen
  const m = name.match(/^([^()]+)\(([^()]+)\)\s*$/);
  if (!m) return null;
  const outer = KNOWN.get(norm(m[1]));
  const inner = KNOWN.get(norm(m[2]));
  if (outer && inner) return outer === inner || outer.key === inner.key ? outer : null;
  return outer || inner || null;
}

// Gruppe für Verlauf und Arzt-Zusammenfassung. Unbekannte Namen bleiben Weitere Biomarker, geraten wird nicht.
export function labGroup(parameter) {
  const hit = findOrgan(parameter) || findOrgan(portalName(parameter));
  return SYSTEMS.find((s) => s.id === hit?.system)?.name || OTHER_BIOMARKERS;
}

const GROUP_RANK = new Map([...SYSTEMS.map((s) => s.name), OTHER_BIOMARKERS].map((name, i) => [name, i]));

export function withLabGroups(series) {
  return series
    .map((s) => ({ ...s, gruppe: labGroup(s.parameter) }))
    .sort((a, b) => GROUP_RANK.get(a.gruppe) - GROUP_RANK.get(b.gruppe) || a.parameter.localeCompare(b.parameter, 'de') || String(a.unit || '').localeCompare(String(b.unit || ''), 'de'));
}

export function groupedLabs(series) {
  const list = series[0]?.gruppe ? series : withLabGroups(series);
  const out = [];
  for (const s of list) {
    const last = out[out.length - 1];
    if (last && last.title === s.gruppe) last.items.push(s);
    else out.push({ title: s.gruppe, items: [s] });
  }
  return out;
}

export function rate({ value, ref_low: lo, ref_high: hi }) {
  if (value == null || (lo == null && hi == null)) return 'ohne Referenz';
  if (lo != null && value < lo) return 'darunter';
  if (hi != null && value > hi) return 'darüber';
  return 'im Bereich';
}

// Ampel, bewusst einfach: grün = alle im Bereich, rot = weniger als die Hälfte, sonst gelb
export function light(inside, rated) {
  if (!rated) return 'grau';
  if (inside === rated) return 'gruen';
  return inside * 2 < rated ? 'rot' : 'gelb';
}

// rows: Laborwerte { id, measured_on, parameter, value, value_text, unit, ref_low, ref_high }
// apple: { parameter, unit, mittel_letzte_30_tage, veraenderung_prozent, tage_gesamt, letzter_tag }
export function buildBody(rows, apple = []) {
  const groups = new Map();
  let undated = 0;
  for (const r of rows) {
    if (r.value == null && !r.value_text) continue;
    if (!isDay(r.measured_on)) { undated++; continue; }
    const hit = findOrgan(r.parameter);
    const key = JSON.stringify([hit?.system ?? null, hit?.key ?? norm(r.parameter)]);
    if (!groups.has(key)) groups.set(key, { system: hit?.system ?? null, rows: [] });
    groups.get(key).rows.push(r);
  }

  // Pro Laborwert zählt nur der letzte Messtag. Stehen dort mehrere Angaben (etwa % und absolut), bleiben alle sichtbar.
  const latest = new Map([[null, []]]);
  for (const { system, rows: rs } of groups.values()) {
    const day = rs.reduce((a, r) => (r.measured_on > a ? r.measured_on : a), '');
    const seen = new Map();
    for (const r of rs) {
      if (r.measured_on !== day) continue;
      const id = JSON.stringify([norm(r.unit), r.value ?? r.value_text]);
      const old = seen.get(id);
      // Gleicher Wert doppelt erfasst: die Angabe mit Referenzbereich behalten
      if (!old || rate(old) === 'ohne Referenz') seen.set(id, r);
    }
    if (!latest.has(system)) latest.set(system, []);
    for (const r of seen.values()) {
      latest.get(system).push({
        parameter: r.parameter, wert: r.value, text: r.value == null ? r.value_text : null, einheit: r.unit || '',
        ref_low: r.ref_low ?? null, ref_high: r.ref_high ?? null, bewertung: rate(r), datum: day,
      });
    }
  }

  const order = { darunter: 0, darüber: 0, 'im Bereich': 1, 'ohne Referenz': 2 };
  const sorted = (list) => [...list].sort((a, b) => order[a.bewertung] - order[b.bewertung] || a.parameter.localeCompare(b.parameter, 'de'));

  const systeme = SYSTEMS.map((s) => {
    const werte = sorted(latest.get(s.id) || []);
    const rated = werte.filter((w) => w.bewertung !== 'ohne Referenz').length;
    const inside = werte.filter((w) => w.bewertung === 'im Bereich').length;
    const trends = apple.filter((a) => s.apple?.includes(a.parameter));
    // Das Alter gehört zu den Laborwerten. Tägliche Apple-Werte dürfen einen alten Befund nicht frisch aussehen lassen.
    const days = (werte.length ? werte.map((w) => w.datum) : trends.map((a) => a.letzter_tag)).filter(Boolean).sort();
    return {
      id: s.id, name: s.name, im_bereich: inside, bewertet: rated, ampel: light(inside, rated),
      letzte_messung: days.at(-1) ?? null, werte, apple: trends,
    };
  });
  const used = new Set(SYSTEMS.flatMap((s) => s.apple || []));
  return { systeme, apple: apple.filter((a) => !used.has(a.parameter)), ohne_zuordnung: sorted(latest.get(null)), ohne_datum: undated };
}

// Angaben aus Arztbriefen und der Krankheitshistorie. Das Portal stellt keine Diagnose, es zeigt nur, was schon in der Akte steht.
const REPORT_RULES = [
  ['knochen', /knochen|knöcher|osteopor|osteopen|arthros|arthritis|gelenk|knie|hüft|hueft|wirbel|bandscheib|fraktur|menisk|kreuzband|skolio|hallux|knochendicht|t-score|t score|\bdexa\b|\bdxa\b|schulter|sprunggelenk|handgelenk|ellenbogen/i],
  ['hormone', /schilddrüs|schilddrues|hashimoto|basedow|thyreo|hypothyre|hyperthyre/i],
  ['nerven', /migrän|migraen|kopfschmerz|schwindel|depression|schlaganfall|epilep|demenz|parkinson|neuropath/i],
  ['immun', /allerg|infekt|lupus/i],
  ['atmung', /asthma|lunge|copd|pneumon|bronch/i],
  ['herz', /herz|koronar|hyperton|bluthochdruck|vorhofflim|kardi|myokard/i],
  ['leber', /leber|hepat|steatos|zirrhos/i],
  ['verdauung', /magen|darm|reflux|gastr|kolitis|colitis|crohn|zöliak|zoeliak/i],
  ['blut', /anäm|anaem|thrombozyt/i],
  ['stoffwechsel', /diabetes|adipos/i],
  ['niere', /niere|nieren|harnweg|prostat/i],
  ['vitamine', /vitamin[\s-]?d[\s-]?mangel|vitaminmangel/i],
];

export function findReportSystem(text) {
  const s = String(text || '');
  for (const [id, re] of REPORT_RULES) if (re.test(s)) return id;
  return null;
}

const reportDay = (d) => (isDay(d) ? d : null);
const currentReport = (r) => r.art === 'befund' || r.status === 'bestaetigt' || r.status === 'verdacht' || r.art === 'eingriff' || r.art === 'ereignis';

// history: Diagnosen, Eingriffe, Ereignisse. findings: Auffälligkeiten aus übernommenen Berichten.
export function attachReports(body, { history = [], findings = [] } = {}) {
  const items = [];
  const seen = new Set();
  const add = (item) => {
    const key = `${item.system || ''}|${norm(item.name)}`;
    if (!item.name || seen.has(key)) return;
    seen.add(key);
    items.push(item);
  };
  for (const h of history) {
    add({
      art: h.kind || 'diagnose', name: h.name, status: h.status || null,
      datum: reportDay(h.source_day) || reportDay(h.begin_on) || h.begin_on || h.source_day || null,
      quelle: h.source_label || null, system: findReportSystem(h.name),
    });
  }
  for (const f of findings) {
    add({
      art: 'befund', name: f.text, status: null,
      datum: reportDay(f.doc_date) || f.doc_date || null,
      quelle: [f.doc_type, f.provider].filter(Boolean).join(' · ') || null,
      system: findReportSystem(f.text),
    });
  }

  const bySystem = new Map(SYSTEMS.map((s) => [s.id, []]));
  const ohne = [];
  for (const item of items) (item.system ? bySystem.get(item.system) : ohne).push(item);

  const systeme = body.systeme.map((s) => {
    const berichte = bySystem.get(s.id) || [];
    const days = [s.letzte_messung, ...berichte.map((b) => reportDay(b.datum))].filter(Boolean).sort();
    const ampel = s.ampel === 'grau' && berichte.some(currentReport) ? 'gelb' : s.ampel;
    return { ...s, berichte, ampel, letzte_messung: days.at(-1) ?? s.letzte_messung };
  });
  return { ...body, systeme, ohne_zuordnung_berichte: ohne };
}
