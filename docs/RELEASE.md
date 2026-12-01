# Release procedure

1. Run `npm run check`, `npm run pack:smoke`, `npm run demo` and `npm run benchmark` locally.
2. Complete the V1 acceptance epic; approve the package name, license and provenance approach.
3. Run manual qualification against the consolidated main commit on Linux, Windows and macOS.
4. Verify all 22 acceptance issues, the exact CPU-tested tarball hash, commit and model evidence using `npm run release:verify -- ARTIFACT REPORT ISSUES`. Smoke-test that same tarball; never repackage after qualification.
5. Dispatch `publish.yml` with the successful qualification run ID for the exact same main commit.
6. Install and verify the published version from npm.

## npm configuration

| Setting | Value |
|---|---|
| Workflow | `publish.yml` |
| Environment | `npm-release` |
| Fallback environment secret | `NPM_TOKEN` |
| Trusted publisher | `Zivora-Logic-Ventures/agentkit-cli` |
| Package | `@zivora/agentkit` (subject to scope approval) |

Configure required reviewers and main-only deployment restrictions. Prefer trusted publishing; use a granular, short-lived token only if needed. Keep credentials outside source and output. Use a provenance mechanism appropriate for the repository visibility.
