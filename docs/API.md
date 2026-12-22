# Local API reference

The browser and service share `http://127.0.0.1:4317` by default. The supported client is the bundled browser application. All API calls are POSTs with the exact local Origin, matching Host and `X-Vault` set to `1`. Authenticated actions other than state and logout include `X-Actor` matching the current investigator. Sessions use the `qv` HttpOnly cookie. No cross-origin access is enabled.

Send a JSON object, up to 8192 bytes, unless otherwise specified. An empty request uses `{}`. Successful requests return HTTP 200. Times are UTC ISO strings. The browser displays the workstation's local time.

| Route under `/api/` | Request | Response |
| --- | --- | --- |
| `register` | name, password | Creates three key pairs and a session |
| `login` | name, password | Unlocks identity and starts a session |
| `demo` | Empty | Creates disposable isolated vault and session |
| `switch` | Empty | Changes active demo actor only |
| `state` | Empty | name, demo flag, directory and current owner's summaries |
| `logout` | Empty | Ends session and closes demo database if applicable |
| `intake` | Binary bytes and `X-Meta` header | New item summary |
| `items/{id}/verify` | Empty | Updated summary after successful verification |
| `items/{id}/checkpoint` | Empty | Updated summary including dual-signed checkpoint |
| `items/{id}/transfer` | to, fingerprint, note | Updated summary after new owner is committed |
| `items/{id}/download` | Empty | Original bytes as application/octet-stream |
| `items/{id}/report` | Empty | Portable JSON with format, meta, blobHash, events, directory and head |
| `benchmark` | iterations of 5, 20 or 100 | Timing data, summary rows, environment and trial counts |

Intake sends the file directly as the body. `X-Meta` contains the percent-encoded JSON representation of these fields.

```json
{"caseId":"IR-042","filename":"timeline.csv","note":"Simulated collection exercise"}
```

File size is 1 byte to 10 MiB. The filename is at most 180 characters without path separators. A case ID is required and limited to 48 characters. Single-line notes are limited to 500 characters. A transfer requires a non-empty reason and a matching SHA-256 fingerprint from the current directory.

Summaries contain manifest fields, the latest event hash and unsigned projections of signed event bodies. They omit signature bytes, file contents and private keys. The portable report carries full signatures. The benchmark takes no evidence ID or user-selected file.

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

Errors contain a JSON `error` string. Avoid automatic retries of state-changing requests. If a response is lost, refresh and inspect history before issuing a new operation.
