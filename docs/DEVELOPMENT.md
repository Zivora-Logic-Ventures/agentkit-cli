# Development evidence

2026-12-01 — initial development on dev/v1. Issues #2–#23 remain open until acceptance, tracked by #1. Local Linux Node 22.16.0: 35 tests pass, packed installation smoke passes. No GitHub Actions dispatched. Cross-platform qualification and real runtime/provider integration remain outstanding.

Policy compilation validates and hashes once per guard suite and copies rule scopes into private sets; caller mutation cannot expand compiled authority. Expected O(T + S) indexing space for T tools and S scope entries, plus canonical serialization/sorting cost. Decision lookup expected O(1) in index and fixed-width request fields; hash input is bounded by validated identifiers. This is not an authenticated runtime authority boundary.

Capability ordering uses iterative Kahn traversal with lexicographic heap, expected O(E + V log V) time and O(V + E) space, bounded at 100,000 nodes and 1,000,000 edges. A 10,000-node chain test verifies correctness, not a performance benchmark. No LaunchStack integration yet.

Release workflow drafts are manual-only and intentionally fail closed until full release acceptance is implemented. Review action SHA pinning, exact candidate smoke, npm scope, license, environment protection, trusted publishing, public provenance limitations, and independent acceptance before publication.
