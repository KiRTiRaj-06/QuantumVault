import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {lstatSync,mkdirSync,writeFileSync} from 'node:fs';
import {enroll} from './crypto.mjs';

const accounts=[
  ['admin','administrator','System Administrator','SYS-ADMIN'],
  ['auditor','auditor','Security Auditor','SYS-AUDIT']
];

// Keep initial passwords off the HTTP interface, out of source control and out of logs.
function protectFolder(folder){
  mkdirSync(folder,{recursive:true,mode:0o700});
  if(!lstatSync(folder).isDirectory())throw Error('Expected a private setup directory.');
  if(process.platform==='win32'){
    const sys=join(process.env.SystemRoot,'System32');
    const sid=execFileSync(join(sys,'whoami.exe'),['/user','/fo','csv','/nh'],{windowsHide:true,encoding:'utf8'})
      .match(/S-1-[0-9-]+/)?.[0];
    if(!sid)throw Error('Cannot determine the setup file owner.');
    execFileSync(join(sys,'icacls.exe'),[folder,'/inheritance:r','/grant:r','*'+sid+':(OI)(CI)F'],{windowsHide:true});
  }else if((lstatSync(folder).mode & 0o077)!==0){
    throw Error('The first-login directory must be private to the current user.');
  }
}
export function provision(vault,save){
  for(const [name,role,displayName,badge] of accounts){
    vault.transaction(()=>{
      if(vault.directory().some(u=>u.role===role&&!u.revoked))return;
      const password=randomBytes(24).toString('base64url');
      vault.insertProfile({...enroll(name,password),role,displayName,initialPassword:true},badge);
      vault.log('local setup',name,'system account provisioned',role);
      save({name,displayName,password});
    });
  }
}
export function setup(vault,directory){
  const folder=resolve(directory);
  provision(vault,({name,displayName,password})=>{
    protectFolder(folder);
    writeFileSync(join(folder,name+'.txt'),[
      'QuantumVault - '+displayName,
      'Officer ID: '+name,
      'Temporary password: '+password,
      '',
      'Sign in locally. Choose a new password on first use.',
      'Keep this file private and remove it after the password change.'
    ].join('\r\n'),{flag:'wx',mode:0o600});
  });
}
