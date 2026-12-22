import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID } from 'node:crypto';
import { enroll, unlock, digest, hash, encryptEvidence, decryptEvidence,
  wrap, unwrap, append, validate } from './crypto.mjs';

export const MAX=10*1024*1024;
export function check(condition,message,status=400) {
  if (!condition) throw Object.assign(Error(message),{status});
}
const clean = (value,max) => typeof value==='string' && value.length<=max &&
  !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(value);
export class Vault {
  constructor(path=':memory:') {
    this.db=new DatabaseSync(path);
    this.db.exec(`
      PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS investigators(name TEXT PRIMARY KEY, identity TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS evidence(id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES investigators(name),
        record TEXT NOT NULL, blob BLOB NOT NULL);
      CREATE INDEX IF NOT EXISTS custody ON evidence(owner);
    `);
  }
  identity(name) {
    const row=this.db.prepare('SELECT identity FROM investigators WHERE name=?').get(name);
    return row && JSON.parse(row.identity);
  }
  account(name,password,create=false) {
    check(typeof name==='string' && /^[a-z][a-z0-9._-]{2,31}$/.test(name),'Use 3–32 lowercase letters, numbers, dots, underscores or hyphens. Start with a letter.');
    check(typeof password==='string' && password.length>=12 && password.length<=256,'Use a passphrase of 12–256 characters.');
    if (create) {
      check(!this.identity(name),'Investigator ID already in use.',409);
      this.db.prepare('INSERT INTO investigators VALUES(?,?)').run(name,JSON.stringify(enroll(name,password)));
    }
    try { return unlock(this.identity(name),password); }
    catch { check(false,'Unable to unlock this account.',401); }
  }
  directory() {
    return this.db.prepare('SELECT identity FROM investigators ORDER BY name').all().map(row=>{
      const {name,keys}=JSON.parse(row.identity);
      return {name,fingerprint:digest(keys)};
    });
  }
  view({meta,events}) {
    return {...meta,head:digest(events.at(-1)),events:events.map(({body})=>body)};
  }
  list(actor) {
    return this.db.prepare('SELECT record FROM evidence WHERE owner=? ORDER BY rowid DESC')
      .all(actor.name).map(row=>this.view(JSON.parse(row.record)));
  }
  intake(actor,{caseId,filename,note=''},bytes) {
    check(clean(caseId,48) && caseId.trim(),'Enter a case ID up to 48 characters.');
    check(clean(filename,180) && filename.trim() && !/[\\/]/.test(filename),'Invalid filename.');
    check(clean(note,500),'Enter a single line up to 500 characters.');
    check(bytes.length>0 && bytes.length<=MAX,'Choose a non-empty file up to 10 MiB.');
    const meta={id:randomUUID(),caseId:caseId.trim(),filename,size:bytes.length,sha256:hash(bytes)};
    const key=randomBytes(32);
    try {
      const blob=encryptEvidence(key,bytes,meta);
      const record={meta,blobHash:hash(blob),envelope:wrap(key,actor,meta.id),events:[]};
      append(record,actor,'intake',note);
      this.db.prepare('INSERT INTO evidence VALUES(?,?,?,?)').run(meta.id,actor.name,JSON.stringify(record),blob);
      return this.view(record);
    } finally { key.fill(0); }
  }
  act(actor,id,action,{to,note='',fingerprint}={}) {
    check(['verify','checkpoint','transfer','download','report'].includes(action),'Unknown action.');
    check(clean(note,500),'Enter a single line up to 500 characters.');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const row=this.db.prepare('SELECT record,blob FROM evidence WHERE id=? AND owner=?').get(id,actor.name);
      check(row,'Evidence unavailable.',404);
      const record=JSON.parse(row.record);
      const {meta,events,blobHash,envelope}=record;
      const directory=Object.create(null);
      const lookup=name=>directory[name]??=this.identity(name).keys;
      const head=validate(record,lookup);
      const last=events.at(-1).body;
      check(meta.id===id && last.owner===actor.name && envelope.id===id &&
        envelope.to===actor.name && envelope.fingerprint===digest(actor.keys) &&
        last.wrapped===digest(envelope) && hash(row.blob)===blobHash,'Integrity check failed.',422);
      const key=unwrap(envelope,actor);
      try {
        const bytes=decryptEvidence(key,Buffer.from(row.blob),meta);
        check(hash(bytes)===meta.sha256 && bytes.length===meta.size,'Integrity check failed.',422);
        if (action==='report') {
          this.db.exec('COMMIT');
          return {format:'QuantumVault/v1',meta,blobHash,events,directory,head};
        }
        if (action==='transfer') {
          const recipient=typeof to==='string' && this.identity(to);
          check(recipient && recipient.name===to && to!==actor.name && digest(recipient.keys)===fingerprint,
            'Select another investigator and confirm their current fingerprint.');
          check(note.trim(),'Enter the reason for transfer.');
          record.envelope=wrap(key,recipient,id);
        }
        append(record,actor,action,note);
        validate(record,lookup);
        this.db.prepare('UPDATE evidence SET record=?,owner=? WHERE id=?')
          .run(JSON.stringify(record),record.envelope.to,id);
        this.db.exec('COMMIT');
        return action==='download' ? bytes : this.view(record);
      } finally { key.fill(0); }
    } catch (e) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK');
      if (e.status) throw e;
      check(false,'Integrity check failed. No evidence released.',422);
    }
  }
}

export function demo() {
  const vault=new Vault();
  const password=randomBytes(32).toString('hex');
  const actors=['alex.morgan','riley.chen'].map(name=>vault.account(name,password,true));
  const [alex,riley]=actors;
  const samples=[
    ['IR-042','access-log.csv','time,action,result\n09:02,signin,success','Synthetic access log'],
    ['IR-017','device-inventory.json','{"devices":["lab-01","lab-02"]}','Training inventory'],
    ['IR-036','interview-notes.txt','Simulated interview with training participant.','Intake exercise'],
    ['IR-042','timeline.csv','time,event\n10:05,device collected','Exercise timeline'],
    ['IR-036','collection-report.txt','Training exhibit from the simulated workstation.','Lab workstation 04']
  ];
  samples.forEach(([caseId,filename,text,note],i)=>{
    const {id}=vault.intake(i===4?riley:alex,{caseId,filename,note},Buffer.from(text));
    if(i===4) vault.act(riley,id,'transfer',{to:alex.name,fingerprint:digest(alex.keys),note:'Assigned for review'});
    if(i%2===0) vault.act(alex,id,'checkpoint');
    else if(i===1) vault.act(alex,id,'verify');
  });
  return {vault,actors};
}
