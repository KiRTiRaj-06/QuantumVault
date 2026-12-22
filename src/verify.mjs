import {readFileSync} from 'node:fs';
import {validate, hash} from './crypto.mjs';
import {verifyReceipt} from './time.mjs';

try {
  const args=process.argv.slice(2);
  const index=args.indexOf('--ca');
  const ca=index<0?null:args.splice(index,2)[1];
  if(index>=0&&!ca)throw Error('Supply a trusted CA PEM file.');
  const [path,pinned,file]=args;
  if(!path) throw Error('Usage: node src/verify.mjs report.json [trusted-head [original-file]]');
  const report=JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''));
  const head=validate(report,(name,fp)=>{
    const old=report.archive?.[fp];
    return old?.name===name?old.keys:report.directory[name];
  });
  if(!['QuantumVault/v1','QuantumVault/v2'].includes(report.format)||head!==report.head|| (pinned && head!==pinned))
    throw Error('Report or trusted head mismatch');
  if(ca){
    if(!report.stamps?.length)throw Error('Timestamp receipt required.');
    for(const receipt of report.stamps){
      const verified=verifyReceipt(receipt,report.events,ca);
      console.log('RFC 3161',verified.at,verified.head===head?'current head':'historical event',verified.head);
    }
  }else console.log('Timestamp receipts not verified. Use --ca with an independent trust bundle.');
  if(file && hash(readFileSync(file))!==report.meta.sha256) throw Error('File digest mismatch');
  console.log('Valid signature chain for',report.meta.id,'with',report.events.length,'events.');
  console.log('Head',head);
  console.log(pinned?'Matches supplied head.':'Embedded keys only. Identity and freshness are unconfirmed.');
  console.log(file?'Supplied file matches signed digest.':'File content not checked.');
} catch (error) { console.error(error.message); process.exitCode=1; }
