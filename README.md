# QuantumVault

**A Post-Quantum Digital Evidence Management and Benchmarking Framework**

A local research application for following a simulated exhibit from intake to handoff. One investigator registers a file, a second receives custody, and a reviewer can check an exported signature chain independently. The benchmark suite measures both individual cryptographic operations and complete custody workflows.

![Evidence dashboard with five synthetic exhibits](docs/vault.png)

## Phase 2

Read the [Phase 2 guide](docs/PHASE2.md) for administrator enrollment, auditor permissions, rotation, permanent revocation, RFC 3161 settings, PDF generation and the expanded study. The prototype defaults to a simulated clock. External timestamps require a separately trusted authority.

![Interactive history comparison](docs/study.png)

## Run the prototype

Tested on Windows with Node.js 24.22.1 and its bundled OpenSSL 3.5.9. Use that Node version or a compatible build with ML-KEM, ML-DSA, SLH-DSA and SQLite. Timestamping requires the OpenSSL CLI with the ts command. On Windows the app detects Git for Windows' native OpenSSL. Report exports require Python 3.13, ReportLab and Arial on Windows or DejaVu Sans on Linux. SQLite is built into Node.

```powershell
Set-Location 'D:\Program_FILes\PQC\QuantumVault'
npm ci
python -m pip install --target .pdf-packages -r requirements.txt
npm start
```

Open [the local workspace](http://127.0.0.1:4317) and choose **Open demo workspace**. The dependencies have already been installed in this working directory. On this machine you can skip `npm ci` for the first run. Stop the server with Ctrl+C.

- Demo sessions use two temporary investigators, an administrator, an auditor and five synthetic files. Sign out to discard that demo.
- **Create investigator account** opens the persistent lab. Registry data and encrypted files live in `data/vault.sqlite`. There is no passphrase reset.
- Use simulated evidence only. The local service sees plaintext and handles keys. Names, case IDs, digests, event notes and timestamps are readable in SQLite. Downloads are plaintext. The prototype has no independent audit, FIPS validation or evidentiary certification.

## Project documents

| Start here | What it covers |
| --- | --- |
| [Project proposal and requirements](docs/PROPOSAL.md) | Research question, scope, acceptance criteria and milestones |
| [Architecture](docs/ARCHITECTURE.md) · [Printable view](docs/architecture.html) | Components, trust boundaries, schemas and custody sequence |
| [Security model](docs/SECURITY.md) | Cryptographic format, trust assumptions and residual risks |
| [Operator guide](docs/GUIDE.md) | Demonstration script, independent verification and recovery limits |
| [Interface reference](docs/API.md) | Local routes, inputs, responses and failure handling |
| [Research protocol](docs/RESEARCH.md) | Variables, pilot results, reproducibility and limitations |
| [Verification plan](docs/TESTING.md) | Acceptance checks and remaining validation work |

## Developer commands

```powershell
npm test
npm run e2e
npm run bench -- 20
npm run workflow -- 10
npm run study -- 10
```

Browser tests use a temporary Microsoft Edge profile and an in-memory service on port 14318. To use an installed Chrome browser, set `$env:QV_BROWSER = 'chrome'` in PowerShell.

## Structure

| Path | Responsibility |
| --- | --- |
| `src/crypto.mjs` | Native crypto calls, encrypted key bundles, signed history |
| `src/vault.mjs` | SQLite transactions, ownership and demo fixtures |
| `src/server.mjs` | Loopback HTTP server, sessions and benchmark worker |
| `src/study.mjs` | Paired checkpoint frequency and history experiment |
| `src/time.mjs` | RFC 3161 client, receipt verification and isolated lab issuer |
| `src/report.py` | Local PDF presentation copy |
| `src/verify.mjs` | Standalone report verification |
| `src/bench.mjs` and `src/workflow.mjs` | Primitive and application benchmarks |
| `web/` | Local browser interface, Inter font and Lucide icons served from installed packages |
| `tests/` | Node and Playwright tests |
| `docs/pilot/` | Measured synthetic pilot data, independent of live vault data |

The original NIST publications remain in the parent directory. See [NIST's PQC project](https://csrc.nist.gov/projects/post-quantum-cryptography) for the standards and subsequent updates.
