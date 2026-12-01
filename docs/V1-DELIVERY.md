# V1 acceptance contract

[Master release epic](https://github.com/Zivora-Logic-Ventures/agentkit-cli/issues/1) is the authoritative delivery ledger. All 22 engineering work packages are mandatory.

## Standalone architecture

AgentKit owns its project lifecycle, security analysis, dependency inventory, runtime, evaluation and release qualification. No other Zivora product is a runtime, installation or qualification prerequisite. This supersedes the earlier sibling-product adapter requirement. Release checks assess native capabilities; they do not assess whether another product is installed.

## Engineering sequence

Core and manifests → lifecycle and runtime → tools and policy → evaluations and security → upgrades and evidence → delivery and enterprise governance → qualification and publication.

## Qualification

Use the original PERF-01–10, SEC-01–10 and REL-01–10 requirements. Record hardware, input hashes, tool and provider versions, latency, memory, coverage, security outcomes and fault recovery. Map evidence to NIST SSDF, AI RMF, OWASP ASVS and GenAI, SLSA, OpenSSF, CycloneDX/SPDX and OpenTelemetry.

[Feature specification](https://drive.google.com/file/d/17G_7xTKl_G1CEgg20zpCEBD4Gf0d82qw/view) · [Benchmark contract](https://drive.google.com/file/d/1f8_PKJbpy_xKnTADEqJAeNG384j6EQbO/view)
