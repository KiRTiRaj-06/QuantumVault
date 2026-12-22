# Security model and record format

## Assumptions

Use a trusted, isolated workstation and synthetic evidence. The operating system, application code, Node runtime, browser and cryptographic provider are trusted. An authenticated account identifies a local key holder. Human identity, clock accuracy and physical provenance require external controls.

## Cryptographic responsibilities

| Operation | Implementation | Reference |
| --- | --- | --- |
| Establish per-recipient secret | ML-KEM-768 | [FIPS 203](https://csrc.nist.gov/pubs/fips/203/final), [SP 800-227](https://csrc.nist.gov/pubs/sp/800/227/final) |
| Sign each custody event | ML-DSA-65 | [FIPS 204](https://csrc.nist.gov/pubs/fips/204/final) |
| Countersign checkpoint | SLH-DSA-SHA2-192f | [FIPS 205](https://csrc.nist.gov/pubs/fips/205/final) |
| Encrypt file, file key and private bundle | AES-256-GCM | [SP 800-38D](https://csrc.nist.gov/pubs/sp/800/38/d/final) |
| Derive a wrapping key | HKDF-SHA-256 | [RFC 5869](https://www.rfc-editor.org/rfc/rfc5869) |
| Derive local password key | scrypt, N 65536, r 8, p 2 | [RFC 7914](https://www.rfc-editor.org/rfc/rfc7914) |

This is an experimental composition. Using named algorithms does not establish validation of the module or the system. Review NIST errata alongside the downloaded editions.

## Encoding and verification

1. Binary data uses standard Base64, digests use lowercase SHA-256 hex, and dates use UTC ISO strings. JSON is UTF-8 with recursively sorted object keys, ordered arrays and JS JSON scalar encoding. This is a project-specific canonicalization for the supported fields.
2. Each domain begins with `QuantumVault/v1/`, a purpose string and a zero byte, followed by canonical data. AES boxes concatenate a fresh 12-byte nonce, ciphertext and 16-byte authentication tag.
3. Each investigator generates three key pairs. A 16-byte random salt and the passphrase derive a 32-byte scrypt key. AES-GCM protects the PKCS#8 bundle with name and SPKI public keys as authenticated data under the identity purpose. Unlock checks all derived public keys.
4. Each exhibit uses a random 32-byte file key and authenticates metadata under the file purpose. ML-KEM produces a shared secret and ciphertext. The binding contains id, recipient, fingerprint and KEM ciphertext. HKDF uses a 32-byte zero salt and the wrap-key context over the binding digest. AES-GCM protects the file key with the full wrap context.
5. Each signed body binds the metadata digest, blob digest, envelope digest, owner, signer, fingerprints, sequence, action, timestamp, note and hash of the entire previous signed entry. The first link is null. The checkpoint signature covers the body and ML-DSA signature under a distinct domain.
6. Before releasing a file, QuantumVault checks chain continuity, public-key fingerprints, authorized transitions, current envelope and blob, authentication tags, file length and signed plaintext digest. See `src/crypto.mjs` for the byte-level implementation.

## Threat model

| Risk | Current control | Residual risk or required follow-up |
| --- | --- | --- |
| Lost database copy | File keys wrapped separately for the custodian and eligible readers, private keys encrypted under passphrase | Metadata and digest leakage. Weak passphrases remain risky. |
| File or event modification | Authenticated encryption, signed chain and full content checks | Whole-store rollback or deletion needs an external receipt and backups. |
| Wrong recipient | Fingerprint shown and compared at transfer | Confirm via another trusted channel. Self-registration does not establish a legal identity. |
| Former recipient access | Withdraw a grant or remove membership | Previously downloaded files, old copies and old keys cannot be recalled. |
| Session misuse | Random 256-bit cookie, HttpOnly, SameSite Strict, loopback origin validation and 15-minute idle expiry | Local HTTP, shared browser profiles and compromised hosts remain outside protection. |
| Key loss | Encrypted local database backup possible | No recovery or escrow. See the [key rotation and revocation guide](PHASE2.md). Loss of passphrase can permanently strand data. |
| Misleading reports | Signed fields, independent verifier and optional head comparison | Embedded public keys alone cannot establish origin or freshness. |
| Resource exhaustion | 10 MiB per exhibit, one active benchmark worker | Open enrollment, no quotas or rate limits, synchronous signing and unbounded history restrict use to a controlled lab. |

## Case authorization

See [the role matrix and limitations](CASES.md). Every access decision uses the current database role and assignment. Specialist grants additionally bind the recipient fingerprint and wrapped key to a signed custody event. Only administrators configure other accounts. The benchmark and system review endpoints are auditor-only. The SQLite decision log and local account baselines share a trust boundary with the service.

## Operational boundaries

Do not bind the service to a network interface or share it through a tunnel. Account enrollment is open locally. Private keys are accessible to the trusted process during a session and memory erasure cannot be guaranteed. Reports include metadata, public keys and signatures. Downloads may contain arbitrary bytes. Only open your own safe synthetic samples. Logs cover successful exhibit actions, not every login, view, failure or report export.

For real deployments, obtain independent cryptographic review, approved identities, hardened administrator controls, recoverable key management, independently trusted timestamps, off-host retention, fault recovery, audited access and institutional approval. See [Phase 2](PHASE2.md) for the implemented controls and limitations.
