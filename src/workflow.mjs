import { randomBytes } from 'node:crypto';
import { cpus,platform,release,arch } from 'node:os';
import { Vault } from './vault.mjs';
import { digest } from './crypto.mjs';
import assert from 'node:assert/strict';

const iterations=Number(process.argv[2]??10);
if(!Number.isInteger(iterations)||iterations<1||iterations>250) throw Error('Choose 1–250 iterations');
const v=new Vault();
const [alice,bob]=['alice','bob'].map(name=>v.account(name,randomBytes(24).toString('hex'),true));
const transfer={to:bob.name,fingerprint:digest(bob.keys),note:'synthetic workload'};
const samples=[];
function time(fn){
  const start=process.hrtime.bigint();
  const value=fn();
  return [Number(process.hrtime.bigint()-start)/1e6,value];
}
const sizes=[1024,1024**2,10*1024**2];
for(let trial=-1;trial<=iterations;trial++){
  for(let index=0;index<sizes.length;index++){
    const bytes=sizes[(index+trial+sizes.length)%sizes.length];
    const payload=randomBytes(bytes);
    const order=['verify','checkpoint'];
    if(trial%2===0)order.reverse();
    for(const mode of order){
      const [intake,item]=time(()=>v.intake(alice,{caseId:'LAB',filename:'synthetic.bin'},payload));
      const [review]=time(()=>v.act(alice,item.id,mode));
      const [handoff]=time(()=>v.act(alice,item.id,'transfer',transfer));
      const [download,recovered]=time(()=>v.act(bob,item.id,'download'));
      assert(recovered.equals(payload),'File mismatch');
      const {stored}=v.db.prepare('SELECT length(CAST(record AS BLOB))+length(blob) AS stored FROM evidence WHERE id=?').get(item.id);
      if(trial>0)samples.push({trial,bytes,mode,intake,review,handoff,download,total:intake+review+handoff+download,overheadBytes:stored-bytes});
      // Only the private, in-memory synthetic benchmark database is used here.
      v.db.prepare('DELETE FROM evidence WHERE id=?').run(item.id);
    }
  }
}
v.db.close();
const results=[];
for(const bytes of sizes) for(const mode of ['verify','checkpoint']){
  const subset=samples.filter(s=>s.bytes===bytes&&s.mode===mode);
  const summary={bytes,mode};
  for(const field of ['intake','review','handoff','download','total','overheadBytes']){
    const values=subset.map(s=>s[field]).sort((a,b)=>a-b);
    summary[field]={median:(values[Math.floor((iterations-1)/2)]+values[Math.floor(iterations/2)])/2,
      p95:values[Math.ceil(iterations*0.95)-1]};
  }
  results.push(summary);
}
console.log(JSON.stringify({at:new Date().toISOString(),iterations,warmup:2,units:'ms except byte fields',
  system:{os:[platform(),release(),arch()].join(' '),cpu:cpus()[0].model,node:process.version,openssl:process.versions.openssl},
  results,samples},null,2));
