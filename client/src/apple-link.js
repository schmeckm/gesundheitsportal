// Link, der in der App Health Auto Export eine fertige Automation anlegt. Namen und Reihenfolge nach der Anleitung der App:
// https://help.healthyapps.dev/en/health-auto-export/automations/deep-link/
export const ENDPOINT = '/api/v1/import/health-auto-export';
export const METRICS = ['Weight & Body Mass', 'Body Fat Percentage', 'Lean Body Mass', 'Blood Pressure', 'Heart Rate', 'Resting Heart Rate', 'Heart Rate Variability (SDNN)', 'Blood Oxygen Saturation', 'Blood Glucose',
  'Step Count', 'Walking + Running Distance', 'Active Energy', 'Basal Energy Burned', 'Sleep Analysis', 'Respiratory Rate', 'VO2 Max', 'Body Temperature', 'Dietary Water', 'Apple Exercise Time',
  'Dietary Energy', 'Protein', 'Carbohydrates', 'Dietary Sugar', 'Fiber', 'Total Fat'];

const e = encodeURIComponent;
// previous7days: volle Tage, und eine ausgefallene Übertragung holt die nächste nach
export function automationLink({ url, token, kind }) {
  const common = [['url', e(url)], ['name', e(kind === 'workouts' ? 'Portal Trainings' : 'Portal Messwerte')], ['enabled', 'true'], ['datatype', kind], ['format', 'json'], ['exportversion', 'v2'], ['period', 'previous7days'],
    ['headers', `Authorization,${e(`Bearer ${token}`)}`], ['syncinterval', 'hours'], ['syncquantity', '6'], ['batchrequests', 'true'], ['requesttimeout', '120']];
  const daily = [['metrics', METRICS.map(e).join(',')], ['aggregatedata', 'true'], ['interval', 'days'], ['aggregatesleep', 'true']];
  const sport = [['includeroutes', 'false'], ['includeworkoutmetadata', 'false']]; // Standorte braucht das Portal nicht, also gar nicht erst senden
  return `com.HealthExport://automation?${[...common, ...(kind === 'workouts' ? sport : daily)].map(([k, v]) => `${k}=${v}`).join('&')}`;
}

// Erreicht ein iPhone diese Adresse? Die App verlangt https, und localhost ist immer das Gerät selbst.
export const reachable = ({ protocol, hostname }) => protocol === 'https:' && !/^(localhost|127\.|\[::1\])/.test(hostname);
