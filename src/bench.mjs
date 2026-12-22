import { generateKeyPairSync, encapsulate, decapsulate, sign, verify, randomBytes } from 'node:crypto';
import { cpus, platform, arch, release } from 'node:os';
import { isMainThread, workerData, parentPort } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
import { algorithms } from './crypto.mjs';

export function benchmark(iterations=20) {
  if (!Number.isInteger(iterations) || iterations<1 || iterations>1000) throw Error('Choose 1–1000 iterations');
  const samples=[];
  const message=randomBytes(1024);
  function measure(algorithm,operation,fn) {
    for(let i=-3;i<iterations;i++){
      const start=process.hrtime.bigint();
      const result=fn();
      const elapsed=Number(process.hrtime.bigint()-start)/1e6;
      if(result===false) throw Error('Functional check failed');
      if(i>=0) samples.push({algorithm,operation,trial:i+1,ms:elapsed});
    }
  }
  const results=[];
  for(const name of ['x25519',algorithms.kem,'ed25519',algorithms.sign,algorithms.seal]){
    measure(name,'keygen',()=>generateKeyPairSync(name));
    const {publicKey,privateKey}=generateKeyPairSync(name);
    const publicBytes=publicKey.export({format:'der',type:'spki'}).length;
    let outputBytes;
    if(name==='x25519'||name===algorithms.kem) {
      const {ciphertext,sharedKey}=encapsulate(publicKey);
      outputBytes=ciphertext.length;
      measure(name,'encapsulate',()=>encapsulate(publicKey));
      measure(name,'decapsulate',()=>decapsulate(privateKey,ciphertext).equals(sharedKey));
    } else {
      const signature=sign(null,message,privateKey);
      outputBytes=signature.length;
      measure(name,'sign',()=>sign(null,message,privateKey));
      measure(name,'verify',()=>verify(null,message,publicKey,signature));
    }
    const own=samples.filter(row=>row.algorithm===name);
    for(const operation of new Set(own.map(row=>row.operation))){
      const t=own.filter(row=>row.operation===operation).map(row=>row.ms).sort((a,b)=>a-b);
      results.push({algorithm:name,operation,publicBytes,outputBytes,
        median:(t[Math.floor((t.length-1)/2)]+t[Math.floor(t.length/2)])/2,
        p95:t[Math.ceil(t.length*0.95)-1]});
    }
  }
  return {at:new Date().toISOString(),iterations,warmup:3,messageBytes:message.length,
    system:{os:[platform(),release(),arch()].join(' '),cpu:cpus()[0].model,
      node:process.version,openssl:process.versions.openssl},results,samples};
}
if (!isMainThread) parentPort.postMessage(benchmark(workerData));
else if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(benchmark(Number(process.argv[2]??20)),null,2));
