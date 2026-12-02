# Development

Install dependencies with `npm ci --ignore-scripts`. Use the commands below before submitting changes.

```bash
npm run check
npm run pack:smoke
npm run demo
npm run benchmark
```

Keep changes small enough to review. Add tests for new behaviour and regressions, preserve existing public interfaces, and check the installed npm package rather than only the source checkout.

Test policy changes with both allowed and denied operations. Keep credentials and private data out of fixtures and logs. Record benchmark inputs, hardware and raw measurements in the [benchmark guide](BENCHMARKS.md).

The Linux sandbox tests require user namespaces and util-linux. Report unsupported or skipped tests separately from passing tests.

The consolidated qualification also records Node's test coverage report, seeded malformed-input tests, independent CodeQL analysis and the extended scale/fault-injection workload.
