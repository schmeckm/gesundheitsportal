// Nur das Einzelimage verwendet diesen Einstieg. Compose hat einen eigenen Dienst.
import './boot.js';
const enabled = process.env.BACKUP_EMBEDDED === 'true';
if (enabled && (!process.env.RESTIC_REPOSITORY?.trim() || !process.env.RESTIC_PASSWORD)) {
  console.error('Für BACKUP_EMBEDDED fehlen RESTIC_REPOSITORY oder RESTIC_PASSWORD.');
  process.exit(1);
}
await import('./server.js');
if (enabled) {
  const { schedule } = await import('./backup.js');
  schedule().catch((err) => {
    console.error('Backup-Dienst beendet:', err.message);
    process.exit(1);
  });
}
