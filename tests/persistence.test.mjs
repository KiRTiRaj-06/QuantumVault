import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Vault } from '../src/vault.mjs';

test('reopen SQLite and independently verify report, trusted head and recovered file',()=>{
  const folder=mkdtempSync(join(tmpdir(),'quantumvault-'));
  const [database,report,file]=['lab.sqlite','report.json','exhibit.bin'].map(p=>join(folder,p));
  const password='synthetic test identity';
  const original=Buffer.from('Demo file after restart');
  let vault=new Vault(database);
  try {
    const a=vault.account('alice',password,true);
    const {id}=vault.intake(a,{caseId:'LAB',filename:'test.bin'},original);
    const {head}=vault.act(a,id,'checkpoint');
    vault.db.close();
    vault=new Vault(database);
    const unlocked=vault.account('alice',password);
    const exported=vault.act(unlocked,id,'report');
    assert.equal(exported.head,head);
    writeFileSync(report,JSON.stringify(exported));
    const recovered=vault.act(unlocked,id,'download');
    assert.deepEqual(recovered,original);
    writeFileSync(file,recovered);
    const verify=pin=>spawnSync(process.execPath,['src/verify.mjs',report,pin,file],{encoding:'utf8'});
    const ok=verify(head);
    assert.equal(ok.status,0,ok.stderr);
    assert.match(ok.stdout,/file matches/);
    assert.equal(verify('0'.repeat(64)).status,1);
    writeFileSync(file,'different content');
    assert.equal(verify(head).status,1);
  } finally {
    if(vault.db.isOpen)vault.db.close();
    for(const f of [database,report,file]) {
      try {unlinkSync(f);} catch(e) {if(e.code!=='ENOENT')throw e;}
    }
    rmdirSync(folder);
  }
});
