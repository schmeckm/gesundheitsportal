import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { configureMobile } from '../scripts/mobile-host.js';

test('Beide App-Projekte erlauben nur den konfigurierten Portalhost und behalten die Plugins', t => {
  const root = mkdtempSync(join(tmpdir(), 'mobile-'));
  t.after(() => rmSync(root, { recursive:true, force:true }));
  const config = JSON.parse(readFileSync('capacitor.config.json', 'utf8'));
  assert.equal(config.server.iosScheme, 'capacitor');
  assert.equal(config.server.cleartext, false);
  assert.deepEqual(config.server.allowNavigation, []);
  assert.equal(config.android.allowMixedContent, false);
  const folders = ['ios/App/App','android/app/src/main/assets'].map(dir => join(root,dir));
  for (const dir of folders) {
    mkdirSync(join(dir,'public'), { recursive:true });
    writeFileSync(join(dir,'capacitor.config.json'), JSON.stringify({ ...config, packageClassList:['PortalHealth'] }));
  }
  assert.throws(() => configureMobile(root,'http://portal.example'));
  configureMobile(root,'https://portal.example:8443');
  for (const dir of folders) {
    const data = JSON.parse(readFileSync(join(dir,'capacitor.config.json'),'utf8'));
    assert.deepEqual(data.server.allowNavigation, ['portal.example']);
    assert.deepEqual(data.packageClassList, ['PortalHealth']);
    assert.deepEqual(JSON.parse(readFileSync(join(dir,'public','portal.json'),'utf8')), {origin:'https://portal.example:8443'});
  }
});
