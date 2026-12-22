import icons from './icons.js';
const $=s=>document.querySelector(s), app=$('#app'), dialog=$('dialog');
const icon=(name,size=18)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${icons[name]}</svg>`;
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const logo=`<div class="logo"><svg viewBox="0 0 40 44" width="34" height="38" fill="none" stroke="currentColor" stroke-width="3.3"><path d="M20 2 37 12V31L20 41 3 31V12Z"/><path d="M20 10 30 16V27L20 33 10 27V16Z M20 22 37 32"/></svg>QuantumVault</div>`;
const pages={accounts:['UserRound','Officer accounts'],cases:['FolderClosed','Cases'],reports:['FileText','Case reports'],requests:['ArrowRightLeft','Access requests'],security:['ShieldCheck','Security review'],vault:['Vault','Evidence vault'],history:['History','Custody log'],bench:['ChartNoAxesCombined','Benchmark lab'],study:['Activity','Research charts'],keys:['KeyRound','Key directory']};
const labels={grant:'Access granted',withdraw:'Access withdrawn',access:'Delegated file access',rotate:'Custodian keys rotated',intake:'Evidence registered',checkpoint:'Checkpoint signed',verify:'Integrity verified',transfer:'Custody transferred',download:'Download authorized'};
const date=d=>new Date(d).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const size=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KiB':(n/1048576).toFixed(1)+' MiB';
const fileIcon=f=>`<span class="file ${f.endsWith('.csv')?'green':f.endsWith('.json')?'purple':'blue'}">${icon(f.endsWith('.csv')?'FileSpreadsheet':f.endsWith('.json')?'FileJson':'FileText',21)}</span>`;
let state, page='cases', current, result, timer, lockTimer;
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
  state=await api('state');
  if(state.initialPassword)return initialPassword();
  render();
}
const officerRoles=['collector','custodian','lead','officer','scientist','expert'];
function officerFields(){
  return `<label>Full name<input name="fullName" required maxlength="100" autocomplete="off" placeholder="Officer’s full name"></label>
  <label>Badge number<input name="badge" required maxlength="24" pattern="[A-Za-z0-9][A-Za-z0-9\\-]{0,23}" autocomplete="off" placeholder="A-1042"></label>
  <div class="id-preview">${icon('UserRound',16)} Officer ID <strong data-account-id aria-live="polite">Enter a badge number</strong></div>
  <label>Officer role<select name="role" required><option value="" disabled selected>Select a role</option>
  ${officerRoles.map(r=>`<option value="${r}">${roleNames[r]}</option>`).join('')}</select></label>
  <label>Password<input name="password" required minlength="12" maxlength="256" type="password" autocomplete="new-password" placeholder="At least 12 characters"></label>`;
}
document.addEventListener('input',e=>{
  if(e.target.name!=='badge')return;
  const badge=e.target.value.trim();
  e.target.form.querySelector('[data-account-id]').textContent=badge?'qv-'+badge.toLowerCase():'Enter a badge number';
});
function initialPassword(){
  app.innerHTML=`<div class="first-login"><div class="card pad">
    <span class="tile">${icon('KeyRound',25)}</span><h2>Set your password</h2>
    <p>You signed in as <b>${esc(state.name)}</b> with a temporary password. Choose a new one to open your workspace.</p>
    <form id="first-password">
      <label>New password<input name="password" required minlength="12" maxlength="256" type="password" autocomplete="new-password" placeholder="At least 12 characters"></label>
      <label>Confirm password<input name="confirm" required minlength="12" maxlength="256" type="password" autocomplete="new-password"></label>
      <button class="primary">Save password and continue</button>
      <button type="button" class="link" data-do="logout">Sign out</button>
    </form></div></div>`;
}
function accountsPanel(){
  const {applications,directory}=state;
  return `${applications.length?`<section class="card pad enrollment"><h3>Awaiting approval · ${applications.length}</h3>
    <p>Confirm each officer’s name, badge and requested role before approving.</p>
    ${applications.map(a=>`<div class="person"><div class="grow"><strong>${esc(a.displayName)}</strong><small>${esc(a.name)} · ${esc(a.badge)} · ${roleNames[a.role]}</small></div>
      ${button('review/'+a.id,'Review','UserRound')}</div>`).join('')}</section>`:''}
    <section class="card"><div class="toolbar"><h3>Account directory</h3>
    <div class="search">${icon('Search')}<input id="account-search" aria-label="Search officers" placeholder="Search by name, ID or badge"></div></div>
    <div class="scroll"><table><thead><tr><th>Full name</th><th>Officer ID</th><th>Badge</th><th>Role</th><th>Status</th><th></th></tr></thead><tbody>
    ${directory.map(d=>`<tr><td><b>${esc(d.displayName)}</b></td><td>${esc(d.name)}</td><td>${esc(d.badge)}</td><td>${roleNames[d.role]}</td>
    <td><span class="${d.revoked?'muted':'pill'}">${d.revoked?'Revoked':'Active'}</span></td>
    <td>${officerRoles.includes(d.role)&&!d.revoked?button('manage/'+d.name,'Manage','UserRound'):`<small>${d.revoked?'':'System account'}</small>`}</td></tr>`).join('')}
    </tbody></table></div><footer>Only administrators can approve requests and create active officers.</footer></section>`;
}
function login(register=false){
  clearTimeout(lockTimer);state=null;result=null;experiment=null;current=null;review=null;caseFilter='';page='cases';dialog.innerHTML='';
  app.innerHTML=`<main class="login"><section class="splash">${logo}
  <div class="pattern"><svg viewBox="0 0 640 640" fill="none" stroke="currentColor">${Array.from({length:23},(_,i)=>`<ellipse cx="320" cy="320" rx="${95+i*9}" ry="${265-i*5}" transform="rotate(${i*6} 320 320)"/>`).join('')}</svg></div>
  <div class="pitch"><div class="eyebrow">DIGITAL FORENSICS &nbsp; / &nbsp; RESEARCH LAB</div><h1>Digital evidence.<br><em>Verifiable custody.</em></h1>
  <p>Register encrypted exhibits, sign each handoff and measure post-quantum performance.</p></div>
  <small>FIPS 203 &nbsp; / &nbsp; FIPS 204 &nbsp; / &nbsp; FIPS 205</small></section>
  <div class="access"><form id="auth"><span class="tile">${icon('Fingerprint',30)}</span>
  <h2>${register?'Create officer account':'Unlock workspace'}</h2>
  <p>${register?'Submit your details for administrator approval.':'Sign in with your officer ID and password.'}</p>
  ${register?officerFields():`<label>Officer ID<input name="name" required autocomplete="username" placeholder="Enter your officer ID" maxlength="32"></label>
  <label>Password<input name="password" type="password" autocomplete="current-password" placeholder="Enter your password" required minlength="12" maxlength="256"></label>`}
  <button class="primary">${register?'Submit request':'Unlock vault'} ${icon('ArrowRight')}</button>
  <button type="button" class="link" data-do="${register?'login':'register'}">${register?'Back to sign in':'Create officer account'}</button>
  ${register?'':`<div class="divider">OR</div><button type="button" data-do="demo">${icon('FlaskConical')} Open demo workspace</button>`}
  <small>Local research prototype. Use simulated evidence only.<br>Demo records disappear when you sign out.</small>
  </form></div></main>`;
  $('#auth').classList.toggle('enroll',register);
  $('#auth').dataset.action=register?'register':'login';
}
let experiment,source;
function keyPanel(){
  return `<section class="card pad"><div class="spread"><h3>Public key fingerprints</h3><button class="primary" data-do="rotate">${icon('RefreshCw')}Rotate my keys</button></div>
  <p>SHA-256 over each account’s three public keys. Compare the full value over a separate trusted channel.</p>
  ${state.directory.map(d=>`<div class="person"><span class="tile">${icon('UserRound')}</span><div><strong>${esc(d.displayName)} ${d.displayName!==d.name?' · '+esc(d.name):''} ${d.name===state.name?' · You':''}</strong>
  <small>${roleNames[d.role]} · ${esc(d.badge)}${d.revoked?' · Revoked': ''}${d.holdings!=null?' · '+d.holdings+' exhibits':''}</small></div>
  ${!d.revoked && d.name!==state.name?`<div class="row right">
    ${state.demo?`<button data-do="as/${esc(d.name)}">View as ${esc(d.name)}</button>`:''}
    ${state.role==='administrator'&&officerRoles.includes(d.role)?`<button data-do="manage/${esc(d.name)}">Manage ${esc(d.name)}</button>`:''}</div>`:''}
  <code>${esc(d.fingerprint)}</code></div>`).join('')}</section>
  ${state.role==='auditor'?`<section class="card pad decisions"><h3>Account activity</h3><p>Most recent 200 administrative decisions and key changes.</p>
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
const roleNames={collector:'Evidence collector',custodian:'Evidence custodian',lead:'Lead investigator',officer:'Investigating officer',scientist:'Scientific officer',expert:'Forensic expert',administrator:'System administrator',auditor:'Security auditor'};
const specialist=()=>['scientist','expert'].includes(state.role);
const who=n=>state.directory.find(d=>d.name===n);
const badge=n=>who(n)?.badge||'';
const person=d=>esc(d.displayName||d.name)+' · '+esc(d.badge)+' · '+roleNames[d.role];
const options=arr=>arr.map(d=>`<option value="${esc(d.name)}">${person(d)}</option>`).join('');
const button=(op,title,ico='ArrowRight',primary=false)=>`<button class="${primary?'primary':''}" data-do="${esc(op)}">${icon(ico,16)}${esc(title)}</button>`;
let caseFilter='',review;
function casePanel(){
  const {cases,items,role,name}=state;
  return `<section class="case-grid">${cases.map((c,k)=>{
    const team=c.team.map(who).filter(Boolean);
    const records=items.filter(i=>i.caseId===c.id);
    const canAssign=name===c.lead||(!c.lead&&name===c.custodian);
    return `<article class="card case-card">
      <div class="spread"><span class="tile">${icon('FolderClosed',24)}</span><small>${c.created?date(c.created):''}</small></div>
      <h2>${esc(c.id)}</h2><p>${esc(c.description)}</p>
      <div class="team">${team.map(d=>`<div><span>${esc(d.displayName)} <small>${roleNames[d.role]}</small></span><b>${esc(d.badge)}</b></div>`).join('')}</div>
      <div class="case-foot"><small>${records.filter(i=>i.kind!=='report').length} visible exhibit${records.filter(i=>i.kind!=='report').length===1?'':'s'} · ${records.filter(i=>i.kind==='report').length} report${records.filter(i=>i.kind==='report').length===1?'':'s'}</small>
      <div class="row">${button('case/'+k,'Open case','Vault',true)}${canAssign?button('team/'+k,c.lead?'Manage team':'Assign lead','UserRound'):''}</div></div>
    </article>`;
  }).join('')||`<section class="card empty"><h3>No assigned cases</h3>${role==='lead'?'Create a case to assign the team.':'A lead investigator can assign you by badge number.'}</section>`}</section>`;
}
function requestPanel(){
  return `<section class="card pad"><h3>Access decisions</h3><p>Grants apply to one exhibit. The custodian retains the original.</p>
  ${state.requests.map((r,k)=>{
    const exhibit=state.items.find(i=>i.id===r.item);
    const actions=state.role!=='custodian'?'':r.status==='pending'?button('approve/'+k,'Approve','Check',true)+button('deny/'+k,'Deny','X'):r.status==='approved'?button('withdraw/'+k,'Withdraw','X'):'';
    return `<div class="event"><div class="tile">${icon('ArrowRightLeft')}</div><div class="grow">
      <div class="spread"><b>${esc(exhibit?.filename||'Exhibit '+r.item.slice(0,8))} · ${esc(r.caseId)}</b><span class="pill">${esc(r.status)}</span></div>
      <small>${esc(r.name)} · ${badge(r.name)} · ${date(r.created)} · ${esc(r.kind)}</small>
      <p>${esc(r.reason)}</p>${r.decision?`<small>Decision · ${esc(r.decision)}</small>`:''}
      <div class="row">${actions}</div></div></div>`;
  }).join('')||'<p>No requests or handoffs yet.</p>'}</section>`;
}
function securityPanel(){
  return `<section class="card pad"><div class="spread"><h3>System integrity</h3>${button('scan','Run integrity checks','ShieldCheck',true)}</div>
  <p>Check SQLite, badge and enrollment records, public keys, signed custody events and encrypted file hashes without opening plaintext.</p>
  ${review?`<div class="spread"><b>Database · ${review.database?'Passed':'Review required'}</b><small>${date(review.at)}</small></div>
  <div class="scroll"><table><thead><tr><th>Officer</th><th>Badge</th><th>Role</th><th>Account</th><th>Integrity</th></tr></thead>
  <tbody>${review.users.map(u=>`<tr><td>${esc(u.name)}</td><td>${esc(u.badge)}</td><td>${roleNames[u.role]||'Unknown'}</td><td>${u.revoked?'Revoked':'Active'}</td><td>${u.ok?'Passed':'Review required'}</td></tr>`).join('')}</tbody></table></div>
  <p>${review.records.filter(r=>r.ok).length} of ${review.records.length} signed records passed. ${review.records.filter(r=>r.frozen).length} frozen holdings.</p>
  ${button('audit-json','Export audit results','Download')}`:''}</section>`;
}
function render(){
  const {name,demo,role}=state;
  const audit=role==='auditor';
  const canRegisterEvidence=['collector','officer'].includes(role);
  const allowed=['cases','vault','keys'];
  if(role==='administrator'&&!demo)allowed.push('accounts');
  if(role!=='collector'&&role!=='officer')allowed.push('reports');
  if(['custodian','lead','officer','scientist','expert','auditor'].includes(role))allowed.push('requests');
  if(['custodian','lead','auditor','administrator'].includes(role))allowed.push('history');
  if(audit)allowed.push('security','bench','study');
  if(!allowed.includes(page))page='cases';
  if(!state.cases.some(c=>c.id===caseFilter))caseFilter='';
  const tools=page==='accounts'?button('new-officer','Create officer account','Plus',true):
    page==='cases'&&role==='lead'?button('create','Create case','Plus',true):
    page==='vault'&&canRegisterEvidence&&state.cases.length?button('intake','Register evidence','Plus',true):
    page==='reports'&&specialist()&&state.cases.length?button('reports','Upload report','Upload',true):'';
  const hint={accounts:'Create officers, approve requests and manage operational roles.',cases:role==='administrator'?'Read-only case oversight. Use Officer accounts to manage your team.':'Open a case to review the assigned team and records.',
    vault:role==='collector'?'Register exhibits and review files within your assignments.':role==='officer'?'Register exhibits, review your submissions and access individual handoffs.':specialist()?'Request access from the custodian to open a restricted exhibit.':'Review exhibits and their signed histories.',
    reports:'Scientific findings and expert reports are stored separately from original evidence.',
    history:'Signed events for records available to your role.',requests:'Review individual access requests and signed handoffs.',
    bench:'Run cryptographic benchmarks on synthetic data.',study:'Compare verification time and storage by workload.',security:'Read-only integrity checks and account oversight.',keys:'Compare badge numbers and public key fingerprints independently.'};
  app.innerHTML=`<div class="shell"><aside>${logo}<small class="eyebrow">WORKSPACE</small>
  <nav>${Object.entries(pages).filter(([k])=>allowed.includes(k)).map(([k,[ico,label]])=>`<button class="${k===page?'selected':''}" data-page="${k}">${icon(ico,19)}${label}${k==='requests'&&state.requests.some(r=>r.status==='pending')?'<span aria-hidden="true">•</span>':''}</button>`).join('')}</nav>
  <div class="bottom"><div class="suite">${icon('ShieldCheck',23)}<strong>${esc(state.badge)}</strong><small>${roleNames[role]}</small></div>
  <button data-do="logout">${icon('LogOut')} Sign out</button></div></aside>
  <main><header><span class="crumb">${icon('Layers3')} Workspace &nbsp; / &nbsp; <b>${pages[page][1]}</b></span><div class="row">
  ${demo?button('choose','Switch demo role','ArrowRightLeft'):''}
  <button class="mini" data-do="refresh" aria-label="Refresh workspace">${icon('RefreshCw',15)}</button>
  <button class="user" data-page="keys"><span class="avatar">${esc(name.slice(0,2).toUpperCase())}</span><span>${esc(name)}<small>${roleNames[role]} · ${esc(state.badge)}</small></span></button></div></header>
  <div class="content"><section class="heading"><div><h1>${pages[page][1]}</h1><p>${hint[page]}</p></div>${tools}</section>
  <div id="panel"></div></div></main></div>`;
  const panel=$('#panel');
  if(page==='accounts'){
    panel.innerHTML=accountsPanel();
    $('#account-search').oninput=e=>{
      for(const row of panel.querySelectorAll('tbody tr'))row.hidden=!row.textContent.toLowerCase().includes(e.target.value.trim().toLowerCase());
    };
  }
  if(page==='cases')panel.innerHTML=casePanel();
  if(page==='security')panel.innerHTML=securityPanel();
  if(page==='requests')panel.innerHTML=requestPanel();
  if(page==='vault'||page==='reports'){
    panel.innerHTML=`<section class="card"><div class="toolbar"><div class="search">${icon('Search')}<input id="search" aria-label="Search records" placeholder="Search files or case IDs"></div>
    <select id="filter" aria-label="Filter by case"><option value="">All visible cases</option>${state.cases.map(c=>`<option ${caseFilter===c.id?'selected':''}>${esc(c.id)}</option>`).join('')}</select></div>
    <div id="list"></div></section><p class="foot">${icon('LockKeyhole',14)} Encrypted storage · Use simulated records only.</p>`;
    $('#search').oninput=rows;$('#filter').onchange=()=>{caseFilter=$('#filter').value;rows();};rows();
  }
  if(page==='history')panel.innerHTML=`<section class="card pad">${timeline(state.items.filter(i=>!i.restricted).flatMap(item=>item.events.map(e=>({...e,filename:item.filename}))).sort((a,b)=>b.at.localeCompare(a.at)))}</section>`;
  if(page==='keys')panel.innerHTML=keyPanel();
  if(page==='study')studyPanel();
  if(page==='bench')bench();
}
function rows(){
  const q=$('#search').value.toLowerCase();
  const items=state.items.filter(i=>(i.kind==='report')===(page==='reports')&&(!caseFilter||i.caseId===caseFilter)&&
    ((i.filename||i.id)+' '+i.caseId).toLowerCase().includes(q));
  $('#list').innerHTML=items.length?`<div class="scroll"><table><thead><tr><th>${page==='reports'?'Report':'Exhibit'}</th><th>Case ID</th><th>Custodian</th><th>Access</th><th>Events</th><th></th></tr></thead><tbody>
  ${items.map(i=>{
    const waiting=state.requests.some(r=>r.item===i.id&&r.status==='pending'&&r.name===state.name);
    if(i.restricted)return `<tr><td>${icon('LockKeyhole')} &nbsp;Exhibit ${esc(i.id.slice(0,8))}</td><td>${esc(i.caseId)}</td><td>${esc(state.cases.find(c=>c.id===i.caseId).custodian)}</td><td>${waiting?'Pending':button('request/'+i.id,'Request access','KeyRound')}</td><td>—</td><td></td></tr>`;
    return `<tr data-open="${esc(i.id)}"><td><button class="filename">${fileIcon(i.filename)}<span>${esc(i.filename)}<small>${size(i.size)} · ${esc(i.id.slice(0,8))}</small></span></button></td>
    <td>${esc(i.caseId)}</td><td>${esc(i.events.at(-1).owner)}</td><td><span class="pill">${i.isOwner?'Custody':i.canRead?'Granted':'Read only'}</span></td>
    <td>${i.events.length}</td><td>${icon('ChevronRight',16)}</td></tr>`;
  }).join('')}</tbody></table></div><footer>${items.length} visible records</footer>`:'<div class="empty"><h3>No matching records</h3>Check the case filter and your assignments.</div>';
}
function timeline(events){
  return events.map(e=>`<div class="event"><span class="tile">${icon(({access:'File',grant:'KeyRound',withdraw:'X',rotate:'RefreshCw',intake:'Upload',verify:'Check',checkpoint:'ShieldCheck',transfer:'ArrowRightLeft',download:'Download'})[e.action])}</span>
    <div><strong>${esc(labels[e.action])}</strong> ${e.filename?`<button class="link" data-open="${esc(e.id)}">${esc(e.filename)}</button>`:''}
    <small>${esc(e.actor)} · ${esc(e.badge||badge(e.actor))}${e.access?' → '+esc(e.access.name)+' · '+esc(e.access.badge):''}${e.action==='transfer'?' → '+esc(e.owner):''} · ${date(e.at)} · #${e.sequence}</small>${e.note?`<p>${esc(e.note)}</p>`:''}</div></div>`).join('')||'<p>No custody events yet.</p>';
}
function modal(title,body){
  dialog.innerHTML=`<div class="spread"><h2>${title}</h2><button class="close" aria-label="Close" data-do="close">${icon('X')}</button></div>${body}<div id="feedback" role="alert"></div>`;
  if(!dialog.open) dialog.showModal();
  dialog.scrollTop=0;
}
function details(id){
  current=state.items.find(i=>i.id===id);
  const i=current;
  if(!i||i.restricted){dialog.close();return;}
  const report=i.kind==='report';
  const audit=i.isOwner||['administrator','auditor'].includes(state.role);
  const download=i.canRead||(report&&(state.role==='lead'||i.submittedBy===state.name));
  modal(report?'Case report':'Evidence details',`<div class="summary">${fileIcon(i.filename)}<div><strong>${esc(i.filename)}</strong><small>${esc(i.caseId)} · ${size(i.size)} · ${esc(i.submittedBy||i.events[0].actor)}</small></div></div>
  <div class="actions">
  ${i.isOwner?button('verify','Verify integrity','ShieldCheck',true)+button('checkpoint','Sign checkpoint','BadgeCheck')+
    (!report?button('transfer','Transfer access','ArrowRightLeft'):'')+button('publish','Refresh view keys','RefreshCw')+
    (!i.stamps.includes(i.head)?button('stamp','Timestamp event','Clock3'):''):''}
  ${i.preview?button('preview','Preview file','FileText'):''}
  ${download?button('download','Download file','Download'):''}
  ${audit?button('audit','Check record','ShieldCheck')+button('pdf','Export PDF','FileText'):''}
  </div>
  ${!i.preview&&state.role!=='auditor'?'<p class="stamp-info">Ask the custodian to refresh view keys to enable a file preview.</p>':''}
  <div id="preview"></div>
  <p class="stamp-info">${esc(state.clock.label)} · ${i.stamps.length} timestamp receipts</p>
  <small>File SHA-256</small><code>${esc(i.sha256)}</code><small>Latest event hash</small><code>${esc(i.head)}</code>
  <div class="spread"><h3>Chain of custody</h3>${audit?button('report','Export report','Download'):''}</div>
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
  if(op==='new-officer'){
    return modal('Create officer account',`<form id="new-officer" class="enroll">
      <p>The officer can sign in immediately with the generated ID and the password you enter.</p>
      ${officerFields()}
      <button class="primary">${icon('Plus')} Create account</button>
    </form>`);
  }
  if(op.startsWith('review/')){
    const a=state.applications.find(x=>x.id===op.slice(7));
    return modal('Review enrollment',`<p>${esc(a.displayName)} · ${roleNames[a.role]}</p>
      <p>Badge ${esc(a.badge)} · Officer ID <b>${esc(a.name)}</b></p>
      <p>Approval activates this account. Declining releases the badge number.</p>
      <div class="row review-buttons">${button('approve-account/'+a.id,'Approve account','Check',true)}${button('deny-account/'+a.id,'Decline request','X')}</div>`);
  }
  if(op.startsWith('approve-account/')||op.startsWith('deny-account/')){
    const decision=op.startsWith('approve-')?'approve':'deny';
    await api('enrollment-decision',{id:op.split('/')[1],decision});
    dialog.close();await refresh();toast(decision==='approve'?'Officer account activated.':'Request declined.');return;
  }
  if(op==='demo'){await api(op);page='cases';return refresh();}
  if(op==='refresh')return refresh();
  if(op==='choose')return modal('Switch demo role',`<div class="demo-list">${state.directory.filter(d=>!d.revoked&&d.name!==state.name).map(d=>`<button data-do="as/${esc(d.name)}"><span>${roleNames[d.role]}<small>${esc(d.name)} · ${esc(d.badge)}</small></span>${icon('ChevronRight')}</button>`).join('')}</div>`);
  if(op==='scan'){review=await api('security');return render();}
  if(op==='audit-json')return save(review,'security-review.json');
  if(op.startsWith('case/')){caseFilter=state.cases[Number(op.split('/')[1])].id;page='vault';return render();}
  if(op==='create'){
    const choices=state.directory.filter(d=>d.role==='custodian'&&!d.revoked);
    return modal('Create case',choices.length?`<form id="cases">
    <label>Unique case ID<input name="caseId" required maxlength="48" placeholder="IR-2026-001"></label>
    <label>Description<input name="description" required maxlength="500"></label>
    <label>Evidence custodian<select required name="custodian">${options(choices)}</select></label>
    <button class="primary">Create case</button></form>`:'<p>An administrator must enroll an evidence custodian first.</p>');
  }
  if(op.startsWith('team/')){
    const c=state.cases[Number(op.slice(5))];
    const eligible=state.directory.filter(d=>!d.revoked&&!c.team.includes(d.name)&&(c.lead?['collector','scientist','expert','officer'].includes(d.role):d.role==='lead'));
    return modal('Assign officers · '+esc(c.id),`<form id="assign">
      <input type="hidden" name="caseId" value="${esc(c.id)}">
      ${eligible.length?`<label>New member<select name="name">${options(eligible)}</select></label><button class="primary">Assign officer</button>`:'<p>No eligible officers available.</p>'}</form>
      <div class="team">${c.team.map(n=>`<div><span>${esc(n)} · ${badge(n)}</span>${c.lead===state.name&&n!==c.lead&&n!==c.custodian?button('remove/'+op.slice(5)+'/'+n,'Remove','X'):''}</div>`).join('')}</div>`);
  }
  if(op.startsWith('remove/')){
    const [,k,name]=op.split('/');
    return modal('Remove '+esc(name)+'?',`<form id="assign"><p>Ends all current assignments and file grants for this officer in ${esc(state.cases[k].id)}.</p>
      <input type="hidden" name="caseId" value="${esc(state.cases[k].id)}"><input type="hidden" name="name" value="${esc(name)}"><input type="hidden" name="remove" value="yes"><button class="primary">Confirm removal</button></form>`);
  }
  if(op==='preview'||op.startsWith('preview/')){
    const page=Number(op.split('/')[1]||0);
    const value=await api('items/'+current.id+'/preview',{page});
    $('#preview').innerHTML=`<div class="spread"><small>${esc(value.format)} · Page ${page+1} of ${value.pages}</small>
      <div class="row">${page?button('preview/'+(page-1),'Previous','FileText'):''}
      ${page+1<value.pages?button('preview/'+(page+1),'Next','ChevronRight'):''}</div></div><pre>${esc(value.text)}</pre>`;
    return;
  }
  if(op==='publish'){
    await api('items/'+current.id+'/publish');$('#feedback').textContent='View keys refreshed for eligible officers.';return;
  }
  if(op==='intake'||op==='reports'){
    const report=op==='reports';
    return modal(report?'Upload case report':'Register evidence',state.cases.length?`<form id="${op}">
      <p>Use simulated files only. The assigned custodian receives the encrypted original.</p>
      <label>${report?'Report':'Evidence'} file · up to 10 MiB<input name="file" type="file" required></label>
      <label>Case ID<select name="caseId">${state.cases.map(c=>`<option ${caseFilter===c.id?'selected':''}>${esc(c.id)}</option>`).join('')}</select></label>
      <label>Submission note<input name="note" maxlength="500"></label><button class="primary">Encrypt and register</button>
    </form>`:'<p>You need a case assignment before uploading.</p>');
  }
  if(['request','transfer','approve','deny','withdraw'].includes(op.split('/')[0])){
    const [act,k]=op.split('/');
    const r=act==='request'?null:state.requests[Number(k)];
    const id=act==='transfer'?current.id:act==='request'?k:r.item;
    const titles={request:'Request access',transfer:'Transfer access',approve:'Approve access',deny:'Deny request',withdraw:'Withdraw access'};
    const eligible=act==='transfer'?state.directory.filter(d=>!d.revoked&&['lead','officer'].includes(d.role)&&state.cases.find(c=>c.id===current.caseId).team.includes(d.name)):[];
    if(act==='transfer'&&!eligible.length)return modal('Transfer access','<p>Assign a lead or investigating officer first.</p>');
    modal(titles[act],`<form id="permit" data-route="items/${esc(id)}/${act}">
      <p>${act==='transfer'?'The assigned officer may read and download the file. You retain custody and may withdraw access.':r?person(who(r.name)):'Ask the evidence custodian to view and download this exhibit.'}</p>
      ${r?`<input type="hidden" name="requestId" value="${esc(r.id)}">`:''}
      ${act==='transfer'?`<label>Recipient<select name="to">${options(eligible)}</select></label>`:''}
      ${act==='transfer'||act==='approve'?`<code id="fingerprint">${esc((r?who(r.name):eligible[0]).fingerprint)}</code><label class="row"><input type="checkbox" required>I verified the badge and fingerprint.</label>`:''}
      <label>Reason<input name="reason" required maxlength="250"></label><button class="primary">Confirm decision</button></form>`);
    if(act==='transfer')$('[name=to]').onchange=e=>$('#fingerprint').textContent=who(e.target.value).fingerprint;
    return;
  }
  if(op==='study'||op==='pilot'){
    const launch=op==='study';
    const res=await api(launch?'study':'pilot',launch?{rounds:Number($('#rounds').value)}:{});
    if(!state)return;
    experiment=res;source=launch?'Local run':'Saved pilot';showStudy();return;
  }
  if(op==='save-study')return save(experiment,'history-study.json');
  if(op==='study-csv')return save('trial,bytes,count,interval,buildMs,readMs,overheadBytes\n'+experiment.samples.map(r=>Object.values(r).join(',')).join('\n'),'histories.csv');
  if(op.startsWith('as/')){
    await api('switch',{name:op.slice(3)});dialog.close();current=null;result=null;review=null;experiment=null;caseFilter='';page='cases';return refresh();
  }
  if(op==='rotate')return modal('Rotate my keys',`<form id="rotate">
    <p>This replaces all three key pairs and rewraps your evidence. Existing signatures remain verifiable. Other sessions must sign in again.</p>
    ${state.demo?'':`<label>Current passphrase<input type="password" name="password" autocomplete="current-password" required></label>`}
    <label class="row"><input type="checkbox" required>I will share the new fingerprint with collaborators.</label>
    <button class="primary">Confirm rotation</button></form>`);
  if(op.startsWith('manage/')){
    const user=state.directory.find(d=>d.name===op.slice(7));
    modal('Manage '+esc(user.name),`<form id="manage"><p>Current role · ${roleNames[user.role]} · ${user.badge} · ${user.holdings} exhibits</p>
    <input type="hidden" name="name" value="${esc(user.name)}"><input type="hidden" name="fingerprint" value="${esc(user.fingerprint)}">
    <label>Decision<select name="role" required><option value="">Select a change</option>${[...officerRoles,'revoke'].filter(r=>r!==user.role).map(r=>`<option value="${r}">${r==='revoke'?'Revoke account keys':'Assign '+roleNames[r]}</option>`).join('')}</select></label>
    <label>Reason<input name="reason" required maxlength="250"></label>
    <p>Remove case assignments before changing roles. Revocation is permanent and freezes any remaining holdings.</p>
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
    if(form.id==='auth'&&form.dataset.action==='login'){
      await api('login',data);
      page='accounts';
    }
    if(form.id==='first-password'){
      if(data.password!==data.confirm)throw Error('Passwords do not match.');
      await api('first-password',{password:data.password});
      page='accounts';
    }
    if(form.id==='new-officer'||form.dataset.action==='register'){
      const created=await api(form.id==='new-officer'?'officers':'register',data);
      form.reset();
      if(created.pending){
        login();
        $('#auth [name=name]').value=created.name;
      }else await refresh();
      modal(created.pending?'Request submitted':'Officer account created',`<div class="enrollment-result">
        <p>${esc(data.fullName)} · ${roleNames[created.role]}</p>
        <p>Badge ${esc(created.badge)}</p>
        <small>Officer ID</small><code>${esc(created.name)}</code>
        <p>${created.pending?'An administrator must approve this request before you can sign in.':'Share this ID and the password privately with the officer. Your administrator session is still active.'}</p>
        ${button('close','Done','Check',true)}</div>`);
      return;
    }
    if(form.id==='rotate'||form.id==='manage'){
      await api(form.id,data);toast(form.id==='rotate'?'Keys rotated. Confirm your new fingerprint.':'Decision recorded.');
    }
    if(form.id==='stamp'){
      const {at,mode}=await api('items/'+current.id+'/stamp',{head:current.head});
      await refresh();details(current.id);
      $('#feedback').textContent=(mode==='lab'?'Local simulation':'Verified authority')+' · '+at;
      return;
    }
    if(form.id==='cases'||form.id==='assign'){
      if(data.remove)data.remove=true;
      await api(form.id,data);toast('Case updated.');
    }
    if(form.id==='permit'){
      if($('#fingerprint'))data.fingerprint=$('#fingerprint').textContent;
      await api(form.dataset.route,data);page='requests';toast('Decision recorded.');
    }
    if(form.id==='intake'||form.id==='reports'){
      if(data.file.size>10485760)throw Error('Maximum file size is 10 MiB.');
      await api(form.id,{filename:data.file.name,caseId:data.caseId,note:data.note},data.file);
      caseFilter=data.caseId;toast('Submission encrypted and registered.');
    }
    dialog.close();await refresh();
  });
});
refresh().catch(()=>login());
