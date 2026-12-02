# Security and reliability qualification

The tests and qualification reports provide evidence for the following product controls. They are not a formal certification, complete ASVS assessment, or claim of a particular SLSA build level.

| Control | Evidence |
|---|---|
| SEC-01 tenant isolation | enterprise-identity, resources, application; real PostgreSQL cross-tenant rejection |
| SEC-02 tool enforcement | broker, authority, policy-pack, HTTP/MCP/OpenAPI, resources |
| SEC-03 production approval | broker/authority and production-scope adversarial fixtures; no automatic production deployment |
| SEC-04 secret handling | secrets, resources, telemetry, sandbox |
| SEC-05 untrusted model/tool input | agent, redteam, seeded parser and authorization tests |
| SEC-06 production configuration | local database guard, explicit credential configuration; production host must validate its own secrets |
| SEC-07 incomplete evidence and provenance | workflow, release-verify, deep-security, SBOM and registry checks |
| SEC-08 OS isolation | actual Linux namespace escape, unsafe-link and timeout tests; unsupported hosts report incomplete |
| SEC-09 no noninteractive privilege override | CLI contract, redteam, policy-pack |
| SEC-10 exact release evidence | workflow, deployment receipt, release-verify, main-only npm provenance |
| REL-01 deterministic planning | determinism, lifecycle, scale |
| REL-02 ownership | project, repair, remediation |
| REL-03 concurrent changes | lifecycle lock/stale plan, PostgreSQL queue and nonce claims |
| REL-04 interrupted operations | lifecycle process interruption, repair and staged remediation fault injection |
| REL-05 repeatability | deterministic plans, scoped replay storage, staged worktree re-entry |
| REL-06 incomplete results | provider, security, workflow and CLI |
| REL-07 cleanup | sandbox, services, remediation |
| REL-08 version changes | lifecycle and locked-upgrade tests |
| REL-09 independent authorization | authority quorum, signed remediation, deployment observer |
| REL-10 reproducible evidence | dataset, telemetry, SBOM, benchmark hashes and exact source/artifact identity |

## Framework mapping

NIST SSDF: preparation and protection through project ownership, reviewed changes and dependency integrity; production through bounded parsing, policy checks, security scanning and tests; response through vulnerability reporting and scoped remediation.

NIST AI RMF: governance through role policies and approval gates; mapping through explicit tool/model boundaries; measurement through evaluations and adversarial fixtures; management through fail-closed budgets and release checks.

OWASP ASVS and GenAI: authenticated context, authorization, input validation, credentials, tenant separation, untrusted model/tool inputs and bounded resource consumption. Coverage is scoped to the implemented mechanisms and fixtures.

SLSA and OpenSSF: pinned workflow actions and dependencies, exact artifact verification, independent checks and npm provenance. No certification or conformance badge is claimed from this mapping.

Release qualification records Node platform tests, coverage, CPU inference, real PostgreSQL, registry checks, CodeQL findings and scale measurements. Nonblocking scanner findings must be reviewed; known unwaived critical or high findings block release. Host-controlled production infrastructure, external sign-in, retention and arbitrary registered code are outside the SDK's isolation guarantees.
