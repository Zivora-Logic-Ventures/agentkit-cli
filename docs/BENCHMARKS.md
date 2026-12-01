# Benchmarks

Run `npm run benchmark` to reproduce the core and native workload suite. [Recorded samples and source hashes](../benchmarks/standalone.json) · [Original core baseline](../benchmarks/local-core.json).

Measured 2026-12-01T17:10:14.461Z · Node v22.16.0 · Linux x64 · AMD EPYC 9V74 · 5 visible logical CPUs · 5.81 GiB RAM.

Three warmups and 30 measured repetitions per workload; sequential in-process, assertions included. Peak process RSS: 200.1 MiB. Published timings rounded to 0.001 ms.

| ID | Workload | p50 (ms) | p95 (ms) | Max (ms) |
|---|---|---:|---:|---:|
| CORE-01 | 10,000-node dependency chain | 5.390 | 13.186 | 13.328 |
| CORE-02 | 10,000 policy decisions; 100 tools; half forbidden | 46.737 | 53.266 | 57.205 |
| CORE-03 | 10,000-case guard suite including policy compilation | 55.635 | 67.402 | 77.433 |
| CORE-04 | Strict JSON parse of 10,000 cases | 28.085 | 32.372 | 37.155 |
| CORE-05 | 1,000 signed evidence verifications | 130.634 | 149.301 | 152.032 |
| CORE-06 | 100 two-step synthetic model/broker loops | 2.508 | 4.140 | 5.717 |
| NATIVE-01 | 1,000-file native source heuristic scan | 150.173 | 177.861 | 181.800 |
| NATIVE-02 | 10,000-component native SBOM dependency graph | 67.831 | 86.918 | 87.248 |
| NATIVE-03 | Journaled native capability plan/apply/rollback | 14.691 | 27.101 | 37.532 |

All workload assertions succeeded. Guard cases contain 5,000 allowed and 5,000 denied operations. The source scan corpus contains 100 known dynamic-evaluation findings. The SBOM corpus contains 10,000 resolved components and 10,001 graph nodes. Agent execution uses deterministic model fixtures and excludes external inference latency. These measurements cover the enumerated workloads; full PERF/SEC/REL acceptance is tracked in [issue #18](https://github.com/Zivora-Logic-Ventures/agentkit-cli/issues/18).

## Real CPU inference qualification

The manual qualification workflow runs `scripts/cpu-model-ci.sh` on Ubuntu 24.04 using llama.cpp b12606 and the official Qwen2.5-1.5B-Instruct Q4_K_M model (revision `dd26da440ef0330c47919d1ecae0966d24022222`, Apache-2.0). Both downloads are SHA-256 checked. The packed SDK performs ten real structured-output trials and ten invoice-agent trials against a real SQLite database. Evidence includes model and binary digests, source commit, hardware, individual samples, latency percentiles, token counts and end-to-end completion-token throughput. A non-PASS result blocks the candidate. An exploratory 0.5B run on December 1, 2026 passed 10/10 structured inference trials (p50 408.948 ms; p95 836.196 ms) but failed 10/10 invoice-agent trials. See [the original run and evidence](https://github.com/Zivora-Logic-Ventures/agentkit-cli/actions/runs/46714816043/artifacts/15523489123). The larger model uses stricter varied invoice scenarios; qualification results are reported only after execution. This replaces GPU/NIM-dependent qualification; it does not benchmark GPU speed or streaming TTFT.

### Measured CPU qualification — 2026-12-01

[Run #46715534176](https://github.com/Zivora-Logic-Ventures/agentkit-cli/actions/runs/46715534176) passed all twenty live trials using the installed development tarball. [Raw report](../benchmarks/cpu-1.5b.json) (SHA-256: `1ce19ae929286aa8ebc62ba3af3cda1c7287cdcea5cff1af10e43e480aee6d57`). Runner: AMD EPYC 9V45, two visible CPUs, approximately 7.75 GiB RAM, Linux, Node v24.22.3. P50/p95/max are 647.892/1132.076/1132.076 ms for basic inference, and 2215.399/3991.000/3991.000 ms for the invoice application. Each application trial executed exactly one authorized database lookup and returned the expected amount. This evidence is bound to the recorded development commit and tarball, not a later release candidate.
