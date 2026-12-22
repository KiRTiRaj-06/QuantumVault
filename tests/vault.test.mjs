import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {Vault,MAX} from '../src/vault.mjs';
import {validate,digest} from '../src/crypto.mjs';
import {benchmark} from '../src/bench.mjs';

const v=new Vault();
after(()=>v.db.close());
const pass='synthetic lab passphrase';
const a=v.account('alex',pass,true), b=v.account('riley',pass,true);
const data=Buffer.from('a simulated, private file');
const meta={caseId:'LAB-03',filename:'synthetic.txt'};
const intake=()=>v.intake(a,meta,data).id;
const get=id=>v.db.prepare('SELECT * FROM evidence WHERE id=?').get(id);
const update=(id,record)=>v.db.prepare('UPDATE evidence SET record=? WHERE id=?').run(JSON.stringify(record),id);
const transfer={to:b.name,fingerprint:digest(b.keys),note:'review'};

test('password protected accounts round-trip and reject an incorrect passphrase',()=>{
  assert.throws(()=>v.account(a.name,'incorrect passphrase'),/unlock/);
  assert.throws(()=>v.account(a.name,pass,true),/in use/);
  const restored=v.account(a.name,pass);
  assert.deepEqual(v.act(restored,intake(),'download'),data);
});
test('intake enforces file and case limits',()=>{
  for(const bytes of [Buffer.alloc(0),Buffer.alloc(MAX+1)])assert.throws(()=>v.intake(a,meta,bytes));
  assert.throws(()=>v.intake(a,{...meta,caseId:''},data));
  assert.throws(()=>v.intake(a,{...meta,filename:'a/b'},data));
});
test('fresh ciphertext, access control, transfer and original file recovery',()=>{
  const id=intake(),blob=get(id).blob;
  assert.notDeepEqual(blob,get(intake()).blob);
  assert(!Buffer.from(blob).includes(data));
  assert.throws(()=>v.act(b,id,'download'),/unavailable/);
  assert.throws(()=>v.act(a,id,'transfer',{...transfer,fingerprint:'wrong'}));
  assert.equal(JSON.parse(get(id).record).events.length,1);
  v.act(a,id,'checkpoint');
  v.act(a,id,'transfer',transfer);
  assert.equal(v.list(a).some(i=>i.id===id),false);
  assert.throws(()=>v.act(a,id,'report'),/unavailable/);
  assert.deepEqual(get(id).blob,blob);
  assert.deepEqual(v.act(b,id,'download'),data);
  const report=v.act(b,id,'report');
  assert.equal(validate(report,n=>report.directory[n]),report.head);
  assert.deepEqual(report.events.map(e=>e.body.action),['intake','checkpoint','transfer','download']);
  assert(!report.envelope);
});
test('modified storage or signatures block release and roll back',()=>{
  const id=intake();
  v.act(a,id,'checkpoint');
  const original=get(id);
  for(const change of [
    r=>r.meta.caseId='other', r=>r.events[0].body.note='changed',r=>r.events.shift(),
    r=>r.events[1].signature='AA==', r=>r.events[1].seal='AA==',r=>r.envelope.box='AA=='
  ]){
    const r=JSON.parse(original.record);change(r);update(id,r);
    assert.throws(()=>v.act(a,id,'download'),/Integrity/);
    assert.equal(v.db.isTransaction,false);
    assert.equal(get(id).record,JSON.stringify(r));
  }
  update(id,JSON.parse(original.record));
  const bytes=Buffer.from(original.blob);bytes[12]^=1;
  v.db.prepare('UPDATE evidence SET blob=? WHERE id=?').run(bytes,id);
  assert.throws(()=>v.act(a,id,'download'),/Integrity/);
});
test('previously saved head distinguishes an older valid prefix',()=>{
  const id=intake(),old=v.act(a,id,'report');
  v.act(a,id,'verify');
  assert.notEqual(validate(old,n=>old.directory[n]),v.act(a,id,'report').head);
});
test('benchmark yields raw trials and percentile summaries',()=>{
  const run=benchmark(2);
  assert.equal(run.samples.length,30);
  assert.equal(run.results.length,15);
  for(const row of run.results)assert(row.p95>=row.median && row.median>0);
});
