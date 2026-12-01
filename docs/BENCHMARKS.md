# Benchmarks

Run `npm run benchmark` to reproduce the CPU-only core suite. [Raw samples and source hashes](../benchmarks/local-core.json).

Baseline source: [`4ad115b`](https://github.com/Zivora-Logic-Ventures/agentkit-cli/commit/4ad115ba9c2d8cf8afa8c33ed0292a3ca5c4e61f27f0184e7babbe8247d51d25).

Measured 2026-12-01T15:57:38.280Z · Node v22.16.0 · linux x64 · AMD EPYC 9V74 80-Core Processor · 5 visible logical CPUs · 5.81 GiB visible RAM.

Three warmups and 30 measured repetitions per workload; sequential, in-process, assertions included. Peak RSS for the entire process: 133.3 MiB.

| ID | Workload | p50 (ms) | p95 (ms) | Max (ms) |
|---|---|---:|---:|---:|
| CORE-01 | 10,000-node dependency chain | 7.179 | 24.393 | 29.675 |
| CORE-02 | 10,000 policy decisions; 100 tools; half forbidden | 43.993 | 51.096 | 63.313 |
| CORE-03 | 10,000-case guard suite including policy compilation | 55.045 | 64.054 | 72.374 |
| CORE-04 | Strict JSON parse of 10,000 cases | 29.359 | 39.508 | 41.589 |
| CORE-05 | 1,000 signed evidence verifications | 122.699 | 141.840 | 146.492 |
| CORE-06 | 100 two-step synthetic model/broker loops | 2.389 | 3.940 | 4.313 |

The guard corpus contains 5,000 allowed and 5,000 denied cases; all 30 measured repetitions matched the fixture oracle. CORE-06 uses deterministic model responses and a registered local tool handler; inference provider/network time is excluded. These core measurements are distinct from the end-to-end PERF-01–10 acceptance suite tracked in [issue #18](https://github.com/Zivora-Logic-Ventures/agentkit-cli/issues/18).
