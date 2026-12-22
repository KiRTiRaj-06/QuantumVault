# Architecture and data design

QuantumVault is a single-workstation application. The browser is a local interface. The Node.js process is the trusted custodian of unlocked keys and plaintext. The evidence store uses SQLite. All application assets are served locally.

## Component diagram

```mermaid
flowchart LR
  X[Configured external time authority]
  I[Investigator] --> UI[Local browser]
  subgraph PC[Trusted workstation]
    UI -->|Loopback HTTP| API[Session and request checks]
    API --> V[Evidence service]
    V --> C[Node crypto and OpenSSL]
    V -->|Atomic writes| DB[(SQLite)]
    API -->|Trial count only| W[Benchmark worker]
    W --> C
    API --> ROL[Role and key status checks]
    V --> P[ReportLab PDF renderer]
    V --> T[OpenSSL timestamp verification]
    T --> L[Local lab issuer]
    T -->|Optional HTTPS digest request| X
    V -->|Signed report| R[JSON export]
    R --> CLI[Offline verifier]
    PIN[Separately retained event hash] --> CLI
  end
  CLI --> OUT[Verification result]
```

| Layer | Design decision | Consequence |
| --- | --- | --- |
| Browser | Plain JS modules and same-origin requests | No remote scripts or frontend build step |
| API | Node 24 HTTP on IPv4 loopback | One local trust boundary, no remote access |
| Cryptography | Native OpenSSL through Node | All three PQC families use established library implementations |
| Storage | One SQLite row per encrypted exhibit | Atomic owner, envelope and event changes, bounded file size |
| Research | Worker for primitive timings and separate in-memory CLI workflow | Tests use synthetic bytes and never retrieve evidence for timing |

## Custody sequence

```mermaid
sequenceDiagram
  actor A as Alex
  participant V as Vault
  participant K as Crypto provider
  participant D as SQLite
  actor B as Riley
  A->>V: File, case ID and collection note
  V->>K: Hash file, encrypt under fresh key
  V->>K: Wrap key for Alex and sign intake
  V->>D: Insert ciphertext, metadata, envelope and event
  A->>V: Request checkpoint
  V->>D: Load current record under write lock
  V->>K: Verify history, unwrap, authenticate file
  V->>K: Sign event with ML-DSA and countersign with SLH-DSA
  V->>D: Commit checkpoint
  A->>V: Transfer to Riley with reason and fingerprint
  V->>D: Begin transaction and require current owner Alex
  V->>K: Validate record and recover file key
  V->>K: Wrap for Riley and sign transfer as Alex
  V->>D: Commit new owner, envelope and event together
  B->>V: Request download
  V->>D: Require current owner Riley
  V->>K: Verify full chain, unwrap and check file
  V->>D: Commit signed download authorization
  V-->>B: Return original bytes
```

The transfer is unilateral. A recipient's later signed action shows use of the recipient account. It is not a receipt for a physical handover. There is no pending or automatic acceptance state.

## Data model

```mermaid
erDiagram
  INVESTIGATORS ||--o{ EVIDENCE : holds
  EVIDENCE ||--|| MANIFEST : contains
  EVIDENCE ||--|| ENVELOPE : protects
  EVIDENCE ||--|{ EVENT : records
  INVESTIGATORS ||--o{ EVENT : signs
  EVENT ||--o| CHECKPOINT : includes
```

The physical tables are **investigators**, **evidence**, **historical** for retired public keys, **decisions** for administrative history and **stamps** for RFC 3161 receipts. Manifest, envelope and events are nested JSON. The schema lives in the Vault constructor.

| Object | Fields and invariants |
| --- | --- |
| investigators | `name` primary key and `identity` JSON containing name, public keys, salt and encrypted private bundle |
| evidence | UUID `id` primary key, indexed `owner` foreign key, `record` JSON and encrypted `blob` |
| meta | id, caseId, filename, original byte size and plaintext sha256 |
| envelope | id, recipient name, public bundle fingerprint, KEM ciphertext and encrypted file key |
| record | meta, SHA-256 blobHash, current envelope and ordered events |
| event | body, ML-DSA signature and optional SLH-DSA seal or successor signature. Sequence starts at one. |
| session | In-memory actor and private keys, vault handle and expiration. Demo includes four temporary actors. |

## Storage invariants

- Only the owning investigator can unwrap the file. Auditors can check signed history, envelope and encrypted blob digests. Administrators manage accounts without reading exhibits. A transfer signs the new recipient and envelope digest. The original encrypted file stays unchanged.
- SQLite `BEGIN IMMEDIATE` serializes changes. The active owner and all dependencies are checked inside the transaction. Failed validation rolls back the operation.
- A checkpoint authenticates the history through that event. Later events have their own signatures and can receive another checkpoint.
- List and timeline views display stored metadata. Use **Verify integrity** to authenticate content and history. Every download, transfer, report and checkpoint also checks them.
- Export checks the record and leaves the head unchanged. Download authorization adds an event before bytes are sent. A network failure can still prevent delivery.
- An old but internally consistent database can pass local verification. Retain the current head independently to detect an unexpected historical version during offline comparison.

## Design limits

The service reads a file into memory and revalidates the complete event chain. More items, events and checkpoints increase work. A SQLite transaction covers the file check and signing. This favors an understandable local experiment over concurrent workloads. For larger studies, consider chunked authenticated storage, a versioned event table, externally witnessed receipts and separate signing hardware.
