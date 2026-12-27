import { localTime, zonedToUtc } from '@longroad/core';
import nodemailer from 'nodemailer';
import { all, run } from './db';
import { reportPdf } from './pdf';
import { dateRange, totals } from './reports';

/** 7am on the next Monday, or on the first of next month, in the network's time zone. */
export function nextRun(frequency: 'weekly' | 'monthly', now: number, timezone: string): string {
  const today = localTime(now, timezone);
  const date = new Date(`${today.date}T00:00:00Z`);
  if (frequency === 'weekly') date.setUTCDate(date.getUTCDate() + (((8 - today.weekday) % 7) || 7));
  else date.setUTCMonth(date.getUTCMonth() + 1, 1);
  return new Date(zonedToUtc(`${date.toISOString().slice(0, 10)}T07:00`, timezone)).toISOString();
}

export interface Message {
  to: string[];
  subject: string;
  text: string;
  /** Base64, so the same message works for email and for the webhook. */
  attachments?: { filename: string; contentType: string; content: string }[];
}

async function deliver(message: Message) {
  const { SMTP_URL, SMTP_FROM, LONGROAD_REPORT_WEBHOOK } = process.env;
  if (!SMTP_URL && !LONGROAD_REPORT_WEBHOOK) throw new Error('Set SMTP_URL or LONGROAD_REPORT_WEBHOOK to send reports');
  if (LONGROAD_REPORT_WEBHOOK) {
    const response = await fetch(LONGROAD_REPORT_WEBHOOK, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(message),
    });
    if (!response.ok) throw new Error(`Webhook answered ${response.status}`);
  }
  if (SMTP_URL) {
    const attachments = message.attachments?.map((a) => ({ ...a, encoding: 'base64' }));
    await nodemailer.createTransport(SMTP_URL).sendMail({ from: SMTP_FROM, ...message, attachments });
  }
}

/** Send every report that is due. Safe to call as often as you like. */
export async function runDueReports(baseUrl: string, now = Date.now(), send = deliver) {
  const due = all(
    `SELECT s.*, v.name, v.report_token, n.timezone, n.name AS network, n.public_url
     FROM report_schedules s JOIN advertisers v ON v.id = s.advertiser_id JOIN networks n ON n.id = v.network_id
     WHERE s.next_run_at IS NULL OR s.next_run_at <= ?`,
    new Date(now).toISOString(),
  );
  let sent = 0;
  for (const schedule of due) {
    const upcoming = nextRun(schedule.frequency, now, schedule.timezone);
    // A schedule that has never been dated waits for its first slot.
    if (!schedule.next_run_at) {
      run('UPDATE report_schedules SET next_run_at = ? WHERE id = ?', upcoming, schedule.id);
      continue;
    }
    // Claim before sending so two overlapping runs cannot both send.
    run('UPDATE report_schedules SET next_run_at = ? WHERE id = ?', upcoming, schedule.id);
    const range = dateRange(schedule.frequency === 'weekly' ? 7 : 30, schedule.timezone, now - 86_400_000);
    const t = totals({ ...range, advertiser: schedule.advertiser_id });
    try {
      const pdf = await reportPdf({ ...range, advertiser: schedule.advertiser_id }, now);
      await send({
        attachments: [{ filename: pdf.filename, contentType: 'application/pdf', content: pdf.bytes.toString('base64') }],
        to: JSON.parse(schedule.recipients),
        subject: `${schedule.network} advertising report: ${schedule.name}, ${range.from} to ${range.to}`,
        text: [
          `${schedule.name}: ${range.from} to ${range.to}`,
          '',
          `Views: ${t.views}`,
          `Clicks: ${t.clicks}`,
          `Click rate: ${t.ctr}%`,
          '',
          `Full report: ${(schedule.public_url || baseUrl).replace(/\/$/, '')}/r/${schedule.report_token}?from=${range.from}&to=${range.to}`,
        ].join('\n'),
      });
      run('UPDATE report_schedules SET last_run_at = ?, last_error = NULL WHERE id = ?', new Date(now).toISOString(), schedule.id);
      sent++;
    } catch (error) {
      run('UPDATE report_schedules SET last_error = ? WHERE id = ?', String(error).slice(0, 500), schedule.id);
    }
  }
  return { due: due.length, sent };
}
