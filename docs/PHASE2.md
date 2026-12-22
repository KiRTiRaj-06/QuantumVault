> Historical workflow for version 0.2. See the [current case and badge guide](CASES.md) for permissions, account setup and demo instructions.

# QuantumVault 0.2 operator guide

## Try the features

Open the demo. The directory contains two investigators, one administrator and one auditor. Use **Key directory → View as** to try each role inside the disposable demo. Persistent accounts cannot switch roles this way.

1. As Alex, select `timeline.csv`. Choose **Timestamp event**, review the issuer and request a receipt. Select **Check record** to validate signatures and receipts.
2. Select **Export report** for machine-readable JSON and **Export PDF** for the presentation copy. Record the latest hash independently. Reports contain sensitive metadata and no evidence file.
3. Under **Key directory**, select **Rotate my keys**. Verify an exhibit again and inspect the rotation event. Old timestamps still cover their original events.
4. Select **View as audit.jordan**. Review any exhibit and export its report. Original file downloads and mutations are unavailable.
5. Select **View as admin.casey** in the directory. Review holdings and administrative decisions. Test a role change with an empty account.
6. Open **Research charts**. Load the stored pilot or run the quick study. Change metric, percentile and payload size. Download raw measurements or the complete JSON.

## Installation

Node 24.22.1, Python 3.13, ReportLab 5.1.3 and OpenSSL 3.2.2 CLI were used locally. Ordinary vault operations use Node's bundled OpenSSL 3.5.9. Install the report dependencies separately on a new machine.

```powershell
npm ci
python -m pip install --target .pdf-packages -r requirements.txt
npm start
```

Set `QV_PYTHON` and `QV_OPENSSL` to executable paths if needed. The timestamp module looks for Git for Windows' native executable under `C:\Program Files\Git\mingw64\bin`, then checks PATH. Python loads the project-local dependency folder first. Reports use Arial on Windows or DejaVu Sans on Linux. Some writing systems may require additional font coverage. Preserve the signed JSON as the reference record.

## Persistent access and initial administrator

| Operation | Investigator | Auditor | Administrator |
| --- | --- | --- | --- |
| List evidence | Owned | All metadata | No |
| Check signed records and export JSON or PDF | Owned | All records | No |
| Authenticate plaintext, transfer, sign, timestamp and download | Owned | No | No |
| Rotate personal keys and run experiments | Yes | Yes | Yes |
| View most recent 200 account decisions | No | Yes | Yes |
| Change another user's role or revoke keys | No | No | Yes |

All new and legacy users start as investigators. To bootstrap an administrator, register a separate ID with no exhibits, for example `lab.admin`. Run the following command from the project root, using the actual enrolled ID.

```powershell
npm run bootstrap -- lab.admin
```

Refresh the directory. Bootstrap works only before the first administrator is assigned. Use the same `QV_DB` value as the service if it differs from the default. No administrator or passphrase is provisioned in the persistent database automatically. Restrict filesystem access. Local operators with database write access remain trusted.

## Keys and revocation

**Rotate my keys** requires the current passphrase in persistent mode. Rotation generates fresh ML-KEM, ML-DSA and SLH-DSA pairs, archives the previous public keys, validates each held exhibit and rewraps the same file key. The former key signs the transition and the successor countersigns it. SQLite commits the complete operation or rolls it back. Other sessions using previous keys are refused on their next request. Confirm the replacement fingerprint independently.

**Revoke account keys** is permanent in this prototype. The service blocks login, further requests and new transfers to that account. Older signed events remain verifiable. Transfer any exhibits that must remain accessible first. Emergency revocation while the account holds exhibits freezes those files. Neither auditors nor administrators can unwrap them. Previously downloaded files, database copies and external keys cannot be recalled. There is no escrow or secure deletion guarantee.

Administrative decisions use a separate local log. That log is not signed. Permissions and revocation depend on the trusted database. A signed custody history cannot independently attest an operator's role or key status at the time of a historical action.

## Timestamp trust

Default mode creates a **local simulation**. The issuer uses the workstation clock and a private lab CA stored in `data/lab-tsa`. This exercises the RFC 3161 protocol without independent time assurance. A demo always uses this mode. Keep the authority directory protected. Do not install its certificate into the operating system's trusted roots. The lab issuer certificate lasts 364 days.

For independent timestamping, obtain an approved HTTPS endpoint and a PEM trust bundle from your institution. Before starting the service, set both variables in the same terminal.

```powershell
$env:QV_TSA_URL = Read-Host 'Institutional HTTPS timestamp URL'
$env:QV_TSA_CA = Read-Host 'Absolute path to trusted timestamp CA bundle'
npm start
```

On explicit request from a persistent investigator the service submits a SHA-256 event imprint and nonce, without the exhibit, filename or account name. The provider will observe network metadata. Redirection is disabled. OpenSSL checks the signed reply against the original request and separately against the expected event hash. The trust bundle must validate the signer. The stored token covers that event and the history it commits to. Later events require their own receipt if independent timing is needed.

```powershell
node src/verify.mjs report.json --ca data/lab-tsa/root.pem
node src/verify.mjs report.json $head $file --ca $env:QV_TSA_CA
```

Obtain the anchor and head independently. The verifier explicitly distinguishes a timestamp for the current head from a historical receipt. The offline verifier without `--ca` checks custody signatures only. With `--ca` it requires one or more receipts and verifies all against the supplied bundle. Certificate validation uses the current environment and validation time. There is no automated revocation lookup, archival renewal, external witness or evidence of the original collection time. Absence of a stored receipt cannot itself prove that no receipt was previously issued. Retain the exported JSON independently.

Provider policy and certificate lifetime affect verification. Retain the original CA and timestamped reports before changing issuer settings. The local simulator's private keys must never serve as production trust anchors.

Protocol references include [RFC 3161](https://www.rfc-editor.org/rfc/rfc3161) and the [OpenSSL ts manual](https://docs.openssl.org/3.2/man1/openssl-ts/).

## Backup and migration

Stop the previous version before upgrading. Back up all of `data` including the lab certificate directory. Startup creates the historical key, administrative decision and receipt tables if absent. Existing encrypted blobs, identities and signed event hashes are preserved. New exports use `QuantumVault/v2`. The CLI continues to accept v1 reports. Use the upgraded application after rotation. Older clients do not recognize rotation events or new access controls.
