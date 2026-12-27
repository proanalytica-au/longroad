# Set up Longroad with an AI agent

Open your website's repository in a coding agent and paste everything below the line. Fill in the
blanks first, or leave them and the agent will ask.

---

Set up Longroad, a self-hosted ad server, for this website.

- Repository and docs: <https://github.com/proanalytica-au/longroad> (read `docs/` there when this
  brief is not enough)
- Network key (one per website, e.g. `gazette`): ______
- Time zone (IANA, e.g. `Australia/Sydney`): ______
- Ad server hostname (e.g. `ads.example.com`): ______
- Where the site is deployed (Compose, plain Docker, Vercel…): ______
- Current ad provider, if any: ______
- Behind Cloudflare? If so, zone ID (or account ID and Web Analytics site tag): ______

## Rules

- Read how this repository builds and deploys before changing anything, and follow its conventions.
- Keep any current ad provider as the default, behind one environment variable, so switching and
  switching back need no code change.
- Never commit or print a password, token or secret. List the ones I need to set, with where to set
  them.
- Do not deploy to production, change DNS or edit a reverse proxy without asking.
- Keep existing click behaviour, such as paywalls or download gates, on the same placements.

## 1. Run the server

One container, one volume, port 4400. Give it its own service next to the website:

```bash
docker run -d --name longroad --restart unless-stopped -p 127.0.0.1:4400:4400 -v longroad-data:/data \
  -e LONGROAD_ADMIN_EMAIL -e LONGROAD_ADMIN_PASSWORD \
  -e LONGROAD_PROXY_SECRET -e LONGROAD_API_TOKEN -e CLOUDFLARE_API_TOKEN \
  ghcr.io/proanalytica-au/longroad:0.2.0
```

If the pull is refused, build the same version from source:
`docker build -t ghcr.io/proanalytica-au/longroad:0.2.0 https://github.com/proanalytica-au/longroad.git#v0.2.0`

| Variable | Value |
| --- | --- |
| `LONGROAD_ADMIN_EMAIL` | My dashboard login |
| `LONGROAD_ADMIN_PASSWORD` | At least 10 characters. The account is created at first sign-in |
| `LONGROAD_PROXY_SECRET` | `openssl rand -hex 32`, the same value on the website |
| `LONGROAD_API_TOKEN` | `openssl rand -hex 24`, for setup scripts. Remove it afterwards if unused |
| `CLOUDFLARE_API_TOKEN` | Optional. A read-only analytics token that I create; see step 5 |

The dashboard must be served over HTTPS in public, and the reverse proxy must pass `Host` and
`X-Forwarded-Proto`. Run a single instance; the data is SQLite in `/data`.

Check: `curl http://localhost:4400/api/health` returns `{"ok":true}`.

## 2. Wire up the website

For Next.js 14 or later (App Router):

```bash
npm install https://github.com/proanalytica-au/longroad/releases/download/v0.2.0/longroad-next-0.2.0.tgz
```

`app/api/lr/[...path]/route.ts`:

```ts
import { createLongroadProxy } from '@longroad/next/proxy';

export const dynamic = 'force-dynamic';
export const { GET, POST } = createLongroadProxy({
  server: process.env.LONGROAD_URL ?? 'http://longroad:4400',
  secret: process.env.LONGROAD_PROXY_SECRET,
});
```

Wrap the root layout's body content in `<AdProvider network="NETWORK_KEY">` from `@longroad/next`,
then replace each ad slot with `<AdZone zone="ZONE_KEY" width={…} height={…} />`.

Watch for:

- If there is middleware, exclude `api/lr/` from its matcher.
- The website needs `LONGROAD_URL` and `LONGROAD_PROXY_SECRET` at runtime. A build-time switch such
  as `NEXT_PUBLIC_AD_PROVIDER` also has to reach the Docker build and CI build arguments.
- `onAdClick` handles a click yourself (`event.preventDefault()`); `onEmpty` lets a wrapper close up.
- Page takeovers use `SkinZone` or `SkinBackground`; sticky units use `StickyZone`.

Sites not built with React are not supported yet. Say so instead of improvising.

## 3. Create the network and zones

Use one zone key for each placement you found on the site. List before creating, so a second run
does not duplicate anything.

```bash
API=http://localhost:4400/api/v1
AUTH="Authorization: Bearer $LONGROAD_API_TOKEN"
JSON="Content-Type: application/json"

curl -s -H "$AUTH" $API/networks
curl -s -H "$AUTH" -H "$JSON" $API/networks \
  -d '{"name":"Example Gazette","slug":"gazette","timezone":"Australia/Sydney","site_url":"https://example.com","public_url":"https://ads.example.com"}'

curl -s -H "$AUTH" -H "$JSON" $API/zones \
  -d '{"network_id":1,"key":"leaderboard","name":"Leaderboard","width":970,"height":250}'
```

Use the `id` from each response in the next call. For a rotating zone add
`"display":"rotation","ad_count":3,"rotation_ms":8000`.

## 4. Add a test advertisement

Use an obvious placeholder, not a real advertiser.

```bash
curl -s -H "$AUTH" --data-binary @placeholder.png $API/upload          # returns url, width, height
curl -s -H "$AUTH" -H "$JSON" $API/advertisers -d '{"network_id":1,"name":"Test advertiser"}'
curl -s -H "$AUTH" -H "$JSON" $API/advertisements \
  -d '{"advertiser_id":1,"name":"Test banner","image_url":"<url from upload>","width":970,"height":250,"click_url":"https://example.com/"}'
curl -s -H "$AUTH" -H "$JSON" $API/campaigns -d '{"advertiser_id":1,"name":"Test campaign"}'
curl -s -H "$AUTH" -H "$JSON" $API/placements -d '{"campaign_id":1,"advertisement_id":1,"zone_id":1}'
```

Coming from Broadstreet? Preview what your zones serve, then import. Imported campaigns arrive
paused, because flight dates and weights cannot be read.

```bash
docker exec longroad node scripts/import-broadstreet.ts --zones 12345:leaderboard --dry-run
docker exec -e LONGROAD_API_TOKEN longroad node scripts/import-broadstreet.ts \
  --network gazette --zones 12345:leaderboard
```

## 5. Cloudflare analytics (optional)

Ask me to create a token with **Zone → Analytics → Read** (never the Global API Key) and to set it as
`CLOUDFLARE_API_TOKEN` myself. Then:

```bash
curl -s -X PATCH -H "$AUTH" -H "$JSON" $API/networks/1 -d '{"cloudflare_zone_id":"<zone id>"}'
curl -s -X POST -H "$AUTH" $API/traffic     # days read per network, and any error
curl -s -H "$AUTH" $API/traffic             # stored page views and visits
```

For Web Analytics, set `cloudflare_account_id` and `cloudflare_site_tag` instead. Leave
`share_traffic` off unless I say advertisers should see whole-site figures.

## 6. Prove it works

- The site builds and type-checks, both with Longroad on and with it off.
- In a real browser, each zone shows its ad, one click reaches the advertiser, and there are no
  console errors. `?longroad_audit=1` outlines the zones.
- With the ad server stopped, pages still load and empty zones collapse.
- The dashboard's Overview shows the views you just made. Automated browsers may be filtered as
  bots, so check by hand if it stays at zero.
- `curl -s -H "$AUTH" "$API/reports?advertiser=1&format=pdf" -o report.pdf` gives a readable PDF
  with the test banner in it.

Finish by telling me what you changed, what you tested and what you could not, which secrets and DNS
records I still need to set, and how to switch back. Delete the test advertiser when I confirm.
