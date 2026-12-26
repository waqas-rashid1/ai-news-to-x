# Contributing

Bug reports, documentation improvements, and small tested changes are welcome. Use a fork and a pull request. For a personal deployment, use the template button instead.

Use Node 24 LTS and run `npm ci --ignore-scripts`. Before opening a PR, run `npm run check`, `npm test`, `npm run preview:offline`, `npm run format:check`, and `npm run scan`. Use `npm run format` to apply formatting. CI runs without real credentials; tests must mock network/provider interactions and must never publish real posts.

Explain the concrete problem and final behavior in the PR, include validation results, and update docs for user-facing changes. Keep changes focused. Add regression tests for target validation, state transitions, scheduling, provider failure handling, or other consequential behavior. Discuss a major provider/platform addition in an issue first.

Do not submit keys, `.env` files, live state, post history, personal profile assets, or copied provider responses containing account data. Do not weaken exact-account checks, durable reservations, or uncertain-outcome guards. Workflow and publishing-code changes need maintainer review. Dependencies and Actions should remain pinned through the lockfile and full Action commit SHAs.

Report security concerns through the private route in SECURITY.md. Ordinary bugs and feature requests belong in GitHub Issues. Maintainers may ask for a minimal sanitized reproduction; never attach live keys. Contributions are provided under the repository's MIT license. Please follow CODE_OF_CONDUCT.md.
