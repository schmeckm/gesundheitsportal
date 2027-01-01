import test from 'node:test';
import assert from 'node:assert/strict';
import { automationLink, reachable } from '../src/apple-link.js';

test('Link für Health Auto Export: lesbar, Datenart vor den Werten, Schlüssel unverändert', () => {
  const link = automationLink({ url: 'https://portal.example/api/v1/import/health-auto-export', token: 'gp_abc-DEF_1', kind: 'healthMetrics' });
  assert.match(link, /^com\.HealthExport:\/\/automation\?url=https%3A%2F%2F/);
  const q = new URLSearchParams(link.split('?')[1]);
  assert.equal(q.get('headers'), 'Authorization,Bearer gp_abc-DEF_1');
  assert.ok(q.get('metrics').split(',').includes('Walking + Running Distance'));
  assert.ok(link.indexOf('datatype=') < link.indexOf('metrics=') && link.indexOf('format=') < link.indexOf('aggregatedata='));
  assert.ok(!automationLink({ url: 'x', token: 'y', kind: 'workouts' }).includes('metrics='));
});

test('Nur eine Adresse mit https taugt für das iPhone', () => {
  assert.equal(reachable({ protocol: 'https:', hostname: 'portal.example' }), true);
  for (const l of [{ protocol: 'http:', hostname: '192.168.1.5' }, { protocol: 'https:', hostname: 'localhost' }]) assert.equal(reachable(l), false);
});
