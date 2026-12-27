# Coming from Broadstreet

## Feature comparison

Based on Broadstreet's public help centre and tag script, December 2026. ✅ covered, ◐ partly, ❌ not yet.

| Area | | Notes |
| --- | --- | --- |
| Networks, advertisers, ads, zones, campaigns, placements | ✅ | |
| Standard and rotating zones, interval, animation, ad count | ✅ | |
| Zone label, duplicate control, concurrent-campaign slots | ✅ | |
| Flight dates and times, pause, archive, clone | ✅ | |
| Impression goal or cap, ASAP or even pacing | ✅ | |
| Weights: remnant, low, default, high, custom, sponsorship | ✅ | |
| Repeat modes including roadblock | ✅ | |
| Device, day, keyword, negative keyword targeting | ✅ | |
| Geotargeting, including radius | ◐ | Needs CDN location headers |
| Views, hovers, clicks, custom events | ✅ | Plus viewability |
| Publisher and advertiser reports, CSV, PDF, shareable link, scheduled email | ✅ | [PDFs](reports.md) per ad, campaign or advertiser |
| Newsletter static zones with seed, RSS | ✅ | Click always matches the image shown |
| Ad preview link, live page preview, zone audit mode | ✅ | Preview links are signed and expire |
| API and MCP | ✅ | Not wire-compatible with Broadstreet's |
| Ad formats | ◐ | Image, native, video, carousel, HTML/third-party tag, page skin, sticky. Broadstreet has 100+ templates |
| Sites not built with React | ❌ | No drop-in script tag or WordPress plugin |
| Advertiser logins and self-serve | ❌ | Report links only |
| Sponsored content and web analytics | ❌ | |
| Social-media pull-in formats, AMP, sales and RFP tools | ❌ | |

## Where Longroad differs

- One batched request per page, instead of one script per zone loaded in sequence.
- Ads are rendered by React, not `document.write`, so no DOM watching is needed to find out what arrived.
- Views count on render, not on request.
- Ads are served from your own domain under a strict CSP.
- Your data stays in a file you own.

## Importing

The importer reads what your zones are serving through Broadstreet's public zone endpoint in preview mode, so it records no impressions. Look first:

```bash
node apps/server/scripts/import-broadstreet.ts --zones 12345:leaderboard,12346:sidebar --dry-run
```

Then import (inside the container the path is `scripts/`):

```bash
node apps/server/scripts/import-broadstreet.ts \
  --server https://ads.example.com --token lr_… --network gazette \
  --zones 12345:leaderboard,12346:sidebar
```

Creatives are copied to your server. Advertisers are named after their ad, so rename them. **Flight dates, weights and anything not currently being served cannot be read**, so campaigns arrive paused: set them up, then unpause. Historical statistics are not imported; export them from Broadstreet before cancelling.

## Suggested cut-over

1. Run Longroad beside Broadstreet and recreate zones and campaigns.
2. Switch staging to Longroad and check every page with `?longroad_audit=1`.
3. Keep a switch in your site so you can fall back.
4. Change production, and compare both systems' counts for a week. Expect Longroad's views to be lower: it does not count ads that never rendered.
