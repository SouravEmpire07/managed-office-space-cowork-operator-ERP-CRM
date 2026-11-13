import { describe, expect, test } from 'vitest'
import { calculateTotalPrice, chargeAmount } from './pricing'

// Pins CLAUDE.md "Pricing convention": rate EXCLUDES premiums, percentage is on
// BASE only, total_price is the ALL-IN figure.
describe('pricing convention', () => {
  const rate = 4000
  const area = 1200
  const base = rate * area // 4,800,000

  test('total = base when there are no charges', () => {
    expect(calculateTotalPrice(rate, area, [])).toBe(base)
  })

  test('per_sqft premiums are itemised as value × area', () => {
    expect(chargeAmount('per_sqft', 150, base, area)).toBe(180_000)
  })

  test('percentage applies to BASE only, never to base + other charges', () => {
    const total = calculateTotalPrice(rate, area, [
      { charge_type: 'per_sqft', value: 150 }, // corner premium: 180,000
      { charge_type: 'percentage', value: 5 }, // 5% of 4,800,000 = 240,000 (NOT of 4,980,000)
    ])
    expect(total).toBe(base + 180_000 + 240_000)
  })

  test('flat is the exact rupee amount', () => {
    expect(calculateTotalPrice(rate, area, [{ charge_type: 'flat', value: 336_000 }])).toBe(base + 336_000)
  })

  test('form strings and DB numbers give the same result', () => {
    const fromForm = calculateTotalPrice('4000', '1200', [{ charge_type: 'per_sqft', value: '150' }])
    const fromDb = calculateTotalPrice(4000, 1200, [{ charge_type: 'per_sqft', value: 150 }])
    expect(fromForm).toBe(fromDb)
  })

  test('missing/invalid rate or area gives null (stored as no price)', () => {
    expect(calculateTotalPrice('', '1200', [])).toBeNull()
    expect(calculateTotalPrice('4000', null, [])).toBeNull()
    expect(calculateTotalPrice(-1, 1200, [])).toBeNull()
  })

  test('blank, garbage and negative charge values count as 0', () => {
    expect(calculateTotalPrice(rate, area, [
      { charge_type: 'flat', value: '' },
      { charge_type: 'flat', value: 'abc' },
      { charge_type: 'flat', value: -500 },
    ])).toBe(base)
  })

  test('per_sqft with no area is 0, not NaN', () => {
    expect(chargeAmount('per_sqft', 150, 0, null)).toBe(0)
  })
})
