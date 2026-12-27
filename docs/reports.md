# Reports, PDFs and Cloudflare analytics

## PDF reports

| Report | Where |
| --- | --- |
| One advertisement | **Download PDF report** on its page, or a link under the table on the advertiser's share link |
| One campaign | **Download PDF report** on its page |
| One advertiser | On its page, on the share link, and attached to scheduled emails |
| Anything you can filter | **Reports → Download PDF** (pick a network, advertiser, campaign or advertisement and dates) |
| Scripts | `GET /api/v1/reports?ad=12&from=2026-01-01&to=2026-01-31&format=pdf` |

Each has the totals, a daily chart, a thumbnail and figures for every advertisement, and tables by
zone, device, country and day. Periods longer than two months are tabled by month.

Thumbnails are drawn for images uploaded to Longroad. An image hosted elsewhere is not fetched.
The PDF fonts cover Western European text; other characters appear as `?`.

## Site traffic from Cloudflare

Longroad can show your website's page views and visits next to ad delivery. It never changes the
views and clicks Longroad counted.

1. Create a Cloudflare [API token](https://developers.cloudflare.com/analytics/graphql-api/getting-started/authentication/api-token-auth/)
   with read access to analytics, and set it as `CLOUDFLARE_API_TOKEN` on the server. Do not use the
   Global API Key.
2. On the network, set **one** of:

   | Source | Fields | Token permission | Note |
   | --- | --- | --- | --- |
   | Zone traffic | Cloudflare zone ID | Zone → Analytics → Read | Works for any proxied site. Counts HTML pages served, so it includes some bots and misses in-app navigation |
   | Web Analytics | Account ID and site tag | Account → Account Analytics → Read | Real browsers only. Needs Cloudflare Web Analytics switched on for the site |

   With zone traffic, the network's **Website** address picks the hostname.
3. Press **Refresh from Cloudflare** on the Overview, or wait. Traffic is read every six hours.

Cloudflare keeps only a limited history, so Longroad stores each day as it goes. The first read
takes up to 30 days, or as far back as your plan allows. Figures are Cloudflare's estimates.

Tick **Show site traffic in advertiser reports** to include the audience figures in advertiser PDFs
and share links. It is off by default.
