'use client'

import { useState } from 'react'
import { chargeAmount as priceChargeAmount, type ChargeType } from '@/lib/pricing'

interface Charge {
  id: string
  label: string
  charge_type: ChargeType
  value: number
  display_order: number
}

interface Props {
  costPerSqft: number | null
  totalPrice: number | null
  areaSqft: number | null
  charges: Charge[]
  /** Hide the Rate/Area context rows — for compact popups where those specs
   *  already appear elsewhere (map sidebar, bottom sheet, site-plan popup). */
  compact?: boolean
}

function inr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`
}

// Same formula the admin uses to store total_price (lib/pricing.ts).
function chargeAmount(c: Charge, base: number, areaSqft: number | null): number {
  return priceChargeAmount(c.charge_type, c.value, base, areaSqft)
}

function chargeHint(c: Charge, areaSqft: number | null): string | null {
  if (c.charge_type === 'percentage') return `${c.value}%`
  if (c.charge_type === 'per_sqft') return `₹${c.value.toLocaleString('en-IN')}/sqft${areaSqft ? ` × ${areaSqft.toLocaleString('en-IN')}` : ''}`
  return null
}

export default function PlotPricing({ costPerSqft, totalPrice, areaSqft, charges, compact = false }: Props) {
  const [open, setOpen] = useState(false)

  const sorted = [...charges].sort((a, b) => a.display_order - b.display_order)
  const hasCharges = sorted.length > 0

  // Base = rate × area (the pre-charges amount). Fall back to total − charges when
  // rate/area are missing so the breakdown always reconciles to the stored total.
  const base = costPerSqft != null && areaSqft != null
    ? costPerSqft * areaSqft
    : (totalPrice ?? 0) - sorted.reduce((s, c) => s + chargeAmount(c, totalPrice ?? 0, areaSqft), 0)
  const chargesTotal = sorted.reduce((s, c) => s + chargeAmount(c, base, areaSqft), 0)
  const grandTotal = totalPrice ?? base + chargesTotal

  const contextRows = !compact && (costPerSqft != null || areaSqft != null)
  const showBody = contextRows || hasCharges

  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--n-100)', borderRadius: 12, boxShadow: 'var(--shadow-sm)', overflow: 'hidden' }}>
      {showBody && (
        <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {contextRows && costPerSqft != null && <Row label="Rate" value={`${inr(costPerSqft)} / sqft`} muted />}
          {contextRows && areaSqft != null && <Row label="Area" value={`${areaSqft.toLocaleString('en-IN')} sqft`} muted />}
          {hasCharges && (
            <div style={{ borderTop: contextRows ? '1px solid var(--n-100)' : 'none', paddingTop: contextRows ? 10 : 0 }}>
              <Row label="Base price" value={inr(base)} />
            </div>
          )}
        </div>
      )}

      {/* Additional charges — dropdown */}
      {hasCharges && (
        <div style={{ borderTop: showBody ? '1px solid var(--n-100)' : 'none' }}>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            style={{
              width: '100%', appearance: 'none', cursor: 'pointer',
              background: open ? 'var(--n-50)' : 'transparent', border: 'none',
              padding: '13px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
              fontFamily: 'var(--font-body)', transition: 'background .15s',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .2s', color: 'var(--forest-deep)' }}>
                <path d="M6 9l6 6 6-6" />
              </svg>
              Additional charges
              <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--forest-deep)', background: 'color-mix(in srgb, var(--forest-green) 14%, #fff)', borderRadius: 999, padding: '2px 8px' }}>
                {sorted.length}
              </span>
            </span>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--n-500)' }}>
              +{inr(chargesTotal)}
            </span>
          </button>

          {/* grid-rows 0fr→1fr gives a smooth height animation with no JS measuring */}
          <div style={{ display: 'grid', gridTemplateRows: open ? '1fr' : '0fr', transition: 'grid-template-rows .26s ease' }}>
            <div style={{ overflow: 'hidden' }}>
              <div style={{ padding: '4px 16px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                {sorted.map((c) => {
                  const hint = chargeHint(c, areaSqft)
                  return (
                    <div key={c.id} style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
                      <span style={{ fontFamily: 'var(--font-body)', fontSize: 13, color: 'var(--n-600)' }}>
                        {c.label}
                        {hint && <span style={{ color: 'var(--n-400)', marginLeft: 6, fontSize: 12 }}>({hint})</span>}
                      </span>
                      <span style={{ fontFamily: 'var(--font-body)', fontSize: 13, fontWeight: 500, color: 'var(--ink)', whiteSpace: 'nowrap' }}>
                        {inr(chargeAmount(c, base, areaSqft))}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* All-in total */}
      <div style={{ borderTop: showBody ? '1px solid var(--n-100)' : 'none', padding: '15px 16px', display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, background: 'var(--n-50)' }}>
        <span style={{ fontFamily: 'var(--font-body)', fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>
          {hasCharges ? 'Total (all-in)' : 'Plot price'}
        </span>
        <span style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 700, color: 'var(--ink)', lineHeight: 1 }}>
          {grandTotal ? inr(grandTotal) : '—'}
        </span>
      </div>
    </div>
  )
}

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
      <span style={{ fontFamily: 'var(--font-body)', fontSize: 13, color: 'var(--n-500)' }}>{label}</span>
      <span style={{ fontFamily: 'var(--font-body)', fontSize: 13, fontWeight: muted ? 500 : 600, color: muted ? 'var(--n-700)' : 'var(--ink)' }}>{value}</span>
    </div>
  )
}
