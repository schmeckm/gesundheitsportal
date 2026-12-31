import test from 'node:test';
import assert from 'node:assert/strict';
import { arrange, docTitle, uploadDay, shownValue, refStatus } from '../src/doc-list.js';

test('Titel, Filter und Sortierung', () => {
  assert.equal(docTitle({ first_parameter: 'Testwert', value_count: 9 }), 'Testwert und 8 weitere');
  assert.equal(docTitle({ first_parameter: 'Testwert', value_count: 2 }), 'Testwert und 1 weiterer');
  assert.equal(docTitle({ first_parameter: 'Testwert', value_count: 1 }), 'Testwert');
  assert.equal(docTitle({ status: 'error', filename: 'a.pdf' }), 'Unbekanntes Dokument');
  const docs = [
    { id: 1, status: 'done', doc_date: '2020-05-01', created_at: '2026-01-01 10:00:00' },
    { id: 2, status: 'error', doc_date: null, created_at: '2026-01-02 10:00:00' },
    { id: 3, status: 'done', doc_date: '2019-05-01', created_at: '2026-01-03 10:00:00' },
  ];
  const ids = (...a) => arrange(docs, ...a).map((d) => d.id);
  assert.deepEqual([ids('alle', 'befund'), ids('alle', 'upload'), ids('done', 'befund'), ids('review', 'befund')], [[2, 1, 3], [3, 2, 1], [1, 3], []]);
});

test('Hochladetag, Anzeige und Status der Werte', () => {
  const now = new Date(2026, 0, 2, 0, 30);
  const utc = (d) => d.toISOString().slice(0, 19).replace('T', ' ');
  assert.deepEqual([[2026, 0, 2, 0, 10], [2026, 0, 1, 23, 50], [2025, 11, 24, 12]].map((a) => uploadDay(utc(new Date(...a)), now)), ['heute', 'gestern', 'am 24.12.2025']);
  assert.deepEqual([{ value: 0.5, value_text: '< 0,5' }, { value: null, value_text: 'negativ' }, { value: 12, value_text: 'zwölf' }].map(shownValue), ['< 0,5', 'negativ', '12']);
  assert.deepEqual([{ value: 1 }, { value: null, ref_low: 1 }, { value: 0, ref_low: 1 }, { value: 9, ref_high: 5 }, { value: 5, ref_high: 5 }].map(refStatus), [null, null, 'low', 'high', 'ok']);
});
