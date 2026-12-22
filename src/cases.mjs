import {randomBytes,randomUUID} from 'node:crypto';
import {Vault,check,clean,MAX} from './vault.mjs';
import {algorithms,enroll,unlock,protectKeys,append,validate,digest,hash,wrap,unwrap,encryptEvidence,decryptEvidence,readPublic} from './crypto.mjs';

const specialists=['scientist','expert'];
const officers=['lead','officer'];
const globalReaders=['auditor','administrator'];
const teamRoles=['collector','officer',...specialists];
const operational=[...teamRoles,'lead','custodian'];
const roles=[...globalReaders,...operational];
const badgeOf=n=>'QV-'+String(n).padStart(6,'0');
const notFound=()=>check(false,'Case or exhibit unavailable.',404);
const text=(s,max)=>clean(s,max)&&s.trim().length>0;
const evidenceViewer=(role,name,meta)=>role==='collector'||(role==='officer'&&meta.submittedBy===name);

// All case operations and HTTP sessions use this service. The smaller Vault
// engine is also used independently by synthetic, in-memory performance tests.
export class CaseVault extends Vault {
  constructor(path){
    super(path);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS officers(number INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE REFERENCES investigators(name), baseline TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS cases(id TEXT PRIMARY KEY,description TEXT NOT NULL,
        lead TEXT REFERENCES investigators(name), custodian TEXT NOT NULL REFERENCES investigators(name),created TEXT);
      CREATE TABLE IF NOT EXISTS team(caseId TEXT REFERENCES cases(id),name TEXT REFERENCES investigators(name),
        membership TEXT UNIQUE NOT NULL, PRIMARY KEY(caseId,name));
      CREATE TABLE IF NOT EXISTS permits(id TEXT PRIMARY KEY,item TEXT REFERENCES evidence(id),name TEXT REFERENCES investigators(name),
        membership TEXT NOT NULL,kind TEXT NOT NULL,reason TEXT NOT NULL,status TEXT NOT NULL,created TEXT NOT NULL,
        decision TEXT,box TEXT,authorization TEXT);
      CREATE UNIQUE INDEX IF NOT EXISTS open_permit ON permits(item,name) WHERE status IN ('pending','approved');
      CREATE TABLE IF NOT EXISTS previews(item TEXT REFERENCES evidence(id),name TEXT REFERENCES investigators(name),
        fingerprint TEXT,box TEXT,PRIMARY KEY(item,name));
    `);
    this.transaction(()=>{
      if(!this.db.prepare('PRAGMA table_info(officers)').all().some(c=>c.name==='badge')){
        this.db.exec("ALTER TABLE officers ADD COLUMN badge TEXT COLLATE NOCASE; UPDATE officers SET badge=printf('QV-%06d',number)");
      }
      this.db.exec(`
        CREATE UNIQUE INDEX IF NOT EXISTS officer_badge ON officers(badge COLLATE NOCASE);
        CREATE TABLE IF NOT EXISTS applications(name TEXT PRIMARY KEY,badge TEXT UNIQUE COLLATE NOCASE,
          identity TEXT NOT NULL,created TEXT NOT NULL,id TEXT UNIQUE NOT NULL);
      `);
    });
    if(this.db.prepare('PRAGMA user_version').get().user_version<3)this.transaction(()=>{
      // Legacy holders keep their keys. Existing signed manifests and bytes are never rewritten.
      for(const row of this.db.prepare('SELECT name FROM investigators WHERE name NOT IN (SELECT name FROM officers)').all()){
        const user=this.identity(row.name);
        if(user.role==='investigator')user.role=this.owned(user.name)?'custodian':'collector';
        this.writeUser(user);
      }
      for(const r of this.db.prepare('SELECT owner,record FROM evidence WHERE json_extract(record,\'$.meta.caseId\') NOT IN (SELECT id FROM cases)').all()){
        const {meta,events}=JSON.parse(r.record);
        this.db.prepare('INSERT OR IGNORE INTO cases VALUES(?,?,?,?,?)').run(meta.caseId,'Imported case from QuantumVault 0.2',null,r.owner,events[0].body.at);
        this.addMember(meta.caseId,r.owner);
      }
      this.db.exec('PRAGMA user_version=3');
    });
    if(this.db.prepare('PRAGMA user_version').get().user_version===3)this.db.exec('PRAGMA user_version=4');
  }
  writeUser(user){
    super.writeUser(user);
    if(!this.badge(user.name)){
      const {lastInsertRowid}=this.db.prepare("INSERT INTO officers(name,baseline) VALUES(?,'')").run(user.name);
      this.db.prepare('UPDATE officers SET badge=? WHERE name=?').run(badgeOf(lastInsertRowid),user.name);
    }
    this.db.prepare('UPDATE officers SET baseline=? WHERE name=?').run(digest({user,badge:this.badge(user.name)}),user.name);
  }
  badge(name){
    return this.db.prepare('SELECT badge FROM officers WHERE name=?').get(name)?.badge;
  }
  checkBadge(name,badge){
    check(!this.identity(name)&&!this.db.prepare('SELECT 1 FROM officers WHERE badge=? COLLATE NOCASE').get(badge),
      'Badge or generated officer ID is already in use.',409);
    // The existing QV-xxxxxx badge must not be another officer’s generated login.
    check(!this.db.prepare('SELECT 1 FROM officers WHERE badge=? COLLATE NOCASE').get(name),
      'This number matches a legacy badge. Use a different badge.',409);
  }
  insertProfile(user,badge){
    this.checkBadge(user.name,badge);
    this.db.prepare('INSERT INTO investigators(name,identity) VALUES(?,?)').run(user.name,JSON.stringify(user));
    this.db.prepare("INSERT INTO officers(name,baseline,badge) VALUES(?,'',?)").run(user.name,badge);
    this.writeUser(user);
  }
  enrollOfficer(actor,{fullName,badge,role,password}){
    if(actor)this.authority(actor,['administrator']);
    check(operational.includes(role),'Choose one of the six officer roles.',403);
    check(text(fullName,100),'Enter the full name, up to 100 characters.');
    check(typeof badge==='string'&&/^[a-z0-9][a-z0-9-]{0,23}$/i.test(badge.trim()),
      'Enter a badge number of 1–24 letters, digits or hyphens.');
    check(typeof password==='string'&&password.length>=12&&password.length<=256,'Use a password of 12–256 characters.');
    badge=badge.trim().toUpperCase();
    const name='qv-'+badge.toLowerCase();
    return this.transaction(()=>{
      this.checkBadge(name,badge);
      check(!this.db.prepare('SELECT 1 FROM applications WHERE name=?').get(name),'That badge has a pending request.',409);
      const user={...enroll(name,password),displayName:fullName.trim(),role};
      if(actor){
        this.insertProfile(user,badge);
        this.log(actor.name,name,'officer created',role+' · '+badge);
      }else{
        this.db.prepare('INSERT INTO applications VALUES(?,?,?,?,?)')
          .run(name,badge,JSON.stringify(user),new Date().toISOString(),randomUUID());
        this.log(name,name,'enrollment requested',role+' · '+badge);
      }
      return {name,badge,role,pending:!actor};
    });
  }
  applications(actor){
    this.authority(actor,['administrator']);
    return this.db.prepare('SELECT * FROM applications ORDER BY created').all().map(({name,badge,identity,created,id})=>{
      const {displayName,role}=JSON.parse(identity);
      return {name,badge,displayName,role,created,id};
    });
  }
  decideEnrollment(actor,{id,decision}){
    this.authority(actor,['administrator']);
    check(typeof id==='string'&&['approve','deny'].includes(decision),'Choose an application and decision.');
    return this.transaction(()=>{
      const row=this.db.prepare('SELECT * FROM applications WHERE id=?').get(id);
      check(row,'This request is no longer pending.',409);
      if(decision==='approve'){
        const user=JSON.parse(row.identity);
        check(operational.includes(user.role)&&user.name===row.name&&user.name==='qv-'+row.badge.toLowerCase(),'Invalid application.',403);
        this.insertProfile(user,row.badge);
      }
      this.db.prepare('DELETE FROM applications WHERE id=?').run(id);
      this.log(actor.name,row.name,decision==='approve'?'enrollment approved':'enrollment denied',row.badge);
      return {name:row.name};
    });
  }
  changeInitialPassword(actor,password){
    return this.transaction(()=>{
      this.authority(actor);
      const user=this.identity(actor.name);
      check(user.initialPassword===true&&actor.initialPassword===true,'Initial password was already changed.',409);
      check(typeof password==='string'&&password.length>=12&&password.length<=256,'Use a password of 12–256 characters.');
      let same=false;
      try{unlock(user,password);same=true;}catch{}
      check(!same,'Choose a password different from the temporary one.');
      const updated={...user,...protectKeys(actor,password)};
      delete updated.initialPassword;
      this.writeUser(updated);
      this.log(actor.name,actor.name,'password changed','Initial setup completed');
      return {...actor,initialPassword:false};
    });
  }
  account(name,password,create=false){
    if(create)return this.transaction(()=>{
      const actor=super.account(name,password,true);
      this.writeUser({...this.identity(name),role:'collector'});
      return {...actor,badge:this.badge(name)};
    });
    const actor=super.account(typeof name==='string'?name.trim().toLowerCase():name,password);
    this.authority(actor);
    return {...actor,badge:this.badge(actor.name),initialPassword:!!this.identity(actor.name).initialPassword};
  }
  authority(actor,allowed){
    const role=super.authority(actor,allowed);
    const row=this.db.prepare('SELECT baseline FROM officers WHERE name=?').get(actor.name);
    check(row?.baseline===digest({user:this.identity(actor.name),badge:this.badge(actor.name)}),'Account integrity check failed.',403);
    return role;
  }
  directory(){
    return super.directory().map(d=>({...d,badge:this.badge(d.name),displayName:this.identity(d.name).displayName||d.name}));
  }
  decisions(actor){
    return this.authority(actor)==='auditor'?super.decisions(actor):[];
  }
  manage(actor,{name,role,reason,fingerprint}){
    return this.transaction(()=>{
      this.authority(actor,['administrator']);
      check(typeof name==='string'&&name!==actor.name,'Choose another account.');
      const user=this.identity(name);
      check(user&&!user.revoked&&digest(user.keys)===fingerprint,'Refresh the directory first.',409);
      check(text(reason,250),'Give a reason for the decision.');
      check(!globalReaders.includes(user.role),'System accounts are protected.',403);
      check(role!==user.role&&[...operational,'revoke'].includes(role),'Choose an officer role.',403);
      if(role==='revoke')user.revoked=new Date().toISOString();
      else{
        check(!this.db.prepare('SELECT 1 FROM team WHERE name=?').get(name)&&!this.owned(name),
          'The case lead must remove assignments before a role change.',409);
        user.role=role;
      }
      this.writeUser(user);
      this.log(actor.name,name,role,reason);
      return {ok:true};
    });
  }
  rotate(actor,password,demo=false){
    this.authority(actor);
    check(!this.db.prepare("SELECT 1 FROM permits WHERE name=? AND status='approved'").get(actor.name),
      'Ask the custodian to withdraw current grants before rotating.',409);
    const next=super.rotate(actor,password,demo);
    return {...next,badge:this.badge(next.name)};
  }
  addMember(id,name){
    this.db.prepare('INSERT OR IGNORE INTO team VALUES(?,?,?)').run(id,name,randomUUID());
  }
  member(id,name){
    return this.db.prepare('SELECT membership FROM team WHERE caseId=? AND name=?').get(id,name)?.membership;
  }
  scope(actor,id){
    const role=this.authority(actor);
    const c=typeof id==='string'&&this.db.prepare('SELECT * FROM cases WHERE id=?').get(id);
    if(!c||(!globalReaders.includes(role)&&!this.member(id,actor.name)))notFound();
    return c;
  }
  active(name,allowed){
    const user=typeof name==='string'&&this.identity(name);
    check(user&&!user.revoked&&allowed.includes(user.role),'Choose an active officer with the required role.');
    this.authority(user);
    return user;
  }
  createCase(actor,{caseId,description,custodian}){
    return this.transaction(()=>{
      this.authority(actor,['lead']);
      check(text(caseId,48)&&/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(caseId),'Use a case ID with letters, digits, periods, hyphens or underscores.');
      const id=caseId.toUpperCase();
      check(text(description,500),'A case description is required.');
      check(!this.db.prepare('SELECT 1 FROM cases WHERE upper(id)=?').get(id),'Case ID already exists.',409);
      this.active(custodian,['custodian']);
      this.db.prepare('INSERT INTO cases VALUES(?,?,?,?,?)').run(id,description.trim(),actor.name,custodian,new Date().toISOString());
      this.addMember(id,actor.name);this.addMember(id,custodian);
      this.log(actor.name,id,'case created','Custodian '+custodian);
      return {id};
    });
  }
  assign(actor,{caseId,name,remove=false}){
    return this.transaction(()=>{
      const c=this.scope(actor,caseId);
      if(!c.lead && actor.name===c.custodian && !remove){
        this.authority(actor,['custodian']);
        this.active(name,['lead']);
        this.db.prepare('UPDATE cases SET lead=? WHERE id=?').run(name,caseId);
      }else{
        this.authority(actor,['lead']);
        check(c.lead===actor.name&&typeof name==='string'&&name!==actor.name&&name!==c.custodian,'Only the case lead can manage the team.',403);
        if(remove){
          const membership=this.member(caseId,name);
          check(membership&&!this.ownedInCase(name,caseId),'Cannot remove the current custodian.');
          this.db.prepare("UPDATE permits SET status='removed',box=NULL WHERE membership=? AND status IN ('pending','approved')").run(membership);
          this.db.prepare('DELETE FROM team WHERE membership=?').run(membership);
          this.db.prepare("DELETE FROM previews WHERE name=? AND item IN (SELECT id FROM evidence WHERE json_extract(record,'$.meta.caseId')=?)").run(name,caseId);
        }else{
          this.active(name,teamRoles);
          check(!this.member(caseId,name),'Already assigned.',409);
        }
      }
      if(!remove)this.addMember(caseId,name);
      this.log(actor.name,caseId,remove?'removed':'assigned',name+' · '+this.badge(name));
      return {ok:true};
    });
  }
  ownedInCase(name,id){
    return !!this.db.prepare("SELECT 1 FROM evidence WHERE owner=? AND json_extract(record,'$.meta.caseId')=?").get(name,id);
  }
  cases(actor){
    const role=this.authority(actor);
    const q=globalReaders.includes(role)?this.db.prepare('SELECT * FROM cases ORDER BY rowid DESC').all():
      this.db.prepare('SELECT * FROM cases WHERE id IN (SELECT caseId FROM team WHERE name=?) ORDER BY rowid DESC').all(actor.name);
    return q.map(c=>({...c,team:this.db.prepare('SELECT name FROM team WHERE caseId=? ORDER BY name').all(c.id).map(t=>t.name)}));
  }
  context(actor,id){
    const row=typeof id==='string'&&this.db.prepare('SELECT owner,record FROM evidence WHERE id=?').get(id);
    if(!row)notFound();
    const {meta}=JSON.parse(row.record);
    const c=this.scope(actor,meta.caseId);
    const role=this.authority(actor);
    const permit=this.db.prepare("SELECT * FROM permits WHERE item=? AND name=? AND status='approved'").get(id,actor.name);
    const allowed=permit && this.member(c.id,actor.name)===permit.membership;
    const owner=role==='custodian'&&row.owner===actor.name;
    const report=meta.kind==='report';
    const visible=globalReaders.includes(role)||owner||role==='lead'||(report?meta.submittedBy===actor.name:evidenceViewer(role,actor.name,meta)||allowed);
    return {meta,c,role,owner,report,permit:allowed?permit:null,visible};
  }
  list(actor){
    const cases=this.cases(actor);
    const out=[];
    for(const c of cases){
      const rows=this.db.prepare("SELECT id,record FROM evidence WHERE json_extract(record,'$.meta.caseId')=? ORDER BY rowid DESC").all(c.id);
      for(const row of rows){
        const {visible,owner,permit,meta,report,role}=this.context(actor,row.id);
        if(!visible){
          if(!report&&specialists.includes(role))out.push({id:meta.id,caseId:c.id,restricted:true});
          continue;
        }
        const view=this.view(JSON.parse(row.record));
        const preview=!!this.db.prepare('SELECT 1 FROM previews WHERE item=? AND name=? AND fingerprint=?').get(row.id,actor.name,digest(actor.keys));
        out.push({...view,isOwner:owner,canRead:owner||!!permit,preview:preview||owner||!!permit,kind:meta.kind||'evidence'});
      }
    }
    return out;
  }
  requests(actor){
    const role=this.authority(actor);
    if(!['auditor','custodian',...specialists,...officers].includes(role))return [];
    return this.db.prepare(`SELECT p.id,p.item,p.name,p.kind,p.reason,p.status,p.created,p.decision,
        json_extract(e.record,'$.meta.caseId') AS caseId FROM permits p JOIN evidence e ON e.id=p.item
      WHERE ?='auditor' OR (?='custodian' AND e.owner=?) OR (p.name=? AND p.membership IN
        (SELECT membership FROM team WHERE name=?)) ORDER BY p.rowid DESC`).all(role,role,actor.name,actor.name,actor.name);
  }
  publish(record,key){
    const {meta}=record;
    const c=this.db.prepare('SELECT * FROM cases WHERE id=?').get(meta.caseId);
    for(const d of this.directory()){
      if(d.revoked)continue;
      const reader=d.role==='administrator'||d.name===c.lead||
        (this.member(c.id,d.name)&&(meta.kind==='report'?meta.submittedBy===d.name:evidenceViewer(d.role,d.name,meta)));
      if(reader){
        const box=wrap(key,this.identity(d.name),meta.id);
        this.db.prepare('INSERT OR REPLACE INTO previews VALUES(?,?,?,?)').run(meta.id,d.name,d.fingerprint,JSON.stringify(box));
      }
    }
  }
  intake(actor,{caseId,filename,note=''},bytes,kind='evidence'){
    return this.transaction(()=>{
      check(['report','evidence'].includes(kind),'Invalid submission.');
      this.authority(actor,kind==='report'?specialists:['collector','officer']);
      const c=this.scope(actor,caseId);
      const owner=this.active(c.custodian,['custodian']);
      check(text(filename,180)&&!/[\\/]/.test(filename),'Invalid filename.');
      check(clean(note,500),'Use a single line up to 500 characters.');
      check(bytes.length&&bytes.length<=MAX,'Upload a non-empty file up to 10 MiB.');
      const meta={id:randomUUID(),caseId,kind,submittedBy:actor.name,badge:this.badge(actor.name),filename,size:bytes.length,sha256:hash(bytes)};
      const key=randomBytes(32);
      try{
        const blob=encryptEvidence(key,bytes,meta);
        const record={meta,blobHash:hash(blob),envelope:wrap(key,owner,meta.id),events:[]};
        append(record,actor,'intake',note);
        validate(record,this.lookup().get);
        this.db.prepare('INSERT INTO evidence VALUES(?,?,?,?)').run(meta.id,owner.name,JSON.stringify(record),blob);
        this.publish(record,key);
        this.log(actor.name,meta.id,kind+' submitted',caseId);
        return this.view(record);
      }finally{key.fill(0);}
    });
  }
  request(actor,id,{reason}){
    return this.transaction(()=>{
      this.authority(actor,specialists);
      const {c,report}=this.context(actor,id);
      check(!report&&text(reason,250),'Provide the reason for evidence access.');
      return this.newPermit(id,actor.name,c.id,'request',reason);
    });
  }
  newPermit(item,name,caseId,kind,reason){
    const member=this.member(caseId,name);
    check(member,'Recipient must be assigned to this case.',403);
    check(!this.db.prepare("SELECT 1 FROM permits WHERE item=? AND name=? AND status IN ('pending','approved')").get(item,name),'Active request or grant already exists.',409);
    const id=randomUUID();
    this.db.prepare("INSERT INTO permits(id,item,name,membership,kind,reason,status,created) VALUES(?,?,?,?,?,?,'pending',?)")
      .run(id,item,name,member,kind,reason,new Date().toISOString());
    if(kind==='request')this.log(name,item,kind,reason);
    return {id};
  }
  control(actor,id,operation,{to,reason,fingerprint,requestId}){
    return this.transaction(()=>{
      this.authority(actor,['custodian']);
      const {c,owner,report}=this.context(actor,id);
      check(owner,'Current custodian required.',403);
      const {record,key,lookup}=this.inspect(id,actor);
      try{
        if(operation==='publish'){
          this.publish(record,key);
          this.log(actor.name,id,'view keys refreshed',c.id);
          return {ok:true};
        }
        check(!report&&text(reason,250),'Provide a decision reason.');
        if(operation==='transfer'){
          const dest=this.active(to,officers);
          check(digest(dest.keys)===fingerprint,'Confirm the current recipient fingerprint.');
          requestId=this.newPermit(id,to,c.id,'handoff',reason).id;
        }
        const permit=typeof requestId==='string'&&this.db.prepare('SELECT * FROM permits WHERE id=? AND item=?').get(requestId,id);
        check(permit && permit.membership===this.member(c.id,permit.name),'Request unavailable.',404);
        check(permit.status===(operation==='withdraw'?'approved':'pending'),'Decision already made.',409);
        let status,authorization=null,box=null;
        if(operation==='deny')status='denied';
        else if(operation==='withdraw'){
          status='withdrawn';
          append(record,actor,'withdraw',reason,null,JSON.parse(permit.authorization));
        }else{
          check(['approve','transfer'].includes(operation),'Unknown decision.');
          const target=this.active(permit.name,operation==='approve'?specialists:officers);
          check(fingerprint===digest(target.keys),'Confirm the latest recipient fingerprint.',409);
          const envelope=wrap(key,target,id);
          const access={id:permit.id,name:target.name,badge:this.badge(target.name),kind:permit.kind,
            fingerprint:digest(target.keys),boxHash:digest(envelope)};
          append(record,actor,'grant',reason,null,access);
          status='approved';box=JSON.stringify(envelope);authorization=JSON.stringify(access);
        }
        validate(record,lookup.get);
        this.db.prepare('UPDATE permits SET status=?,decision=?,box=?,authorization=? WHERE id=?')
          .run(status,reason,box,authorization,requestId);
        this.db.prepare('UPDATE evidence SET record=? WHERE id=?').run(JSON.stringify(record),id);
        this.log(actor.name,id,status,permit.name+' · '+reason);
        return {status};
      }finally{key.fill(0);}
    });
  }
  read(actor,id,preview,page=0){
    return this.transaction(()=>{
      const {visible,owner,role,permit,report,meta}=this.context(actor,id);
      if(!visible)notFound();
      const reportReader=report&&(role==='lead'||actor.name===meta.submittedBy);
      check(owner||permit||reportReader||(preview&&(['administrator','lead'].includes(role)||evidenceViewer(role,actor.name,meta))),
        'File access requires a custodian grant.',403);
      const {record,lookup,key:ownerKey,bytes:ownerBytes}=this.inspect(id,owner?actor:null);
      let key=ownerKey;
      try{
        let bytes=ownerBytes;
        if(!owner){
          let envelope;
          if(permit){
            envelope=JSON.parse(permit.box);
            const access=JSON.parse(permit.authorization);
            const signed=record.events.find(e=>e.body.action==='grant'&&e.body.access.id===permit.id);
            check(signed&&digest(signed.body.access)===digest(access)&&access.name===actor.name&&
              access.boxHash===digest(envelope)&&access.fingerprint===digest(actor.keys)&&
              !record.events.some(e=>e.body.action==='withdraw'&&e.body.access.id===permit.id),'Invalid access grant.',403);
            append(record,actor,'access',preview?'Preview':'Download',null,access);
            validate(record,lookup.get);
            this.db.prepare('UPDATE evidence SET record=? WHERE id=?').run(JSON.stringify(record),id);
          }else{
            const row=this.db.prepare('SELECT box FROM previews WHERE item=? AND name=? AND fingerprint=?').get(id,actor.name,digest(actor.keys));
            check(row,'Ask the custodian to refresh view keys.',403);
            envelope=JSON.parse(row.box);
          }
          check(envelope.to===actor.name&&envelope.id===id,'Invalid access envelope.',422);
          key=unwrap(envelope,actor);
          bytes=decryptEvidence(key,Buffer.from(this.db.prepare('SELECT blob FROM evidence WHERE id=?').get(id).blob),meta);
          check(hash(bytes)===meta.sha256,'File integrity failure.',422);
        }
        this.log(actor.name,id,preview?'preview':'download',meta.caseId);
        if(!preview)return bytes;
        const pages=Math.ceil(bytes.length/4096);
        check(Number.isInteger(page)&&page>=0&&page<pages,'Invalid page.');
        const part=bytes.subarray(page*4096,(page+1)*4096);
        const binary=part.includes(0)||part.toString().includes('\ufffd');
        return {format:binary?'Hex':'UTF-8',page,pages,
          text:binary?part.toString('hex').match(/.{1,32}/g).join('\n'):part.toString()};
      }finally{key?.fill(0);}
    });
  }
  act(actor,id,action,body={}){
    const {visible,owner,role}=this.context(actor,id);
    if(!visible)notFound();
    if(action==='preview'||(action==='download'&&!owner))return this.read(actor,id,action==='preview',body.page);
    if(!owner){
      check(action==='report'&&globalReaders.includes(role),'Custodian permission required.',403);
      const {record,head,lookup}=this.inspect(id,null);
      const {meta,events,blobHash}=record;
      const stamps=this.db.prepare('SELECT receipt FROM stamps WHERE id=?').all(id).map(r=>JSON.parse(r.receipt));
      return {format:'QuantumVault/v2',meta,events,blobHash,head,directory:lookup.directory,archive:lookup.archive,stamps};
    }
    check(['report','verify','checkpoint','download'].includes(action),'Unsupported operation.',403);
    return super.act(actor,id,action,body);
  }
  audit(actor){
    this.authority(actor,['auditor']);
    const users=this.db.prepare('SELECT name,identity FROM investigators').all().map(row=>{
      const name=row.name;
      try{
        const user=this.identity(name);
        const {badge,baseline}=this.db.prepare('SELECT badge,baseline FROM officers WHERE name=?').get(name);
        const keys=Object.keys(algorithms).every(k=>readPublic(user.keys,k));
        return {name,badge,role:user.role,revoked:!!user.revoked,ok:!!(keys&&roles.includes(user.role)&&user.name===name&&baseline===digest({user,badge}))};
      }catch{return {name,ok:false};}
    });
    const records=this.db.prepare('SELECT id FROM evidence').all().map(({id})=>{
      try{
        const {record,head}=this.inspect(id,null);
        const user=this.identity(record.envelope.to);
        const badges=record.events.every(({body:b})=>(!b.badge||b.badge===this.badge(b.actor))&&
          (!b.access||b.access.badge===this.badge(b.access.name)));
        const valid=badges&&this.member(record.meta.caseId,user.name)&&user.role==='custodian'&&digest(user.keys)===record.envelope.fingerprint;
        return {id,head,ok:!!valid,frozen:!!user.revoked};
      }catch{return {id,ok:false};}
    });
    const database=this.db.prepare('PRAGMA integrity_check').get().integrity_check==='ok'&&
      !this.db.prepare('PRAGMA foreign_key_check').get();
    this.log(actor.name,'system','integrity review',users.length+' users, '+records.length+' records');
    return {at:new Date().toISOString(),database,users,records};
  }
}

export function demo(){
  const vault=new CaseVault();
  const password=randomBytes(32).toString('hex');
  const accounts=[['alex.morgan','collector'],['riley.chen','custodian'],['lead.samira','lead'],
    ['officer.lee','officer'],['science.noor','scientist'],['expert.patel','expert'],
    ['admin.casey','administrator'],['audit.jordan','auditor'],['devon.hill','collector']];
  const actors=accounts.map(([name])=>vault.account(name,password,true));
  const [alex,riley,lead,officer,scientist,expert,admin,auditor,devon]=actors;
  vault.bootstrap(admin.name);
  for(const [name,role] of accounts){
    if(role==='auditor')vault.writeUser({...vault.identity(name),role});
    else if(role!=='collector'&&role!=='administrator')
      vault.manage(admin,{name,role,fingerprint:digest(vault.identity(name).keys),reason:'Demo enrollment'});
  }
  for(const [caseId,description,team] of [
    ['IR-042','Workstation access review at the training lab',[alex,scientist,expert,officer]],
    ['IR-017','Inventory review for a recovered lab device',[devon,expert]]
  ]){
    vault.createCase(lead,{caseId,description,custodian:riley.name});
    for(const person of team)vault.assign(lead,{caseId,name:person.name});
  }
  const log=vault.intake(alex,{caseId:'IR-042',filename:'access-log.csv',note:'Lab workstation 04'},Buffer.from('time,action,result\n09:02,signin,success'));
  vault.act(riley,log.id,'checkpoint');
  vault.intake(alex,{caseId:'IR-042',filename:'timeline.csv'},Buffer.from('time,event\n10:05,device collected'));
  vault.intake(devon,{caseId:'IR-017',filename:'devices.json'},Buffer.from('{"devices":["lab-01","lab-02"]}'));
  vault.intake(expert,{caseId:'IR-017',filename:'findings.txt'},Buffer.from('Training review complete'),'report');
  vault.request(scientist,log.id,{reason:'Compare event timestamps with the lab timeline'});
  return {vault,actors};
}
