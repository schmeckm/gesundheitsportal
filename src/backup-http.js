// Backup als Datei und Umzug im Browser. Nur Admins, nach accountRoutes.
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import multer from 'multer';
import { snapshot, verifyBackup, installBackup, duringRestore } from './backup.js';
import { zipStore, unzipStore } from './zip.js';
import { DATA_DIR } from './backup-status.js';
import { openDatabase } from './sqlite.js';

const PENDING = path.join(DATA_DIR, 'restore-pending');

// Erst den vollständigen, geprüften Ordner zum Einspielen freigeben.
export function stageBackup(buffer) {
  if (fs.existsSync(PENDING)) throw new Error('Eine Wiederherstellung wartet bereits auf den Neustart.');
  const files = unzipStore(buffer);
  const dir = fs.mkdtempSync(path.join(DATA_DIR, 'restore-upload-'));
  try {
    fs.mkdirSync(path.join(dir, 'scans'), { mode: 0o700 });
    for (const { name, data } of files) {
      if (name !== 'health.db' && !/^scans\/[a-zA-Z0-9_-]+\.enc$/.test(name)) throw new Error('Unbekannter Eintrag im Backup.');
      fs.writeFileSync(path.join(dir, name), data, { flag: 'wx', mode: 0o600 });
    }
    // Alte, unverschlüsselte Exporte im temporären Ordner migrieren.
    const db = openDatabase(path.join(dir, 'health.db'), { fileMustExist: true });
    try {
      db.prepare('SELECT id FROM persons LIMIT 1').get();
      db.prepare('SELECT id FROM measurements LIMIT 1').get();
    } finally {
      db.close();
    }
    verifyBackup(dir);
    fs.renameSync(dir, PENDING);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export function applyPendingRestore() {
  if (!fs.existsSync(PENDING)) return;
  duringRestore(() => {
    verifyBackup(PENDING);
    installBackup(PENDING);
    fs.rmSync(PENDING, { recursive: true, force: true });
    console.log('Wiederherstellung abgeschlossen. Der bisherige Stand liegt unter vor-wiederherstellung-* im Datenverzeichnis.');
  });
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
    if (fs.existsSync(PENDING)) return res.status(409).json({ error: 'Eine Wiederherstellung wartet bereits auf den Neustart.' });
    try {
      stageBackup(req.file.buffer);
    } catch {
      return res.status(400).json({ error: 'Backup unvollständig oder nicht lesbar. Bitte Datei, Schlüssel und Scans prüfen. Der bisherige Stand bleibt erhalten.' });
    }
    res.json({ ok: true, restart: true, message: 'Die Datei ist geprüft. Beim nächsten Start spielt das Portal sie ein. Bitte das Portal jetzt neu starten.' });
  });
}
