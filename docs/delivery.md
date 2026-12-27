# Delivery rules

All zones on a page are decided in one pass, in the order the page asks for them.

## Who is eligible

A placement competes when its campaign is not paused, is inside its flight, is under its impression and click caps, is not ahead of its even pace, and matches the weekday, hour, device, geography, keywords, custom targets and the visitor's frequency cap. Archived advertisements and advertisers never serve. Archiving a *campaign* only tidies the dashboard.

## Who wins

1. **Priority.** Sponsorship beats standard, standard beats remnant. Sponsorships sharing a zone split it evenly.
2. **Campaign weight.** Share of voice is per campaign: three creatives do not get three times the exposure.
3. **Ad weight.** Chooses between a campaign's own creatives.

A campaign with matching (non-exclusive) keywords gets three times its weight on that page.

## Repeats and roadblocks

By default a campaign appears once per page. It can be allowed to repeat with a different ad, repeat freely, or **force** repeat: if it wins the first zone it is placed in, it takes all of them. A zone can also allow duplicates.

## Pacing

Even pacing needs an impression target and an end date. A campaign ahead of schedule waits. In its last two weeks a campaign that is behind gets up to three times its weight.

## What is counted

| Event | When |
| --- | --- |
| request / filled | The server was asked for a zone, and had something for it |
| served | An ad was chosen |
| view | The ad rendered in a browser (images and video must load) |
| viewable | At least half on screen (30% for very large ads) for one second |
| hover | First pointer or touch |
| click | Followed the tracked link, or the page handled it |

Pacing, caps and click rate use **views**. Each impression counts once per event type. Known bots and preview links are never counted. Newsletter image loads count as views; mail providers that pre-fetch or cache images make email figures approximate.

## Privacy

No cookies are set on readers. Statistics are aggregate counts by hour, device and location, plus page path. Frequency caps are kept in the reader's own browser storage. IP addresses are used in memory for rate limiting and are not stored.
