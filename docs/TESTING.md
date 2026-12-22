# Verification plan

Run `npm test` for backend and CLI tests, then `npm run e2e` for the Edge workflow. Tests use only in-memory fixtures or a fresh temporary SQLite file. Test artifacts are written beneath `test-results/`.

## Acceptance matrix

| Requirement | Test or check | Expected evidence |
| --- | --- | --- |
| R1 | Account test and browser sign-in | Correct account opens, wrong passphrase fails, duplicate ID rejected |
| R2 | Intake boundaries and encryption tests | Empty or oversized files and invalid names rejected, same bytes yield different ciphertext |
| R3 | Round trip and transfer | Incorrect fingerprint rejected, former custodian denied, new custodian recovers identical bytes |
| R4 | Modified storage fixtures | Changed event, seal, signature, metadata, envelope or blob blocks release, transaction ends |
| R5 | Checkpoint and verification | Signed checkpoint survives reload and transfer, invalid seal fails validation |
| R6 | Temporary database and verifier process | Correct report, file and head pass. Incorrect file or pin returns a nonzero exit. |
| R7 | Trial counts and sample exports | Three operations per algorithm, expected sample counts, p95 at least median |
| R8 | Browser session exercise | Demo records disappear after sign-out and a fresh enrolled account starts empty |

## Browser checklist

The automated scenario opens a demo, registers a file, verifies it, signs a checkpoint, exports a report, changes investigators after transfer, downloads the exhibit and runs five timing trials per operation. It captures desktop and mobile views. It then registers a separate account and signs back in. The desktop screenshot uses a 1440 × 900 viewport and the narrow layout uses 390 × 844.

## Additional manual checks

1. Search by substring of filename and case ID. Apply checkpoint filters and reset the search.
2. Compare custody event order before and after a second transfer. Confirm both recipients against independently exchanged fingerprints.
3. Export benchmark CSV and JSON from one run. Compare the raw trial count and milliseconds.
4. Leave a session idle for at least 15 minutes. Confirm a new login is required.
5. Stop the service, back up the lab and restore into a separate copy. Check a known report against the separately retained head.

## Remaining validation

The automated suite checks functional behavior. Independent implementation interoperability, NIST vector testing, external signature timestamps, long-history scaling, concurrency, recovery under interrupted writes and third-party security review are outstanding. A passing test suite alone cannot qualify the prototype for operational evidence.

## Phase 2 checks

- The migration fixture opens the original two-table schema with a signed checkpoint, validates the original head and recovers the same file.
- Role tests separate administrator, auditor and owner rights and refuse unauthorised recipients.
- Rotation tests cover two successive changes, historical verification, successor signature validation, stale sessions and rollback on a damaged second exhibit.
- Revocation tests cover existing and new sessions, frozen holdings and historical verification.
- An isolated test authority signs an RFC 3161 token. The tests reject a mismatched event digest and verify the historical token after rotation from the CLI. No external time authority or production credentials are used.
- The browser suite checks PDFs, filtered interactive charts, a short study, the demo role switch and revocation in addition to the original intake and transfer scenario.

## Phase 3 checks

Case policy tests cover badge uniqueness, case ID collisions, assignment scope, specialist report separation, withdrawal, reassignment, administrator restrictions and altered enrollment baselines. The HTTP tests call protected routes directly with synthetic sessions. The two browser scenarios cover the lead, collector, custodian, officer, specialist, administrator and auditor interfaces. The upgrade test compares an earlier signed record with its new case-scoped representation.
