/**
 * Date helpers on ISO `YYYY-MM-DD` strings, computed in UTC so no time zone can
 * shift a day. Ported from the demo (`addMonths`, `daysBetween`, `activeOn`, `fdate`).
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function addMonths(isoDate: string, months: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
}

/** In force on `date`: started on or before it, and not ended before it. */
export function activeOn(x: { startDate: string; endDate: string | null }, date: string): boolean {
  return x.startDate <= date && (!x.endDate || x.endDate >= date);
}

/** Today's date in India, whatever the server's own time zone. */
export function todayInKolkata(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}

/** `2026-11-04` → `04 Nov 2026`. */
export function fdate(d: string | null): string | null {
  if (!d) return null;
  const [y, m, dd] = d.split('-');
  return `${dd} ${MONTHS[Number(m) - 1]} ${y}`;
}

export const isIsoDate = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
