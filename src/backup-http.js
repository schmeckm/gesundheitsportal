// Backup als Datei und Umzug im Browser. Nur Admins, nach accountRoutes.
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import multer from 'multer';
import { snapshot } from './backup.js';
import { zipStore, unzipStore } from './zip.js';
import { DATA_DIR } from './backup-status.js';
import { isPlainSqlite, openDatabase } from './sqlite.js';

const DB_PATH = process.env.DB_PATH || './data/health.db';
const SCAN_DIR = process.env.SCAN_DIR || './data/scans';
const PENDING = path.join(DATA_DIR, 'restore-pending');

export function applyPendingRestore() {
  if (!fs.existsSync(path.join(PENDING, 'health.db'))) return;
  fs.copyFileSync(path.join(PENDING, 'health.db'), DB_PATH);
  const scans = path.join(PENDING, 'scans');
  fs.mkdirSync(SCAN_DIR, { recursive: true });
  if (fs.existsSync(scans)) {
    for (const name of fs.readdirSync(SCAN_DIR)) if (name.endsWith('.enc')) fs.rmSync(path.join(SCAN_DIR, name), { force: true });
    for (const name of fs.readdirSync(scans)) fs.copyFileSync(path.join(scans, name), path.join(SCAN_DIR, name));
  }
  fs.rmSync(PENDING, { recursive: true, force: true });
  console.log('Wiederherstellung aus der Browser-Datei ist eingespielt.');
}

export function backupHttpRoutes(app) {
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 512 * 1024 * 1024 } });

  app.get('/api/admin/backup/file', async (req, res) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-bak-'));
    try {
      await snapshot(dir);
      const files = [{ name: 'health.db', data: fs.readFileSync(path.join(dir, 'health.db')) }];
      const scans = path.join(dir, 'scans');
      if (fs.existsSync(scans)) for (const name of fs.readdirSync(scans)) files.push({ name: `scans/${name}`, data: fs.readFileSync(path.join(scans, name)) });
      const zip = zipStore(files);
      res.set({ 'content-type': 'application/zip', 'content-disposition': 'attachment; filename="heimakte-backup.zip"', 'cache-control': 'no-store' });
      res.send(zip);
    } catch (err) {
      res.status(500).json({ error: err.message || 'Das Backup liess sich nicht erzeugen.' });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  app.post('/api/admin/backup/restore', upload.single('file'), (req, res) => {
    if (!req.file?.buffer) return res.status(400).json({ error: 'Bitte die Backup-Datei wählen.' });
    let files;
    try { files = unzipStore(req.file.buffer); } catch (err) { return res.status(400).json({ error: err.message }); }
    const dbFile = files.find((f) => f.name === 'health.db' || f.name.endsWith('/health.db'));
    if (!dbFile) return res.status(400).json({ error: 'In der Datei fehlt health.db.' });
    fs.rmSync(PENDING, { recursive: true, force: true });
    fs.mkdirSync(path.join(PENDING, 'scans'), { recursive: true, mode: 0o700 });
    const target = path.join(PENDING, 'health.db');
    fs.writeFileSync(target, dbFile.data);
    try {
      const db = isPlainSqlite(target) ? openDatabase(target) : openDatabase(target, { readonly: true });
      if (db.pragma('integrity_check', { simple: true }) !== 'ok') throw new Error('integrity');
      db.close();
    } catch {
      fs.rmSync(PENDING, { recursive: true, force: true });
      return res.status(400).json({ error: 'Die Datenbank in der Datei lässt sich mit diesem Schlüssel nicht öffnen.' });
    }
    for (const f of files) {
      const base = f.name.replace(/^.*scans\//, '');
      if (f.name.includes('scans/') && base.endsWith('.enc')) fs.writeFileSync(path.join(PENDING, 'scans', base), f.data);
    }
    res.json({ ok: true, restart: true, message: 'Die Datei ist geprüft. Beim nächsten Start spielt das Portal sie ein. Bitte das Portal jetzt neu starten.' });
  });
}
