# Project proposal

**Working title**  
QuantumVault — A Post-Quantum Digital Evidence Management and Benchmarking Framework

**Discipline**  
Cybersecurity, digital forensics and applied cryptography

## Problem and contribution

An evidence custodian needs to identify the file, the person accountable for it, and the actions that moved it between investigators. A checksum alone cannot establish who approved a transfer. A signature by itself does not keep the file confidential. Adding another signature to a long-lived record can change storage and verification costs across subsequent transfers.

This project combines envelope encryption, signed custody events and optional hash-based archival signatures in a reproducible lab. Its proposed contribution is an application-level measurement of the extra cost of checkpoints over the lifetime of an exhibit. Establish novelty through a literature review before claiming a research gap.

## Questions

1. What additional latency and stored bytes does an SLH-DSA checkpoint introduce compared with an ML-DSA-signed verification at the same workflow position?
2. How does that difference vary across 1 KiB, 1 MiB and 10 MiB exhibits?
3. Can a second investigator recover identical bytes after transfer while the previous account loses application access?
4. As a follow-up, how does checkpoint frequency affect the cost of verifying longer histories?

The primary hypothesis is that checkpoint storage overhead will depend mostly on signature encoding and event count. The relative latency difference may narrow as file size increases. Treat these as hypotheses until supported by the full experiment.

## Minimum acceptance criteria

| ID | Requirement | Observable acceptance condition |
| --- | --- | --- |
| R1 | Local accounts | Passphrase unlocks the enrolled keys. Incorrect passphrase fails. |
| R2 | Intake | Store an encrypted file up to 10 MiB with immutable signed description and SHA-256. |
| R3 | Custody | Current investigator can pass control to another enrolled identity with a signed reason. |
| R4 | Verification | Altered bytes or invalid event signatures block file release. |
| R5 | Checkpoint | A separate SLH-DSA signature covers the ML-DSA-signed checkpoint. |
| R6 | Portability | Export JSON and independently check its history against a retained head hash. |
| R7 | Evaluation | Export raw timings and median and p95 summaries with environment details. |
| R8 | Isolation | Demo and benchmark records remain separate from the persistent lab. |

## Scope and ethics

One local workstation, one current custodian per exhibit and self-enrolled simulated investigators. Cases are groupings by case ID. No physical acquisition, disk imaging, malware handling, personal records, live investigations, cloud deployment, legal admissibility analysis or court-ready evidence handling. Use synthetic identifiers and data. Keep downloads outside any source repository.

## Suggested 16-week plan

| Weeks | Deliverable |
| --- | --- |
| 1–2 | Review standards, related work and institutional ethics requirements. Agree metrics with supervisor. |
| 3–4 | Review the implemented architecture, trust model and record format. Define comparison conditions. |
| 5–6 | Reproduce the prototype, exercise transfers and document remaining failure cases. |
| 7–8 | Add identity approval and externally retained checkpoint receipts. |
| 9–10 | Extend workflow tests to varied history lengths and checkpoint intervals. |
| 11–12 | Collect repeated controlled runs on two documented environments. |
| 13–14 | Analyze paired effects and uncertainty, report trade-offs and validity limits. |
| 15–16 | Finalize dissertation, reproducibility archive, demonstration and presentation. |

## Reading plan

Start with the [NIST project](https://csrc.nist.gov/projects/post-quantum-cryptography) and the three local FIPS PDFs. Record the exact revision, applicable errata and library version. For the literature review, search for digital evidence provenance, custody log verification, long-term signature preservation and post-quantum signature performance. Extract the workload, trust assumptions, implementation, hardware, sample count and data availability for each paper. Distinguish primitive microbenchmarks from measured case workflows.
