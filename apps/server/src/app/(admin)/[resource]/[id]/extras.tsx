import Link from 'next/link';
import { headers } from 'next/headers';
import { ActionForm, ConfirmButton } from '@/components/forms';
import { RecordTable } from '@/components/record-table';
import { find, list, names } from '@/lib/crud';
import { all, get, type Row } from '@/lib/db';
import { previewToken } from '@/lib/delivery';
import { publicUrl } from '@/lib/request';
import { daily, dateRange, report, totals } from '@/lib/reports';
import { campaignStatus } from '@/lib/status';
import { DailyChart, Stats } from '@/components/report-view';
import { addPlacements, duplicateCampaign, removePlacement, resetReportLink } from '../../actions';

/** The brand's own ad server address if set, otherwise the one the dashboard is being used on. */
async function serverUrl(networkId?: number) {
  const network = networkId ? find('networks', networkId) : undefined;
  return publicUrl(new Request('http://localhost', { headers: new Headers(await headers()) }), network?.public_url);
}

export async function ZoneExtras({ zone }: { zone: Row }) {
  const base = await serverUrl(zone.network_id);
  const active = all(
    `SELECT DISTINCT c.id, c.name, v.name AS advertiser FROM placements p JOIN campaigns c ON c.id = p.campaign_id
     JOIN advertisers v ON v.id = c.advertiser_id
     WHERE p.zone_id = ? AND NOT c.paused AND (c.end_at IS NULL OR c.end_at > ?)`,
    zone.id,
    new Date().toISOString(),
  );
  const positions = Array.from({ length: zone.ad_count ?? 1 }, (_, i) =>
    `<a href="${base}/api/ad/static/${zone.id}/click/${i}?seed=SEED" target="_blank">\n  <img src="${base}/api/ad/static/${zone.id}/image/${i}?seed=SEED" style="max-width:100%" alt="Advertisement">\n</a>`,
  ).join('\n');
  return (
    <>
      <h2>Zone code</h2>
      <p>Next.js and React:</p>
      <pre>{`<AdZone zone="${zone.key}" />`}</pre>
      <p>Newsletter (replace SEED with your email platform’s issue or recipient merge tag):</p>
      <pre>{positions}</pre>
      <p>RSS merge: <code>{`${base}/api/ad/static/${zone.id}/rss`}</code></p>
      <h2>Availability</h2>
      <p>
        {active.length} current {active.length === 1 ? 'campaign' : 'campaigns'}
        {zone.max_campaigns ? ` of ${zone.max_campaigns} slots` : ''}.
      </p>
      <ul>{active.map((c) => <li key={c.id}><Link href={`/campaigns/${c.id}`}>{c.name}</Link> ({c.advertiser})</li>)}</ul>
    </>
  );
}

export async function AdExtras({ ad }: { ad: Row }) {
  const token = previewToken(ad.id);
  const network = get('SELECT n.id, n.site_url FROM advertisers v JOIN networks n ON n.id = v.network_id WHERE v.id = ?', ad.advertiser_id);
  const site = network?.site_url;
  const range = dateRange(30);
  return (
    <>
      <h2>Preview</h2>
      <p>Public preview to send your client: <Link href={`/preview/${token}`} target="_blank">{`${await serverUrl(network?.id)}/preview/${token}`}</Link></p>
      {site ? (
        <p>On the live site: <a href={`${site}${site.includes('?') ? '&' : '?'}longroad_preview=${token}`} target="_blank" rel="noreferrer">open {site}</a></p>
      ) : <p className="muted">Set the network’s website to get a live preview link.</p>}
      <p className="muted">Preview links last 30 days and are never counted.</p>
      <h2>Last 30 days</h2>
      <p><a href={`/reports/pdf?ad=${ad.id}`}>Download PDF report</a></p>
      <Stats totals={totals({ ...range, ad: ad.id })} />
    </>
  );
}

export async function CampaignExtras({ campaign }: { campaign: Row }) {
  const advertiser = find('advertisers', campaign.advertiser_id)!;
  const network = find('networks', advertiser.network_id)!;
  const status = campaignStatus(campaign, network.timezone);
  const ads = list('advertisements', { advertiser_id: advertiser.id }).filter((a) => !a.archived);
  const zones = list('zones', { network_id: network.id }).filter((z) => !z.archived);
  const adNames = names('advertisements');
  const zoneNames = names('zones');
  const range = { from: '0000-00-00', to: '9999-99-99', campaign: campaign.id };
  return (
    <>
      <h2>Placements</h2>
      <p>
        <strong>{status.text}</strong>. {status.views} views{campaign.impression_target ? ` of ${campaign.impression_target}` : ''}, {status.clicks} clicks.
      </p>
      <div className="scroll">
        <table>
          <thead><tr><th>Advertisement</th><th>Zone</th><th>Device</th><th /></tr></thead>
          <tbody>
            {list('placements', { campaign_id: campaign.id }).map((p) => (
              <tr key={p.id}>
                <td><Link href={`/advertisements/${p.advertisement_id}`}>{adNames.get(p.advertisement_id)}</Link></td>
                <td><Link href={`/zones/${p.zone_id}`}>{zoneNames.get(p.zone_id)}</Link></td>
                <td>{p.device}</td>
                <td><ConfirmButton action={removePlacement.bind(null, p.id)} message="Remove this placement?">Remove</ConfirmButton></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card">
        {ads.length && zones.length ? (
          <ActionForm action={addPlacements.bind(null, campaign.id)} submit="Add placements">
            <p><strong>Advertisements</strong></p>
            <p className="checks">{ads.map((a) => <label key={a.id}><input type="checkbox" name="ad" value={a.id} /> {a.name}</label>)}</p>
            <p><strong>Zones</strong></p>
            <p className="checks">{zones.map((z) => <label key={z.id}><input type="checkbox" name="zone" value={z.id} /> {z.name}</label>)}</p>
            <p>
              <label>Device{' '}
                <select name="device">
                  <option value="all">All</option>
                  <option value="desktop">Desktop</option>
                  <option value="mobile">Mobile and tablet</option>
                </select>
              </label>
            </p>
          </ActionForm>
        ) : (
          <p>This advertiser needs an <Link href={`/advertisements/new?advertiser_id=${advertiser.id}`}>advertisement</Link> and the network a zone first.</p>
        )}
      </div>
      <form action={duplicateCampaign.bind(null, campaign.id)}><button className="secondary">Clone campaign</button></form>
      <h2>Delivery</h2>
      <p><a href={`/reports/pdf?campaign=${campaign.id}`}>Download PDF report (last 30 days)</a></p>
      <Stats totals={totals(range)} />
      <DailyChart rows={daily(range)} title="Views per day" />
    </>
  );
}

export async function AdvertiserExtras({ advertiser }: { advertiser: Row }) {
  const link = `${await serverUrl(advertiser.network_id)}/r/${advertiser.report_token}`;
  return (
    <>
      <h2>Client report</h2>
      <p>Anyone with this link can see this advertiser’s results: <a href={link} target="_blank" rel="noreferrer">{link}</a></p>
      <p><a href={`/reports/pdf?advertiser=${advertiser.id}`}>Download PDF report (last 30 days)</a></p>
      <ConfirmButton action={resetReportLink.bind(null, advertiser.id)} message="Replace the link? The old one will stop working.">Replace link</ConfirmButton>
      {(['campaigns', 'advertisements', 'report_schedules'] as const).map((resource) => (
        <section key={resource}>
          <h2>{resource === 'report_schedules' ? 'Scheduled reports' : resource[0].toUpperCase() + resource.slice(1)}</h2>
          <p><Link href={`/${resource}/new?advertiser_id=${advertiser.id}`}>Add</Link></p>
          <RecordTable resource={resource} rows={list(resource, { advertiser_id: advertiser.id })} />
        </section>
      ))}
    </>
  );
}
