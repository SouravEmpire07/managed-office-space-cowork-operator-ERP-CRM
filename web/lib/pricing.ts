/**
 * THE plot pricing formula — the single source of truth for the admin plot form,
 * the admin bulk editor and the public pricing panel (PlotPricing.tsx).
 *
 * Convention (CLAUDE.md "Pricing convention", pinned by lib/pricing.test.ts):
 *   base        = cost_per_sqft × area            (rate EXCLUDES premiums)
 *   percentage  = value% of BASE only              (never of base + other charges)
 *   per_sqft    = value × area                     (facing/corner/park premiums)
 *   flat        = value                            (fixed rupee amount)
 *   total_price = base + every charge              (the ALL-IN figure)
 *
 * Previously three private copies of this lived in three components; a stale
 * duplicate with the opposite formula once shipped wrong prices. Keep it here.
 */

export type ChargeType = 'percentage' | 'flat' | 'per_sqft'

export interface PriceCharge {
  charge_type: ChargeType
  /** Numbers from the DB, strings from form inputs. */
  value: number | string
}

const num = (v: number | string | null | undefined): number =>
  typeof v === 'number' ? v : parseFloat(v ?? '')

/** Rupee amount of one charge. Invalid or negative values count as 0. */
export function chargeAmount(
  charge_type: ChargeType,
  value: number | string,
  base: number,
  areaSqft: number | null,
): number {
  const v = num(value)
  if (!Number.isFinite(v) || v < 0) return 0
  if (charge_type === 'percentage') return (base * v) / 100
  if (charge_type === 'per_sqft') return areaSqft ? v * areaSqft : 0
  return v // flat
}

/**
 * All-in total = base + every charge. Returns null when the rate or area is
 * missing, non-numeric or negative (the form then stores total_price = null).
 */
export function calculateTotalPrice(
  costPerSqft: number | string | null | undefined,
  areaSqft: number | string | null | undefined,
  charges: PriceCharge[],
): number | null {
  const cost = num(costPerSqft)
  const area = num(areaSqft)
  if (!Number.isFinite(cost) || !Number.isFinite(area) || cost < 0 || area < 0) return null
  const base = cost * area
  return charges.reduce((total, c) => total + chargeAmount(c.charge_type, c.value, base, area), base)
}
