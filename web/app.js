import icons from './icons.js';
const $=s=>document.querySelector(s), app=$('#app'), dialog=$('dialog');
const icon=(name,size=18)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${icons[name]}</svg>`;
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const logo=`<div class="logo"><svg viewBox="0 0 40 44" width="34" height="38" fill="none" stroke="currentColor" stroke-width="3.3"><path d="M20 2 37 12V31L20 41 3 31V12Z"/><path d="M20 10 30 16V27L20 33 10 27V16Z M20 22 37 32"/></svg>QuantumVault</div>`;
const pages={vault:['Vault','Evidence vault'],history:['History','Custody log'],bench:['ChartNoAxesCombined','Benchmark lab'],study:['Activity','Research charts'],keys:['KeyRound','Key directory']};
const labels={rotate:'Custodian keys rotated',intake:'Evidence registered',checkpoint:'Checkpoint signed',verify:'Integrity verified',transfer:'Custody transferred',download:'Download authorized'};
const date=d=>new Date(d).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const size=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KiB':(n/1048576).toFixed(1)+' MiB';
const fileIcon=f=>`<span class="file ${f.endsWith('.csv')?'green':f.endsWith('.json')?'purple':'blue'}">${icon(f.endsWith('.csv')?'FileSpreadsheet':f.endsWith('.json')?'FileJson':'FileText',21)}</span>`;
let state, page='vault', current, result, timer, lockTimer;
function toast(text,error=false){
  const t=$('#toast');
  t.textContent=text;t.className=error?'error':'';t.hidden=false;
  clearTimeout(timer);timer=setTimeout(()=>t.hidden=true,4500);
}
async function api(path,data={},file){
  const headers={'X-Vault':'1','X-Actor':state?.name||'','Content-Type':file?'application/octet-stream':'application/json'};
  if(file) headers['X-Meta']=encodeURIComponent(JSON.stringify(data));
  const r=await fetch('/api/'+path,{method:'POST',headers,body:file||JSON.stringify(data)});
  if(!r.ok){
    if(r.status===401 && state && path!=='rotate'){dialog.close();login();}
    throw Error((await r.json()).error);
  }
  clearTimeout(lockTimer);
  if(path!=='logout')lockTimer=setTimeout(()=>{
    dialog.close();login();toast('Session expired. Sign in again.');
  },900000);
  return (path.endsWith('/download')||path.endsWith('/pdf'))?r.blob():r.json();
}
async function refresh(){
  state=await api('state');render();
}
function login(register=false){
  clearTimeout(lockTimer);state=null;result=null;experiment=null;current=null;page='vault';dialog.innerHTML='';
  app.innerHTML=`<main class="login"><section class="splash">${logo}
  <div class="pattern"><svg viewBox="0 0 640 640" fill="none" stroke="currentColor">${Array.from({length:23},(_,i)=>`<ellipse cx="320" cy="320" rx="${95+i*9}" ry="${265-i*5}" transform="rotate(${i*6} 320 320)"/>`).join('')}</svg></div>
  <div class="pitch"><div class="eyebrow">DIGITAL FORENSICS &nbsp; / &nbsp; RESEARCH LAB</div><h1>Digital evidence.<br><em>Verifiable custody.</em></h1>
  <p>Register encrypted exhibits, sign each handoff and measure post-quantum performance.</p></div>
  <small>FIPS 203 &nbsp; / &nbsp; FIPS 204 &nbsp; / &nbsp; FIPS 205</small></section>
  <div class="access"><form id="auth"><span class="tile">${icon('Fingerprint',30)}</span>
  <h2>${register?'Create investigator':'Unlock workspace'}</h2>
  <p>${register?'Keep your passphrase safe. There is no recovery option.':'Sign in with your local investigator account.'}</p>
  <label>Investigator ID<input name="name" required autocomplete="username" placeholder="alex.morgan" maxlength="32"></label>
  <label>Passphrase<input name="password" type="password" autocomplete="${register?'new':'current'}-password" placeholder="At least 12 characters" required minlength="12" maxlength="256"></label>
  <button class="primary">${register?'Create account':'Unlock vault'} ${icon('ArrowRight')}</button>
  <button type="button" class="link" data-do="${register?'login':'register'}">${register?'Back to sign in':'Create investigator account'}</button>
  <div class="divider">OR</div><button type="button" data-do="demo">${icon('FlaskConical')} Open demo workspace</button>
  <small>Local research prototype. Use simulated evidence only.<br>Demo records disappear when you sign out.</small>
  </form></div></main>`;
  $('#auth').dataset.action=register?'register':'login';
}
let experiment,source;
function keyPanel(){
  return `<section class="card pad"><div class="spread"><h3>Public key fingerprints</h3><button class="primary" data-do="rotate">${icon('RefreshCw')}Rotate my keys</button></div>
  <p>SHA-256 over each account’s three public keys. Compare the full value over a separate trusted channel.</p>
  ${state.directory.map(d=>`<div class="person"><span class="tile">${icon('UserRound')}</span><div><strong>${esc(d.name)} ${d.name===state.name?' · You':''}</strong>
  <small>${esc(d.role)}${d.revoked?' · Revoked': ''}${d.holdings!=null?' · '+d.holdings+' exhibits':''}</small></div>
  ${!d.revoked && d.name!==state.name?`<div class="row right">
    ${state.demo?`<button data-do="as/${esc(d.name)}">View as ${esc(d.name)}</button>`:''}
    ${state.role==='administrator'?`<button data-do="manage/${esc(d.name)}">Manage ${esc(d.name)}</button>`:''}</div>`:''}
  <code>${esc(d.fingerprint)}</code></div>`).join('')}</section>
  ${state.role!=='investigator'?`<section class="card pad decisions"><h3>Account activity</h3><p>Most recent 200 administrative decisions and key changes.</p>
  ${state.decisions.map(d=>`<div class="event">${icon('History')}<div><b>${esc(d.subject)} · ${esc(d.action)}</b><small>${esc(d.actor)} · ${date(d.at)}</small><p>${esc(d.reason)}</p></div></div>`).join('')}</section>`:''}`;
}
function studyPanel(){
  $('#panel').innerHTML=`<section class="card pad">
  <div class="spread"><div><h3>Custody history experiment</h3><small>Paired runs · In-memory SQLite · Synthetic files</small></div>
  <div class="row"><select id="rounds" aria-label="Study size"><option value="2">Quick · 12 histories</option><option value="10">Full · 120 histories</option></select>
  <button data-do="study" class="primary">${icon('Play')}Run study</button></div></div>
  <p>Compare routine ML-DSA signatures with an additional SLH-DSA checkpoint every fourth event. Each run checks that the recovered bytes match the input.</p>
  <div id="study-result"></div></section>`;
  if(experiment)showStudy();
  else $('#study-result').innerHTML=`<button data-do="pilot">View the 120-history pilot</button>`;
}
function showStudy(){
  const {results,system,samples,rounds,at}=experiment;
  const sizes=Array.from(new Set(results.map(x=>x.bytes)));
  $('#study-result').innerHTML=`<div class="study-head"><div class="spread"><b>${source} · ${samples.length} histories</b><small>${date(at)}</small></div>
  <div class="row"><select id="metric" aria-label="Study metric"><option value="read">Report verification</option><option value="build">History creation</option><option value="overheadBytes">Storage overhead</option></select>
  <select id="stat" aria-label="Statistic"><option value="median">Median</option><option value="p95">95th percentile</option></select>
  <select id="payload" aria-label="Payload size">${sizes.map(n=>`<option value="${n}">${size(n)}</option>`).join('')}</select></div></div>
  <div class="key"><span>Routine signatures</span><span>With checkpoints</span></div><div id="bars"></div>
  <p>${rounds} rounds per condition. ${esc(system.cpu)} · Node ${esc(system.node)} · OpenSSL ${esc(system.openssl)}</p>
  <div class="row"><button data-do="save-study">Export study JSON</button><button data-do="study-csv">Raw study CSV</button>
  <button class="link" data-do="pilot">Reload pilot</button></div>`;
  for(const id of ['#metric','#stat','#payload'])$(id).onchange=draw;
  function draw(){
    const metric=$('#metric').value,stat=$('#stat').value;
    const selected=results.filter(r=>r.bytes===Number($('#payload').value));
    const measure=r=>r[metric][stat];
    const maximum=Math.max(...selected.map(measure));
    const unit=metric==='overheadBytes'?'bytes':'ms';
    $('#bars').innerHTML=selected.map(r=>{
      const value=measure(r);
      const label=unit==='ms'?value.toFixed(2)+' ms':Math.round(value).toLocaleString()+' B';
      return `${r.interval?'':`<small>${r.count} events</small>`}<div class="barrow">
      <svg width="100%" height="21" role="img" aria-label="${r.interval?'With checkpoints':'Routine'} ${label}">
      <rect width="100%" height="21" rx="4" fill="#f1f5f8"/>
      <rect width="${(value/maximum*100).toFixed(2)}%" height="21" rx="4" fill="${r.interval?'#7261c3':'#087b70'}"><title>${label}</title></rect></svg>
      <b>${label}</b></div>`;
    }).join('');
  }
  draw();
}
function render(){
  const {name,demo,items,role}=state;
  const custodian=role==='investigator',admin=role==='administrator';
  if(admin&&['vault','history'].includes(page))page='keys';
  app.innerHTML=`<div class="shell"><aside>${logo}<small class="eyebrow">WORKSPACE</small>
  <nav>${Object.entries(pages).filter(([k])=>!admin||!['vault','history'].includes(k)).map(([k,[ico,label]])=>`<button class="${k===page?'selected':''}" data-page="${k}">${icon(ico,19)}${label}</button>`).join('')}</nav>
  <div class="bottom"><div class="suite">${icon('ShieldCheck',23)}<strong>Cryptography</strong><small>ML-KEM-768<br>ML-DSA-65<br>SLH-DSA-SHA2-192f</small></div>
  <button data-do="logout">${icon('LogOut')} Sign out</button></div></aside>
  <main><header><span class="crumb">${icon('Layers3')} Workspace &nbsp; / &nbsp; <b>${pages[page][1]}</b></span><div class="row">
  ${demo&&custodian&&state.directory.some(d=>d.name!==name&&!d.revoked&&d.role==='investigator')?`<button class="mini" data-do="switch">${icon('ArrowRightLeft',15)} Switch investigator</button>`:''}
  <span class="status"><i></i> ${demo?'Demo session':'Local session'}</span>
  <button class="user" data-page="keys"><span class="avatar">${esc(name.slice(0,2).toUpperCase())}</span>${esc(name)}<small>${role}</small></button></div></header>
  <div class="content"><section class="heading"><div><h1>${pages[page][1]}</h1><p>${{study:'Explore how checkpoint frequency and file size affect a custody record.',vault:custodian?'Manage exhibits in your custody and review their signed history.':'Read-only audit of all custody records. File contents remain encrypted.',history:custodian?'Signed events for exhibits currently in your custody.':'Signed events across all custodians.',bench:'Measure cryptographic operations on this computer using synthetic data.',keys:'Compare fingerprints with investigators before transferring custody.'}[page]}</p></div>
  ${page==='vault'&&custodian?`<button class="primary" data-do="intake">${icon('Plus')} Register evidence</button>`:''}</section>
  <div id="panel"></div></div></main></div>`;
  const panel=$('#panel');
  if(page==='vault'){
    const checkpointed=items.filter(hasSeal).length;
    panel.innerHTML=`<section class="stats">${[['FileCheck2','Exhibits',items.length,'mint'],['FolderClosed','Cases',new Set(items.map(i=>i.caseId)).size,'blue'],['ShieldCheck','With checkpoint',checkpointed,'purple']].map(([ico,label,count,color])=>`<div class="card stat"><span class="tile ${color}">${icon(ico,23)}</span><div><small>${label}</small><b>${count}</b></div></div>`).join('')}</section>
    <section class="card"><div class="toolbar"><div class="search">${icon('Search')}<input id="search" aria-label="Search evidence" placeholder="Search files or case IDs"></div>
    <select id="filter" aria-label="Checkpoint filter"><option value="">All exhibits</option><option value="yes">With checkpoint</option><option value="no">No checkpoint</option></select></div>
    <div id="list"></div></section><p class="foot">${icon('LockKeyhole',14)} AES-256-GCM encrypted files · Select an exhibit to verify its contents and custody chain.</p>`;
    $('#search').oninput=rows;$('#filter').onchange=rows;rows();
  }
  if(page==='history')panel.innerHTML=`<section class="card pad">${timeline(items.flatMap(item=>item.events.map(e=>({...e,filename:item.filename}))).sort((a,b)=>b.at.localeCompare(a.at)))}</section>`;
  if(page==='keys')panel.innerHTML=keyPanel();
  if(page==='study')studyPanel();
  if(page==='bench')bench();
}
const hasSeal=item=>item.events.some(e=>e.action==='checkpoint');
function rows(){
  const q=$('#search').value.toLowerCase(),f=$('#filter').value;
  const items=state.items.filter(i=>(i.filename+' '+i.caseId).toLowerCase().includes(q)&&(!f||hasSeal(i)===(f==='yes')));
  $('#list').innerHTML=items.length?`<div class="scroll"><table><thead><tr><th>Evidence file</th><th>Case ID</th><th>Checkpoint</th><th>Events</th><th>Last activity</th><th></th></tr></thead><tbody>
  ${items.map(i=>`<tr data-open="${esc(i.id)}"><td><button class="filename">${fileIcon(i.filename)}<span>${esc(i.filename)}<small>${size(i.size)}</small></span></button></td>
  <td>${esc(i.caseId)}</td><td>${hasSeal(i)?`<span class="pill">${icon('BadgeCheck',15)} Signed</span>`:'<span class="muted">None</span>'}</td>
  <td>${i.events.length}</td><td>${date(i.events.at(-1).at)}</td><td>${icon('ChevronRight',16)}</td></tr>`).join('')}
  </tbody></table></div><footer>Showing ${items.length} of ${state.items.length} exhibits</footer>`:
  `<div class="empty">${icon('FolderClosed',30)}<h3>${state.items.length?'No matching evidence':'Your vault is empty'}</h3>${state.items.length?'Try another search or filter.':'Register a simulated file to begin a custody history.'}</div>`;
}
function timeline(events){
  return events.map(e=>`<div class="event"><span class="tile">${icon(({intake:'Upload',verify:'Check',checkpoint:'ShieldCheck',transfer:'ArrowRightLeft',download:'Download'})[e.action])}</span>
    <div><strong>${esc(labels[e.action])}</strong> ${e.filename?`<button class="link" data-open="${esc(e.id)}">${esc(e.filename)}</button>`:''}
    <small>${esc(e.actor)}${e.action==='transfer'?' → '+esc(e.owner):''} · ${date(e.at)} · #${e.sequence}</small>${e.note?`<p>${esc(e.note)}</p>`:''}</div></div>`).join('')||'<p>No custody events yet.</p>';
}
function modal(title,body){
  dialog.innerHTML=`<div class="spread"><h2>${title}</h2><button class="close" aria-label="Close" data-do="close">${icon('X')}</button></div>${body}<div id="feedback" role="alert"></div>`;
  if(!dialog.open) dialog.showModal();
  dialog.scrollTop=0;
}
function details(id){
  current=state.items.find(i=>i.id===id);
  const i=current;
  if(!i){dialog.close();return;}
  modal('Evidence details',`<div class="summary">${fileIcon(i.filename)}<div><strong>${esc(i.filename)}</strong><small>${esc(i.caseId)} · ${size(i.size)}</small></div></div>
  <div class="actions">${state.role==='investigator'?`<button class="primary" data-do="verify">${icon('ShieldCheck')}Verify integrity</button>
  <button data-do="checkpoint">${icon('BadgeCheck')}Sign checkpoint</button>
  <button data-do="transfer">${icon('ArrowRightLeft')}Transfer custody</button>
  <button data-do="download">${icon('Download')}Download file</button>
  ${i.stamps.includes(i.head)?'':`<button data-do="stamp">${icon('Clock3')}Timestamp event</button>`}`:''}
  <button data-do="audit">${icon('ShieldCheck')}Check record</button>
  <button data-do="pdf">${icon('FileText')}Export PDF</button></div>
  <p class="stamp-info">${esc(state.clock.label)} · ${i.stamps.length} timestamp receipts · ${i.stamps.includes(i.head)?'Current event covered':'Current event unstamped'}</p>
  <small>File SHA-256</small><code>${esc(i.sha256)}</code><small>Latest event hash</small><code>${esc(i.head)}</code>
  <div class="spread"><h3>Chain of custody</h3><button class="link" data-do="report">${icon('Download',15)} Export report</button></div>
  ${timeline([...i.events].reverse())}`);
}
function bench(){
  $('#panel').innerHTML=`<section class="card pad"><div class="spread"><h3>Primitive timings</h3><div class="row"><select aria-label="Iterations" id="count">${[5,20,100].map(n=>`<option value="${n}" ${(result?.iterations||20)===n?'selected':''}>${n} trials</option>`).join('')}</select><button data-do="run" class="primary">${icon('Play',16)}Run benchmark</button></div></div>
  <p>Three warm-ups per operation. Signatures use 1 KiB messages. Timings exclude storage and the browser.</p>
  ${result?`<div class="scroll"><table><thead><tr><th>Algorithm</th><th>Operation</th><th>Median (ms)</th><th>p95 (ms)</th><th>Public DER (B)</th><th>Output (B)</th></tr></thead><tbody>${result.results.map(r=>`<tr><td>${r.algorithm.toUpperCase()}</td><td>${r.operation}</td><td><b>${r.median.toFixed(4)}</b></td><td>${r.p95.toFixed(4)}</td><td>${r.publicBytes}</td><td>${['sign','encapsulate'].includes(r.operation)?r.outputBytes:'—'}</td></tr>`).join('')}</tbody></table></div>
  <p>${esc(result.system.cpu)} · Node ${result.system.node} · OpenSSL ${result.system.openssl} · ${result.iterations} trials</p>
  <div class="row"><button data-do="json">Export JSON</button><button data-do="csv">Raw timings CSV</button></div>`:
  `<div class="empty">${icon('Activity',36)}<h3>Ready to benchmark</h3>Compare ML-KEM with X25519 and both PQC signatures with Ed25519.</div>`}</section>`;
}
function save(data,name){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([typeof data==='string'?data:JSON.stringify(data,null,2)]));
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
async function action(op){
  if(op==='close'){dialog.close();dialog.innerHTML='';return;}
  if(op==='login'||op==='register')return login(op==='register');
  if(op==='logout'){await api(op);login();return;}
  if(op==='switch'||op==='demo'){await api(op,op==='switch'?{name:state.directory.find(d=>d.name!==state.name && d.role==='investigator'&&!d.revoked).name}:{});page='vault';return refresh();}
  if(op==='study'||op==='pilot'){
    const launch=op==='study';
    const res=await api(launch?'study':'pilot',launch?{rounds:Number($('#rounds').value)}:{});
    if(!state)return;
    experiment=res;source=launch?'Local run':'Saved pilot';showStudy();return;
  }
  if(op==='save-study')return save(experiment,'history-study.json');
  if(op==='study-csv')return save('trial,bytes,count,interval,buildMs,readMs,overheadBytes\n'+experiment.samples.map(r=>Object.values(r).join(',')).join('\n'),'histories.csv');
  if(op.startsWith('as/')){
    await api('switch',{name:op.slice(3)});page='keys';return refresh();
  }
  if(op==='rotate')return modal('Rotate my keys',`<form id="rotate">
    <p>This replaces all three key pairs and rewraps your evidence. Existing signatures remain verifiable. Other sessions must sign in again.</p>
    ${state.demo?'':`<label>Current passphrase<input type="password" name="password" autocomplete="current-password" required></label>`}
    <label class="row"><input type="checkbox" required>I will share the new fingerprint with collaborators.</label>
    <button class="primary">Confirm rotation</button></form>`);
  if(op.startsWith('manage/')){
    const user=state.directory.find(d=>d.name===op.slice(7));
    modal('Manage '+esc(user.name),`<form id="manage"><p>Current role · ${user.role} · ${user.holdings} exhibits</p>
    <input type="hidden" name="name" value="${esc(user.name)}"><input type="hidden" name="fingerprint" value="${esc(user.fingerprint)}">
    <label>Decision<select name="role" required><option value="">Select a change</option>${['investigator','administrator','auditor','revoke'].filter(r=>r!==user.role).map(r=>`<option value="${r}">${r==='revoke'?'Revoke account keys':'Assign '+r}</option>`).join('')}</select></label>
    <label>Reason<input name="reason" required maxlength="250"></label>
    <p>Transfer all evidence before changing roles. Revocation is permanent and freezes any remaining holdings.</p>
    <label class="row"><input type="checkbox" required>I understand the effect of this decision.</label><button class="primary">Apply decision</button></form>`);
    return;
  }
  if(op==='stamp')return modal('Timestamp latest event',`<form id="stamp">
    <p>${state.clock.mode==='lab'?'The simulated authority signs with this workstation’s clock. This provides no independent time assurance.':'Send only the event digest and a nonce to '+esc(state.clock.label)+' for a signed RFC 3161 receipt.'}</p>
    <code>${esc(current.head)}</code><button class="primary">Request timestamp</button></form>`);
  if(op==='audit'){
    const {verified}=await api('items/'+current.id+'/audit');
    $('#feedback').textContent='Signed chain and encrypted blob verified. '+(verified.length?verified.map(v=>(v.mode==='lab'?'Simulation':'Configured authority')+' · '+v.at+' · '+v.head.slice(0,12)).join(' / '):'No timestamp receipts.');
    return;
  }
  if(op==='pdf')return save(await api('items/'+current.id+'/pdf'),current.id+'.pdf');
  if(op==='intake')return modal('Register evidence',`<form id="intake">
    <p>Use simulated files only. Metadata and notes stay readable in local storage.</p>
    <label>Evidence file · up to 10 MiB<input type="file" name="file" required></label>
    <label>Case ID<input name="caseId" required placeholder="IR-042" maxlength="48"></label>
    <label>Collection note<input name="note" maxlength="500" placeholder="Where and how was this file collected?"></label>
    <button class="primary">${icon('LockKeyhole')}Encrypt and register</button></form>`);
  if(op==='transfer'){
    const options=state.directory.filter(d=>d.name!==state.name && d.role==='investigator' && !d.revoked);
    modal('Transfer custody',options.length?`<form id="transfer"><p>You will lose vault access to this exhibit immediately. Confirm the recipient’s fingerprint independently.</p>
    <label>Recipient<select name="to">${options.map(o=>`<option>${esc(o.name)}</option>`).join('')}</select></label>
    <code id="fingerprint"></code><label>Reason<input name="note" required maxlength="500"></label>
    <label class="row"><input type="checkbox" required>I confirmed the recipient and fingerprint.</label>
    <button class="primary">Confirm transfer</button></form>`:'<p>Create another investigator account first.</p>');
    if(options.length){
      const select=$('[name=to]');
      select.onchange=()=>$('#fingerprint').textContent=options[select.selectedIndex].fingerprint;select.onchange();
    }
    return;
  }
  if(op==='run'){result=await api('benchmark',{iterations:Number($('#count').value)});return bench();}
  if(op==='json')return save(result,'quantumvault-benchmark.json');
  if(op==='csv')return save('algorithm,operation,trial,ms\n'+result.samples.map(r=>[r.algorithm,r.operation,r.trial,r.ms].join(',')).join('\n'),'timings.csv');
  const value=await api('items/'+current.id+'/'+op);
  if(op==='report')return save(value,current.id+'.json');
  await refresh();details(current.id);
  if(op==='download')save(value,current.filename);
  $('#feedback').textContent=op==='verify'?'File digest, encryption tag and signed history verified.':labels[op]+'.';
}
let pending=false;
async function handle(button,fn){
  if(pending)return;
  pending=true;app.inert=true;
  const text=button.innerHTML;
  button.disabled=true;
  const wait=setTimeout(()=>button.textContent='Working…',180);
  if($('#feedback'))$('#feedback').textContent='';
  try{await fn();}
  catch(e){
    if(dialog.open)$('#feedback').textContent=e.message;
    else toast(e.message,true);
  }finally{pending=false;app.inert=false;clearTimeout(wait);button.disabled=false;button.innerHTML=text;}
}
document.addEventListener('click',e=>{
  if(pending)return;
  const el=e.target.closest('[data-page],[data-open],[data-do]');
  if(!el)return;
  if(el.dataset.page){page=el.dataset.page;render();}
  else if(el.dataset.open)details(el.dataset.open);
  else handle(el,()=>action(el.dataset.do));
});
document.addEventListener('submit',e=>{
  e.preventDefault();
  const form=e.target,data=Object.fromEntries(new FormData(form));
  handle(e.submitter||form.querySelector('button'),async()=>{
    if(form.id==='auth')await api(form.dataset.action,data);
    if(form.id==='rotate'||form.id==='manage'){
      await api(form.id,data);toast(form.id==='rotate'?'Keys rotated. Confirm your new fingerprint.':'Decision recorded.');
    }
    if(form.id==='stamp'){
      const {at,mode}=await api('items/'+current.id+'/stamp',{head:current.head});
      await refresh();details(current.id);
      $('#feedback').textContent=(mode==='lab'?'Local simulation':'Verified authority')+' · '+at;
      return;
    }
    if(form.id==='intake'){
      if(data.file.size>10485760)throw Error('Maximum file size is 10 MiB.');
      await api('intake',{filename:data.file.name,caseId:data.caseId,note:data.note},data.file);
      toast('Evidence encrypted and registered.');
    }
    if(form.id==='transfer'){
      data.fingerprint=$('#fingerprint').textContent;
      await api('items/'+current.id+'/transfer',data);
      page='vault';toast('Custody transferred to '+data.to+'.');
    }
    dialog.close();await refresh();
  });
});
refresh().catch(()=>login());
