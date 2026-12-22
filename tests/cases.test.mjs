import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {demo,CaseVault} from '../src/cases.mjs';
import {Vault} from '../src/vault.mjs';
import {digest} from '../src/crypto.mjs';

const {vault:v,actors:[collector,custodian,lead,officer,scientist,expert,admin,auditor,other]}=demo();
after(()=>v.db.close());
const exhibit=v.list(collector)[0].id;
const data=Buffer.from('Training data');
const meta={caseId:'IR-042',filename:'file.txt'};
test('unique badges, unique lead-created cases and assignment boundaries',()=>{
  const numbers=v.directory().map(d=>d.badge);
  assert.equal(new Set(numbers).size,9);
  const body={caseId:'ir-042',description:'New training',custodian:custodian.name};
  assert.throws(()=>v.createCase(lead,body),/already/);
  for(const actor of [collector,officer,admin,custodian,auditor,expert]){
    assert.throws(()=>v.createCase(actor,body),/role/);
    assert.throws(()=>v.assign(actor,{caseId:meta.caseId,name:other.name}));
  }
  assert.deepEqual(v.cases(collector).map(c=>c.id),['IR-042']);
  assert.equal(v.list(other).length,1);
  for(const op of ['report','preview','download','verify','checkpoint']){
    assert.throws(()=>v.act(other,exhibit,op),e=>e.status===404);
  }
  assert.throws(()=>v.intake(other,meta,data),e=>e.status===404);
  assert.throws(()=>v.intake(collector,meta,data,'report'));
  assert.match(v.act(collector,exhibit,'preview').text,/device/);
  assert.throws(()=>v.act(collector,exhibit,'download'));
});
test('administration is read-only on case data and security review is auditor-only',()=>{
  const head=v.act(admin,exhibit,'report').head;
  assert.equal(v.cases(admin).length,2);
  assert.match(v.act(admin,exhibit,'preview').text,/device/);
  for(const actor of [admin,auditor]){
    assert.throws(()=>v.intake(actor,meta,data));
    assert.throws(()=>v.act(actor,exhibit,'download'));
    assert.throws(()=>v.act(actor,exhibit,'checkpoint'));
    assert.throws(()=>v.control(actor,exhibit,'publish',{}));
    assert.throws(()=>v.intake(actor,meta,data,'report'));
  }
  assert.throws(()=>v.act(auditor,exhibit,'preview'));
  assert.equal(v.act(auditor,exhibit,'report').head,head);
  assert.throws(()=>v.audit(admin));
  assert(v.audit(auditor).users.every(u=>u.ok));
  v.db.exec('SAVEPOINT integrity');
  try {
    v.db.prepare("UPDATE officers SET baseline='changed' WHERE name=?").run(other.name);
    assert.equal(v.audit(auditor).users.find(u=>u.name===other.name).ok,false);
    assert.throws(()=>v.authority(other));
  }finally{v.db.exec('ROLLBACK TO integrity; RELEASE integrity');}
});
test('specialist cannot upload evidence, approval is item-specific and withdrawal takes effect immediately',()=>{
  for(const actor of [expert,scientist])assert.throws(()=>v.intake(actor,meta,data));
  const report=v.intake(scientist,meta,data,'report');
  assert.equal(v.list(collector).some(r=>r.id===report.id),false);
  assert.deepEqual(v.act(lead,report.id,'download'),data);
  assert.throws(()=>v.act(expert,report.id,'download'));
  assert.throws(()=>v.act(expert,exhibit,'download'));
  assert.equal(v.list(expert).find(r=>r.id===exhibit).filename,undefined);
  const request=v.request(expert,exhibit,{reason:'review'});
  const decision={reason:'approved',requestId:request.id,fingerprint:digest(expert.keys)};
  assert.throws(()=>v.control(expert,exhibit,'approve',decision));
  assert.throws(()=>v.control(custodian,report.id,'approve',decision));
  v.control(custodian,exhibit,'approve',decision);
  assert.throws(()=>v.control(custodian,exhibit,'approve',decision));
  assert.match(v.act(expert,exhibit,'download').toString(),/device/);
  assert.throws(()=>v.act(scientist,exhibit,'download'));
  v.control(custodian,exhibit,'withdraw',decision);
  assert.throws(()=>v.act(expert,exhibit,'download'));
  assert.deepEqual(v.act(auditor,exhibit,'report').events.slice(-3).map(e=>e.body.action),['grant','access','withdraw']);
});
test('handoffs require assignment and cannot survive removal and reassignment',()=>{
  const transfer={to:officer.name,fingerprint:digest(officer.keys),reason:'case review'};
  const second=v.list(other)[0].id;
  assert.throws(()=>v.control(custodian,second,'transfer',transfer));
  v.control(custodian,exhibit,'transfer',transfer);
  assert.match(v.act(officer,exhibit,'download').toString(),/device/);
  v.assign(lead,{caseId:'IR-042',name:officer.name,remove:true});
  assert.throws(()=>v.act(officer,exhibit,'download'));
  v.assign(lead,{caseId:'IR-042',name:officer.name});
  assert.throws(()=>v.act(officer,exhibit,'download'));
  assert.equal(v.requests(officer).length,0);
});
test('investigating officers can register and preview their own evidence in assigned cases',()=>{
  assert.throws(()=>v.intake(officer,{...meta,caseId:'IR-017'},data),e=>e.status===404);
  assert.throws(()=>v.intake(officer,meta,data,'report'),e=>e.status===403);
  const item=v.intake(officer,meta,data);
  const uploaded=v.list(officer).find(r=>r.id===item.id);
  assert.equal(uploaded.submittedBy,officer.name);
  assert.equal(uploaded.preview,true);
  assert.equal(uploaded.canRead,false);
  assert.equal(uploaded.events[0].actor,officer.name);
  assert.equal(uploaded.events[0].owner,custodian.name);
  assert.equal(v.act(officer,item.id,'preview').text,data.toString());
  assert.throws(()=>v.act(officer,item.id,'download'),e=>e.status===403);
  assert.equal(v.list(officer).some(r=>r.id===exhibit),false);
  assert.deepEqual(v.act(custodian,item.id,'download'),data);
  v.assign(lead,{caseId:meta.caseId,name:officer.name,remove:true});
  assert.throws(()=>v.intake(officer,meta,data),e=>e.status===404);
  assert.throws(()=>v.act(officer,item.id,'preview'),e=>e.status===404);
  v.assign(lead,{caseId:meta.caseId,name:officer.name});
});
test('legacy upgrade preserves the original head and encrypted file',t=>{
  const dir=mkdtempSync(join(tmpdir(),'qv-03-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const db=join(dir,'vault.sqlite'),old=new Vault(db);
  const password='test collector passphrase';
  const actor=old.account('legacy',password,true);
  const saved=old.intake(actor,meta,data);
  old.db.close();
  const upgraded=new CaseVault(db);
  try{
    const user=upgraded.account(actor.name,password);
    assert.equal(upgraded.authority(user),'custodian');
    assert.equal(upgraded.list(user)[0].head,saved.head);
    assert.deepEqual(upgraded.act(user,saved.id,'download'),data);
  } finally {upgraded.db.close();}
});
