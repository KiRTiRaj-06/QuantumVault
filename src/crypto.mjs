import {
  createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey,
  decapsulate, encapsulate, generateKeyPairSync, hkdfSync, randomBytes, scryptSync,
  sign, verify
} from 'node:crypto';

export const algorithms = { kem: 'ml-kem-768', sign: 'ml-dsa-65', seal: 'slh-dsa-sha2-192f' };
export const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export const b64 = bytes => Buffer.from(bytes).toString('base64');
const decode = str => Buffer.from(str, 'base64');
export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort()
    .map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  return JSON.stringify(value);
}
export const digest = obj => hash(canonical(obj));
const context = (purpose, data) => Buffer.from('QuantumVault/v1/' + purpose + '\0' + canonical(data));
const passwordKey = (password,salt) => scryptSync(password,salt,32,
  { N: 65536, r: 8, p: 2, maxmem: 96 * 1024 * 1024 });

function encrypt(key, bytes, aad) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm',key,nonce);
  cipher.setAAD(aad);
  return Buffer.concat([nonce,cipher.update(bytes),cipher.final(),cipher.getAuthTag()]);
}
function decrypt(key, box, aad) {
  const cipher = createDecipheriv('aes-256-gcm',key,box.subarray(0,12));
  cipher.setAAD(aad);
  cipher.setAuthTag(box.subarray(-16));
  return Buffer.concat([cipher.update(box.subarray(12,-16)),cipher.final()]);
}
export function readPublic(keys,role) {
  const key = createPublicKey({key:decode(keys[role]),format:'der',type:'spki'});
  if (key.asymmetricKeyType !== algorithms[role]) throw Error('Unexpected key type');
  return key;
}
export function enroll(name,password) {
  const keys={}, secret={};
  for (const [role,algorithm] of Object.entries(algorithms)) {
    const pair = generateKeyPairSync(algorithm);
    keys[role] = b64(pair.publicKey.export({format:'der',type:'spki'}));
    secret[role] = b64(pair.privateKey.export({format:'der',type:'pkcs8'}));
  }
  const salt = randomBytes(16);
  const key = passwordKey(password,salt);
  try {
    const box = encrypt(key,Buffer.from(JSON.stringify(secret)),context('identity',{name,keys}));
    return {name, keys, salt:b64(salt), box:b64(box)};
  } finally { key.fill(0); }
}
// Re-encrypt the existing private keys so a password change preserves every signature and envelope.
export function protectKeys({name,keys,privateKeys},password) {
  const secret=Object.fromEntries(Object.keys(algorithms).map(role=>
    [role,b64(privateKeys[role].export({format:'der',type:'pkcs8'}))]));
  const salt=randomBytes(16);
  const key=passwordKey(password,salt);
  try{
    const box=encrypt(key,Buffer.from(JSON.stringify(secret)),context('identity',{name,keys}));
    return {salt:b64(salt),box:b64(box)};
  }finally{key.fill(0);}
}
export function unlock({name,keys,salt,box},password) {
  const key=passwordKey(password,decode(salt));
  try {
    const raw=JSON.parse(decrypt(key,decode(box),context('identity',{name,keys})));
    const privateKeys={};
    for (const role of Object.keys(algorithms)) {
      privateKeys[role]=createPrivateKey({key:decode(raw[role]),format:'der',type:'pkcs8'});
      if (!createPublicKey(privateKeys[role]).equals(readPublic(keys,role))) throw Error('Identity mismatch');
    }
    return {name,keys,privateKeys};
  } finally { key.fill(0); }
}

export const encryptEvidence = (key,bytes,meta) => encrypt(key,bytes,context('file',meta));
export const decryptEvidence = (key,bytes,meta) => decrypt(key,bytes,context('file',meta));
function wrapKey(shared, binding) {
  return Buffer.from(hkdfSync('sha256',shared,Buffer.alloc(32),context('wrap-key',digest(binding)),32));
}
export function wrap(fileKey, identity, id) {
  const {sharedKey,ciphertext}=encapsulate(readPublic(identity.keys,'kem'));
  const binding={id,to:identity.name,fingerprint:digest(identity.keys),kem:b64(ciphertext)};
  const key=wrapKey(sharedKey,binding);
  try { return {...binding, box:b64(encrypt(key,fileKey,context('wrap',binding)))}; }
  finally { key.fill(0); sharedKey.fill(0); }
}
export function unwrap({box,...binding},identity) {
  const shared=decapsulate(identity.privateKeys.kem,decode(binding.kem));
  const key=wrapKey(shared,binding);
  try { return decrypt(key,decode(box),context('wrap',binding)); }
  finally { key.fill(0); shared.fill(0); }
}

export function append(record,actor,action,note='',successor,access) {
  const {meta,blobHash,events,envelope}=record;
  const body={
    id:meta.id, manifest:digest(meta), blobHash, sequence:events.length+1,
    previous:events.length ? digest(events.at(-1)) : null,
    at:new Date().toISOString(), action, actor:actor.name, signer:digest(actor.keys),
    owner:envelope.to, recipient:envelope.fingerprint, wrapped:digest(envelope), note
  };
  if(actor.badge)body.badge=actor.badge;
  if(access)body.access=access;
  const entry={body, signature:b64(sign(null,context('event',body),actor.privateKeys.sign))};
  if (action==='checkpoint') entry.seal=b64(sign(null,context('checkpoint',entry),actor.privateKeys.seal));
  if (action==='rotate') entry.accept=b64(sign(null,context('rotation',entry),successor.privateKeys.sign));
  events.push(entry);
}

function requireValid(ok) { if (!ok) throw Error('Invalid custody record'); }
export function validate({meta,blobHash,events},lookup) {
  requireValid(events.length>0);
  let prior=null;
  const issued=new Map();
  const manifest=digest(meta);
  for (const [index,entry] of events.entries()) {
    const {body:b,signature,seal}=entry;
    const keys=lookup(b.actor,b.signer);
    requireValid(b.sequence===index+1 && b.id===meta.id && b.manifest===manifest && b.blobHash===blobHash);
    requireValid(b.previous===(prior ? digest(prior) : null) && b.signer===digest(keys));
    requireValid(b.recipient===digest(lookup(b.owner,b.recipient)));
    if (!prior) requireValid(b.action==='intake' && (b.actor===b.owner ||
      (meta.submittedBy===b.actor && meta.badge===b.badge && ['report','evidence'].includes(meta.kind))));
    else if (['grant','withdraw','access'].includes(b.action)){
      const access=b.access;
      requireValid(b.owner===prior.body.owner && b.recipient===prior.body.recipient && b.wrapped===prior.body.wrapped);
      if(b.action==='access'){
        requireValid(issued.get(access.id)===digest(access) && b.actor===access.name && b.signer===access.fingerprint);
      }else{
        requireValid(b.actor===b.owner && b.signer===b.recipient);
        if(b.action==='grant'){
          requireValid(!issued.has(access.id) && digest(lookup(access.name,access.fingerprint))===access.fingerprint);
          issued.set(access.id,digest(access));
        }else{
          requireValid(issued.get(access.id)===digest(access));
          issued.delete(access.id);
        }
      }
    }
    else {
      requireValid(b.actor===prior.body.owner && b.signer===prior.body.recipient);
      if (b.action==='transfer') {requireValid(b.owner!==b.actor);issued.clear();}
      else if (b.action==='rotate') requireValid(b.owner===b.actor && b.signer!==b.recipient && b.wrapped!==prior.body.wrapped);
      else requireValid(['verify','download','checkpoint'].includes(b.action) &&
        b.owner===b.actor && b.wrapped===prior.body.wrapped);
    }
    requireValid(verify(null,context('event',b),readPublic(keys,'sign'),decode(signature)));
    if (b.action==='checkpoint') {
      requireValid(verify(null,context('checkpoint',{body:b,signature}),readPublic(keys,'seal'),decode(seal)));
    } else requireValid(seal===undefined);
    const expected={body:b,signature};
    if (seal) expected.seal=seal;
    if (b.action==='rotate') {
      requireValid(verify(null,context('rotation',expected),readPublic(lookup(b.owner,b.recipient),'sign'),decode(entry.accept)));
      expected.accept=entry.accept;
    }
    requireValid(digest(entry)===digest(expected));
    prior=entry;
  }
  return digest(prior);
}
