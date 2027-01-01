import React, { useEffect, useState } from 'react';
import { api, post } from './api.js';

const endpoint = '/api/account/health-devices';
const when = time => new Date(time).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' });
const channels = { auto: 'Health Auto Export', legacy: 'Erstes Konto', healthkit: 'HealthKit', connect: 'Health Connect', phone: 'Telefon', file: 'Apple-Datei' };
const issues = { partial: 'Unvollständiger Tag. Zeitraum Default wählen.', format: 'Datenformat prüfen. Tageswerte senden.', empty: 'Keine passenden Werte.', size: 'Mehr als 5 MB.', json: 'JSON prüfen.', file: 'Datei konnte nicht gelesen werden.' };

export function HealthDevices() {
  const [data, setData] = useState(null);
  const [name, setName] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [ask, setAsk] = useState(null);
  async function run(action, id) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const { token, ...view } = action ? await post(endpoint, { action, id, name }) : await api(endpoint);
      setData(view);
      if (token) setSecret('Bearer ' + token);
      if (action === 'add') setName('');
      setAsk(null);
      if (action === 'remove') setMessage('Gerät getrennt. Die bisherigen Messwerte bleiben erhalten.');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  useEffect(() => { run(); }, []);
  async function copy(value) {
    try { await navigator.clipboard.writeText(value); setMessage('Kopiert.'); }
    catch { setError('Bitte den Text markieren und von Hand kopieren.'); }
  }
  const url = data && window.location.origin + data.path;
  return <section className="health-devices" aria-label="Gesundheitsgeräte">
    <div className="accounts-row">
      <h4>Geräte und Synchronisation</h4>
      <button type="button" className="link-btn" disabled={busy} onClick={() => run()}>Aktualisieren</button>
    </div>
    {error && <div role="alert" className="alert">{error}</div>}
    <p className="muted small">Health Auto Export sendet Tageswerte in deine eigene Akte. Die Heimakte-App synchronisiert ohne Geräteschlüssel.</p>
    {data && <>
      {secret ? <div className="accounts-new">
        <b>Schlüssel jetzt sichern</b>
        <p className="small">Nur einmal sichtbar. In Health Auto Export eine REST-API-Automation mit JSON anlegen. Auf dem iPhone die erreichbare HTTPS-Adresse des Portals verwenden.</p>
        <code>{url}</code>
        <button type="button" className="btn" onClick={() => copy(url)}>URL kopieren</button>
        <p>Header Authorization</p><code>{secret}</code>
        <button type="button" className="btn" onClick={() => copy(secret)}>Header kopieren</button>
        <p className="small">Summarize Data einschalten, Day und Default wählen. Für eine Nachlieferung vollständige Tage erneut senden.</p>
        <button type="button" className="btn primary" onClick={() => { setSecret(''); setMessage(''); }}>Schlüssel ausblenden</button>
      </div> : <form className="accounts-row" onSubmit={e => { e.preventDefault(); run('add'); }}>
        <label className="field"><span>Gerätename</span><input className="input" maxLength={60} placeholder="Mein iPhone" value={name} onChange={e => setName(e.target.value)} /></label>
        <button type="submit" className="btn primary" disabled={busy || !name.trim()}>Schlüssel erstellen</button>
      </form>}
      <p role="status" className="small">{message}</p>
      {!!data.devices.length && <p className="small muted">Tageswerte des bevorzugten Geräts bleiben bei anderen Importen erhalten. Manuelle Korrekturen haben immer Vorrang.</p>}
      <ul className="accounts-list">{data.devices.map(d => {
        const late = Date.now() - (d.last_success || d.created_at) > 48 * 3600000;
        return <li key={d.id}>
          <b>{d.name}</b>{!!d.preferred && ' · Bevorzugt'}
          <p className="small">{d.last_success ? 'Zuletzt übernommen am ' + when(d.last_success) : 'Noch keine Werte übernommen'}</p>
          {late && <p className="problem small">Seit über 48 Stunden keine Übernahme. Bitte die Automation prüfen.</p>}
          {ask?.id === d.id ? <div className="accounts-ask">
            <p>{ask.action === 'remove' ? 'Gerät trennen?' : 'Schlüssel erneuern?'} Der bisherige Schlüssel wird sofort ungültig.</p>
            <button type="button" className="btn" disabled={busy} onClick={() => setAsk(null)}>Abbrechen</button>
            <button type="button" className="btn danger" disabled={busy} onClick={() => run(ask.action, d.id)}>Bestätigen</button>
          </div> : <div className="accounts-row">
            <button type="button" className="link-btn" disabled={busy} onClick={() => run(d.preferred ? 'normal' : 'prefer', d.id)}>{d.preferred ? 'Vorrang aufheben' : 'Bevorzugen'}</button>
            <button type="button" className="link-btn" disabled={busy || !!secret} onClick={() => setAsk({ action: 'rotate', id: d.id })}>Schlüssel erneuern</button>
            <button type="button" className="link-btn" disabled={busy || !!secret} onClick={() => setAsk({ action: 'remove', id: d.id })}>Trennen</button>
          </div>}
        </li>;
      })}</ul>
      <details><summary>Importprotokoll ({data.history.length} von max. 30)</summary>
        {!data.history.length && <p className="small">Noch keine Übertragungen protokolliert.</p>}
        <ol className="accounts-list">{data.history.map(h => <li key={h.id} className="small">
          <b>{data.devices.find(d => d.id === h.device_id)?.name || channels[h.channel]}</b> · {when(h.at_ms)}
          <div>{h.imported} übernommen · {h.ignored} ignoriert · {h.protected_count} geschützt</div>
          {h.issue && <span className="problem">{issues[h.issue]}</span>}
        </li>)}</ol>
      </details>
    </>}
  </section>;
}
