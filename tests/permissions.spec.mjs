import {test,expect} from '@playwright/test';
test('API enforces case isolation, audit restrictions and role-specific submission routes',async({request,baseURL})=>{
  let actor='';
  const post=(route,body={})=>request.post('/api/'+route,{data:body,headers:{Origin:baseURL,'X-Vault':'1','X-Actor':actor}});
  const upload=(route,caseId)=>request.post('/api/'+route,{data:Buffer.from('synthetic'),headers:{
    Origin:baseURL,'X-Vault':'1','X-Actor':actor,'X-Meta':encodeURIComponent(JSON.stringify({caseId,filename:'test.txt'}))}});
  expect((await post('demo')).status()).toBe(200);
  const state=async()=>await (await post('state')).json();
  const alex=await state();actor=alex.name;
  const switchTo=async name=>{
    expect((await post('switch',{name})).status()).toBe(200);
    actor=name;
  };
  expect(alex.cases.map(c=>c.id)).toEqual(['IR-042']);
  for(const op of ['benchmark','study','pilot','security'])expect((await post(op)).status()).toBe(403);
  expect((await upload('intake','IR-017')).status()).toBe(404);
  expect((await upload('reports','IR-042')).status()).toBe(403);
  await switchTo('devon.hill');
  for(const op of ['preview','report','download','pdf','audit','verify','stamp','checkpoint']){
    expect((await post('items/'+alex.items[0].id+'/'+op)).status()).toBe(404);
  }
  await switchTo('expert.patel');
  expect((await upload('intake','IR-042')).status()).toBe(403);
  expect((await upload('reports','IR-042')).status()).toBe(200);
  await switchTo('admin.casey');
  expect((await post('cases',{caseId:'NEW'})).status()).toBe(403);
  expect((await upload('intake','IR-042')).status()).toBe(403);
  expect((await post('items/'+alex.items[0].id+'/download')).status()).toBe(403);
  expect((await post('items/'+alex.items[0].id+'/preview')).status()).toBe(200);
  await switchTo('audit.jordan');
  expect((await post('security')).status()).toBe(200);
  expect((await post('items/'+alex.items[0].id+'/preview')).status()).toBe(403);
  await post('logout');
  const account={name:'enrolled.user',password:'Synthetic lab passphrase',role:'administrator',badge:'QV-000001'};
  expect((await post('register',account)).status()).toBe(200);
  actor=account.name;
  expect((await state()).role).toBe('collector');
  expect((await state()).cases).toEqual([]);
  expect((await post('switch',{name:'admin.casey'})).status()).toBe(404);
  expect((await post('manage',{})).status()).toBe(403);
  await post('logout');
});
