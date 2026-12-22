import {execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {digest,hash} from './crypto.mjs';

const git='C:/Program Files/Git/mingw64/bin/openssl.exe';
const bin=process.env.QV_OPENSSL||(existsSync(git)?git:'openssl');
const lab=resolve(process.env.QV_LAB_DIR||fileURLToPath(new URL('../data/lab-tsa',import.meta.url)));
const ssl=(cwd,...args)=>execFileSync(bin,args,{cwd,windowsHide:true,timeout:15000,stdio:['ignore','pipe','pipe']});
const failure=msg=>Object.assign(Error(msg),{status:422});
function temp(fn){
  const dir=mkdtempSync(join(tmpdir(),'qv-ts-'));
  try{return fn(dir);}finally{rmSync(dir,{recursive:true,force:true});}
}
function localSigner(){
  mkdirSync(lab,{recursive:true,mode:0o700});
  if(existsSync(join(lab,'issuer.cnf')))return;
  ssl(lab,'req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-days','365',
    '-subj','/CN=QuantumVault Lab Root','-addext','basicConstraints=critical,CA:TRUE',
    '-keyout','root.key','-out','root.pem');
  ssl(lab,'req','-new','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes',
    '-subj','/CN=Simulated Clock','-keyout','issuer.key','-out','issuer.csr');
  writeFileSync(join(lab,'extensions'),'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=critical,timeStamping\n');
  ssl(lab,'x509','-req','-in','issuer.csr','-CA','root.pem','-CAkey','root.key','-days','364',
    '-CAcreateserial','-extfile','extensions','-out','issuer.pem');
  writeFileSync(join(lab,'serial'),'01\n');
  writeFileSync(join(lab,'issuer.cnf'),`[tsa]
default_tsa=local
[local]
serial=serial
signer_cert=issuer.pem
signer_key=issuer.key
certs=root.pem
signer_digest=sha256
default_policy=1.3.6.1.4.1.32473.1
digests=sha256
ordering=no
tsa_name=yes
ess_cert_id_chain=no
ess_cert_id_alg=sha256
`);
}
export function authority(demo=false){
  if(!demo && process.env.QV_TSA_URL && process.env.QV_TSA_CA){
    const url=new URL(process.env.QV_TSA_URL);
    if(url.protocol!=='https:'||url.username||url.password)throw failure('Configure an HTTPS timestamp authority.');
    return {mode:'external',ca:resolve(process.env.QV_TSA_CA),url:url.href,label:url.hostname};
  }
  if(!demo && (process.env.QV_TSA_URL||process.env.QV_TSA_CA))throw failure('Provide both QV_TSA_URL and QV_TSA_CA.');
  return {mode:'lab',ca:join(lab,'root.pem'),label:'Local simulation'};
}
export function verifyReceipt(receipt,events,ca){
  const {head,token,request}=receipt;
  if(!events.some(entry=>digest(entry)===head))throw failure('Timestamp does not match a custody event.');
  try{
    return temp(dir=>{
      writeFileSync(join(dir,'response.tsr'),Buffer.from(token,'base64'));
      writeFileSync(join(dir,'request.tsq'),Buffer.from(request,'base64'));
      const verify=(...args)=>ssl(dir,'ts','-verify','-in','response.tsr','-CAfile',resolve(ca),...args);
      verify('-queryfile','request.tsq');
      verify('-digest',head,'-sha256');
      const info=ssl(dir,'ts','-reply','-in','response.tsr','-text').toString();
      const at=info.match(/Time stamp: ([^\r\n]+)/)?.[1];
      if(!at)throw failure('Missing issuer time.');
      return {head,at,trustBundle:hash(readFileSync(ca))};
    });
  }catch{throw failure('RFC 3161 validation failed. Check the receipt, authority and trust bundle.');}
}
export function verifiedStamps(report,config){
  return report.stamps.map(stamp=>({...verifyReceipt(stamp,report.events,config.ca),mode:config.mode}));
}
export async function timestamp(report,config){
  try {
    const {head}=report;
    const query=ssl(tmpdir(),'ts','-query','-digest',head,'-sha256','-cert');
    let response;
    if(config.mode==='lab'){
      localSigner();
      response=temp(dir=>{
        const path=join(dir,'query.tsq');
        writeFileSync(path,query);
        return ssl(lab,'ts','-reply','-config','issuer.cnf','-queryfile',path);
      });
    }else{
      const r=await fetch(config.url,{method:'POST',headers:{'Content-Type':'application/timestamp-query',
        Accept:'application/timestamp-reply'},body:query,redirect:'error',signal:AbortSignal.timeout(15000)});
      if(!r.ok)throw failure('Timestamp authority declined this request.');
      const chunks=[];
      let bytes=0;
      for await(const chunk of r.body){
        bytes+=chunk.length;
        if(bytes>262144)throw failure('Timestamp reply too large.');
        chunks.push(chunk);
      }
      response=Buffer.concat(chunks);
    }
    const receipt={head,request:query.toString('base64'),token:response.toString('base64')};
    const details=verifyReceipt(receipt,report.events,config.ca);
    return {receipt,details:{...details,mode:config.mode}};
  }catch(e){
    if(e.status)throw e;
    throw failure('Timestamp unavailable. Check OpenSSL, authority settings and connectivity.');
  }
}
