# Zivora AgentKit

The standalone command line and SDK for production AI systems.

## Quick start

Requires Node.js 22 or newer.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run check
npm run pack:smoke
npm run demo
npm run benchmark
```

The offline demo runs an invoice agent through its tool broker, allowing an authorized read and blocking an unapproved deletion. No provider credentials are required.

## CLI

| Command | Purpose |
|---|---|
| `new NAME` | Create a runnable agent project |
| `add tool NAME` | Add a native tool through a journaled manifest change |
| `diff --project PATH` | Inspect managed-file drift |
| `fix --project PATH --plan` | Plan restoration of missing known managed files |
| `up --plan`, `apply`, `rollback` | Journaled managed changes and stale-lock recovery |
| `trace --trace-file PATH` | Verify and inspect persisted run metadata |
| `doctor` | Validate project manifest (YAML 1.2 or JSON) |
| `guard` | Evaluate policy against synthetic scenarios |
| `check`, `status` | Inspect required release evidence |
| `graph` | Order capability dependencies |
| `plan`, `audit`, `dev --plan` | Native project planning, local audit and runtime preview |
| `sbom` | Native npm lockfile component inventory |
| `dev --sandbox` | Offline Linux namespace runtime with isolated filesystem and network |
| `dev --trusted-local` | Execute an explicitly trusted local project with a bounded subprocess |
| `eval --trusted-local` | Run repeated evaluations through an explicitly selected local driver |
| `ship` | Verify signed evidence for the exact artifact and manifest |
| `run` | Bounded text inference through an OpenAI-compatible endpoint |

```sh
node src/cli.js doctor --manifest examples/agentkit.yaml -j
node src/cli.js guard --manifest examples/agentkit.yaml --cases examples/guard.json -j
node src/cli.js graph --graph examples/capabilities.json -j
```

## Architecture

- Immutable policy index and deterministic decisions.
- Tool broker with host-provided identity, scope validation, signed approvals and bounded execution.
- Model proposal loop with independent authorization, token and step budgets.
- Repeated scenario evaluations, exact output and tool-call oracles, Wilson confidence intervals and per-case regression checks.
- Strict JSON decoding, capability graph ordering and signed release evidence.
- Operator-configured HTTP tools with fixed destinations, schema validation, request limits and idempotency keys for POST.
- Operator-configured MCP tools over Streamable HTTP (2026-07-28 protocol), with bounded text responses and independent policy enforcement.
- Native project planning, bounded source security checks and npm component and dependency inventory.
- OpenAI-compatible text inference with explicit endpoint and credential configuration.

## Manifest

`agentkit.yaml` accepts YAML 1.2 or JSON with the same versioned schema. Duplicate keys, explicit tags, anchors, aliases, merge keys and non-JSON scalar values are rejected. The parser is pinned in the npm lockfile.

```yaml
version: 1
project: invoice-agent
tools:
  - id: echo
    environments: [test]
    tenants: [local]
    approval: none
```

## Create an agent

```sh
node src/cli.js new invoice-agent
node src/cli.js diff --project invoice-agent
```

Install AgentKit into the generated project from the qualified package or a local tarball and run `npm start`. Set `AGENTKIT_MODEL_ENDPOINT`, `AGENTKIT_MODEL_NAME` and `AGENTKIT_MODEL_API_KEY` to use an explicitly configured live model. Otherwise the starter uses deterministic offline inference.

## Isolated development

On Linux with user namespaces, util-linux (`unshare`, `setpriv`, `prlimit`) and the dynamic runtime loader available:

```sh
zai dev --sandbox --project invoice-agent
```

Install the package inside the project before running. The offline runner stages a bounded project copy, drops capabilities, isolates the filesystem, network, PID and IPC namespaces, restricts Node filesystem and subprocess permissions, and caps execution time, address space and output. Unsupported hosts or failed setup return INCOMPLETE, without falling back to local execution.

## SDK

```js
import { createBroker, createChatProvider, runAgent } from '@zivora/agentkit';
```

See [the executable invoice-agent example](examples/agent-demo.mjs) for the broker, tool schema, model proposals and authorization flow. Run `npm run demo` from a source checkout. The HTTP integration test exercises the same flow through a local OpenAI-compatible endpoint.

## Database-backed agent

The [invoice application](examples/invoice-app.mjs) uses SQLite, parameterized queries, tenant-scoped tool execution and approval-protected deletion. Final qualification runs the packed SDK with a CPU-hosted language model against this application. The runtime and model downloads are revision- and checksum-pinned; no GPU or model API key is required.

## Organization governance and advisory checks

The SDK supports signed, short-lived identity assertions, project/environment-scoped roles, tenant membership and revision-bound approvals, signed policy packs and AES-256-GCM scope-bound secret envelopes with key rotation. Use an authenticated host and a persistent approval store. `zai audit --online` explicitly opts in to OSV lookups of exact npm dependency names and versions; partial results do not count as a clean audit.

## Benchmarks and engineering

[Measured benchmarks](docs/BENCHMARKS.md) · [Release procedure](docs/RELEASE.md) · [V1 acceptance epic](https://github.com/Zivora-Logic-Ventures/agentkit-cli/issues/1)

Release status, acceptance criteria and integration coverage are tracked in GitHub issues. All V1 issues form a single release contract.

## Lockfile-aware upgrades

Supply an npm v3 lockfile resolved for the exact target SDK version to `zai up --project PATH --target VERSION --lockfile RESOLVED.json --plan`. Apply the exact plan with `zai apply --project PATH --plan-file PLAN.json --lockfile RESOLVED.json`. The journal binds and restores package, lockfile and ownership metadata. Registry integrity declarations and the component graph are validated structurally; this does not install dependencies. Run `npm ci --ignore-scripts` separately to verify and install the resolved packages. `zai fix --project PATH --plan` produces a non-destructive repair plan; `--plan-file` restores only missing managed bytes matching their original ownership hash.
