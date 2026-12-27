# API and MCP

Create a token under **Settings**. Read-only tokens can only `GET`.

```bash
curl -H "Authorization: Bearer $TOKEN" https://ads.example.com/api/v1/campaigns
```

## Records

Resources: `networks`, `zones`, `advertisers`, `advertisements`, `campaigns`, `placements`, `report_schedules`.

| Request | Does |
| --- | --- |
| `GET /api/v1/{resource}?advertiser_id=3` | List, filtering on any field |
| `POST /api/v1/{resource}` | Create |
| `GET`, `PATCH`, `DELETE /api/v1/{resource}/{id}` | Read, change, delete |
| `POST /api/v1/campaigns/{id}/clone` | Copy a campaign and its placements, paused |
| `POST /api/v1/upload` | Raw image bytes; returns the `image_url` to use |
| `GET /api/v1/reports?group=campaign&from=2026-01-01&to=2026-01-31` | Statistics; add `format=csv` or `format=pdf` |
| `GET /api/v1/traffic?from=…&to=…` | Stored [Cloudflare traffic](reports.md) per network |
| `POST /api/v1/traffic` | Read from Cloudflare now |
| `POST /api/cron` | Send due scheduled reports and refresh traffic now |

Report groups: `day`, `hour`, `advertiser`, `campaign`, `ad`, `zone`, `device`, `country`, `city`, `page`.

Invalid input returns `422` with `{ "error", "field" }`. Field names match the dashboard; see [`resources.ts`](../apps/server/src/lib/resources.ts).

## MCP

`POST /api/mcp` speaks the Model Context Protocol over HTTP. Tools: `list`, `get`, `create`, `update`, `delete`, `report`.

```bash
claude mcp add --transport http longroad https://ads.example.com/api/mcp \
  --header "Authorization: Bearer $TOKEN"
```
