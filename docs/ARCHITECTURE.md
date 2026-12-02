# Architecture, compatibility and trust

AgentKit is a standalone Node.js CLI and SDK. A generated application can call a model, authorize a proposed action, execute a registered tool and evaluate the result. No other Zivora product is required.

## Execution boundaries

| Boundary | Enforcement |
|---|---|
| Model output | Untrusted proposal; the host validates tool identity, exact arguments and policy before execution. |
| Identity | Host-supplied context, or verified short-lived Ed25519 identity with an organization policy; OIDC requires trusted issuer and account mapping. |
| Approvals | Signed, expiring approval bound to project, policy, identity and exact request. Use a persistent nonce store across restarts; PostgreSQL provides atomic replay protection across workers. |
| Secrets | Encrypted envelopes; key management and credential issuance belong to the trusted host. |
| Tool handlers | Registered by the trusted host; the broker is not a general-purpose OS sandbox. Network connectors require explicit destinations and credentials. |
| Isolation | Offline Linux namespace sandbox with resource limits; unavailable isolation returns incomplete, never unrestricted execution. |
| Evidence | Redacted signed records bind the run and input hashes. Signers and key custody must be trusted. |
| Project changes | Managed files and lockfiles are hash-bound; journaled operations support rollback. User edits are not silently overwritten. |

## Compatibility

Node.js 22 and 24 are the qualification targets. The final release matrix covers Linux, macOS and Windows; isolated offline execution specifically requires Linux, usable user namespaces and util-linux. PostgreSQL application qualification uses PostgreSQL 16. Live inference uses OpenAI-compatible chat endpoints with structured text proposals. The offline demonstration requires neither a model key nor GPU.

## Security scope

The broker cannot constrain arbitrary code inside trusted registered handlers. Use least-privilege service accounts and operating-system isolation for untrusted execution. An accepted approval cannot be reused with altered arguments or identity. The model cannot grant itself a role or approval.

Provider cost estimates use reported usage, not a billing guarantee. Rate limits in individual connectors are local to their instance. OpenAPI supports explicitly selected static GET and POST operations with required scalar schemas, not arbitrary OpenAPI documents. Source AST analysis covers JavaScript; unsupported syntax and incomplete history are reported rather than silently cleared. SPDX inventory does not invent license or download information. Evidence retention in physical storage and deployment infrastructure remain host responsibilities.

See [CLI reference](CLI.md), [benchmarks](BENCHMARKS.md), [release verification](RELEASE.md) and [security reporting](../SECURITY.md). Qualification evidence identifies the exact tested commit and artifact; development results do not establish qualification of a later release.

## Additional host controls

`createBroker` and `createGovernedBroker` accept an optional versioned `argumentPolicy` with exact allowed scalar values for every argument of each permitted tool. Missing rules deny execution. An optional `approvalQuorum` requires multiple distinct Ed25519 signers over the same approval payload, with persistent nonce consumption; it cannot widen the underlying policy. Identity expiration is checked again after approval storage completes. These controls bind into the approval policy hash. Trusted handlers remain responsible for interpreting arguments and enforcing their actual resource effects.

Production verification requires a separate deployment observer and pinned public key. The observer is responsible for measuring the actual deployed bytes and readiness; signing a caller-supplied artifact claim alone is not an independent observation. Deployment remains the responsibility of the user's infrastructure.

Signed project-policy packs bind the manifest, exact allowed tool argument values and execution budgets to a pinned revision. `createSignedGovernedBroker` additionally verifies a signed organization pack and intersects its roles with the signed project policy and short-lived identity. Emergency mode restricts execution to one already authorized action, requiring independent signer quorum and durable nonce consumption. Declarative signed plugins select reviewed native capabilities only; arbitrary executable plugins are not loaded. These offline-verifiable signatures do not require a network connection. Resource arguments such as paths and data identifiers are enforced at the broker boundary; trusted handlers must enforce their actual resource effects, and untrusted code belongs in the offline sandbox.

Native resource capabilities include explicit read-only files in a trusted directory, hash-pinned fixed executable/argument sets, tenant-and-principal-scoped data snapshots, and encrypted-credential HTTP connectors. Register these with the signed broker policy. The credential connector is constructed for a host-selected organization/project and enforces its environment and tenant on invocation; direct plaintext reflection is rejected, but this is not a general data-loss-prevention system. File paths and executable locations must be controlled by the trusted host. Arbitrary untrusted code must run in the offline sandbox. `purgeExpiredRunEvidence` removes an explicitly selected authentic expired evidence record in trusted storage; remote collectors must enforce their own retention.

See the [security and reliability control matrix](SECURITY-CONTROLS.md) for qualification evidence and standards mappings.
