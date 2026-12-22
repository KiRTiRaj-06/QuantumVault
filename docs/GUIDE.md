> Historical workflow for version 0.2. See the [current case and badge guide](CASES.md) for permissions, account setup and demo instructions.

# Operator and demonstration guide

## Five-minute demonstration

1. Start `npm start` in the project directory. Open [QuantumVault](http://127.0.0.1:4317) and select **Open demo workspace**. Alex starts with five exhibits across three synthetic cases.
2. Open **Key directory**. Record Riley's full fingerprint separately for the handoff exercise. In a real identity process, the recipient would supply this value independently.
3. Return to **Evidence vault** and open `timeline.csv`. Choose **Verify integrity**. A success message means that the history, wrapped key, file authentication tag and original digest checked out.
4. Choose **Sign checkpoint**. The timeline gains a signed checkpoint. Save the latest event hash separately, then select **Export report**. The JSON omits the encrypted file and private keys.
5. Choose **Transfer custody**, select Riley, compare the fingerprint, enter a reason such as “Second investigator review” and confirm. Alex's list loses the exhibit.
6. Select **Switch investigator**. Riley can see the exhibit and its prior history. Verify it, then choose **Download file**. Compare the downloaded file to the earlier signed digest using the instructions below.
7. Open **Benchmark lab**, select 20 trials, run and export JSON or CSV. Exports record trial timings. JSON also contains runtime and machine details.
8. Sign out to destroy temporary demo records. Previously downloaded files and exported reports remain on your computer.

![Evidence actions and history](details.png)

## Independent report verification

From the project directory, replace the example paths with your downloaded files. Keep the head hash copied at step 4 separate from the report. A later event changes the head.

```powershell
$report = Read-Host 'Path to exported JSON'
$head = Read-Host '64-character hash saved at export'
$file = Read-Host 'Path to downloaded exhibit'
node src/verify.mjs $report $head $file
```

A successful result checks all event signatures, the separately supplied chain head and the file digest. The verifier exits with status 1 on an error. Running `node src/verify.mjs $report` checks internal consistency using the included keys only. A report verified without an independent anchor cannot establish which copy is the latest.

## Persistent experiments

Create two investigator accounts in turn. Use different browser profiles or sign out between them. A browser profile shares one session across tabs. IDs begin with a lowercase letter and can include lowercase letters, numbers, periods, underscores and hyphens. Use a unique passphrase of 12–256 characters. Losing it can permanently prevent decryption.

Use **Register evidence** with a non-empty simulated file up to 10 MiB. The case ID groups exhibits. The optional collection note becomes part of the signed history. Avoid sensitive names, personal details or credentials. A transfer requires another registered investigator. Refresh the page after the other investigator enrolls.

## Shutdown and backup

Sign out, stop the process with Ctrl+C and copy the entire `data` folder to protected storage while the server is stopped. Preserve separately trusted hashes. Restore into a separate project copy first and verify a known file and report before using the restored lab. The database includes identity keys and evidence. Treat backups and plaintext downloads as sensitive. Do not commit them.

## Troubleshooting

| Symptom | Action |
| --- | --- |
| Browser cannot connect | Start the server from the project root and use exactly the numeric loopback URL printed by the process. |
| Port already in use | Set `$env:PORT = '4320'`, run `npm start` and use the new URL. |
| Missing modules | Run `npm ci` with registry access. |
| Unsupported key algorithm | Check `node -v` and `node -p process.versions.openssl` against the tested environment. |
| Invalid passphrase | Verify investigator ID and password. There is no recovery bypass. |
| Integrity failure | Stop modifying the record. Preserve a copy and compare against an independently retained report and head. |
| Demo reset | Sign-out, timeout and server restart clear the in-memory demo. Use a local account for persistence. |

## Phase 2

See the [access, timestamp and reporting guide](PHASE2.md) for the four demo identities, enrollment of the first administrator, irreversible revocation, the report verifier and the history experiment.
