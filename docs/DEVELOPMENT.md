# Development

Run the local verification commands in the README. Use the V1 acceptance epic to track implementation and review. Record measured workloads in [Benchmarks](BENCHMARKS.md).

Policy compilation copies rule scopes into private sets. Expected decision lookup is constant time for bounded request fields. Capability ordering uses iterative Kahn traversal with a lexicographic heap: O(E + V log V) time and O(V + E) space.
