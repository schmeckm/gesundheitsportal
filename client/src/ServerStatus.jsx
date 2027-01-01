import React, { useState } from 'react';

function size(bytes) {
  if (bytes == null) return 'unbekannt';
  const unit = bytes >= 1024 ** 3 ? 'GiB' : 'MiB';
  const n = bytes / (unit === 'GiB' ? 1024 ** 3 : 1024 ** 2);
  if (n > 0 && n < 0.1) return '< 0,1 ' + unit;
  return n.toLocaleString('de-CH', { maximumFractionDigits: 1 }) + ' ' + unit;
}

function Space({ title, disk }) {
  if (!disk) return <p>{title} · Speicherplatz unbekannt</p>;
  const low = disk.available < disk.total / 10;
  return <div className="ops-space">
    <span>{title} · {size(disk.available)} von {size(disk.total)} frei</span>
    <progress aria-label={title + ' belegt'} value={Math.max(0, disk.total - disk.available)} max={disk.total} />
    {low && <strong className="problem">Weniger als 10 % frei. Bitte Speicherplatz prüfen.</strong>}
  </div>;
}

export function ServerStatus({ info, busy, onRefresh }) {
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  async function refresh() {
    setLoading(true);
    setFailed(false);
    try { await onRefresh(); } catch { setFailed(true); } finally { setLoading(false); }
  }
  const mins = Math.floor(info.uptimeSeconds / 60);
  const at = new Date(info.checked).toLocaleTimeString('de-CH');
  return <section className="ops small" aria-label="Serverbetrieb">
    <div className="accounts-row">
      <b>Serverbetrieb · Version {info.version}</b>
      <button className="link-btn" type="button" disabled={loading || busy} onClick={refresh}>{loading ? 'Prüfe …' : 'Aktualisieren'}</button>
    </div>
    <p role="status" className={failed || !info.ready ? 'problem' : ''}>
      {failed ? 'Aktualisierung fehlgeschlagen. Letzter Stand' : info.ready ? 'Betriebsbereit' : 'Betrieb eingeschränkt'} · {at}
    </p>
    <p>Laufzeit {Math.floor(mins / 60)} Std. {mins % 60} Min.</p>
    <p>Datenbank · {info.readable ? 'lesbar' : 'nicht lesbar'} · {size(info.databaseBytes)} · {info.journal?.toUpperCase()}</p>
    <p className={info.schema === info.expectedSchema ? '' : 'problem'}>Datenbankschema · {info.schema ?? 'unbekannt'} {info.schema === info.expectedSchema ? '(aktuell)' : `(erwartet ${info.expectedSchema})`}</p>
    <p className={info.encrypted ? '' : 'problem'}>{info.encrypted == null ? 'Verschlüsselung unbekannt' : info.encrypted ? 'Datenbank verschlüsselt' : 'Datenbank unverschlüsselt'}</p>
    <p>Scan-Ordner · {info.writable ? 'beschreibbar' : 'nicht beschreibbar'}</p>
    <Space title="Datenträger" disk={info.disk} />
    {info.scanDisk && <Space title="Scan-Speicher" disk={info.scanDisk} />}
    {info.restorePending && <p role="alert" className="problem">Wiederherstellung beim nächsten Neustart. Neue Eingaben werden nicht ins Backup übernommen.</p>}
  </section>;
}
