# QuantumVault 0.4 · Cases, badges and permissions

This release replaces the original three-role access model. A role determines which task an officer can perform. Assignment determines which cases they can work on. A grant determines whether a recipient may access a particular original file. All three are checked by the service.

## Who can do what?

| Role | Case scope | Tasks |
| --- | --- | --- |
| Lead investigator | Cases they create or take over during migration | Enter a unique ID and description, designate a custodian, assign or remove team members, inspect evidence, download case reports and receive individual evidence handoffs |
| Evidence collector | Assigned cases | Register evidence, inspect evidence records and preview uploaded content. No original downloads, report submissions or grants. |
| Evidence custodian | Cases designated to them | Hold originals, check files, create checkpoints and timestamps, sign handoffs, review requests, refresh viewing keys and withdraw access |
| Investigating officer | Assigned cases | Register evidence, preview their own submissions, and download exhibits handed to them individually |
| Scientific officer | Assigned cases | Request exhibit access, preview and download approved exhibits, submit findings and read their own reports |
| Forensic expert | Assigned cases | Same access workflow as the scientific officer, with a separate role and badge |
| System administrator | All cases | Review records, previews and custody reports. Manage other accounts. No creation, assignment, evidence submission, original download, case mutation or deletion. |
| Security auditor | All records | Check signed histories, encrypted blob digests, user and database integrity, grants and activity. Run the benchmark lab and studies. No plaintext or content uploads. |

The system preserves existing badges and IDs. For newly enrolled officers, a badge such as `A-1042` produces the login ID `qv-a-1042`. The role and badge appear together in assignment dialogs. Badges identify local accounts. An administrator should check the officer's real-world identity and requested role independently.

## Walkthrough

Select **Open demo workspace** and use **Switch demo role**. Only isolated demo sessions allow switching. Sign out to discard the demo.

1. **Alex Morgan** sees IR-042. **Devon Hill** sees IR-017. Compare their Cases and Evidence vault pages.
2. **Lead Samira** can create a case with a unique ID such as LAB-100, a description and Riley Chen as custodian. Choose **Manage team** to assign Alex, Noor and Officer Lee.
3. As Alex, open the new case, select **Register evidence** and upload a small synthetic file. The custodian receives the encrypted exhibit. The collector signs its creation.
4. As **Science Noor**, open the Evidence vault. Restricted entries show a short exhibit reference. Request the one you need and give a reason. No evidence names, hashes, notes or content are returned for restricted items.
5. As **Riley Chen**, open **Access requests**. Check the badge and fingerprint independently before approval. Enter a reason. An approval authorizes only that exhibit. Denied requests can be resubmitted.
6. As Noor, preview or download the approved file. In **Case reports**, submit findings. **Expert Patel** follows the same process. A report is a separate signed object with its own file hash and history.
7. As Riley, choose **Transfer access** on an exhibit. Select an assigned investigating officer or lead. The recipient can download a working copy. The original remains in Riley's custody. Use **Withdraw** to terminate access.
8. As **Admin Casey**, inspect all cases or use **Key directory** to manage accounts. As **Audit Jordan**, run **Security review**, export results and open the benchmarks. **Key directory** displays the latest 200 activity entries for the auditor.

## Persistent workspace

### First login

Open [QuantumVault](http://127.0.0.1:4317) and sign out of any demo session. The first server startup provisions missing system roles. The new system administrator signs in with ID `admin` and the security auditor signs in with ID `auditor`. Their separate random temporary passwords are in `data/first-login/admin.txt` and `data/first-login/auditor.txt` on the application host. The files are local only. Do not commit them or share a screenshot of either one.

Each account must replace its temporary password before accessing the workspace. Keep the new passwords separate and private. Remove each setup file after replacing its password. Restarting does not reset an existing account or recreate its password file. There is no password recovery in this prototype.

### Create officers

1. Sign in as `admin` and choose **Officer accounts → Create officer account**.
2. Enter the full name, unique badge, role and a password of 12–256 characters. Badges are 1–24 letters, digits or hyphens and must start with a letter or number. Leading zeros are preserved. Badge comparisons ignore case.
3. Check the generated officer ID and select **Create account**. Share the ID and password privately with the officer. The new account is active immediately, with no case assignments.
4. To use the new account on the same workstation, sign out or use another browser profile.

![Administrator creating a test officer](create-officer.png)

The login page also accepts **Create officer account** requests. A request reserves its badge until reviewed. Sign in as administrator and choose **Officer accounts → Awaiting approval → Review**. Approval activates the requested account with the submitted password. Declining releases the badge. The two system roles are unavailable in both forms and cannot be assigned through account management.

A lead creates a case and chooses one custodian. IDs are normalized to uppercase and checked for duplicates. New IDs use letters, digits, periods, underscores or hyphens and must start with a letter or digit. Case descriptions are required. Adding another officer does not unlock the existing encrypted files automatically. The custodian can use **Refresh view keys** on each earlier exhibit for newly eligible viewers. This also applies after personal key rotation. Viewing keys never substitute for specialist approval.

## Upgrade and recovery

Back up the entire data directory with the service stopped before upgrading. Migration preserves the ciphertext, case IDs, original signed entries and chain heads. Prior investigators holding exhibits become custodians for the matching imported cases. Other former investigators become unassigned collectors. Administrator and auditor roles are retained. An imported case without a lead allows its designated custodian to select **Assign lead** once. The lead manages subsequent assignments.

Account revocation is permanent in this lab. Revoking a custodian can strand encrypted originals. Do not revoke a needed custodian. A change of role requires removal from case teams first. The active lead and custodian are fixed for new cases in this version. No recovery escrow or replacement process for those two positions is implemented.

## Integrity and limits

- Routine custody entries, handoffs, explicit withdrawals and delegated file access use signed events. Submitting an expert report cannot relabel it as original evidence. Assignment changes, denials, preview activity and administrative decisions are also recorded in a local operational log. That log is unsigned.
- Removing an officer invalidates their outstanding requests and active grants. Reassignment creates a fresh membership. Old grants do not reactivate. The application cannot recall copies already saved.
- Preview returns paged UTF-8 or hexadecimal content in 4 KiB blocks. The interface provides no original download button to collectors or administrators. Anyone who can view data can copy it. The preview restrictions rely on the trusted service, which unwraps a file key for authorized viewers.
- The auditor compares registry baselines, badge numbers, key types, SQLite integrity, custody signatures and encrypted file hashes. Revocation status is separate from integrity. This is a local consistency check. A person able to rewrite both the database and the baselines can defeat it. It does not validate the human behind an account, scan devices or attest the host OS.
- Use simulated evidence. Role checks apply to the local HTTP service. OS-level database operators and people running the offline benchmark scripts are outside its trust boundary.
