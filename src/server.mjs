import {authority,timestamp,verifiedStamps} from './time.mjs';
import {pdf} from './pdf.mjs';
import {setup} from './initial.mjs';
import {dirname,join} from 'node:path';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync,mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import * as icons from 'lucide';
import { MAX, check } from './vault.mjs';
import {CaseVault,demo} from './cases.mjs';

const port=Number(process.env.PORT||4317);
const host='127.0.0.1:'+port;
const local=path=>new URL(path,import.meta.url);
if(!process.env.QV_DB) mkdirSync(local('../data/'),{recursive:true});
const dbPath=process.env.QV_DB||fileURLToPath(local('../data/vault.sqlite'));
const db=new CaseVault(dbPath);
if(dbPath!==':memory:'||process.env.QV_SETUP_DIR)setup(db,process.env.QV_SETUP_DIR||join(dirname(dbPath),'first-login'));
const sessions=new Map();
const assets=new Map();
for (const [url,file,mime] of [
  ['/','../web/index.html','text/html'],['/app.js','../web/app.js','text/javascript'],
  ['/style.css','../web/style.css','text/css'],
  ['/inter.woff2','../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2','font/woff2']
]) assets.set(url,[mime,readFileSync(local(file))]);
const names='Vault Fingerprint FolderClosed ShieldCheck ArrowRightLeft ChartNoAxesCombined Plus Search ChevronRight FileText FileJson FileSpreadsheet File LockKeyhole LogOut Download X BadgeCheck Activity History UserRound ArrowRight KeyRound Clock3 Upload CloudUpload Shield Check CircleCheck Database HardDrive FlaskConical RefreshCw Play FileCheck2 Layers3'.split(' ');
const glyphs=Object.fromEntries(names.map(name=>{
  if(!icons[name]) throw Error('Missing icon '+name);
  return [name,icons[name].map(([tag,attrs])=>'<'+tag+' '+Object.entries(attrs).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('')];
}));
assets.set('/icons.js',['text/javascript','export default '+JSON.stringify(glyphs)]);
function close(token){
  const session=sessions.get(token);
  if(session?.actors) session.vault.db.close();
  sessions.delete(token);
}
setInterval(()=>{for(const [k,s] of sessions) if(s.until<Date.now()) close(k);},30000).unref();
async function read(req,max){
  const chunks=[];
  let total=0;
  for await(const chunk of req){
    total+=chunk.length;
    check(total<=max,'Request too large.',413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
let busy=false;
async function run(count,study=false){
  check((study?[2,10]:[5,20,100]).includes(count),'Invalid iteration count');
  check(!busy,'Benchmark already running.',409);
  busy=true;
  try {
    return await new Promise((resolve,reject)=>{
      const worker=new Worker(local(study?'study.mjs':'bench.mjs'),{workerData:count});
      worker.once('message',resolve);
      worker.once('error',reject);
    });
  } finally {busy=false;}
}

createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'");
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  const send=(type,data)=>{res.setHeader('Content-Type',type);res.end(data);};
  const json=value=>send('application/json',JSON.stringify(value));
  try {
    const path=req.url;
    check(req.headers.host===host,'Invalid host.',403);
    if(req.method==='GET' && assets.has(path)) return send(...assets.get(path));
    check(req.method==='POST' && req.headers.origin==='http://'+host &&
      req.headers['x-vault']==='1','Local application requests only.',403);
    const token=req.headers.cookie?.match(/(?:^|; *)qv=([0-9a-f]{64})(?:;|$)/)?.[1];
    const cookie=value=>res.setHeader('Set-Cookie','qv='+value+'; HttpOnly; SameSite=Strict; Path=/'+(value?'':'; Max-Age=0'));
    if(path==='/api/logout'){ close(token);cookie('');return json({}); }
    const upload=['/api/intake','/api/reports'].includes(path);
    const bytes=await read(req,upload?MAX:8192);
    let body;
    try{
      body=JSON.parse(upload ? decodeURIComponent(req.headers['x-meta']) : bytes.toString());
      if (!body || Array.isArray(body) || typeof body!=='object') throw Error();
    }catch{check(false,'Invalid request.');}
    if(path==='/api/register')return json(db.enrollOfficer(null,body));
    if(['/api/login','/api/demo'].includes(path)){
      const session=path==='/api/demo'?demo():{vault:db,actor:db.account(body.name,body.password)};
      if(session.actors) session.actor=session.actors[0];
      session.vault.log(session.actor.name,'session',path.slice(5),'Local session opened');
      close(token);
      const id=randomBytes(32).toString('hex');
      sessions.set(id,{...session,until:Date.now()+900000});
      cookie(id);
      return json({ok:true});
    }
    const s=sessions.get(token);
    if(!s || s.until<=Date.now()){close(token);check(false,'Unlock your workspace to continue.',401);}
    s.until=Date.now()+900000;
    const {vault,actor,actors}=s;
    const role=vault.authority(actor);
    if(actor.initialPassword){
      check(vault.identity(actor.name).initialPassword,'Password updated. Sign in again.',401);
      if(path==='/api/state')return json({name:actor.name,initialPassword:true});
      check(path==='/api/first-password'&&req.headers['x-actor']===actor.name,'Set your permanent password first.',403);
      s.actor=vault.changeInitialPassword(actor,body.password);
      const next=randomBytes(32).toString('hex');
      sessions.delete(token);sessions.set(next,s);cookie(next);
      return json({ok:true});
    }
    if(path==='/api/state'){
      const {label,mode}=authority(!!actors);
      const cases=vault.cases(actor);
      const directory=vault.directory().filter(d=>actors||['lead','auditor','administrator'].includes(role)||
        d.name===actor.name||cases.some(c=>c.team.includes(d.name))||
        (role==='custodian'&&d.role==='lead')).map(user=>{
        if(!['administrator','auditor'].includes(role))delete user.holdings;
        return user;
      });
      return json({name:actor.name,badge:vault.badge(actor.name),role,applications:role==='administrator'?vault.applications(actor):[],demo:!!actors,directory,cases,requests:vault.requests(actor),
        items:vault.list(actor),decisions:vault.decisions(actor),clock:{mode,label}});
    }
    check(req.headers['x-actor']===actor.name,'Workspace changed. Refresh this page.',409);
    if(path==='/api/switch' && actors){
      const selected=actors.find(a=>body.name?a.name===body.name:a!==actor && a.name!=='admin.casey' && a.name!=='audit.jordan');
      check(selected,'Unavailable demo identity.');
      vault.authority(selected);
      s.actor=selected;
      return json({});
    }
    if(path==='/api/officers'||path==='/api/enrollment-decision'){
      check(!actors,'Use the persistent administrator account for enrollment.',403);
      return json(path==='/api/officers'?vault.enrollOfficer(actor,body):vault.decideEnrollment(actor,body));
    }
    if(path==='/api/manage') return json(vault.manage(actor,body));
    if(path==='/api/rotate'){
      const next=vault.rotate(actor,body.password,!!actors);
      if(actors)actors[actors.indexOf(actor)]=next;
      s.actor=next;
      return json({ok:true});
    }
    if(path==='/api/cases')return json(vault.createCase(actor,body));
    if(path==='/api/assign')return json(vault.assign(actor,body));
    if(path==='/api/security')return json(vault.audit(actor));
    if(['/api/study','/api/pilot','/api/benchmark'].includes(path))vault.authority(actor,['auditor']);
    if(path==='/api/study')return json(await run(body.rounds,true));
    if(path==='/api/pilot')return send('application/json',readFileSync(local('../docs/pilot/history.json')));
    if(upload) return json(vault.intake(actor,body,bytes,path==='/api/reports'?'report':'evidence'));
    if(path==='/api/benchmark') return json(await run(body.iterations));
    const match=path.match(/^\/api\/items\/([a-f0-9-]{36})\/(verify|download|preview|transfer|approve|withdraw|deny|request|publish|checkpoint|report|pdf|stamp|audit)$/);
    check(match,'Unknown route.',404);
    const [,id,action]=match;
    if(action==='request')return json(vault.request(actor,id,body));
    if(['transfer','approve','withdraw','deny','publish'].includes(action))return json(vault.control(actor,id,action,body));
    if(['stamp','pdf','audit'].includes(action)){
      const config=authority(!!actors);
      const report=vault.act(actor,id,'report');
      if(action==='stamp'){
        vault.authority(actor,['custodian']);
        check(body.head===report.head,'The exhibit changed. Refresh before timestamping.',409);
        check(!report.stamps.some(r=>r.head===report.head),'A receipt already exists for this event.',409);
        const {receipt,details}=await timestamp(report,config);
        check(sessions.get(token)===s && s.actor===actor && s.until>Date.now(),'Session changed.',401);
        vault.recordStamp(actor,id,report.head,receipt);
        return json(details);
      }
      const verified=verifiedStamps(report,config);
      if(action==='audit')return json({head:report.head,verified});
      // The UI saves fetched bytes with the exhibit ID as the filename.
      return send('application/pdf',pdf(report,actor.name,role,verified));
    }
    const result=vault.act(actor,id,action,body);
    if(match[2]==='download'){
      // Always return an opaque buffer. The UI creates a local download.
      return send('application/octet-stream',result);
    }
    json(result);
  }catch(e){
    if([403,404,422].includes(e.status)){
      const session=sessions.get(req.headers.cookie?.match(/(?:^|; *)qv=([0-9a-f]{64})(?:;|$)/)?.[1]);
      if(session)session.vault.log(session.actor.name,'policy','refused',String(e.status)+' · '+e.message);
    }
    res.statusCode=e.status||500;
    json({error:e.status?e.message:'Operation failed.'});
  }
}).listen(port,'127.0.0.1',()=>console.log('QuantumVault ready at http://'+host));
