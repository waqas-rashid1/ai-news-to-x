# Operations and recovery

## Pause, resume, and health

Run `pause` to write `enabled=false`, or disable the Actions workflow. Pausing does not retract a post Buffer already accepted. Resume with `activate`, your exact `confirm_handle`, and an empty date. Never move the anchor to force an extra post; use the explicit test operation.

Run `status` for last attempt/publication, eligible dates, content counts, and unresolved submissions. A time window on an eligible date may already have been consumed or skipped; it is never replayed. Check Actions failures and provider dashboards periodically. Public workflows may be disabled by GitHub after 60 inactive days; re-enable via Actions. Do not assume state commits exempt a deployment from that rule.

## Ledger outcomes

`submission_pending` saves the exact intended text before the provider mutation. `accepted` stores Buffer's returned ID. `published` requires a sent status and a verified external X URL. `unknown` means the result could not be established. `rejected` and `skipped` consume their slot. Unresolved pending/accepted/unknown states block new submissions.

The ledger retains text, hashes, source URLs, provider IDs, and timestamps. Its compare-and-swap writes and workflow concurrency group prevent normal overlapping runs. No system can promise exactly-once external delivery when a provider lacks an idempotency key; this bot refuses blind retries.

## Recover an uncertain outcome

1. Run `reconcile`. It reads the saved Buffer ID or searches bounded pages for an exact text match on the target channel; it never creates a post.
2. If unresolved, inspect Buffer manually and compare the exact saved text and channel in `bot-state/state.json`.
3. Run `recover` with `confirm_handle`, the exact `recovery_slot`, and the ledger's `confirm_text_hash`. Supply a verified `recovery_buffer_id` OR set `recovery_skip=true`, never both.
4. Recovery fetches a supplied ID and requires its text/channel to match. A skip permanently consumes that slot and sends nothing. Run `status` afterward. Never delete state, remove a pending record, force-push the branch, or retry publishing to clear uncertainty.

If a published claim is wrong, pause and review that post directly in X/Buffer before correcting or removing it. The bot does not automatically delete posts.

## Account/schedule changes

Schedule changes now support an in-place **reschedule** operation: pause, resolve pending posts using the old settings, edit the workflow schedule, then run reschedule with your exact handle. Choose a future start date or leave it blank for tomorrow. Review the summary and activate. State and content history are preserved, and reschedule leaves posting paused. See [SCHEDULE.md](../SCHEDULE.md).

Account/repository changes remain unsupported in place. Pause and resolve the old deployment, preserve its ledger, and configure a separate deployment for the new account. Never activate two deployments for the same channel concurrently. Voice, model, sources, and content-policy edits do not alter the schedule binding.

## Updating the code

Read release notes, pause, and apply reviewed code changes without copying another repository's state, secrets, or target settings. Run CI and preview, then resume. Review workflow/dependency changes carefully because trusted runtime code can access your configured secrets. Rotate a compromised key at its provider and update your repository secret; deleting it from a commit is insufficient.
