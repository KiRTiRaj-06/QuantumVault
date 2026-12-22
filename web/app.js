import icons from './icons.js';
const $=s=>document.querySelector(s), app=$('#app'), dialog=$('dialog');
const icon=(name,size=18)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${icons[name]}</svg>`;
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const logo=`<div class="logo"><svg viewBox="0 0 40 44" width="34" height="38" fill="none" stroke="currentColor" stroke-width="3.3"><path d="M20 2 37 12V31L20 41 3 31V12Z"/><path d="M20 10 30 16V27L20 33 10 27V16Z M20 22 37 32"/></svg>QuantumVault</div>`;
const pages={vault:['Vault','Evidence vault'],history:['History','Custody log'],bench:['ChartNoAxesCombined','Benchmark lab'],keys:['KeyRound','Key directory']};
const labels={intake:'Evidence registered',checkpoint:'Checkpoint signed',verify:'Integrity verified',transfer:'Custody transferred',download:'Download authorized'};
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
    if(r.status===401 && state){dialog.close();login();}
    throw Error((await r.json()).error);
  }
  clearTimeout(lockTimer);
  if(path!=='logout')lockTimer=setTimeout(()=>{
    dialog.close();login();toast('Session expired. Sign in again.');
  },900000);
  return path.endsWith('/download')?r.blob():r.json();
}
async function refresh(){
  state=await api('state');render();
}
function login(register=false){
  clearTimeout(lockTimer);state=null;result=null;current=null;page='vault';dialog.innerHTML='';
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
function render(){
  const {name,demo,items}=state;
  app.innerHTML=`<div class="shell"><aside>${logo}<small class="eyebrow">WORKSPACE</small>
  <nav>${Object.entries(pages).map(([k,[ico,label]])=>`<button class="${k===page?'selected':''}" data-page="${k}">${icon(ico,19)}${label}</button>`).join('')}</nav>
  <div class="bottom"><div class="suite">${icon('ShieldCheck',23)}<strong>Cryptography</strong><small>ML-KEM-768<br>ML-DSA-65<br>SLH-DSA-SHA2-192f</small></div>
  <button data-do="logout">${icon('LogOut')} Sign out</button></div></aside>
  <main><header><span class="crumb">${icon('Layers3')} Workspace &nbsp; / &nbsp; <b>${pages[page][1]}</b></span><div class="row">
  ${demo?`<button class="mini" data-do="switch">${icon('ArrowRightLeft',15)} Switch investigator</button>`:''}
  <span class="status"><i></i> ${demo?'Demo session':'Local session'}</span>
  <button class="user" data-page="keys"><span class="avatar">${esc(name.slice(0,2).toUpperCase())}</span>${esc(name)}</button></div></header>
  <div class="content"><section class="heading"><div><h1>${pages[page][1]}</h1><p>${{vault:'Manage exhibits in your custody and review their signed history.',history:'Signed events for exhibits currently in your custody.',bench:'Measure cryptographic operations on this computer using synthetic data.',keys:'Compare fingerprints with investigators before transferring custody.'}[page]}</p></div>
  ${page==='vault'?`<button class="primary" data-do="intake">${icon('Plus')} Register evidence</button>`:''}</section>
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
  if(page==='keys') panel.innerHTML=`<section class="card pad"><h3>Public key fingerprints</h3><p>SHA-256 over each investigator’s three public keys. Confirm the full value through a separate trusted channel.</p>
    ${state.directory.map(d=>`<div class="person">${icon('UserRound')} <strong>${esc(d.name)} ${d.name===name?' · You':''}</strong><code>${esc(d.fingerprint)}</code></div>`).join('')}</section>`;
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
  <div class="actions"><button class="primary" data-do="verify">${icon('ShieldCheck')}Verify integrity</button>
  <button data-do="checkpoint">${icon('BadgeCheck')}Sign checkpoint</button>
  <button data-do="transfer">${icon('ArrowRightLeft')}Transfer custody</button>
  <button data-do="download">${icon('Download')}Download file</button></div>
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
  if(op==='close')return dialog.close();
  if(op==='login'||op==='register')return login(op==='register');
  if(op==='logout'){await api(op);login();return;}
  if(op==='switch'||op==='demo'){await api(op);page='vault';return refresh();}
  if(op==='intake')return modal('Register evidence',`<form id="intake">
    <p>Use simulated files only. Metadata and notes stay readable in local storage.</p>
    <label>Evidence file · up to 10 MiB<input type="file" name="file" required></label>
    <label>Case ID<input name="caseId" required placeholder="IR-042" maxlength="48"></label>
    <label>Collection note<input name="note" maxlength="500" placeholder="Where and how was this file collected?"></label>
    <button class="primary">${icon('LockKeyhole')}Encrypt and register</button></form>`);
  if(op==='transfer'){
    const options=state.directory.filter(d=>d.name!==state.name);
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
  if(op==='download')save(value,current.filename);
  await refresh();details(current.id);
  $('#feedback').textContent=op==='verify'?'File digest, encryption tag and signed history verified.':labels[op]+'.';
}
let pending=false;
async function handle(button,fn){
  if(pending)return;
  pending=true;
  const text=button.innerHTML;
  button.disabled=true;
  const wait=setTimeout(()=>button.textContent='Working…',180);
  if($('#feedback'))$('#feedback').textContent='';
  try{await fn();}
  catch(e){
    if(dialog.open)$('#feedback').textContent=e.message;
    else toast(e.message,true);
  }finally{pending=false;clearTimeout(wait);button.disabled=false;button.innerHTML=text;}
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

