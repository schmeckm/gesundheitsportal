// Ersetzt docker im Windows-Test. Dort laufen keine Linux-Container, geprüft wird nur das Skript selbst.
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2).join(' ');
fs.appendFileSync(process.env.ATTRAPPE_LOG, `${args}\n`);
const env = Object.fromEntries(fs.readFileSync('.env', 'utf8').split(/\r?\n/).filter((l) => /^\w+=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^'|'$/g, '')]));
const say = (v) => console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));

if (args.includes(' config ')) {
  say({
    name: 'gesundheitsportal',
    services: {
      portal: { ports: [{ published: env.PORT }] },
      backup: { volumes: [{ target: '/data', source: 'portal-data' }, { target: '/backup', source: path.resolve(env.BACKUP_DIR || './backup') }] },
    },
    volumes: { 'portal-data': { name: 'gesundheitsportal_portal-data' } },
  });
} else if (args.startsWith('compose ps')) say('abc123');
else if (args.includes('RestartCount')) say('0');
else if (args.startsWith('inspect')) say([{ Image: 'sha256:alt', HostConfig: { PortBindings: { '3000/tcp': [{ HostIp: '127.0.0.1', HostPort: '3001' }] } } }]);
else if (args.startsWith('volume ls')) say('gesundheitsportal_portal-data');
else if (args.startsWith('compose exec')) say('ok');
else if (args.endsWith('backup jetzt')) {
  console.error('Meldung auf der Fehlerausgabe');
  process.exitCode = process.env.ATTRAPPE_BACKUP === 'kaputt' ? 1 : 0;
} else if (args.startsWith('image rm')) { console.error('No such image'); process.exitCode = 1; }
