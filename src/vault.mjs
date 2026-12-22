import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID } from 'node:crypto';
import { enroll, unlock, digest, hash, encryptEvidence, decryptEvidence,
  wrap, unwrap, append, validate } from './crypto.mjs';

export const MAX=10*1024*1024;
export function check(condition,message,status=400) {
  if (!condition) throw Object.assign(Error(message),{status});
}
export const clean = (value,max) => typeof value==='string' && value.length<=max &&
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
      CREATE TABLE IF NOT EXISTS historical(fingerprint TEXT PRIMARY KEY,name TEXT NOT NULL,keys TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS decisions(seq INTEGER PRIMARY KEY,at TEXT,actor TEXT,subject TEXT,action TEXT,reason TEXT);
      CREATE TABLE IF NOT EXISTS stamps(id TEXT REFERENCES evidence(id),head TEXT,receipt TEXT,PRIMARY KEY(id,head));
    `);
  }
  identity(name) {
    const row=this.db.prepare('SELECT identity FROM investigators WHERE name=?').get(name);
    return row && {role:'investigator',...JSON.parse(row.identity)};
  }
  account(name,password,create=false) {
    check(typeof name==='string' && /^[a-z][a-z0-9._-]{2,31}$/.test(name),'Use 3–32 lowercase letters, numbers, dots, underscores or hyphens. Start with a letter.');
    check(typeof password==='string' && password.length>=12 && password.length<=256,'Use a passphrase of 12–256 characters.');
    if (create) {
      check(!this.identity(name),'Investigator ID already in use.',409);
      this.db.prepare('INSERT INTO investigators VALUES(?,?)').run(name,JSON.stringify(enroll(name,password)));
    }
    const identity=this.identity(name);
    check(!identity?.revoked,'Account revoked.',403);
    try { return unlock(identity,password); }
    catch { check(false,'Unable to unlock this account.',401); }
  }
  directory() {
    return this.db.prepare('SELECT identity FROM investigators ORDER BY name').all().map(row=>{
      const {name,keys,role='investigator',revoked=null}=JSON.parse(row.identity);
      return {name,role,revoked,fingerprint:digest(keys),holdings:this.owned(name)};
    });
  }
  view({meta,events}) {
    const stamps=this.db.prepare('SELECT head FROM stamps WHERE id=?').all(meta.id).map(r=>r.head);
    return {...meta,head:digest(events.at(-1)),stamps,events:events.map(({body})=>body)};
  }
  list(actor) {
    const role=this.authority(actor);
    if(role==='administrator')return [];
    if(role==='auditor')return this.db.prepare('SELECT record FROM evidence ORDER BY rowid DESC').all().map(r=>this.view(JSON.parse(r.record)));
    return this.db.prepare('SELECT record FROM evidence WHERE owner=? ORDER BY rowid DESC')
      .all(actor.name).map(row=>this.view(JSON.parse(row.record)));
  }
  intake(actor,{caseId,filename,note=''},bytes) {
    this.authority(actor,['investigator']);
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
  authority(actor,roles) {
    const user=this.identity(actor?.name);
    check(user && !user.revoked && digest(user.keys)===digest(actor.keys),'Account revoked or keys changed. Sign in again.',401);
    if(roles)check(roles.includes(user.role),'This role cannot perform that operation.',403);
    return user.role;
  }
  log(actor,subject,action,reason) {
    this.db.prepare('INSERT INTO decisions(at,actor,subject,action,reason) VALUES(?,?,?,?,?)')
      .run(new Date().toISOString(),actor,subject,action,reason);
  }
  decisions(actor) {
    const role=this.authority(actor);
    return role==='investigator'?[]:this.db.prepare('SELECT * FROM decisions ORDER BY seq DESC LIMIT 200').all();
  }
  transaction(fn){
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const value=fn();
      this.db.exec('COMMIT');
      return value;
    } catch(error) {
      if(this.db.isTransaction)this.db.exec('ROLLBACK');
      throw error;
    }
  }
  bootstrap(name){
    this.transaction(()=>{
      check(!this.directory().some(d=>d.role==='administrator'),'An administrator already exists.',409);
      const user=this.identity(name);
      check(user && !user.revoked && !this.owned(name),'Use an enrolled account without evidence.');
      this.writeUser({...user,role:'administrator'});
      this.log('local operator',name,'administrator','Initial enrollment');
    });
  }
  owned(name){
    return this.db.prepare('SELECT count(*) AS count FROM evidence WHERE owner=?').get(name).count;
  }
  writeUser(user){
    this.db.prepare('UPDATE investigators SET identity=? WHERE name=?').run(JSON.stringify(user),user.name);
  }
  manage(actor,{name,role,reason,fingerprint}){
    return this.transaction(()=>{
      this.authority(actor,['administrator']);
      check(typeof name==='string' && name!==actor.name,'Select another account.');
      const target=this.identity(name);
      check(target && !target.revoked && fingerprint===digest(target.keys),'Refresh the directory and confirm the active key.',409);
      check(clean(reason,250)&&reason.trim(),'Give a reason for this decision.');
      check(['administrator','investigator','auditor','revoke'].includes(role) && target.role!==role,'Choose a new role or revoke.');
      if(role==='revoke') target.revoked=new Date().toISOString();
      else {
        check(!this.owned(name),'Transfer all exhibits before changing this role.',409);
        target.role=role;
      }
      this.writeUser(target);
      this.log(actor.name,name,role,reason.trim());
      return {ok:true};
    });
  }
  rotate(actor,password,demo=false) {
    return this.transaction(()=>{
      const role=this.authority(actor);
      if(!demo)this.account(actor.name,password);
      else password=randomBytes(32).toString('hex');
      const identity={...this.identity(actor.name),...enroll(actor.name,password),role};
      const next=unlock(identity,password);
      const previous=digest(actor.keys);
      this.db.prepare('INSERT INTO historical VALUES(?,?,?)').run(previous,actor.name,JSON.stringify(actor.keys));
      this.writeUser(identity);
      const rows=this.db.prepare('SELECT id FROM evidence WHERE owner=?').all(actor.name);
      for(const {id} of rows){
        const {record,key}=this.inspect(id,actor);
        try {
          record.envelope=wrap(key,next,id);
          append(record,actor,'rotate','Custodian key rotation',next);
          validate(record,this.lookup().get);
          this.db.prepare('UPDATE evidence SET record=? WHERE id=?').run(JSON.stringify(record),id);
        } finally {key.fill(0);}
      }
      this.log(actor.name,actor.name,'rotate',previous+' → '+digest(next.keys));
      return next;
    });
  }
  lookup(){
    const archive=Object.create(null),directory=Object.create(null);
    const get=(name,fp)=>{
      if(archive[fp]?.name===name)return archive[fp].keys;
      const keys=directory[name]??=this.identity(name).keys;
      if(digest(keys)===fp)return keys;
      const old=this.db.prepare('SELECT keys FROM historical WHERE fingerprint=? AND name=?').get(fp,name);
      check(old,'Unknown historical key.',422);
      archive[fp]={name,keys:JSON.parse(old.keys)};
      return archive[fp].keys;
    };
    return {get,directory,archive};
  }
  inspect(id,actor){
    const row=this.db.prepare('SELECT owner,record,blob FROM evidence WHERE id=?').get(id);
    check(row && (!actor||row.owner===actor.name),'Evidence unavailable.',404);
    const record=JSON.parse(row.record);
    const {meta,events,blobHash,envelope}=record;
    const lookup=this.lookup();
    const head=validate(record,lookup.get);
    const last=events.at(-1).body;
    check(meta.id===id && last.owner===row.owner && envelope.id===id &&
      envelope.to===row.owner && envelope.fingerprint===last.recipient &&
      (!actor || envelope.fingerprint===digest(actor.keys)) &&
      last.wrapped===digest(envelope) && hash(row.blob)===blobHash,'Integrity check failed.',422);
    if(!actor)return {record,head,lookup};
    const key=unwrap(envelope,actor);
    try{
      const bytes=decryptEvidence(key,Buffer.from(row.blob),meta);
      check(hash(bytes)===meta.sha256 && bytes.length===meta.size,'Integrity check failed.',422);
      return {record,key,bytes,head,lookup};
    }catch(e){key.fill(0);throw e;}
  }
  recordStamp(actor,id,head,receipt){
    this.authority(actor,['investigator','custodian']);
    const report=this.act(actor,id,'report');
    check(report.head===head,'Evidence changed during timestamping. Retry.',409);
    this.db.prepare('INSERT OR REPLACE INTO stamps VALUES(?,?,?)').run(id,head,JSON.stringify(receipt));
  }
  act(actor,id,action,{to,note='',fingerprint}={}) {
    check(['verify','checkpoint','transfer','download','report'].includes(action),'Unknown action.');
    check(clean(note,500),'Enter a single line up to 500 characters.');
    try {
      return this.transaction(()=>{
        const role=this.authority(actor,action==='report'?['investigator','auditor','custodian']:['investigator','custodian']);
        const {record,key,bytes,head,lookup}=this.inspect(id,role==='auditor'?null:actor);
        try {
          if(action==='report'){
            const {meta,events,blobHash}=record;
            const stamps=this.db.prepare('SELECT receipt FROM stamps WHERE id=?').all(id).map(r=>JSON.parse(r.receipt));
            return {format:'QuantumVault/v2',meta,events,blobHash,head,directory:lookup.directory,archive:lookup.archive,stamps};
          }
          if(action==='transfer'){
            const recipient=typeof to==='string' && this.identity(to);
            check(recipient && recipient.role==='investigator' && !recipient.revoked && recipient.name===to &&
              to!==actor.name && digest(recipient.keys)===fingerprint,'Select an active investigator and confirm their current fingerprint.');
            check(note.trim(),'Enter the reason for transfer.');
            record.envelope=wrap(key,recipient,id);
          }
          append(record,actor,action,note);
          validate(record,lookup.get);
          this.db.prepare('UPDATE evidence SET record=?,owner=? WHERE id=?')
            .run(JSON.stringify(record),record.envelope.to,id);
          return action==='download'?bytes:this.view(record);
        } finally {key?.fill(0);}
      });
    }catch(e){
      if(e.status)throw e;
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
  const admin=vault.account('admin.casey',password,true);
  const auditor=vault.account('audit.jordan',password,true);
  vault.bootstrap(admin.name);
  vault.manage(admin,{name:auditor.name,role:'auditor',reason:'Demo oversight',fingerprint:digest(auditor.keys)});
  actors.push(admin,auditor);
  return {vault,actors};
}
