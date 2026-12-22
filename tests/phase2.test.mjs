import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync,execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Vault} from '../src/vault.mjs';
import {digest,validate} from '../src/crypto.mjs';
import {pdf} from '../src/pdf.mjs';
import {study} from '../src/study.mjs';

const pass='Temporary phase two passphrase';
const file=Buffer.from('Simulated forensic item');
function fixture(t){
  const vault=new Vault();
  t.after(()=>vault.db.close());
  const [alice,bob,admin,auditor]=['alice','bob','admin','auditor'].map(name=>vault.account(name,pass,true));
  vault.bootstrap(admin.name);
  const set=(who,role)=>vault.manage(admin,{name:who.name,fingerprint:digest(who.keys),role,reason:'Laboratory exercise'});
  set(auditor,'auditor');
  const {id}=vault.intake(alice,{filename:'sample.bin',caseId:'case-1'},file);
  return {vault,alice,bob,admin,auditor,id,set};
}
test('server roles separate administration, auditing and custody',t=>{
  const {vault:v,alice,admin,auditor,id,set}=fixture(t);
  assert.throws(()=>v.manage(alice,{}),/role/);
  assert.throws(()=>v.bootstrap('bob'),/already/);
  assert.throws(()=>set(alice,'auditor'),/Transfer/);
  assert.equal(v.list(admin).length,0);
  assert.throws(()=>v.act(admin,id,'report'),/role/);
  assert.equal(v.list(auditor).length,1);
  assert.equal(v.act(auditor,id,'report').meta.id,id);
  for(const action of ['download','verify','transfer','checkpoint'])assert.throws(()=>v.act(auditor,id,action),/role/);
  assert.throws(()=>v.intake(auditor,{},file),/role/);
  assert.throws(()=>v.act(alice,id,'transfer',{to:'auditor',fingerprint:digest(auditor.keys),note:'lab'}));
});
test('revocation invalidates existing sessions and preserves historical validation',t=>{
  const {vault:v,alice,bob,auditor,id,set}=fixture(t);
  v.act(alice,id,'transfer',{to:bob.name,fingerprint:digest(bob.keys),note:'handoff'});
  set(alice,'revoke');
  assert.throws(()=>v.account('alice',pass),/revoked/);
  assert.throws(()=>v.list(alice),/revoked/);
  assert.deepEqual(v.act(bob,id,'download'),file);
  assert.throws(()=>v.act(bob,id,'transfer',{to:'alice',fingerprint:digest(alice.keys),note:'handoff'}));
  set(bob,'revoke');
  assert.throws(()=>v.act(bob,id,'download'),/revoked/);
  assert.equal(v.act(auditor,id,'report').events.length,3);
});
test('rotation preserves old signatures, validates both rotation keys and supports another transfer',t=>{
  const {vault:v,alice,bob,id}=fixture(t);
  assert.throws(()=>v.rotate(alice,'wrong passphrase'),/unlock/);
  v.act(alice,id,'checkpoint');
  const next=v.rotate(alice,pass);
  assert.throws(()=>v.act(alice,id,'download'),/changed/);
  const again=v.rotate(next,pass);
  assert.deepEqual(v.act(v.account('alice',pass),id,'download'),file);
  v.act(again,id,'transfer',{to:bob.name,fingerprint:digest(bob.keys),note:'review'});
  const report=v.act(bob,id,'report');
  assert.equal(Object.keys(report.archive).length,2);
  report.events[2].accept='AA==';
  assert.throws(()=>validate(report,v.lookup().get));
});
test('a failed multi-file rotation leaves all old keys and records intact',t=>{
  const {vault:v,alice,id}=fixture(t);
  const other=v.intake(alice,{caseId:'case-2',filename:'test.txt'},file);
  v.db.prepare('UPDATE evidence SET blob=? WHERE id=?').run(Buffer.from('damaged'),other.id);
  assert.throws(()=>v.rotate(alice,pass));
  assert.equal(v.act(alice,id,'report').events.length,1);
  assert.deepEqual(v.act(alice,id,'download'),file);
  assert.equal(v.db.prepare('SELECT COUNT(*) AS n FROM historical').get().n,0);
});
test('timestamp verifies the exact digest and survives rotation and export',async t=>{
  const {vault:v,alice,id}=fixture(t);
  const dir=mkdtempSync(join(tmpdir(),'qv-test-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  process.env.QV_LAB_DIR=dir;
  const {authority,timestamp,verifyReceipt}=await import('../src/time.mjs');
  const cfg=authority(true);
  const original=v.act(alice,id,'report');
  const {receipt}=await timestamp(original,cfg);
  const external={mode:'external',url:'https://tsa.example.invalid/',ca:cfg.ca};
  const mock=t.mock.method(globalThis,'fetch',async(url,{body,headers})=>{
    assert.equal(url,external.url);
    assert.equal(headers['Content-Type'],'application/timestamp-query');
    assert.equal(body.includes(file),false);
    assert(body.includes(Buffer.from(original.head,'hex')));
    writeFileSync(join(dir,'request.tsq'),body);
    const bin=process.env.QV_OPENSSL||(process.platform==='win32'?'C:/Program Files/Git/mingw64/bin/openssl.exe':'openssl');
    const reply=execFileSync(bin,['ts','-reply','-config','issuer.cnf','-queryfile','request.tsq'],
      {cwd:dir,windowsHide:true,stdio:['ignore','pipe','pipe']});
    return new Response(reply);
  });
  const remote=await timestamp(original,external);
  assert.equal(remote.details.head,original.head);
  mock.mock.mockImplementation(async()=>new Response(Buffer.from(remote.receipt.token,'base64')));
  await assert.rejects(timestamp(original,external),/validation/);
  v.recordStamp(alice,id,original.head,receipt);
  const next=v.rotate(alice,pass);
  const report=v.act(next,id,'report');
  assert.throws(()=>verifyReceipt({...receipt,head:report.head},report.events,cfg.ca),/validation/);
  const details=verifyReceipt(receipt,report.events,cfg.ca);
  assert.equal(details.head,original.head);
  const path=join(dir,'report.json');
  writeFileSync(path,JSON.stringify(report));
  const out=spawnSync(process.execPath,['src/verify.mjs',path,report.head,'--ca',cfg.ca],{encoding:'utf8'});
  assert.equal(out.status,0,out.stderr);
  assert.match(out.stdout,/historical event/);
  const document=pdf(report,next.name,'investigator',[{...details,mode:'lab'}]);
  assert.equal(document.subarray(0,5).toString(),'%PDF-');
});
test('history study returns two matched conditions for each length',()=>{
  const {results,samples}=study(1,true);
  assert.equal(results.length,6);
  assert.equal(samples.length,6);
  for(let i=0;i<6;i+=2)assert(results[i+1].overheadBytes.median>results[i].overheadBytes.median);
});
