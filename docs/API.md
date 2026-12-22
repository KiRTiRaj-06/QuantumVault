# Local API reference

See [roles and case assignments](CASES.md) for the access matrix. The browser and service share `http://127.0.0.1:4317` by default. The supported client is the bundled browser application. All API calls are POSTs with the exact local Origin, matching Host and `X-Vault` set to `1`. Authenticated actions other than state and logout include `X-Actor` matching the current investigator. Sessions use the `qv` HttpOnly cookie. No cross-origin access is enabled.

Send a JSON object, up to 8192 bytes, unless otherwise specified. An empty request uses `{}`. Successful requests return HTTP 200. Times are UTC ISO strings. The browser displays the workstation's local time.

| Route under `/api/` | Request | Response |
| --- | --- | --- |
| `register` | fullName, badge, role, password | Public enrollment request with a reserved ID. No session until approval and login. |
| `officers` | fullName, badge, role, password | Administrator creates an active officer without switching sessions |
| `enrollment-decision` | id, decision of approve or deny | Administrator reviews a pending request |
| `first-password` | password | Replace a temporary system password and refresh the session cookie |
| `login` | name (officer ID), password | Starts a session. When state returns initialPassword, only password setup and logout are available. |
| `demo` | Empty | Creates disposable isolated vault and session |
| `switch` | Optional name | Changes active demo actor only |
| `state` | Empty | Name, badge, role, cases, directory, grants and permitted summaries. Administrators also receive sanitized enrollment requests. |
| `logout` | Empty | Ends session and closes demo database if applicable |
| `cases` | caseId, description, custodian | Create case as lead |
| `assign` | caseId, name, optional remove flag | Lead changes roster or imported custodian names initial lead |
| `intake` | Binary bytes and `X-Meta` header | Collector or investigating officer registers evidence in an assigned case |
| `reports` | Binary bytes and `X-Meta` header | Specialist submits a separate signed report |
| `security` | Empty | Auditor checks users, records and database |
| `items/{id}/preview` | Optional zero-based page | Authorized UTF-8 or hex excerpt |
| `items/{id}/request` | reason | Specialist requests a single exhibit |
| `items/{id}/approve` | requestId, fingerprint, reason | Custodian signs a per-recipient grant |
| `items/{id}/deny` or `withdraw` | requestId, reason | Deny a request or withdraw granted access |
| `items/{id}/publish` | Empty | Custodian refreshes eligible viewer key envelopes |
| `items/{id}/verify` | Empty | Updated summary after successful verification |
| `items/{id}/checkpoint` | Empty | Updated summary including dual-signed checkpoint |
| `items/{id}/transfer` | to, fingerprint, reason | Signed access handoff with custody retained |
| `items/{id}/download` | Empty | Original bytes as application/octet-stream |
| `items/{id}/report` | Empty | Portable JSON with format, meta, blobHash, events, directory and head |
| `rotate` | Current password, omitted in demo | Replaces own keys and rewraps holdings atomically |
| `manage` | name, role, reason, fingerprint | Administrator changes another role or permanently revokes using role `revoke` |
| `items/{id}/pdf` | Empty | PDF of verified report with role-specific scope |
| `items/{id}/audit` | Empty | Verified chain head and receipt details |
| `items/{id}/stamp` | head | Requests and stores a verified timestamp receipt |
| `study` | rounds of 2 or 10 | Short or full synthetic history experiment |
| `pilot` | Empty | Stored 120-history dataset |
| `benchmark` | iterations of 5, 20 or 100 | Timing data, summary rows, environment and trial counts |

Intake sends the file directly as the body. `X-Meta` contains the percent-encoded JSON representation of these fields.

```json
{"caseId":"IR-042","filename":"timeline.csv","note":"Simulated collection exercise"}
```

File size is 1 byte to 10 MiB. The filename is at most 180 characters without path separators. A case ID is required and limited to 48 characters. Single-line notes are limited to 500 characters. A transfer requires a non-empty reason and a matching SHA-256 fingerprint from the current directory.

Summaries contain manifest fields, the latest event hash and unsigned projections of signed event bodies. They omit signature bytes, file contents and private keys. The portable report carries full signatures. Only auditors may use the benchmark, study and pilot routes. The benchmark takes no evidence ID or user-selected file.

| Status | Meaning |
| --- | --- |
| 400 | Invalid input |
| 401 | Account unlock failed or missing or expired session |
| 403 | Invalid local caller, method or origin |
| 404 | Unknown operation or exhibit outside current custody |
| 409 | Duplicate name, stale actor or busy benchmark |
| 413 | Request exceeds body limit |
| 422 | Custody, cryptographic or storage validation failed |
| 500 | Unhandled local service error |
| 503 | Local PDF renderer unavailable |

Errors contain a JSON `error` string. Avoid automatic retries of state-changing requests. If a response is lost, refresh and inspect history before issuing a new operation.
