# Release procedure

1. Run `npm run check`, `npm run pack:smoke`, `npm run demo` and `npm run benchmark` locally.
2. Complete implementation and documentation issues #2–19, #22 and #23; approve the package name, license and provenance approach. Qualification issue #20 and publication issue #21 remain open until the corresponding events succeed.
3. Run manual qualification against the consolidated main commit on Linux, Windows and macOS.
4. Verify all 22 acceptance issues, the exact CPU-tested tarball hash, commit and model evidence using `npm run release:verify -- ARTIFACT REPORT ISSUES`. Smoke-test that same tarball; never repackage after qualification.
5. Dispatch `publish.yml` with the successful qualification run ID for the exact same main commit.
6. Verify the published registry integrity against the candidate tarball and perform a clean npm install with the CLI and SDK smoke checks. Close #20 only after qualification and #21 only after successful publication and registry verification, then complete the epic.

## npm configuration

| Setting | Value |
|---|---|
| Workflow | `publish.yml` |
| Environment | `npm-release` |
| Repository secret | `AGENTKIT_TOKEN` |
| Trusted publisher | `Zivora-Logic-Ventures/agentkit-cli` |
| Package | `@zivora/agentkit` (subject to scope approval) |

Configure required reviewers and main-only deployment restrictions. The repository secret `AGENTKIT_TOKEN` supplies the granular npm publishing token. The workflow requires GitHub Actions OIDC (`id-token: write`) and `npm publish --provenance --access public` to generate a Sigstore-backed provenance attestation. npm requires a publicly accessible source repository; publication fails before using the token if repository visibility is not public. Review the repository and history before changing visibility. Post-publication checks require registry integrity, an npm provenance predicate and `npm audit signatures`. Never print credentials or fall back to unsigned publication.
