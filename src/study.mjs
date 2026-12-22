import {randomBytes} from 'node:crypto';
import {cpus,platform,release,arch} from 'node:os';
import {isMainThread,parentPort,workerData} from 'node:worker_threads';
import {pathToFileURL} from 'node:url';
import {Vault} from './vault.mjs';

function summary(rows){
  const output={};
  for(const k of ['build','read','overheadBytes']){
    const a=rows.map(r=>r[k]).sort((x,y)=>x-y);
    const n=a.length;
    output[k]={median:(a[Math.floor((n-1)/2)]+a[Math.floor(n/2)])/2,p95:a[Math.ceil(.95*n)-1]};
  }
  return output;
}
export function study(rounds=5,quick=false){
  if(!Number.isInteger(rounds)||rounds<1||rounds>100)throw Error('Choose 1–100 paired rounds.');
  const sizes=quick?[1024]:[1024,1048576];
  const lengths=quick?[4,8,12]:[4,12,24];
  const v=new Vault();
  const actor=v.account('researcher',randomBytes(32).toString('hex'),true);
  const samples=[],results=[];
  const elapsed=start=>Number(process.hrtime.bigint()-start)/1e6;
  try {
    for(let trial=0;trial<=rounds;trial++){
      for(const bytes of sizes){
        const payload=randomBytes(bytes);
        for(const count of lengths){
          for(const interval of trial%2?[0,4]:[4,0]){
            const from=process.hrtime.bigint();
            const item=v.intake(actor,{caseId:'Study',filename:'synthetic.bin'},payload);
            for(let i=2;i<=count;i++)v.act(actor,item.id,interval && i%interval===0?'checkpoint':'verify');
            const build=elapsed(from);
            const {stored}=v.db.prepare('SELECT length(CAST(record AS BLOB))+length(blob) AS stored FROM evidence WHERE id=?').get(item.id);
            const start=process.hrtime.bigint();
            v.act(actor,item.id,'report');
            const read=elapsed(start);
            if(!v.act(actor,item.id,'download').equals(payload))throw Error('Round-trip mismatch');
            if(trial)samples.push({trial,bytes,count,interval,build,read,overheadBytes:stored-bytes});
            v.db.prepare('DELETE FROM evidence WHERE id=?').run(item.id);
          }
        }
      }
    }
    for(const bytes of sizes)for(const count of lengths)for(const interval of [0,4]){
      const rows=samples.filter(s=>s.bytes===bytes&&s.count===count&&s.interval===interval);
      results.push({bytes,count,interval,...summary(rows)});
    }
    return {at:new Date().toISOString(),rounds,warmup:1,system:{cpu:cpus()[0].model,os:[platform(),release(),arch()].join(' '),
      node:process.version,openssl:process.versions.openssl},results,samples};
  } finally{v.db.close();}
}
if(!isMainThread)parentPort.postMessage(study(workerData,workerData===2));
else if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(study(Number(process.argv[2]??5)),null,2));
