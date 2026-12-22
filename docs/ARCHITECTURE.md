# Architecture and data design

QuantumVault is a single-workstation application. The browser is a local interface. The Node.js process is the trusted custodian of unlocked keys and plaintext. The evidence store uses SQLite. All application assets are served locally.

## Component diagram

```mermaid
flowchart LR
  X[Configured external time authority]
  I[Investigator] --> UI[Local browser]
  subgraph PC[Trusted workstation]
    UI -->|Loopback HTTP| API[Session and request checks]
    API --> CV[CaseVault role and assignment policy]
    CV --> V[Evidence service]
    CV --> G[Requests and signed grants]
    G --> DB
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
  actor Lead
  actor Collector
  participant V as CaseVault
  actor Custodian
  actor Expert
  Lead->>V: Unique case ID, description, custodian and assignments
  Collector->>V: Evidence submission for assigned case
  V->>V: Encrypt, wrap for custodian, sign intake with collector badge
  Expert->>V: Request one exhibit with reason
  V->>Custodian: Show request in the custody queue
  Custodian->>V: Approve after confirming recipient fingerprint
  V->>V: Validate history, wrap recipient key and sign grant
  Expert->>V: Request download
  V->>V: Check assignment, active grant, signatures and file integrity
  V-->>Expert: Log signed access and return bytes
  Expert->>V: Upload separate signed report
  Custodian->>V: Withdraw grant
```

A custodian can also initiate a handoff to an assigned officer or lead. The original remains with the designated custodian. [Case rules](CASES.md) define each operation.

## Data model

```mermaid
erDiagram
  INVESTIGATORS ||--|| OFFICERS : identifies
  CASES ||--o{ TEAM : includes
  OFFICERS ||--o{ TEAM : joins
  CASES ||--o{ EVIDENCE : groups
  EVIDENCE ||--o{ PERMITS : authorizes
  EVIDENCE ||--o{ PREVIEWS : wraps
  INVESTIGATORS ||--o{ EVIDENCE : holds
  EVIDENCE ||--|| MANIFEST : contains
  EVIDENCE ||--|| ENVELOPE : protects
  EVIDENCE ||--|{ EVENT : records
  INVESTIGATORS ||--o{ EVENT : signs
  EVENT ||--o| CHECKPOINT : includes
```

CaseVault stores badge and enrollment baselines in **officers**, descriptions and leads in **cases**, assignments in **team**, decisions and delegated key envelopes in **permits**, and viewer envelopes in **previews**. The other tables are **investigators**, **evidence**, **historical** for retired public keys, **decisions** for administrative history and **stamps** for RFC 3161 receipts. Manifest, envelope and events are nested JSON. The schema lives in the Vault constructor.

| Object | Fields and invariants |
| --- | --- |
| investigators | `name` primary key and `identity` JSON containing name, public keys, salt and encrypted private bundle |
| evidence | UUID `id` primary key, indexed `owner` foreign key, `record` JSON and encrypted `blob` |
| meta | id, caseId, filename, original byte size and plaintext sha256 |
| envelope | id, recipient name, public bundle fingerprint, KEM ciphertext and encrypted file key |
| record | meta, SHA-256 blobHash, current envelope and ordered events |
| event | body, ML-DSA signature and optional SLH-DSA seal or successor signature. Sequence starts at one. |
| session | In-memory actor and private keys, vault handle and expiration. Demo includes nine temporary actors. |

## Storage invariants

- Custodians retain the primary key envelope. Authorized readers receive separate encrypted key envelopes. The server enforces both the current assignment and the allowed operation. Auditors check signatures and encrypted file digests without unwrapping.
- SQLite `BEGIN IMMEDIATE` serializes changes. The active owner and all dependencies are checked inside the transaction. Failed validation rolls back the operation.
- A checkpoint authenticates the history through that event. Later events have their own signatures and can receive another checkpoint.
- List and timeline views display stored metadata. Use **Verify integrity** to authenticate content and history. Every download, transfer, report and checkpoint also checks them.
- Export checks the record and leaves the head unchanged. Download authorization adds an event before bytes are sent. A network failure can still prevent delivery.
- An old but internally consistent database can pass local verification. Retain the current head independently to detect an unexpected historical version during offline comparison.

## Design limits

The service reads a file into memory and revalidates the complete event chain. More items, events and checkpoints increase work. A SQLite transaction covers the file check and signing. This favors an understandable local experiment over concurrent workloads. For larger studies, consider chunked authenticated storage, a versioned event table, externally witnessed receipts and separate signing hardware.
