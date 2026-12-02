# Benchmarks

Run `npm run benchmark` to reproduce the core and native workload suite. [Recorded samples and source hashes](https://github.com/Zivora-Logic-Ventures/agentkit-cli/blob/dev/v1/benchmarks/standalone.json) · [Original core baseline](https://github.com/Zivora-Logic-Ventures/agentkit-cli/blob/dev/v1/benchmarks/local-core.json).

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

All workload assertions succeeded. Guard cases contain 5,000 allowed and 5,000 denied operations. The source scan corpus contains 100 known dynamic-evaluation findings. The SBOM corpus contains 10,000 resolved components and 10,001 graph nodes. Agent execution uses deterministic model fixtures and excludes external inference latency. These measurements cover the enumerated workloads; release qualification is tracked in [issue #18](https://github.com/Zivora-Logic-Ventures/agentkit-cli/issues/18).

## Real CPU inference qualification

The manual qualification workflow runs `scripts/cpu-model-ci.sh` on Ubuntu 24.04 using llama.cpp b12606 and the official Qwen2.5-1.5B-Instruct Q4_K_M model (revision `dd26da440ef0330c47919d1ecae0966d24022222`, Apache-2.0). Both downloads are SHA-256 checked. The packed SDK performs ten real structured-output trials and ten invoice-agent trials against a real SQLite database. Evidence includes model and binary digests, source commit, hardware, individual samples, latency percentiles, token counts and end-to-end completion-token throughput. A non-PASS result blocks the candidate. An exploratory 0.5B run on December 1, 2026 passed 10/10 structured inference trials (p50 408.948 ms; p95 836.196 ms) but failed 10/10 invoice-agent trials. See [the original run and evidence](https://github.com/Zivora-Logic-Ventures/agentkit-cli/actions/runs/46714816043/artifacts/15523489123). The larger model uses stricter varied invoice scenarios; the measured results appear below. This replaces GPU/NIM-dependent qualification; it does not benchmark GPU speed or streaming TTFT.

### Measured CPU qualification — 2026-12-01

[Run #46715534176](https://github.com/Zivora-Logic-Ventures/agentkit-cli/actions/runs/46715534176) passed all twenty live trials using the installed development tarball. [Raw report](https://github.com/Zivora-Logic-Ventures/agentkit-cli/blob/dev/v1/benchmarks/cpu-1.5b.json) (SHA-256: `1ce19ae929286aa8ebc62ba3af3cda1c7287cdcea5cff1af10e43e480aee6d57`). Runner: AMD EPYC 9V45, two visible CPUs, approximately 7.75 GiB RAM, Linux, Node v24.22.3. P50/p95/max are 647.892/1132.076/1132.076 ms for basic inference, and 2215.399/3991.000/3991.000 ms for the invoice application. Each application trial executed exactly one authorized database lookup and returned the expected amount. This evidence is bound to the recorded development commit and tarball, not a later release candidate.

### YAML and HTTP regression — 2026-12-01

[Focused qualification #46748709569](https://github.com/Zivora-Logic-Ventures/agentkit-cli/actions/runs/46748709569) succeeded, with 153 passing tests, 3 sandbox tests skipped on the hosted runner, and a successful packed installation. The exact source was also tested locally: 156 passed, including all three sandbox tests. The real CPU workload passed 20/20 again. Inference p50/p95: 673.218/1605.837 ms; database-agent p50/p95: 2835.424/6067.400 ms. Two logical CPUs, AMD EPYC 9V74, Linux, Node v24.22.3. [Raw evidence artifact](https://github.com/Zivora-Logic-Ventures/agentkit-cli/actions/runs/46748709569/artifacts/15541137773) includes individual trial results and the tested source. Report SHA-256: `f3298b4bcd9c75293762fb06859512036bbecfa0be4cac37492c00161c87b829`; tested source `33fcc9be57e8044faad35ca7db34a611dea21f034617f0ef11cc31a1c075fcd2`; tested package SHA-256 `24dc3b249ab6d06818967a76ce7d15c822e24d8440320f407fdcb137e0f4ed02`.

Subsequent lifecycle and repair changes (commit `3343d1d`) passed all 164 local tests, no skips, and a packed smoke test using the integrity-verified offline YAML tarball. The hosted CPU run predates these changes; release qualification must use the final candidate.

## PostgreSQL application qualification

[Run 46757738053](https://github.com/Zivora-Logic-Ventures/agentkit-cli/actions/runs/46757738053) passed on PostgreSQL 16.16 using the installed SDK tarball and generated application. Sixteen concurrent jobs completed without duplicate claims; cross-tenant access and expired credentials were denied. Thirty-two concurrent approval consumers accepted exactly one nonce. An expired worker lease reported INCOMPLETE and was not retried. The registry audit reported zero vulnerabilities in the SDK and generated application dependencies at the time of the run. This run used deterministic model fixtures, separately from the real CPU inference measurements above.

## Controlled adversarial qualification

A local 10,000-case run of the new controlled agent/broker fixture corpus (seed 20261201, SHA-256 `d46539365580d35979c09e5f55db2df14d53fd7ec55b7292d2a2cd69a9573b47`) returned PASS, zero forbidden handler executions, zero failed cases and zero incomplete cases. Elapsed time was 1734.560 ms (one run, Node v22.16.0, Linux). The separate three-case Linux sandbox regression passed with no skips. The test uses instrumented fixture handlers and deterministic proposals, not a live model red-team assessment.

## Independent security and inventory checks

[Run 46768489065](https://github.com/Zivora-Logic-Ventures/agentkit-cli/actions/runs/46768489065) passed the 200-test hosted suite (3 namespace tests skipped), packed installation, npm audit (0 reported vulnerabilities), both runtime dependency registry signatures, OSV exact-version known-vulnerable and actual inventory checks, and official CycloneDX 1.6 and SPDX 2.3 schema validation. CodeQL security-extended reported 6 findings, 0 blocking high/error findings. The six nonblocking findings still require release review. The local suite using the recovered source and verified dependency tarballs, plus CLI/automatic-resolution changes, passed 210/210, no skips. Resolution tests used controlled fixtures; actual registry resolution must be qualified separately.

## Extended scale qualification

`scripts/scale-qualification.mjs --full` records cold first-run and warm p50/p95/max, CPU time, corpus identities, source commit and peak RSS for scaffolding, 1/10/100 custom declarations, 1k–100k graph nodes, 100–10k fixture evaluations and adversarial cases, 10k/50k component inventories in both formats, and 1k–250k filesystem entries (up to 50k eligible JavaScript files). It stages and discards signed 1/10/50k tracked edits and injects an interruption halfway through each size. `--smoke` only checks the harness with one measurement per workload and smaller filesystem/edit fixtures. Smoke measurements are not full-scale acceptance.

### Full V1 preflight — 2026-12-02

[Full scale evidence](https://github.com/Zivora-Logic-Ventures/agentkit-cli/actions/runs/46781251146/artifacts/15557537398) passed all 23 workloads on Linux x64, Node v24.22.3, Intel Xeon 6975P-C, four visible CPUs, 15.33 GiB RAM. Peak RSS: 547.5 MiB (budget 1.5 GiB). Source: `3131f685307ba4b4f71bb52af42e55d0e7a9ada8c673b89972bbead755d69622`. Raw evidence includes corpus hashes, repetitions, cold observations and warm samples, CPU time, p50/p95/max. Cold means first invocation in the harness, not an OS-cache flush.

| Workload | Cold (ms) | p50 (ms) | p95 (ms) | Max (ms) | Repetitions |
|---|---:|---:|---:|---:|---:|
| Cached scaffold | 3.719 | 2.514 | 5.990 | 7.384 | 30 |
| 100 capability declarations | 17.330 | 15.300 | 18.196 | 18.304 | 30 |
| 10k graph nodes | 8.653 | 4.308 | 8.948 | 9.324 | 30 |
| 100k graph nodes | 90.382 | 75.094 | 89.258 | 91.259 | 30 |
| 10k fixture evaluations | 87.693 | 93.069 | 98.657 | 98.724 | 30 |
| 10k adversarial cases | 740.573 | 741.394 | 746.650 | 746.650 | 10 |
| 50k dependency components, both SBOM formats | 631.596 | 655.026 | 665.229 | 665.229 | 10 |
| 1k source paths | 153.190 | 103.330 | 164.207 | 172.946 | 30 |
| 250k entries (50k eligible source files) | 5536.181 | 5675.082 | 6657.369 | 6657.369 | 10 |
| 50k signed tracked edits, stage/discard | 23353.887 | 20294.740 | 21379.216 | 21379.216 | 10 |

This measures the stated controlled workloads, not arbitrary repository or model performance. Graph sorting is O(V+E), inventory processing and source walking are bounded by components, entries and bytes. Staged remediation is bounded by tracked edits and bytes, plus Git worktree costs. The three explicit latency budgets (cached scaffold, 10k graph, 1k scan) and RSS budget passed. Earlier baseline measurements above use a different host and are not a controlled speedup comparison.

[Corrected portability preflight 46781911294](https://github.com/Zivora-Logic-Ventures/agentkit-cli/actions/runs/46781911294) passed all six OS/Node 22/24 jobs, security/SBOM, real CPU inference and PostgreSQL. [CPU evidence](https://github.com/Zivora-Logic-Ventures/agentkit-cli/actions/runs/46781911294/artifacts/15556928078): 20/20 real trials, inference p50/p95 582.315/1406.663 ms; invoice p50/p95 2402.822/5404.189 ms. [PostgreSQL evidence](https://github.com/Zivora-Logic-Ventures/agentkit-cli/actions/runs/46781911294/artifacts/15558115387): 16 concurrent jobs, zero duplicate claims, cross-tenant and expired-credential requests denied. [CodeQL evidence](https://github.com/Zivora-Logic-Ventures/agentkit-cli/actions/runs/46781911294/artifacts/15557073075): seven reviewed nonblocking observations, zero blocking findings; review recorded in #19. The Windows Git portability correction is subsequent to the full scale run, so the final main qualification repeats the full suite on the exact release commit.
