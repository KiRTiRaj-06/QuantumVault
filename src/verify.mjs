import {readFileSync} from 'node:fs';
import {validate, hash} from './crypto.mjs';

try {
  const [path,pinned,file]=process.argv.slice(2);
  if(!path) throw Error('Usage: node src/verify.mjs report.json [trusted-head [original-file]]');
  const report=JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''));
  const head=validate(report,name=>report.directory[name]);
  if(report.format!=='QuantumVault/v1'||head!==report.head|| (pinned && head!==pinned))
    throw Error('Report or trusted head mismatch');
  if(file && hash(readFileSync(file))!==report.meta.sha256) throw Error('File digest mismatch');
  console.log('Valid signature chain for',report.meta.id,'with',report.events.length,'events.');
  console.log('Head',head);
  console.log(pinned?'Matches supplied head.':'Embedded keys only. Identity and freshness are unconfirmed.');
  console.log(file?'Supplied file matches signed digest.':'File content not checked.');
} catch (error) { console.error(error.message); process.exitCode=1; }
