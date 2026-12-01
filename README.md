# Zivora AgentKit

The command line for production AI systems. Full V1 development, not an MVP.

Development snapshot 1.0.0-dev.0, December 1, 2026. Not a release or production-ready product. Package and CLI names are working names, not verified registry reservations. No license/publication decision has been made for this source snapshot; keep it private until approved.

## Run locally

Requires Node.js 22 or newer (tested only on Linux with Node 22.16.0). No third-party packages are needed for this first slice.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run check
npm run pack:smoke
node src/cli.js doctor --manifest examples/agentkit.yaml -j
node src/cli.js guard --manifest examples/agentkit.yaml --cases examples/guard.json -j
node src/cli.js check --manifest examples/agentkit.yaml -j
```

The final command must exit 3 (INCOMPLETE). Required release evidence is not yet collected. Doctor verifies only the preliminary manifest contract; guard tests simulated policy decisions, not actual sandbox or authenticated tool execution. No provider calls, network, subprocess tool execution, secrets, production writes, or deployment are implemented. Approval-required calls always deny. Environment/tenant in fixtures are illustrative; real execution must use authenticated context. The initial agentkit.yaml accepts JSON syntax only, not general YAML; strict duplicate-key handling and a full versioned schema/parser remain required before production.

## Source of truth

Original November 15 specifications:
- [Product overview](https://drive.google.com/file/d/1nlp9_FEQIEJbC-qRpDm6z3gBowCWYeW-/view)
- [Feature specification](https://drive.google.com/file/d/17G_7xTKl_G1CEgg20zpCEBD4Gf0d82qw/view)
- [Benchmarks and standards](https://drive.google.com/file/d/1f8_PKJbpy_xKnTADEqJAeNG384j6EQbO/view)
- [Full V1 delivery epic](https://github.com/Zivora-Logic-Ventures/agentkit-cli/issues/1)
- [Release controls](docs/RELEASE.md)

LaunchStack and Toolip remain independently versioned products. Do not copy their engines or claim integrations until contract tests pass. Public website remains Coming Soon until release qualification.
