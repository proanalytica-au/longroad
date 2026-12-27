<p align="center">
  <img src="assets/icon.svg" width="88" height="88" alt="">
</p>

<h1 align="center">Longroad</h1>

<p align="center">
  A self-hosted ad server for publishers, with first-class Next.js support.<br>
  Sell your own inventory, rotate it fairly, report it to your advertisers, and keep your readers' data on your own box.
</p>

<p align="center">
  <a href="https://github.com/proanalytica-au/longroad/actions/workflows/ci.yml"><img src="https://github.com/proanalytica-au/longroad/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-047857" alt="MIT license"></a>
</p>

![A demo publisher page with a background takeover, leaderboard, in-article strip, native story, sidebar and sticky footer](docs/images/site.png)

## What you get

- **One container.** A dashboard, ad delivery, tracking and reports, with SQLite in a single volume. No Redis, no database server.
- **Zones in one line.** `<AdZone zone="sidebar" />`. Rotation, lazy loading, layout reservation and click tracking are handled.
- **Fair rotation.** Weighted share of voice, sponsorship and remnant tiers, even pacing, caps, roadblocks, and no duplicate ads on a page.
- **Targeting.** Flight dates, weekdays and hours, device, keywords, geography, custom key/values, frequency caps.
- **Honest numbers.** Views count when an ad renders, viewability follows the IAB/MRC rule, bots and previews are excluded.
- **Client reporting.** PDF reports per advertisement, campaign or advertiser, a private link per advertiser, CSV, and weekly or monthly emails.
- **Audience figures.** Optionally read your site's page views and visits from Cloudflare.
- **Newsletters.** Image-and-link zones that work in any email client, plus RSS merge.
- **First-party and cookie-free.** Ads load through your own domain. No cross-site tracking.
- **Automatable.** A REST API and an [MCP](https://modelcontextprotocol.io) endpoint for AI assistants.

## Set it up with an AI agent

Paste [`prompt.md`](prompt.md) into a coding agent opened on your website's repository.

## Quick start

You need Docker.

```bash
git clone https://github.com/proanalytica-au/longroad.git
cd longroad
cp .env.example .env        # set LONGROAD_ADMIN_EMAIL and LONGROAD_ADMIN_PASSWORD
docker compose up -d --build
```

Open <http://localhost:4400> and sign in.

Prefer the prebuilt image?

```bash
docker run -d --name longroad -p 4400:4400 -v longroad-data:/data \
  -e LONGROAD_ADMIN_EMAIL=you@example.com \
  -e LONGROAD_ADMIN_PASSWORD='choose-a-long-password' \
  ghcr.io/proanalytica-au/longroad:latest
```

## Run your first campaign

1. **Networks → New.** One per website. The *key* (say `gazette`) is how your site refers to it, and the time zone drives flights and reports.
2. **Zones → New.** A space on your site, such as `leaderboard`. Choose *Standard* (a new ad each page view) or *Rotation* (ads change on a timer).
3. **Advertisers → New.**
4. **Advertisements → New.** Upload an image and set the click-through URL. Use the preview link to show your client.
5. **Campaigns → New.** Set dates and weight, then under **Placements** tick the ads and zones.

## Add it to your Next.js site

Install the package from the [latest release](https://github.com/proanalytica-au/longroad/releases):

```bash
npm install https://github.com/proanalytica-au/longroad/releases/download/v0.2.0/longroad-next-0.2.0.tgz
```

**1. Proxy ads through your own domain** (App Router):

```ts
// app/api/lr/[...path]/route.ts
import { createLongroadProxy } from '@longroad/next/proxy';

export const dynamic = 'force-dynamic';
export const { GET, POST } = createLongroadProxy({
  server: process.env.LONGROAD_URL!,            // e.g. http://longroad:4400
  secret: process.env.LONGROAD_PROXY_SECRET,    // same value as on the server
});
```

**2. Wrap your app once:**

```tsx
// app/layout.tsx
import { AdProvider } from '@longroad/next';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AdProvider network="gazette">{children}</AdProvider>
      </body>
    </html>
  );
}
```

**3. Place zones:**

```tsx
import { AdZone, AdKeywords } from '@longroad/next';

<AdKeywords keywords={[article.category]} />
<AdZone zone="leaderboard" width={1068} height={300} />
<AdZone zone="sidebar" rotate={8000} animation="slide" />
<AdZone zone="widget" lazy />
```

Every zone on a page is fetched in one request, and ads rotate on client-side navigation. See [the Next.js guide](docs/nextjs.md) for page takeovers, sticky units, paywalled click handling and the headless `useAds` hook.

## Try the demo

```bash
npm install
npm run build:packages
LONGROAD_API_TOKEN=dev LONGROAD_ADMIN_EMAIL=you@example.com LONGROAD_ADMIN_PASSWORD=local-password npm run dev -w @longroad/server
# in a second terminal
npm run seed -- --token dev
npm run dev:example          # http://localhost:4500
```

Add `?longroad_audit=1` to any page to outline its zones.

![The Longroad dashboard showing 30 days of demo delivery](docs/images/dashboard.png)

## Documentation

| Guide | Covers |
| --- | --- |
| [Next.js](docs/nextjs.md) | Components, props, custom rendering, CSP |
| [Delivery rules](docs/delivery.md) | How an ad is chosen, pacing, what gets counted |
| [Deployment](docs/deployment.md) | Docker, reverse proxies, environment variables, backups |
| [API and MCP](docs/api.md) | REST endpoints, tokens, assistants |
| [Reports](docs/reports.md) | PDF reports and Cloudflare analytics |
| [Coming from Broadstreet](docs/broadstreet.md) | Feature comparison and the importer |

## Project layout

```
apps/server        dashboard, ad delivery and APIs (Next.js)
packages/core      the decision engine: pure functions, no I/O
packages/next      @longroad/next
examples/next-site a demo publisher
```

`npm test` runs the test suite and `npm run typecheck` checks types. See [CONTRIBUTING](CONTRIBUTING.md).

## Scope

Longroad runs as a single server process, which comfortably suits independent and trade publishers. It is not an ad exchange and has no programmatic bidding.

## License

[MIT](LICENSE). Longroad is an independent project and is not affiliated with or endorsed by Broadstreet Ads, Inc.
