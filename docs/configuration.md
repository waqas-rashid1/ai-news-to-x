# Configuration

## One schedule definition

`.github/workflows/bot.yml` is the clock source for both GitHub and the application. Set one daily `cron` and an IANA `timezone`. Only fixed numeric minute/hour are supported. `config/user.json` selects eligible calendar dates using `cadenceDays` (1–30). Default: 15:17 UTC every two days.

GitHub schedules run on the default branch and are approximate. At DST spring-forward a skipped time may run at the next valid local time; repeated hours are protected by the same local-date slot ID. Do not add a second cron or an every-minute schedule.

## User settings

- `cadenceDays`: days between normal slots, anchored at activation.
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
