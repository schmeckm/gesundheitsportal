// Kalenderdatei (iCalendar, RFC 5545) für Termine und Kontrollen. Braucht keinen Zugang zu einem Kalender.
const ZONE = 'Europe/Zurich';
const MINUTES = 30; // angenommene Dauer, das Portal fragt nicht danach
const HALF = MINUTES * 60 * 1000;

export const localNow = (now = new Date()) => now.toLocaleString('sv-SE', { timeZone: ZONE }).slice(0, 16); // JJJJ-MM-TT HH:MM
export const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// Ortszeit in der Schweiz als Zeitpunkt, mit Sommer- und Winterzeit
export function zurichToDate(day, time) {
  const wall = Date.parse(`${day}T${time}:00Z`);
  const offset = (t) => Date.parse(`${new Date(t).toLocaleString('sv-SE', { timeZone: ZONE }).replace(' ', 'T')}Z`) - t;
  return new Date(wall - offset(wall - offset(wall)));
}

const compact = (s) => s.replace(/[-:]/g, '');
const stamp = (date) => `${compact(date.toISOString().slice(0, 19))}Z`;
const text = (s) => String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[;,]/g, '\\$&');

// Höchstens 75 Byte pro Zeile, ohne Umlaute zu zerteilen
function fold(line) {
  const out = [];
  let part = '';
  for (const ch of line) {
    if (Buffer.byteLength(part + ch) > 74) { out.push(part); part = ''; }
    part += ch;
  }
  return [...out, part].join('\r\n ');
}

export function buildCalendar(items, now = new Date()) {
  const events = items.flatMap((c) => {
    const start = c.due_time && zurichToDate(c.due_on, c.due_time);
    return [
      'BEGIN:VEVENT',
      `UID:kontrolle-${c.id}@gesundheitsportal`,
      `DTSTAMP:${stamp(now)}`,
      ...(start
        ? [`DTSTART:${stamp(start)}`, `DTEND:${stamp(new Date(start.getTime() + HALF))}`]
        : [`DTSTART;VALUE=DATE:${compact(c.due_on)}`, `DTEND;VALUE=DATE:${compact(addDays(c.due_on, 1))}`, 'TRANSP:TRANSPARENT']),
      `SUMMARY:${text(c.name)}`,
      ...(c.note ? [`DESCRIPTION:${text(c.note)}`] : []),
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${text(c.name)}`,
      `TRIGGER:${start ? '-P1D' : '-PT15H'}`, // ohne Uhrzeit: am Vortag um 9 Uhr
      'END:VALARM',
      'END:VEVENT',
    ];
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gesundheitsportal//Termine//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...events, 'END:VCALENDAR', '']
    .map(fold).join('\r\n');
}
