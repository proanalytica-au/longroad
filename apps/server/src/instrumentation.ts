/** Send due reports every 15 minutes when delivery is configured. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { SMTP_URL, LONGROAD_REPORT_WEBHOOK, LONGROAD_PUBLIC_URL } = process.env;
  if (!(SMTP_URL || LONGROAD_REPORT_WEBHOOK)) return;
  const { runDueReports } = await import('./lib/schedules');
  setInterval(() => void runDueReports(LONGROAD_PUBLIC_URL ?? '').catch(console.error), 15 * 60_000).unref();
}
