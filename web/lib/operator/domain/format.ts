/**
 * Display formatting only — never used in a calculation. Ported from the demo
 * (`inr`, `lakh`, `cnt`, `pctf`). `null` in → `null` out: the caller renders
 * "Not available". Do NOT use `lib/format.ts` `inr()` here: it turns null into ₹0.
 */

const MINUS = '−';
const sign = (n: number) => (n < 0 ? MINUS : '');

/** Whole rupees, Indian grouping: `₹12,34,567`. */
export function inr(n: number | null): string | null {
  if (n == null) return null;
  return `${sign(n)}₹${Math.abs(Math.round(n)).toLocaleString('en-IN')}`;
}

/** Lakhs to one decimal: `₹26.4 L`. Available for headline figures if Rahul chooses them. */
export function lakh(n: number | null): string | null {
  if (n == null) return null;
  const v = (Math.abs(n) / 100000).toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${sign(n)}₹${v} L`;
}

/** Whole count with Indian grouping: `1,608`. */
export function count(n: number | null): string | null {
  if (n == null) return null;
  return Math.round(n).toLocaleString('en-IN');
}

/** Ratio as a percentage to one decimal: `0.60417` → `60.4%`. */
export function pct(n: number | null): string | null {
  if (n == null) return null;
  return `${(Math.round(n * 1000) / 10).toFixed(1)}%`;
}

export const NOT_AVAILABLE = 'Not available';
