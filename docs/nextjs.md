# Next.js guide

Works with the App Router on Next.js 14 and later, React 18 and later. For Pages Router apps, pass `path={router.asPath}` to `AdProvider`.

## AdProvider

| Prop | Default | Meaning |
| --- | --- | --- |
| `network` | required | Network key from the dashboard |
| `basePath` | `/api/lr` | Where the proxy route is mounted |
| `keywords` | | Site-wide keywords |
| `keywordsFromPath` | `true` | Treat URL segments (category, slug) as keywords |
| `targets` | | Custom key/values, such as `{ audience: 'subscriber' }` |
| `path` | current pathname | A change of path means a new page and new ads |

## AdZone

| Prop | Meaning |
| --- | --- |
| `zone` | Zone key |
| `count` | Override the advertisement count |
| `rotate` | Milliseconds between ads, or `false` to stack them. Overrides the zone's display type |
| `animation` | `none`, `fade` or `slide` |
| `width`, `height` | Reserve this shape before the ad arrives |
| `lazy` | Request only when near the viewport (`true`, or a pixel margin) |
| `fallback` | Shown when nothing is eligible or the server is unreachable |
| `collapse` | `false` keeps the empty space |
| `label` | Override the zone label, or `false` to hide it |
| `onAdClick` | Handle a click yourself |
| `onAds` | Called with each new set of ads |
| `onEmpty` | Called when the zone has nothing to show |

Rotation pauses on hover and while the tab is hidden. Animations are disabled for readers who prefer reduced motion. If the ad server is down the page renders normally and zones collapse.

### Handling clicks

Call `preventDefault()` to take over, for example to gate a download behind a subscription. The click is still recorded.

```tsx
<AdZone
  zone="current-issue"
  onAdClick={(ad, event) => {
    if (!isSubscriber) {
      event.preventDefault();
      openPaywall();
    }
  }}
/>
```

`ad.destination` holds the advertiser's URL.

## Page takeovers

`SkinZone` wraps your page: the artwork sits behind the content and is clickable in the gutters.

```tsx
<SkinZone zone="skin" contentWidth="70vw" minViewport={1080}>
  {children}
</SkinZone>
```

If your layout already constrains its content column, use `<SkinBackground zone="skin" />` for the artwork alone, and give your content `position: relative; z-index: 1`.

Below `minViewport` the skin is neither requested nor counted. Set `contentWidth` to match the opening in your artwork.

## Sticky units

```tsx
<StickyZone zone="footer" position="bottom" />
```

It can be closed and stays closed for the visit.

## Custom rendering

```tsx
const { status, ads, url, track } = useAds('sponsored');
```

With `useAds` you render the ad and report it: `track('view', ad)` when shown, `track('viewable', ad)`, `track('hover', ad)`, and `track('event', ad, 'video-complete')` for your own events. Link to `url(ad.href)` so clicks are counted.

## HTML creatives

HTML and third-party tags run in a sandboxed iframe with no access to your page or cookies. Use `%%CLICK_URL%%` for tracked links and `%%CACHEBUSTER%%` where a tag needs one.

## Content Security Policy

Everything is same-origin through the proxy, so `'self'` covers `connect-src` and `frame-src`. Allow your image hosts in `img-src`. Do not send `X-Frame-Options: DENY` for `/api/lr/creative/*`, or HTML ads cannot be framed.
