# Set your posting schedule

**Edit this file in YOUR repository: [`.github/workflows/bot.yml`](.github/workflows/bot.yml).** Click the pencil icon, change the schedule settings at the top, and commit to your default branch. No terminal commands, API changes, or extra service are needed.

The default is **08:17 and 20:17 UTC every day: 14 weekly posting slots**. Actual delivery depends on available content, provider quotas, and GitHub scheduling.

## Three settings, one file

The workflow already contains these settings. Edit them in place; do not replace the rest of the workflow:

```yaml
env:
  POST_EVERY_DAYS: '1'
on:
  schedule:
    - cron: '17 8,20 * * *'
      timezone: 'Etc/UTC'
```

- **Timezone:** replace `Etc/UTC` with your IANA timezone, such as `Asia/Karachi`, `Asia/Kolkata`, `Europe/London`, or `America/New_York`. Hours are local to that timezone. For 8:17 AM and 8:17 PM Pakistan time, use `Asia/Karachi`.
- **Times:** the first number is the minute; the next comma-separated numbers are hours in 24-hour time. Keep the last three fields as `* * *`. One to six unique hours are supported, all at the same minute. Keep exactly one schedule entry.
- **Cadence:** `POST_EVERY_DAYS: '1'` means every day; `'2'` means every other day, anchored to the start date. Values 1–30 are supported. This setting replaces the earlier `cadenceDays` in `config/user.json`.

Examples for the `cron` value:

- Once daily at 09:17: `'17 9 * * *'` — 7 weekly slots with daily cadence.
- Twice daily at 08:17 and 20:17: `'17 8,20 * * *'` — 14 weekly slots.
- Three times daily at 08:30, 14:30, and 20:30: `'30 8,14,20 * * *'` — 21 weekly slots.

## New deployment

Edit the schedule **before setup**. Then run `setup`, review the preview, and run `activate` with your handle. Posting begins tomorrow in your chosen timezone unless you enter a later `start_date`.

## Already set up or upgrading from the earlier template

1. Run `pause`. Resolve any pending/uncertain posts with the old settings before editing the schedule.
2. Edit the schedule section and commit it to the default branch. For an upgrade, copy reviewed code/workflow changes while retaining your own secrets, handle, and state.
3. Run **reschedule**, enter your exact handle in `confirm_handle`, and leave `start_date` blank for tomorrow (or choose a later date).
4. Review the summary, then run **activate** with your handle and no date.

Reschedule preserves all post records, used sources, and duplicate checks. It never publishes and leaves the bot paused. It cannot switch accounts or bypass unresolved posts. No state deletion is needed.

## Timing, retries, and API interruptions

GitHub may delay or omit scheduled runs. A delayed run uses the most recent due window of its local day; it does not replay earlier missed windows. Each local time window can publish at most once, including repeated DST hours. The final daily window retains the older date-only slot ID for ledger compatibility. Explicit test posts use separate slots and can exceed the normal daily target.

An API failure does not disable future scheduled runs. There are no extra between-slot retries. Gemini outages result in no post under the default `news_only` policy; `prefer_news` can use your original evergreen fallback. An uncertain Buffer submission blocks new posts until reconciliation establishes the result. A future slot tries again when providers are available; consumed slots are never replayed.

More posting slots mean more provider calls and Actions jobs. This project cannot promise free quotas or 14 successfully published posts every week. The public template's API credentials are still your own two GitHub Actions secrets; **never place them in the schedule file**.
