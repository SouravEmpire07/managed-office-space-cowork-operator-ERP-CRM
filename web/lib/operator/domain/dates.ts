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

/**
 * Calendar months with end-of-month clamping: 31 Jan + 1 month = 28/29 Feb (not 3 Mar, which is
 * what `addMonths` above returns — that one is pinned to the demo by the golden file). Matches
 * Postgres `date + interval 'n months'`. Used for building lock-in ends.
 */
export function addMonthsClamped(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const ty = Math.floor(total / 12);
  const tm = total - ty * 12; // 0-based
  const lastDay = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return `${ty}-${String(tm + 1).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
}

/** A building's lock-in end from its lease start and lock-in period; null unless both are known. */
export function lockinEndFrom(leaseStart: string | null | undefined, lockinMonths: number | null | undefined): string | null {
  if (!leaseStart || lockinMonths == null || !isIsoDate(leaseStart)) return null;
  return addMonthsClamped(leaseStart, lockinMonths);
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

export const isIsoDate = (v: unknown): v is string => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  // Month 13 / day 00 give an Invalid Date, whose toISOString() THROWS — and this
  // guards user input such as the ?asOf= URL param, so it must return false instead.
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
