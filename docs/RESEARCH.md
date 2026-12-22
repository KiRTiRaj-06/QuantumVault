# Evaluation protocol and pilot

## Experimental design

Measure the incremental cost of adding a hash-based checkpoint to a signed custody workflow. Use identical synthetic payloads for two conditions within each trial. The unit of observation is a completed workflow on one file. Analyze the two conditions as a pair.

| Variable | Definition |
| --- | --- |
| Primary treatment | ML-DSA-signed verification versus ML-DSA-signed checkpoint countersigned with SLH-DSA |
| File size | 1 KiB, 1 MiB, 10 MiB |
| Primary endpoints | Total measured workflow milliseconds and record bytes above payload |
| Secondary endpoints | Intake, review, handoff and download authorization time |
| Controls | Provider, parameter sets, machine, two investigators, payload per pair and four signed events |
| Correctness check | Exact byte equality after recipient download for every workflow |

## Reproduce

Run experiments serially from the root directory on an idle machine. Use PowerShell 7 or newer for the following redirection. Save each replication under a unique name.

```powershell
New-Item -ItemType Directory -Path results -Force
node src/bench.mjs 20 > results/primitives-01.json
node src/workflow.mjs 10 > results/workflow-01.json
```

### Primitive measurements

Each of five algorithms has three operations. The first is key generation. ML-KEM-768 and the X25519 KEM baseline use encapsulation and decapsulation. Ed25519, ML-DSA-65 and SLH-DSA-SHA2-192f use signing and verification. The classical algorithms are operational references. They do not claim equivalent security categories.

Each operation receives three warm-up calls. Timed calls use the high-resolution monotonic Node clock. Signatures cover one 1 KiB message. Verification and decapsulation reuse fixed valid inputs. Decapsulation timing includes comparison with the original shared secret. Key generation produces a fresh pair on each call. Public-key lengths include SPKI DER encoding. Output length identifies the raw signature or KEM ciphertext for that algorithm, repeated across its rows.

The browser accepts 5, 20 or 100 trials per operation. The CLI accepts 1–1000. JSON contains raw trial data, median, nearest-rank p95, environment and counts. The browser also exports raw CSV. Retain JSON for reproducibility.

### Workflow measurements

Each run uses an in-memory SQLite database with temporary investigators. No evidence from a user's vault is read. Two warm-up rounds precede the measurement rounds. Each round rotates file-size order and alternates which treatment comes first. For each pair, random bytes are generated once outside the timed section. Each condition uses fresh file keys and a new exhibit.

1. Register the file as Alice.
2. Perform either ordinary verification or a checkpoint.
3. Transfer custody to Bob.
4. Download the file as Bob, then compare recovered bytes outside the timer.

Total latency sums the four measured operations. It excludes user input, HTTP, disk durability, enrollment, payload generation, result validation and cleanup. Storage overhead is the UTF-8 byte length of the serialized record plus encrypted blob length minus the original payload. It excludes SQLite pages, indexes, the investigator registry and backups. The CLI accepts 1–250 rounds.

## Pilot findings

The bundled [primitive measurements](pilot/primitives.json) contain 300 timed operations. The [workflow measurements](pilot/workflow.json) contain 60 measured workflows across ten paired rounds. The environment was an Intel Core i5-13450HX, Windows x64, Node 24.22.1 and OpenSSL 3.5.9.

| Payload | Median total with verification | Median total with checkpoint | Median record overhead, verification | Median record overhead, checkpoint |
| --- | ---: | ---: | ---: | ---: |
| 1 KiB | 6.70 ms | 38.26 ms | 22,166 B | 69,732 B |
| 1 MiB | 18.76 ms | 51.45 ms | 22,169 B | 69,735 B |
| 10 MiB | 123.48 ms | 154.71 ms | 22,170 B | 69,736 B |

The checkpoint condition added 47,566 serialized bytes for each file size in this implementation. The 35,664-byte SLH-DSA signature is Base64-encoded in JSON. Median primitive signing times were 0.505 ms for ML-DSA-65 and 23.697 ms for SLH-DSA-SHA2-192f. Later custody actions recheck the checkpoint as well. These are descriptive measurements from one machine and short histories. They do not establish a general overhead estimate, algorithm security or operational readiness.

## Dissertation experiment

- Freeze source revision, dependency lockfile, OS build, Node and OpenSSL versions. Record CPU, available memory, power mode, background load and test order.
- Estimate repetition counts from pilot variability and a supervisor-approved precision target. Collect independent sessions on at least two hardware profiles. Increase trial counts before interpreting p95 values.
- For each payload and trial compute checkpoint time minus ordinary verification time. Report paired median differences, raw distributions and confidence intervals using a bootstrap that resamples independent sessions followed by paired trials. Distinguish median paired differences from differences between two medians.
- Preserve all runs and flag failures. Publish the number of failed or excluded runs with reasons. Repeat after controlled restarts to assess warm caches and runtime variability.
- Extend the fixed workflow to 4, 16 and 64 events with checkpoint intervals of 1, 4 and 16 events. Compare marginal storage and final verification cost. This extension remains future work.
- Keep primitive timing, in-memory workflow timing and any future disk-backed browser latency in separate tables. Fixed operation order, CPU scheduling, garbage collection and thermal changes can affect the pilot. No results here measure power, network performance or the hardness of cryptographic problems.

## Phase 2 history experiment

The [saved dataset](pilot/history.json) contains 120 measured histories from this workstation. Open **Research charts** to switch the payload, endpoint and summary statistic. The full run uses 10 paired rounds for each size and history length, plus a discarded warm-up. For a standalone replication use the command below.

```powershell
node src/study.mjs 10 > results/history-01.json
```

Each history includes the signed intake. The baseline adds routine verifications. The checkpoint condition replaces every fourth event with a dual-signed checkpoint. Paired conditions use identical input bytes and alternate execution order. Every history ends with a byte comparison outside the measured section. The browser quick run uses two rounds, a single 1 KiB payload and lengths of 4, 8 and 12.

| Payload | Events | Median report verification, routine | Median report verification, checkpoints |
| --- | ---: | ---: | ---: |
| 1 KiB | 4 | 1.82 ms | 3.95 ms |
| 1 KiB | 12 | 4.70 ms | 10.93 ms |
| 1 KiB | 24 | 9.04 ms | 21.56 ms |
| 1 MiB | 4 | 4.76 ms | 6.82 ms |
| 1 MiB | 12 | 7.57 ms | 14.16 ms |
| 1 MiB | 24 | 12.05 ms | 24.70 ms |

The build measurement includes all history creation up to the target length. Report verification measures the owner-side report operation, including signature validation, content decryption and digest checks. It excludes network, PDF rendering, external timestamping and JSON serialization to the browser. Storage counts record and encrypted blob bytes less the original payload. The average of the two middle observations defines the even-sample median. The nearest-rank p95 for ten trials is the maximum, so repeat with more rounds before estimating tail latency.

This is a single-machine exploratory result. It covers two checkpoint policies and histories up to 24 events. Longer histories, repeated independent sessions and other hardware profiles remain follow-up work.
