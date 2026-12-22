import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {Vault} from '../src/vault.mjs';
test('legacy two-table schema retains encrypted exhibits and event hashes through upgrade',t=>{
  const dir=mkdtempSync(join(tmpdir(),'qv-legacy-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const source=new Vault();
  const pass='temporary synthetic account';
  const user=source.account('legacy',pass,true);
  const data=Buffer.from('Legacy file');
  const {id}=source.intake(user,{caseId:'V1',filename:'demo.txt'},data);
  const {head}=source.act(user,id,'checkpoint');
  const path=join(dir,'lab.sqlite');
  const old=new DatabaseSync(path);
  for(const table of ['investigators','evidence']){
    old.exec(source.db.prepare('SELECT sql FROM sqlite_master WHERE name=?').get(table).sql);
    const row=Object.values(source.db.prepare('SELECT * FROM '+table).get());
    old.prepare('INSERT INTO '+table+' VALUES('+row.map(()=>'?').join(',')+')').run(...row);
  }
  source.db.close();old.close();
  const upgraded=new Vault(path);
  try{
    const signedIn=upgraded.account('legacy',pass);
    assert.equal(upgraded.authority(signedIn),'investigator');
    assert.equal(upgraded.list(signedIn)[0].head,head);
    assert.deepEqual(upgraded.act(signedIn,id,'download'),data);
  } finally {upgraded.db.close();}
});
