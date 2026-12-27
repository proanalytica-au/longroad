/** Background work: due reports every 15 minutes, Cloudflare traffic every 6 hours. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { SMTP_URL, LONGROAD_REPORT_WEBHOOK, LONGROAD_PUBLIC_URL, CLOUDFLARE_API_TOKEN } = process.env;
  if (SMTP_URL || LONGROAD_REPORT_WEBHOOK) {
    const { runDueReports } = await import('./lib/schedules');
    setInterval(() => void runDueReports(LONGROAD_PUBLIC_URL ?? '').catch(console.error), 15 * 60_000).unref();
  }
  if (CLOUDFLARE_API_TOKEN) {
    const { syncTraffic } = await import('./lib/cloudflare');
    const sync = () => void syncTraffic().catch(console.error);
    setTimeout(sync, 30_000).unref();
    setInterval(sync, 6 * 60 * 60_000).unref();
  }
}
