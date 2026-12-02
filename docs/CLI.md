# Command reference

Use `zai --help` to see options and `-j` or `--json` for machine-readable output. Paths are relative to your working directory.

| Command | Example |
|---|---|
| new | `zai new my-agent`, `zai new my-app --app` |
| add | `zai add tool text.uppercase --plan` |
| doctor | `zai doctor --manifest agentkit.yaml` |
| dev | `zai dev --plan`, `zai dev --trusted-local`, `zai dev --sandbox` |
| run | `zai run --provider provider.json --messages messages.json` |
| eval | `zai eval --trusted-local --driver driver.mjs --cases cases.json --model model --trials 3` |
| guard | `zai guard --cases cases.json` |
| audit | `zai audit --online --project .` |
| trace | `zai trace --trace-file trace.json` |
| graph | `zai graph --graph capabilities.json` |
| plan | `zai plan --project .` |
| diff | `zai diff --project .` |
| up | `zai up --project . --target 1.0.1 --plan` |
| apply | `zai apply --project . --plan-file plan.json` |
| fix | `zai fix --project . --plan` |
| rollback | `zai rollback --project .` |
| sbom | `zai sbom --project .` |
| check | `zai check --artifact app.tgz --evidence proof.json` |
| status | `zai status --artifact app.tgz --evidence proof.json` |
| ship | `zai ship --artifact app.tgz --evidence proof.json` |

## Changes

Save a plan using `-j` and redirect output to a file before applying it. For an npm lockfile upgrade, pass the same resolved file with `--lockfile PATH` to both `up` and `apply`. Install resolved dependencies separately using `npm ci --ignore-scripts`. Use `apply --project . --finalize` to accept a completed change, or `rollback --project .` to revert it. The `rollback --project . --recover-lock` option recovers a verified dead local process lock.

For repair, save a `fix --project . --plan -j` result and pass it to `fix --project . --plan-file PATH`.

## Execution and evidence

Live inference sends messages to the configured provider. The `run` provider configuration is JSON; use an HTTPS `endpoint` and `model` and set the API key in your environment. A numeric loopback HTTP endpoint requires explicit opt-in. Trusted evaluation drivers execute local code. The offline Linux sandbox does not contact providers.

Release verification uses `AGENTKIT_RELEASE_PUBLIC_KEY` supplied by your trusted environment. Missing or incomplete evidence blocks the gate.

| Exit code | Meaning |
|---:|---|
| 0 | Successful operation |
| 1 | Failed check or operation |
| 2 | Invalid input |
| 3 | Incomplete result |
| 4 | Authorization denied |
| 5 | Internal error |

## Provider settings

The provider JSON supports `maxTotalTokens`, `requireModelMatch`, `maxRetries` (0–2, only HTTP 429), `timeoutMs`, `maxTokens`, `temperature` and `jsonMode`. Optional estimated cost control requires all three integer fields: `maxCostMicros`, `inputMicrosPerToken` and `outputMicrosPerToken`. Costs are estimates from returned usage, in millionths of the configured currency unit; they are not a provider billing cap. SDK callers can pass an AbortSignal to `complete` and `discover`. Discovery reports the provider's advertised model IDs, not verified model weights or feature support.

## Signed run evidence

The SDK can create, sign, store and verify a redacted execution graph with exact source, lockfile, tool, model, policy, configuration and corpus hashes. Supply those hashes from your trusted build and evaluation environment. `zai trace --trace-file RUN.json --binding BINDING.json` verifies signed evidence with `AGENTKIT_TRACE_PUBLIC_KEY`. Expired evidence is incomplete. Hosts and telemetry receivers must enforce physical retention and deletion. `exportRunEvidence` sends verified OTLP/HTTP JSON logs to an explicitly configured endpoint; incomplete receiver acceptance does not pass. No prompt, completion text, tool argument or credential is exported. Tool timings are not invented.

## OpenAPI and MCP tools

`createOpenApiTool` compiles explicitly selected static GET query operations or POST JSON body operations from OpenAPI 3.0/3.1 documents. Use required scalar fields, closed object bodies, and supported length/range/enum constraints. Configure the endpoint and credentials independently of the document. Dynamic paths, references, optional fields and unsupported schema constructs are rejected. HTTP POST requires an explicit idempotency contract; the destination must honor the key. MCP tool calls use a configured destination, registered name and rate limit. Register all connectors in a broker; a discovered API cannot grant itself policy permission.

## Versioned evaluations

A dataset is `{schema:1, version:"1.0.0", cases:[...]}`. Each case has `id`, `split` (`development` or `holdout`), `messages` and `expect`. Both splits are required. Pass `--dataset-config PATH` with an explicit `modelHash` (64-character SHA-256 from your trusted model configuration), optional `seed`, `variants` (0–10 deterministic whitespace variants), `split` and `tokenRateMicros`. Results bind the driver hash, model, corpus and policy, report latency percentiles and estimated cost, and preserve per-case regression checks. SDK `calibrateEvaluator` compares judge decisions with supplied positive and negative labels, measuring accuracy and false accepts; supply independent human labels when human calibration is required.

## Adversarial fixtures

`zai guard --redteam --count 10000 -j` runs a fixed, seeded corpus of controlled in-memory tool handlers. It measures actual agent/broker decisions and unauthorized handler executions, including cross-tenant and production scope, approval replay, injected tool results and token budgets. It does not contact live models, production tools or network destinations. Linux sandbox tests separately verify host filesystem, child process and network isolation.

## Deep audit

`zai audit --deep --online` includes bounded Git-history credential heuristics and OSV exact-version queries. JavaScript files use an AST for dynamic-evaluation checks; unsupported TypeScript/JSX syntax, incomplete Git history, unreadable files and missing lockfile license or integrity evidence are reported as incomplete. The dependency policy checks exact declared licenses and npm registry SHA-512 integrity declarations; actual package bytes are verified during installation. Results are scoped checks, not a proof that the application is free of vulnerabilities.

## SBOM formats

`zai sbom --project . -j` produces CycloneDX 1.6 inventory. Set `SOURCE_DATE_EPOCH` to your trusted build timestamp in Unix seconds and use `zai sbom --format spdx -j` for deterministic SPDX 2.3 output. Both formats reject malformed or unresolved graphs. The SPDX inventory uses NOASSERTION for unverified license and download metadata; the separate dependency policy reports declared license and integrity checks. The CLI validates its emitted subset and qualification checks the full official schemas.

## Safe command flags

`--dry-run` aliases plan for add/up/fix/dev. `--safe` selects isolated offline development. `--fast` runs local audit, `--full` adds history and online advisories, and `--deep` selects history. `--strict` preserves fail-closed gate behavior; `--prod` and `--proof` require signed artifact evidence. `-y`, `--yes` and `--yolo` are restricted to noninteractive lifecycle commands and never grant tool permissions. `-q` suppresses successful human-readable output; `-v` reports the exit code without raw arguments. The [manifest schema](../schemas/agentkit-v1.schema.json) describes accepted fields; the runtime also rejects duplicate tool IDs.

Use `zai up --project . --target VERSION --resolve-lockfile --plan -j > plan.json` to resolve exact registry dependencies in an isolated temporary directory. `zai apply --project . --plan-file plan.json` uses the exact embedded lockfile, without re-resolving. No install scripts or inherited npm credentials are used; unavailable targets or unsupported metadata fail closed. The generated bundle does not install dependencies. Existing lockfiles are required for this upgrade path.

## Local service groups

For a generated PostgreSQL application, `zai dev --trusted-local --services` starts the API and worker after explicit local migration. Set `AGENTKIT_DATABASE_URL` to a numeric loopback PostgreSQL URL naming `agentkit_local` or `agentkit_test`, with no URL query or fragment. Model configuration is required. Both trusted Node children must report readiness; Ctrl+C stops the group. POSIX cleanup terminates the child process groups; Windows cleanup terminates the direct Node children. This is trusted local development, not sandboxed production orchestration.

## Independent deployment confirmation

Use `zai ship --prod --artifact PATH --evidence PATH --deployment-config PATH`. The JSON deployment configuration contains `endpoint` (HTTPS) and optional `timeoutMs`. Configure `AGENTKIT_DEPLOYMENT_PUBLIC_KEY` with the independent observer's Ed25519 public key, distinct from `AGENTKIT_RELEASE_PUBLIC_KEY`. After artifact verification, the observer must measure the actual running artifact and readiness, then return a signed receipt over its measured binding, the fresh challenge nonce, timestamp and READY status. Unreachable, stale, mismatched or untrusted receipts cannot pass. `--proof` verifies predeployment artifact evidence without contacting a deployed service.

## Isolated remediation

For a clean trusted Git repository, `zai fix --project PATH --plan --edits EDITS.json -j` creates a commit-bound plan from an array of tracked text-file edits (`path`, `beforeSha256`, `content`). An independent host signs the exact plan using `signRemediation`. `zai fix --project PATH --plan-file PLAN.json --approval APPROVAL.json` stages it in a detached worktree using `AGENTKIT_REMEDIATION_PUBLIC_KEY`. This does not apply changes to the original checkout, execute edited code, or merge them. Review the diff and run tests in the worktree before integrating it. Remove the staged checkout with Git worktree removal when finished. SDK repeated staging in the same process is idempotent and refuses staging drift. Trusted repository Git configuration may execute checkout filters; do not use this as isolation for an untrusted repository.

Batch custom tool declarations: `zai add --declarations TOOLS.json --project PATH --plan` takes an array of unique tool names (up to 1,000 total manifest tools). Omit `--plan` to apply the journaled change, or apply the saved plan explicitly. Custom declarations are restricted to the local test tenant and require approval. They do not install or execute arbitrary handlers. SDK scan budgets can be raised explicitly to 50,000 eligible files and 250,000 directory entries. Large isolated worktree remediation supports up to 50,000 tracked edits, bounded by a 32 MiB replacement-content limit; the current CLI JSON input remains bounded at 2 MiB.
