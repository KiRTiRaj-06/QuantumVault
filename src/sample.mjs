import {mkdirSync,writeFileSync} from 'node:fs';
import {demo} from './vault.mjs';
import {pdf} from './pdf.mjs';
import {timestamp,authority,verifiedStamps} from './time.mjs';

const {vault,actors:[alex]}=demo();
const id=vault.list(alex)[0].id;
const cfg=authority(true);
const {receipt}=await timestamp(vault.act(alex,id,'report'),cfg);
vault.recordStamp(alex,id,receipt.head,receipt);
const report=vault.act(alex,id,'report');
mkdirSync('output/pdf',{recursive:true});
writeFileSync('output/pdf/QuantumVault-sample.pdf',pdf(report,alex.name,'investigator',verifiedStamps(report,cfg)));
vault.db.close();
