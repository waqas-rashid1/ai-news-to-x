# Configuration

## One schedule definition

All schedule settings live at the top of `.github/workflows/bot.yml`: one `cron` with a fixed minute and 1–6 comma-separated hours, an IANA `timezone`, and `env.POST_EVERY_DAYS` (1–30). Default: 08:17 and 20:17 UTC daily. See **[the schedule guide](../SCHEDULE.md)** for editable examples and safe changes after activation.

The application reads the workflow file directly. There is no second schedule to synchronize. GitHub scheduling is approximate; repeated DST hours share a local time-window ID, and missed windows are not backfilled.

## User settings

- `contentPolicy`: `news_only`, `prefer_news`, or `evergreen_only`.
- `geminiModel`: exact model ID; no automatic paid-model substitution.
- `audience`: describe your readers.
- `voice`: your editorial guidance. Personalize this to avoid homogeneous output across deployments.

These settings contain no secrets. Target selection is `TARGET_X_HANDLE` in Actions variables. Discovered IDs and the account/schedule binding live only in your state branch. Changing the target, time, timezone, or cadence after setup requires a deliberate migration; see operations.

## Evergreen fallback

`content/evergreen.json` starts empty. Supply your own original content if choosing a fallback policy:

```json
[
  {
    "id": "my-note-001",
    "topic": "your topic",
    "text": "Replace this example with an original, useful post for your own audience before enabling fallback."
  }
]
```

Use stable unique IDs. Once an ID is consumed, it is never cycled automatically. Avoid copying other accounts' posts or publishing the example unchanged. An exhausted queue causes a failed/skipped slot, not repetition.

## Limits and sources

Defaults bound reads to eight RSS feeds, 2 MiB per feed, a 15-second timeout, seven-day freshness, three candidate source attempts, 1,800 output tokens per generation request, and 20 Buffer calls per publisher instance. A support check may be made for each candidate. Source descriptions are treated as untrusted data. The bot uses feed excerpts, not paid search grounding or authenticated website scraping.

Edit trusted primary source feeds in `config/sources.json`; redirects and article URLs must stay on the allowed host. The GitHub Blog's documented old/new host pair is supported. RSS coverage is selective, not a comprehensive search of all weekly AI developments.
