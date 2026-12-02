# Releases

AgentKit release distribution uses [npm](https://www.npmjs.com/package/zivora-agentkit) and [GitHub Releases](https://github.com/Zivora-Logic-Ventures/agentkit-cli/releases).

## Verify an installation

```bash
npm view zivora-agentkit@1.0.0 dist.integrity
npm view zivora-agentkit@1.0.0 dist.attestations --json
npm install zivora-agentkit@1.0.0
npm audit signatures
npx zai --version
```

The publication workflow requires npm provenance, which links a package to its source and build environment. The published artifact must match the qualified tarball.

## Maintainer procedure

1. Run the development checks and resolve the implementation, documentation and licensing acceptance issues.
2. Qualify the exact main commit on Linux, Windows and macOS, including real CPU inference, real PostgreSQL concurrency, official SBOM schema validation, independent CodeQL review, registry signatures and real registry resolution and extended scale/fault-injection qualification.
3. Verify the acceptance ledger, source commit, live-model report and package hash. Smoke-test the same tarball.
4. Run the protected publication workflow with the successful qualification run ID.
5. Verify registry integrity, provenance signatures and a clean installation. Record the completed release and close the qualification and publication issues.

The workflow uses a repository publishing secret and GitHub Actions OIDC. Keep credentials outside source and output. The repository must be public for npm provenance. A failed provenance requirement blocks publication; there is no unsigned fallback.

See [npm provenance documentation](https://docs.npmjs.com/generating-provenance-statements) for the verification model.
