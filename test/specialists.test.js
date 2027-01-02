import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import Database from './open-db.js';

test('Fachassistenten prüfen Auswahl, Akte, Anbieter und Belege mit simulierten Antworten', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heimakte-fach-'));
  const log = path.join(dir, 'log'), answers = path.join(dir, 'answers');
  const env = {
    PATH:process.env.PATH, PORT:'42791', DB_PATH:path.join(dir,'test.db'), SCAN_DIR:path.join(dir,'scans'),
    APP_USER:'test', APP_PASSWORD:'test-passwort', APP_ENCRYPTION_KEY:Buffer.alloc(32,1).toString('base64'),
    ANTHROPIC_API_KEY:'test', MOCK_LOG:log, MOCK_ANSWERS:answers,
  };
  const respond = refs => fs.writeFileSync(answers, JSON.stringify({claude:{
    stop_reason:'end_turn',content:[{type:'text',text:JSON.stringify({sections:[{text:'Testantwort',refs}]})}]
  }}));
  respond([1]);
  fs.writeFileSync(log,'');
  const srv = spawn(process.execPath,['--import','./test/mock-providers.mjs','--import','./test/agreed.mjs','src/server.js'],{env,stdio:'ignore'});
  let db;
  t.after(async () => {
    db?.close();
    if (srv.exitCode == null && !srv.signalCode) await new Promise(resolve => { srv.once('exit',resolve); srv.kill(); });
    fs.rmSync(dir,{force:true,recursive:true});
  });
  const url = 'http://127.0.0.1:' + env.PORT;
  for (let i=0;i<300;i++) {
    try { if ((await fetch(url+'/healthz')).ok) break; } catch {}
    await new Promise(resolve => setTimeout(resolve,100));
  }
  const root = url + '/api/chat/specialists';
  assert.equal((await fetch(root)).status,401);
  const login = await fetch(url+'/api/login',{method:'POST', headers:{'content-type':'application/json'},body:JSON.stringify({username:env.APP_USER,password:env.APP_PASSWORD})});
  const headers = {cookie:login.headers.get('set-cookie').split(';')[0],'content-type':'application/json'};
  const get = async mode => (await fetch(root + mode,{headers})).json();
  const send = (mode,body) => fetch(root + '/' + mode,{headers,method:'POST',body:JSON.stringify(body)});
  assert.equal((await get('')).length,6);
  db = new Database(env.DB_PATH);
  db.prepare('INSERT INTO persons (id) VALUES (2)').run();
  const add = db.prepare("INSERT INTO measurements (parameter,measured_on,value,unit,source,person_id) VALUES (?,?,?,?,?,?)");
  add.run('TSH','2026-01-01',2,'mU/l','lab',1);
  add.run('Testwert A','2026-01-02',5,'x','lab',1);
  add.run('Fremde Akte','2026-01-02',9,'x','lab',2);
  add.run('Eiweiss (Ernährung)','2026-01-02',50,'g','apple',1);
  add.run('Eiweiss (Ernährung)','2026-01-04',70,'g','apple',1);
  add.run('Trainingsminuten','2026-01-02',20,'min','apple',1);
  db.prepare("INSERT INTO intakes(medication,dose,taken_at,slot,person_id) VALUES ('L-Thyroxin','Testdosis','2026-01-04T08:00','morgens',1)").run();
  db.prepare("INSERT INTO questions(text,person_id) VALUES ('Testfrage',1)").run();
  const preview = await get('/labs');
  assert.equal(preview.rows.length,2);
  assert.doesNotMatch(JSON.stringify(preview), /Fremde|Testdosis|Eiweiss|Trainingsminuten/);
  assert.match((await get('/nutrition')).rows[0],/Eiweiss.*60.*2 erfasste Tage/);
  assert.match((await get('/fitness')).rows[0],/Trainingsminuten/);
  assert.match((await get('/medicine')).rows[0],/Testdosis/);
  const thyroid = (await get('/thyroid')).rows.join(' ');
  assert.match(thyroid,/TSH.*Testdosis/);
  assert.doesNotMatch(thyroid,/Testwert A/);
  assert.match((await get('/visit')).rows[0],/Testfrage/);
  const request = {provider:'claude',message:'Test',indices:[1],version:preview.version};
  for (const indices of [[],[-1],[2],[0,0],['1']]) assert.equal((await send('labs',{...request,indices})).status,400);
  assert.equal((await send('labs',{...request,provider:'openai'})).status,409);
  assert.equal((await send('thyroid',request)).status,409);
  assert.equal(fs.readFileSync(log,'utf8'),'');
  const response = await send('labs',request);
  assert.equal(response.status,200);
  assert.deepEqual((await response.json()).sections,[{text:'Testantwort',sources:[preview.rows[1]]}]);
  const transmitted = JSON.parse(fs.readFileSync(log,'utf8')).body.messages[0].content[0].text;
  assert.deepEqual(JSON.parse(transmitted),{frage:'Test',eintraege:[{nr:1,text:preview.rows[1]}]});
  respond([2]);
  assert.equal((await send('labs',request)).status,502);
  add.run('Neu','2026-01-05',3,'x','lab',1);
  assert.equal((await send('labs',request)).status,409);
  assert.equal(fs.readFileSync(log,'utf8').trim().split('\n').length,2);
});
