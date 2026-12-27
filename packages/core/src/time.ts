export interface LocalTime {
  /** YYYY-MM-DD */
  date: string;
  hour: number;
  /** 0 = Sunday */
  weekday: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function parts(ms: number, timezone: string): Record<string, string> {
  let formatter = formatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timezone, formatter);
  }
  return Object.fromEntries(formatter.formatToParts(ms).map((p) => [p.type, p.value]));
}

export function localTime(ms: number, timezone: string): LocalTime {
  const p = parts(ms, timezone);
  const date = `${p.year}-${p.month}-${p.day}`;
  return { date, hour: Number(p.hour), weekday: new Date(`${date}T00:00:00Z`).getUTCDay() };
}

function offsetAt(ms: number, timezone: string): number {
  const p = parts(ms, timezone);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/** "2026-03-01T09:00" read as wall-clock time in `timezone` -> epoch ms. */
export function zonedToUtc(local: string, timezone: string): number {
  const guess = Date.parse(`${local.length === 10 ? `${local}T00:00` : local}Z`);
  if (Number.isNaN(guess)) return Number.NaN;
  const first = guess - offsetAt(guess, timezone);
  return guess - offsetAt(first, timezone);
}

/** Epoch ms -> "YYYY-MM-DDTHH:mm" in `timezone`, the value format of <input type="datetime-local">. */
export function utcToZoned(ms: number, timezone: string): string {
  const p = parts(ms, timezone);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
