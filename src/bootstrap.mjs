import { CaseVault as Vault } from './cases.mjs';
import {fileURLToPath} from 'node:url';
const db=new Vault(process.env.QV_DB||fileURLToPath(new URL('../data/vault.sqlite',import.meta.url)));
try {
  if(!process.argv[2]) throw Error('Supply an enrolled ID with no evidence.');
  db.bootstrap(process.argv[2]);
  console.log('Initial administrator enrolled. Refresh the workspace.');
} catch(e){ console.error(e.message); process.exitCode=1; }
finally{db.db.close();}
