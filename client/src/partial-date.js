// "2018", "2018-05" oder "2018-05-09" als 2018, 05.2018 oder 09.05.2018
export const fmtPartial = (d) => (d ? String(d).split('-').reverse().join('.') : '');

export const KIND_LABEL = { diagnose: 'Erkrankung', eingriff: 'Eingriff', ereignis: 'Ereignis' };

// "seit 2018", "2018 bis 05.2020", bei Eingriffen und Ereignissen nur das Datum
export function period({ kind, status, begin_on: b, end_on: e }) {
  if (b && e) return b === e ? fmtPartial(b) : `${fmtPartial(b)} bis ${fmtPartial(e)}`;
  if (e) return `bis ${fmtPartial(e)}`;
  if (!b) return '';
  return kind === 'diagnose' ? `${status === 'frueher' ? 'ab' : 'seit'} ${fmtPartial(b)}` : fmtPartial(b);
}
