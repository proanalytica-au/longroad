# Deployment

## Docker Compose

`compose.yaml` publishes the server on `127.0.0.1:4400`. Put TLS in front of it.

If your websites already run in Docker behind a shared reverse proxy, join its network instead:

```bash
PROXY_NETWORK=web_edge docker compose -f compose.yaml -f compose.proxy.yaml up -d
```

Sites on that network set `LONGROAD_URL=http://longroad:4400`, so ad requests never leave the box.

## nginx

```nginx
server {
    listen 443 ssl;
    server_name ads.example.com ads.example.org;   # one container can serve several brands
    client_max_body_size 10m;

    location / {
        proxy_pass http://longroad:4400;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

`Host` and `X-Forwarded-Proto` must be passed, or dashboard form submissions are rejected.

Readers never need the ads hostname when your site uses the proxy route. It is for the dashboard, advertiser report links, previews and newsletter images. Set each network's **Ad server address** to its own hostname.

## Environment

| Variable | Purpose |
| --- | --- |
| `LONGROAD_ADMIN_EMAIL`, `LONGROAD_ADMIN_PASSWORD` | First account, created at first sign-in (password of 10+ characters) |
| `LONGROAD_SECRET` | Signs links and sessions; generated and stored if unset |
| `LONGROAD_PROXY_SECRET` | Shared with your site's proxy so visitor location and IP are trusted |
| `LONGROAD_PUBLIC_URL` | Fallback public address |
| `LONGROAD_API_TOKEN` | Optional bootstrap admin token |
| `LONGROAD_DATA_DIR` | Database and uploads (`/data` in the image) |
| `LONGROAD_RATE_LIMIT` | Requests per minute per address for ad endpoints (default 3000) |
| `SMTP_URL`, `SMTP_FROM` | Email scheduled reports |
| `LONGROAD_REPORT_WEBHOOK` | Or POST them as `{ to, subject, text, attachments }`, the PDF in base64 |
| `CLOUDFLARE_API_TOKEN` | Read-only analytics token for [site traffic](reports.md) |

## Geotargeting

Location comes from CDN headers: Cloudflare (enable *Add visitor location headers* for region and city) or Vercel. Without them, campaigns restricted to a location do not serve. Set `LONGROAD_PROXY_SECRET` on both sides when using the proxy route.

## Backups

```bash
docker exec longroad node scripts/backup.ts     # writes /data/backups/…
```

Uploaded images are in `/data/uploads`; include them in volume backups.

## Scale

Run one instance per database. SQLite lives on a local volume; do not share it over a network filesystem.
